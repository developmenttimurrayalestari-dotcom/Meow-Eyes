"""Global stock visibility, persisted in the existing settings table."""
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.exc import IntegrityError, OperationalError
from database import session_scope
from mysql import models as m

KEY = 'storefront.product_display'
DEFAULTS = {'show_stock_on_cards': True, 'show_stock_on_detail': True}


class ProductDisplayInput(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    version: int = Field(ge=0)
    show_stock_on_cards: bool
    show_stock_on_detail: bool


async def display_data(session):
    row = await session.get(m.Setting, KEY)
    value = row.value if row and isinstance(row.value, dict) else {}
    return {'version': value.get('version', 0),
            **{key: value.get(key, default) for key, default in DEFAULTS.items()}}


async def save_display(body: ProductDisplayInput, user_id: str):
    conflict = 'Pengaturan tampilan produk sudah diubah admin lain. Muat ulang sebelum menyimpan.'
    try:
        async with session_scope() as session:
            row = await session.get(m.Setting, KEY, with_for_update=True)
            version = row.value.get('version', 0) if row else 0
            if body.version != version:
                raise HTTPException(409, conflict)
            value = {**body.model_dump(), 'version': version + 1}
            if row is None:
                row = m.Setting(key=KEY, description='Tampilan stok produk di website', is_public=False)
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
