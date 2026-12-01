"""Replace text in shop-managed content without changing identifiers or orders."""
from copy import deepcopy
from html import escape
from html.parser import HTMLParser
import re
from sqlalchemy import and_, delete, func, select, update
from mysql import models as m

TEXT_FIELDS = frozenset({'name','title','description','subtitle','excerpt','content','body',
    'question','answer','seo_title','seo_description','cta_text','button_text','default_text',
    'store_name','label','copyright','brand_name','help_heading','explore_heading','faq_label',
    'contact_label','caption','alt','source_note','color','lens_type'})
MODELS = (m.Product,m.ProductVariant,m.Category,m.ArticleCategory,m.Article,m.ProductKnowledge,
          m.ProductKnowledgeBullet,m.CMSPage,m.Banner,m.FAQCategory,m.FAQ,m.ContactSetting,m.WhatsAppSetting,m.Brand)
SETTING_KEYS = ('homepage.category_cards','storefront.menus','storefront.footer','catalog.tinting')
PROTECTED_KEYS = frozenset({'id','slug','code','sku','url','link_url','href','src','image','background_image','source_url','upload_id','variant_id','product_id'})


class _HTMLText(HTMLParser):
    def __init__(self, replace):
        super().__init__(convert_charrefs=False)
        self.replace,self.parts,self.code_depth=replace,[],0

    def start(self, tag, attrs, closed=False):
        edited=[(key,self.replace(value) if key in ('alt','title','aria-label') and value is not None else value) for key,value in attrs]
        if edited==attrs:
            self.parts.append(self.get_starttag_text())
        else:
            attributes=''.join(' '+key+(f'="{escape(value,quote=True)}"' if value is not None else '') for key,value in edited)
            self.parts.append('<'+tag+attributes+('/>' if closed else '>'))
        if not closed and tag in ('script','style'): self.code_depth+=1

    def handle_starttag(self,tag,attrs): self.start(tag,attrs)
    def handle_startendtag(self,tag,attrs): self.start(tag,attrs,True)
    def handle_endtag(self,tag):
        if tag in ('script','style'): self.code_depth=max(0,self.code_depth-1)
        self.parts.append('</'+tag+'>')
    def handle_data(self,data): self.parts.append(data if self.code_depth else self.replace(data))
    def handle_entityref(self,name): self.parts.append('&'+name+';')
    def handle_charref(self,name): self.parts.append('&#'+name+';')
    def handle_comment(self,data): self.parts.append('<!--'+data+'-->')
    def handle_decl(self,data): self.parts.append('<!'+data+'>')
    def handle_pi(self,data): self.parts.append('<?'+data+'>')


class StoreTextReplacement:
    def __init__(self, search, replacement=''):
        if not search or not search.strip(): raise ValueError('Teks pencarian tidak boleh kosong')
        self.pattern,self.replacement=re.compile(re.escape(search),re.IGNORECASE),replacement

    def plain(self, value):
        changed=self.pattern.sub(lambda match:self.replacement,value)
        return re.sub(r'[ \t]{2,}',' ',changed) if changed!=value else value

    def text(self, value):
        if not isinstance(value,str) or not self.pattern.search(value): return value
        if '<' in value:
            parser=_HTMLText(self.plain);parser.feed(value);parser.close()
            return ''.join(parser.parts)
        return self.plain(value).strip()

    def json(self, value, *, all_text=False):
        value=deepcopy(value)
        if isinstance(value,dict):
            for key,item in list(value.items()):
                if key.casefold() in PROTECTED_KEYS: continue
                if (all_text or key.casefold() in TEXT_FIELDS) and isinstance(item,str): value[key]=self.text(item)
                elif isinstance(item,(dict,list)): value[key]=self.json(item,all_text=all_text)
            if any(key in value and value[key]=='' for key in ('title','name','label')) and 'is_active' in value:
                value['is_active']=False
        elif isinstance(value,list): value=[self.text(item) if all_text and isinstance(item,str) else self.json(item,all_text=all_text) for item in value]
        return value


async def replace_store_text(session, search, replacement='', *, apply=False):
    cleaner=StoreTextReplacement(search,replacement)
    counts={}
    for model in MODELS:
        table=model.__table__
        fields=[column for column in table.columns if column.name in TEXT_FIELDS]
        if model is m.Product: fields.append(table.c.spec)
        primary=list(table.primary_key.columns)
        columns={column.name:column for column in [*primary,*fields]}
        for key in ('is_active','status','version'):
            if key in table.c: columns[key]=table.c[key]
        query=select(*columns.values()).order_by(*primary)
        if apply: query=query.with_for_update()
        for row in (await session.execute(query)).mappings():
            changes={column.name:cleaner.json(row[column.name],all_text=True) if column.name=='spec' else cleaner.text(row[column.name]) for column in fields}
            changes={key:value for key,value in changes.items() if value!=row[key]}
            if not changes: continue
            identity=and_(*(column==row[column.name] for column in primary))
            if model is m.Brand and changes.get('name')=='':
                products=m.Product.__table__
                count=await session.scalar(select(func.count()).select_from(products).where(products.c.brand_id==row['id']))
                counts['products_without_brand']=counts.get('products_without_brand',0)+count
                counts['brands_removed']=counts.get('brands_removed',0)+1
                if apply:
                    await session.execute(update(products).where(products.c.brand_id==row['id']).values(brand_id=None))
                    await session.execute(delete(table).where(identity))
                continue
            if any(key in changes and changes[key]=='' for key in ('name','title')):
                if 'is_active' in table.c: changes['is_active']=False
                elif 'status' in table.c: changes['status']='unpublished' if model is m.CMSPage else 'draft'
            if 'version' in table.c: changes['version']=row['version']+1
            counts[table.name]=counts.get(table.name,0)+1
            if apply: await session.execute(update(table).where(identity).values(**changes))
    settings=m.Setting.__table__
    query=select(settings.c.key,settings.c.value).where(settings.c.key.in_(SETTING_KEYS)).order_by(settings.c.key)
    if apply: query=query.with_for_update()
    for row in (await session.execute(query)).mappings():
        value=cleaner.json(row['value'])
        if value==row['value']: continue
        if isinstance(value,dict) and isinstance(value.get('version'),int): value['version']+=1
        counts['settings']=counts.get('settings',0)+1
        if apply: await session.execute(update(settings).where(settings.c.key==row['key']).values(value=value))
    return {'mode':'apply' if apply else 'preview','changes':counts}
