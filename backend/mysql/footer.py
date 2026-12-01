"""Versioned storefront footer text stored in the existing settings table."""
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.exc import IntegrityError, OperationalError
from database import session_scope
from mysql import models as m

KEY = 'storefront.footer'
DEFAULTS = {
    'brand_name': 'Meow Eyes',
    'description': 'Marketplace kacamata online dengan ratusan pilihan frame & lensa. Stylish, premium, dan playful — buat mata kucingmu makin glow.',
    'help_heading': 'Bantuan',
    'explore_heading': 'Eksplorasi',
    'faq_label': 'FAQ',
    'contact_label': 'Kontak',
    'copyright': '© {year} Meow Eyes — Crafted with 🐾 for cat-eyed humans.',
}


class FooterInput(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    version: int = Field(ge=0, strict=True)
    brand_name: str = Field(min_length=1, max_length=100)
    description: str = Field(max_length=2000)
    help_heading: str = Field(min_length=1, max_length=80)
    explore_heading: str = Field(min_length=1, max_length=80)
    faq_label: str = Field(min_length=1, max_length=80)
    contact_label: str = Field(min_length=1, max_length=80)
    copyright: str = Field(max_length=500)


async def footer_data(session):
    row = await session.get(m.Setting, KEY)
    value = row.value if row and isinstance(row.value, dict) else {}
    return {'version': value.get('version', 0),
            **{key: value.get(key, default) for key, default in DEFAULTS.items()}}


async def save_footer(body: FooterInput, user_id: str):
    conflict = 'Footer sudah diubah oleh admin lain. Muat ulang dan periksa perubahan sebelum menyimpan.'
    try:
        async with session_scope() as session:
            row = await session.get(m.Setting, KEY, with_for_update=True)
            version = row.value.get('version', 0) if row else 0
            if body.version != version:
                raise HTTPException(409, conflict)
            value = {**body.model_dump(), 'version': version + 1}
            if row is None:
                row = m.Setting(key=KEY, description='Teks footer website', is_public=False)
                session.add(row)
            row.value, row.updated_by = value, user_id
            await session.flush()
        return value
    except IntegrityError:
        raise HTTPException(409, conflict) from None
    except OperationalError as exc:
        if getattr(exc.orig, 'args', ()) and exc.orig.args[0] in (1205, 1213):
            raise HTTPException(409, conflict) from None
        raise
