"""Read published VTO artwork and trace its two transparent lens openings."""
from __future__ import annotations

import asyncio
from collections import deque
from functools import lru_cache
import math
import os
import json
import subprocess
import sys
from threading import BoundedSemaphore
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

from PIL import Image
from sqlalchemy import and_, or_, select
from mysql import models as m
from mysql.features import published_try_on_conditions


def _outline(labels, identity, width, pixels):
    edges={}
    for index in pixels:
        x,y=index%width,index//width
        for neighbor,start,end in (
            (index-width,(x,y),(x+1,y)),(index+1,(x+1,y),(x+1,y+1)),
            (index+width,(x+1,y+1),(x,y+1)),(index-1,(x,y+1),(x,y)),
        ):
            if neighbor<0 or neighbor>=len(labels) or labels[neighbor]!=identity:
                edges.setdefault(start,[]).append(end)
    loops=[]
    while edges:
        start=next(iter(edges));point=start;loop=[]
        for _ in range(len(pixels)*4+1):
            loop.append(point)
            choices=edges.get(point)
            if not choices:break
            following=choices.pop()
            if not choices:del edges[point]
            point=following
            if point==start:
                if len(loop)>=4:loops.append(loop)
                break
    if not loops:return []
    area=lambda points:abs(sum(p[0]*q[1]-q[0]*p[1] for p,q in zip(points,points[1:]+points[:1])))
    points=max(loops,key=area)
    lengths=[math.hypot(p[0]-q[0],p[1]-q[1]) for p,q in zip(points,points[1:]+points[:1])]
    perimeter=sum(lengths);segment=0;distance=0;sample=[]
    for i in range(96):
        target=i*perimeter/96
        while segment<len(points)-1 and distance+lengths[segment]<target:
            distance+=lengths[segment];segment+=1
        p,q=points[segment],points[(segment+1)%len(points)]
        fraction=(target-distance)/(lengths[segment] or 1)
        sample.append([p[0]+(q[0]-p[0])*fraction,p[1]+(q[1]-p[1])*fraction])
    return sample


def trace_openings(image):
    """Find closed alpha holes, excluding the transparent exterior and small gaps."""
    scale=min(1,640/max(image.size))
    image=image.convert('RGBA').resize((max(1,round(image.width*scale)),max(1,round(image.height*scale))),Image.Resampling.LANCZOS)
    width,height=image.size
    alpha=image.getchannel('A').tobytes()
    if min(alpha)>32:return None
    for threshold in (24,80,160):
        labels=[0]*(width*height);regions=[];identity=0
        for start in range(len(alpha)):
            if labels[start] or alpha[start]>threshold:continue
            identity+=1;queue=deque([start]);labels[start]=identity;pixels=[];outside=False
            min_x=min_y=math.inf;max_x=max_y=0
            while queue:
                index=queue.popleft();x,y=index%width,index//width;pixels.append(index)
                min_x=min(min_x,x);max_x=max(max_x,x+1);min_y=min(min_y,y);max_y=max(max_y,y+1)
                if x==0 or y==0 or x==width-1 or y==height-1:outside=True
                for neighbor in (index-1 if x else -1,index+1 if x<width-1 else -1,index-width if y else -1,index+width if y<height-1 else -1):
                    if neighbor>=0 and not labels[neighbor] and alpha[neighbor]<=threshold:
                        labels[neighbor]=identity;queue.append(neighbor)
            w,h=max_x-min_x,max_y-min_y
            if not outside and len(pixels)>=width*height*.004 and w>=width*.08 and h>=height*.04 and .45<=w/h<=3.5:
                regions.append({'id':identity,'area':len(pixels),'box':[min_x,min_y,max_x,max_y],'pixels':pixels})
        pairs=[]
        for left in regions:
            for right in regions:
                a,b=left['box'],right['box']
                if a[2]>=b[0]:continue
                if min(left['area'],right['area'])/max(left['area'],right['area'])<.45:continue
                if abs((a[1]+a[3]-b[1]-b[3])/2)>max(a[3]-a[1],b[3]-b[1])*.3:continue
                pairs.append((left['area']+right['area'],left,right))
        if not pairs:continue
        _,left,right=max(pairs,key=lambda pair:pair[0])
        result={'width':width,'height':height,'openings':{}}
        # Front view: the customer's right eye is on the left of the image.
        for eye,region in (('R',left),('L',right)):
            outline=_outline(labels,region['id'],width,region['pixels'])
            if len(outline)<3:break
            x0,y0,x1,y1=region['box']
            result['openings'][eye]={'box':region['box'],'points':[[round((x-x0)/(x1-x0)-.5,6),round((y-y0)/(y1-y0)-.5,6)] for x,y in outline]}
        if len(result['openings'])==2:return result
    return None


_DECODE_SLOTS = BoundedSemaphore(2)


@lru_cache(maxsize=24)
def _read_cached_image(path,mtime,size):
    # Decode outside the API process: relaxing pixel limits must not alter
    # Pillow settings globally or let a stuck decoder hold the API indefinitely.
    if not _DECODE_SLOTS.acquire(timeout=20):raise TimeoutError
    try:
        result=subprocess.run([sys.executable,'-m','mysql.lens_frame_worker',path],
            cwd=str(Path(__file__).resolve().parents[1]),capture_output=True,timeout=20,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
        if result.returncode or len(result.stdout)>200_000:raise ValueError
        return json.loads(result.stdout)
    finally:
        _DECODE_SLOTS.release()


def _read_image(path,mtime,size):
    if size>8*1024*1024:return None
    try:return _read_cached_image(path,mtime,size)
    except (OSError,ValueError,TimeoutError,subprocess.SubprocessError):return None


async def _public_path(s,url):
    # Never fetch arbitrary remote URLs or open an unregistered/private file.
    parsed=urlsplit(url)
    if parsed.scheme or parsed.netloc or not parsed.path.startswith('/api/uploads-files/'):return None
    name=parsed.path.removeprefix('/api/uploads-files/')
    relative=PurePosixPath(name)
    if '\\' in name or '\x00' in name or relative.is_absolute() or any(part in ('.','..') for part in relative.parts) or relative.as_posix()!=name:return None
    rows=(await s.scalars(select(m.Upload).where(m.Upload.storage_provider=='local',or_(m.Upload.storage_key==name,and_(m.Upload.subdir==str(relative.parent),m.Upload.disk_name==relative.name))))).all()
    if not rows or any(row.visibility!='public' for row in rows):return None
    root=Path(os.environ.get('UPLOAD_ROOT',str(Path(__file__).resolve().parents[1]/'uploads'))).resolve()
    candidate=root
    for part in relative.parts:
        candidate/=part
        if candidate.is_symlink():return None
    candidate=candidate.resolve()
    return candidate if candidate.is_relative_to(root) and candidate.is_file() else None


async def frame_artwork(s,product,variant_id):
    if product.deleted_at or not product.is_active:return None
    query=select(m.VirtualTryOnAsset).where(m.VirtualTryOnAsset.product_id==product.id,m.VirtualTryOnAsset.asset_type=='image',*published_try_on_conditions())
    query=query.where(or_(m.VirtualTryOnAsset.variant_id.is_(None),m.VirtualTryOnAsset.variant_id==variant_id)) if variant_id else query.where(m.VirtualTryOnAsset.variant_id.is_(None))
    assets=(await s.scalars(query.order_by(m.VirtualTryOnAsset.variant_id.is_(None),m.VirtualTryOnAsset.sort_order,m.VirtualTryOnAsset.id))).all()
    for asset in assets:
        url=asset.source_url
        if asset.upload_id:
            upload=await s.get(m.Upload,asset.upload_id)
            url=upload.url if upload and upload.visibility=='public' else None
        if not url:continue
        parsed=urlsplit(url)
        if (parsed.scheme and parsed.scheme not in ('http','https')) or url.startswith('//'):continue
        result={'image_url':url,'outline_available':False}
        try:path=await _public_path(s,url)
        except (OSError,ValueError):path=None
        if not parsed.scheme and parsed.path.startswith('/api/uploads-files/') and path is None:continue
        if path:
            try:
                stat=path.stat()
                geometry=await asyncio.to_thread(_read_image,str(path),stat.st_mtime_ns,stat.st_size)
            except OSError:geometry=None
            if geometry:result.update(geometry,outline_available=True)
        return result
    return None
