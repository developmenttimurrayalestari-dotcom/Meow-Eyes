"""Single-use hashed reset tokens, SMTP delivery and session revocation."""
import hashlib
import logging
import secrets
from datetime import timedelta
from sqlalchemy import select, update, func
from starlette.concurrency import run_in_threadpool
from fastapi import HTTPException
from database import session_scope, read_session
from auth import hash_secret
from verification_mail import send_password_reset
from . import models as m
from .base import utcnow

MESSAGE='Jika email terdaftar, tautan reset password akan dikirim. Periksa inbox atau folder spam.'


async def issue_reset(email):
    now=utcnow()
    async with session_scope() as s:
        user=await s.scalar(select(m.User).where(func.lower(m.User.email)==email, m.User.is_active.is_(True)).with_for_update())
        if not user: return
        recent=await s.scalar(select(m.PasswordReset.id).where(m.PasswordReset.user_id==user.user_id,
            m.PasswordReset.created_at>now-timedelta(seconds=60)).limit(1))
        if recent: return
        await s.execute(update(m.PasswordReset).where(m.PasswordReset.user_id==user.user_id,m.PasswordReset.used_at.is_(None)).values(used_at=now))
        token=secrets.token_urlsafe(32)
        identity=m.new_id()
        s.add(m.PasswordReset(id=identity,user_id=user.user_id,token_hash=hashlib.sha256(token.encode()).hexdigest(),
            expires_at=now+timedelta(minutes=60)))
        destination=user.email
    try:
        await run_in_threadpool(send_password_reset,destination,token)
    except Exception:
        logging.getLogger('meow.auth').warning('Password reset email delivery failed')
        async with session_scope() as s:
            await s.execute(update(m.PasswordReset).where(m.PasswordReset.id==identity).values(used_at=utcnow()))


async def reset_password(token,password):
    digest=hashlib.sha256(token.encode()).hexdigest()
    async with read_session() as s:
        owner=await s.scalar(select(m.PasswordReset.user_id).where(m.PasswordReset.token_hash==digest))
    if not owner: raise HTTPException(400,'Tautan reset tidak valid atau sudah kedaluwarsa. Minta tautan baru.')
    async with session_scope() as s:
        user=await s.get(m.User,owner,with_for_update=True)
        row=await s.scalar(select(m.PasswordReset).where(m.PasswordReset.token_hash==digest).with_for_update())
        now=utcnow()
        if not user or not user.is_active or not row or row.used_at or row.expires_at<=now:
            raise HTTPException(400,'Tautan reset tidak valid atau sudah kedaluwarsa. Minta tautan baru.')
        user.password_hash=await run_in_threadpool(hash_secret,password)
        await s.execute(update(m.PasswordReset).where(m.PasswordReset.user_id==owner,m.PasswordReset.used_at.is_(None)).values(used_at=now))
        await s.execute(update(m.UserSession).where(m.UserSession.user_id==owner,m.UserSession.revoked_at.is_(None)).values(revoked_at=now))
