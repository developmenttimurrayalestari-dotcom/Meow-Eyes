"""Decode one registered public frame in a short-lived, isolated process."""
import json
import os
import sys

from PIL import Image


def main():
    # This setting belongs only to this worker; other image consumers keep
    # Pillow's normal protections. There is no application megapixel cutoff.
    Image.MAX_IMAGE_PIXELS=None
    if os.name=='posix':
        import resource
        # Bound process resources rather than reject images by dimensions.
        _,hard=resource.getrlimit(resource.RLIMIT_AS)
        limit=1024*1024*1024
        if hard!=resource.RLIM_INFINITY:limit=min(limit,hard)
        resource.setrlimit(resource.RLIMIT_AS,(limit,hard))
    try:
        from mysql.lens_frame import trace_openings
        with Image.open(sys.argv[1]) as image:
            if image.mode in ('P','1'):image=image.convert('RGBA')
            image.thumbnail((640,640),Image.Resampling.LANCZOS)
            geometry=trace_openings(image)
        print(json.dumps(geometry,separators=(',',':')))
        return 0
    except (OSError,ValueError,MemoryError,IndexError):
        return 1


if __name__=='__main__':
    raise SystemExit(main())
