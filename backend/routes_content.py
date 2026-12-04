"""Public CMS and lens endpoints using normalized MySQL tables."""
from __future__ import annotations
from decimal import Decimal
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import false, func, or_, select
from database import read_session, session_scope
from auth import current_user_optional
from models import User, ContactMessage as ContactMessageDTO
from mysql import models as m
from mysql.api import product_dict, products_dict, row_dict
from mysql.base import utcnow
from mysql.catalog import (article_dict, articles_dict, banner_dict, contact_dict,
                           knowledge_dict, knowledges_dict, safe_values, slugify, validate_payload)
from mysql.features import active_flash_conditions

router = APIRouter(tags=["content"])


@router.get('/footer')
async def public_footer():
    from mysql.footer import footer_data
    async with read_session() as session:
        return await footer_data(session)


@router.get('/menus')
async def public_menus():
    from mysql.navigation import STORE
    async with read_session() as session:
        return {'items': await STORE.read(session, public=True)}


@router.get("/articles")
async def list_articles(q: Optional[str] = None, category_slug: Optional[str] = None,
                       page: int = Query(1, ge=1), limit: int = Query(12, ge=1, le=100)):
    async with read_session() as s:
        conditions = [m.Article.status == "published"]
        if q:
            conditions.append(m.Article.title.icontains(q, autoescape=True))
        if category_slug:
            cid = await s.scalar(select(m.ArticleCategory.id).where(m.ArticleCategory.slug == category_slug))
            conditions.append(m.Article.category_id == cid if cid else false())
        rows = (await s.scalars(select(m.Article).where(*conditions)
            .order_by(m.Article.published_at.desc(), m.Article.id)
            .offset((page - 1) * limit).limit(limit))).all()
        total = await s.scalar(select(func.count()).select_from(m.Article).where(*conditions))
        return {"articles": await articles_dict(s, rows, include_content=False),
                "total": total, "page": page, "limit": limit}


@router.get("/articles/categories")
async def list_article_categories():
    async with read_session() as s:
        rows = (await s.scalars(select(m.ArticleCategory).where(m.ArticleCategory.is_active.is_(True))
            .order_by(m.ArticleCategory.sort_order, m.ArticleCategory.id).limit(200))).all()
        return {"categories": [row_dict(c) for c in rows]}


@router.get("/articles/{slug}")
async def get_article(slug: str):
    async with session_scope() as s:
        article = await s.scalar(select(m.Article).where(m.Article.slug == slug,
            m.Article.status == "published").with_for_update())
        if article is None:
            raise HTTPException(404, "Artikel tidak ditemukan")
        article.view_count += 1
        await s.flush()
        related = (await s.scalars(select(m.Article).where(m.Article.status == "published",
            m.Article.category_id == article.category_id, m.Article.id != article.id)
            .order_by(m.Article.published_at.desc(), m.Article.id).limit(4))).all()
        return {"article": await article_dict(s, article),
                "related": await articles_dict(s, related, include_content=False)}


@router.get("/knowledge")
async def list_knowledge(type: Optional[str] = None):
    async with read_session() as s:
        stmt = select(m.ProductKnowledge).where(m.ProductKnowledge.status == "published")
        if type:
            stmt = stmt.where(m.ProductKnowledge.knowledge_type == type)
        rows = (await s.scalars(stmt.order_by(m.ProductKnowledge.sort_order, m.ProductKnowledge.id).limit(200))).all()
        return {"items": await knowledges_dict(s, rows)}


@router.get("/knowledge/{slug}")
async def get_knowledge(slug: str):
    async with read_session() as s:
        knowledge = await s.scalar(select(m.ProductKnowledge).where(
            m.ProductKnowledge.slug == slug, m.ProductKnowledge.status == "published"))
        if knowledge is None:
            raise HTTPException(404, "Knowledge tidak ditemukan")
        data = await knowledge_dict(s, knowledge)
        products = (await s.scalars(select(m.Product).join(m.ProductKnowledgeProduct,
            m.ProductKnowledgeProduct.product_id == m.Product.id).where(
            m.ProductKnowledgeProduct.knowledge_id == knowledge.id, m.Product.is_active.is_(True))
            .order_by(m.ProductKnowledgeProduct.sort_order, m.Product.id).limit(8))).all()
        fields = ("id", "name", "slug", "main_image", "price", "discount_price")
        return {"knowledge": data,
                "related_products": [{k: p[k] for k in fields} for p in await products_dict(s,products)]}


@router.get("/lens/indexes")
async def list_lens_indexes():
    raise HTTPException(410,"Master lensa lama sudah dihentikan. Pilih Jenis Lensa pada halaman produk.")


@router.get("/lens/options-for-frame/{frame_product_id}")
async def lens_options_for_frame(frame_product_id: str):
    raise HTTPException(410,"Master lensa lama sudah dihentikan. Pilih Jenis Lensa pada halaman produk.")


@router.get("/lens/recommended-bundle/{frame_product_id}")
async def recommended_bundle(frame_product_id: str, variant_id: Optional[str] = None):
    raise HTTPException(410,"Master lensa lama sudah dihentikan. Pilih Jenis Lensa pada halaman produk.")


@router.get("/faqs")
async def list_faqs():
    async with read_session() as s:
        categories = (await s.scalars(select(m.FAQCategory).where(m.FAQCategory.is_active.is_(True))
            .order_by(m.FAQCategory.sort_order, m.FAQCategory.id).limit(50))).all()
        items = (await s.scalars(select(m.FAQ).where(m.FAQ.is_active.is_(True))
            .order_by(m.FAQ.sort_order, m.FAQ.id).limit(200))).all()
        return {"categories": [row_dict(c) for c in categories], "items": [row_dict(i) for i in items]}


@router.get("/pages")
async def published_pages():
    """Public navigation metadata only; drafts and full HTML stay out of the list."""
    async with read_session() as s:
        rows = (await s.execute(select(m.CMSPage.id, m.CMSPage.slug, m.CMSPage.title, m.CMSPage.page_type)
            .where(m.CMSPage.status == "published")
            .order_by(m.CMSPage.title, m.CMSPage.slug, m.CMSPage.id))).all()
        return {"pages": [dict(row._mapping) for row in rows]}


@router.get("/pages/{slug}")
async def get_page(slug: str):
    async with read_session() as s:
        page = await s.scalar(select(m.CMSPage).where(m.CMSPage.slug == slug, m.CMSPage.status == "published"))
        if page is None:
            raise HTTPException(404, "Halaman tidak ditemukan")
        return {"page": row_dict(page)}


@router.get("/contact/info")
async def contact_info():
    async with read_session() as s:
        contact = await s.scalar(select(m.ContactSetting).where(m.ContactSetting.singleton_key == 1))
        return {"contact": await contact_dict(s, contact)}


@router.post("/contact/send")
async def contact_send(payload: Dict[str, Any], user: User = Depends(current_user_optional)):
    if any(not payload.get(field) for field in ("name", "email", "message")):
        raise HTTPException(400, "Nama, email, dan pesan wajib diisi")
    # Public callers cannot choose status, timestamps or another message's ID.
    data = validate_payload(ContactMessageDTO, {k: payload[k] for k in
        ("name", "email", "phone", "subject", "message") if k in payload})
    async with session_scope() as s:
        s.add(m.ContactMessage(**safe_values(m.ContactMessage, data)))
    return {"ok": True}


@router.get("/banners")
async def list_banners(position: Optional[str] = None, device: Optional[str] = "all"):
    if device not in (None, "all", "desktop", "mobile"):
        raise HTTPException(422, "Device tidak valid")
    async with read_session() as s:
        now = utcnow()
        stmt = select(m.Banner).where(m.Banner.is_active.is_(True),
            or_(m.Banner.start_at.is_(None), m.Banner.start_at <= now),
            or_(m.Banner.end_at.is_(None), m.Banner.end_at > now))
        if position:
            stmt = stmt.where(m.Banner.position == position)
        if device and device != "all":
            stmt = stmt.where(m.Banner.target_device.in_(("all", device)))
        banners = (await s.scalars(stmt.order_by(m.Banner.sort_order, m.Banner.id).limit(30))).all()
        return {"banners": [banner_dict(b) for b in banners]}
