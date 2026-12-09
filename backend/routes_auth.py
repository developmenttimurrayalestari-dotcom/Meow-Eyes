"""Authentication routes backed by relational users, permissions and sessions."""
from __future__ import annotations
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, Response
from fastapi.responses import RedirectResponse
from starlette.concurrency import run_in_threadpool
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from database import session_scope, read_session
from mysql.models import User as SQLUser, UserSession, PasswordReset
from mysql.api import user_dict
from mysql.base import utcnow
from models import RegisterRequest, LoginRequest, PinSetupRequest, PinVerifyRequest, GoogleLoginRequest, User, gen_id
from auth import hash_secret, verify_secret, create_session, current_user, current_user_optional, public_user, verify_pin_or_raise
from google_identity import client_id, require_google_origin, verify_google_credential
from phone_identity import normalize_phone
from auth_features import phone_auth_enabled
from facebook_identity import facebook_config, verify_facebook_token
from models import FacebookLoginRequest, PasswordSetupRequest, PasswordChangeRequest
from auth import authenticated_user, token_digest
from mysql import customer_growth as growth
import facebook_oauth

router = APIRouter(prefix="/auth", tags=["auth"])


from pydantic import BaseModel, EmailStr, Field


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(PasswordSetupRequest):
    token: str = Field(min_length=32, max_length=128, pattern=r'^[A-Za-z0-9_-]+$')


@router.post('/forgot-password')
async def forgot_password(req: ForgotPasswordRequest, background: BackgroundTasks, response: Response):
    from mysql.password_reset import issue_reset, MESSAGE
    from verification_mail import ready
    if not ready(): raise HTTPException(503, 'Layanan email belum tersedia. Hubungi toko.')
    response.headers['Cache-Control']='no-store'
    background.add_task(issue_reset,str(req.email).strip().lower())
    return {'ok':True,'message':MESSAGE}


@router.post('/reset-password')
async def reset_password(req: ResetPasswordRequest, response: Response):
    from mysql.password_reset import reset_password as apply_reset
    await apply_reset(req.token,req.password)
    response.headers['Cache-Control']='no-store'
    response.delete_cookie('session_token',path='/')
    return {'ok':True,'message':'Password berhasil diperbarui. Silakan masuk kembali.'}


def _set_cookie(resp: Response, token: str) -> None:
    resp.set_cookie("session_token", token, path="/", httponly=True,
                    secure=True, samesite="none", max_age=60 * 60 * 24 * 7)


@router.post("/register")
async def register(req: RegisterRequest, response: Response):
    if req.phone and not phone_auth_enabled():
        raise HTTPException(403, 'Registrasi nomor telepon sementara dinonaktifkan. Gunakan email.')
    if not req.name.strip():
        raise HTTPException(422, 'Nama wajib diisi')
    email = str(req.email).strip().lower() if req.email else None
    phone = req.phone
    duplicate = 'Nomor telepon sudah terdaftar' if phone else 'Email sudah terdaftar'
    hashed = hash_secret(req.password)
    try:
        async with session_scope() as session:
            condition = SQLUser.phone == phone if phone else func.lower(SQLUser.email) == email
            if await session.scalar(select(SQLUser.user_id).where(condition)):
                raise HTTPException(400, duplicate)
            row = SQLUser(user_id=gen_id("usr"), email=email, phone=phone, name=req.name.strip(),
                          password_hash=hashed, provider="password")
            session.add(row)
            await session.flush()
            await growth.attach_referral(session, row, req.referral_code)
            token, _ = await create_session(row.user_id, session)
            user = User(**await user_dict(session, row))
    except IntegrityError:
        raise HTTPException(400, duplicate) from None
    _set_cookie(response, token)
    sent = await growth.request_verification(user.user_id, optional=True)
    await growth.deliver_rewards()
    return {"token": token, "user": public_user(user).model_dump(), "verification_sent": sent}


@router.post("/login")
async def login(req: LoginRequest, response: Response):
    identifier = (req.identifier or req.phone or req.email).strip()
    if '@' in identifier:
        condition = func.lower(SQLUser.email) == identifier.lower()
    else:
        if not phone_auth_enabled():
            raise HTTPException(403, 'Login nomor telepon sementara dinonaktifkan. Gunakan email atau login sosial.')
        try:
            condition = SQLUser.phone == normalize_phone(identifier)
        except ValueError:
            raise HTTPException(401, 'Email/nomor telepon atau password salah') from None
    async with session_scope() as session:
        row = await session.scalar(select(SQLUser).where(condition))
        if row is None or not row.password_hash or not verify_secret(req.password, row.password_hash):
            raise HTTPException(401, "Email/nomor telepon atau password salah")
        if not row.is_active:
            raise HTTPException(403, "Akun dinonaktifkan")
        token, _ = await create_session(row.user_id, session)
        user = User(**await user_dict(session, row))
    _set_cookie(response, token)
    return {"token": token, "user": public_user(user).model_dump()}


@router.get('/config')
async def auth_config(response: Response):
    response.headers['Cache-Control'] = 'no-store'
    return {'phone_enabled': phone_auth_enabled()}


@router.get('/facebook/config')
async def get_facebook_config(response: Response):
    response.headers['Cache-Control'] = 'no-store'
    return facebook_config()


async def _facebook_account(identity, referral_code=None):
    try:
        async with session_scope() as session:
            row = await session.scalar(select(SQLUser).where(SQLUser.facebook_subject == identity['subject']).with_for_update())
            if row is None:
                if not identity['email']:
                    raise HTTPException(422, 'Facebook belum memberikan email. Izinkan akses email untuk membuat akun atau daftar menggunakan email.')
                if await session.scalar(select(SQLUser.user_id).where(func.lower(SQLUser.email) == identity['email'])):
                    raise HTTPException(409, 'Email sudah terdaftar. Gunakan metode login akun sebelumnya; akun tidak digabung otomatis.')
                row = SQLUser(user_id=gen_id('usr'), email=identity['email'], name=identity['name'],
                    picture=identity['picture'], facebook_subject=identity['subject'], provider='facebook')
                session.add(row)
                await session.flush()
                await growth.attach_referral(session, row, referral_code)
            if row.is_active is False: raise HTTPException(403, 'Akun dinonaktifkan')
            await session.flush()
            token, _ = await create_session(row.user_id, session)
            user = User(**await user_dict(session, row))
    except IntegrityError:
        raise HTTPException(409, 'Akun sedang diperbarui. Silakan coba masuk kembali.') from None
    return token, user


@router.post('/facebook')
async def facebook_login(req: FacebookLoginRequest, request: Request, response: Response):
    require_google_origin(request)
    identity = await run_in_threadpool(verify_facebook_token, req.access_token)
    token, user = await _facebook_account(identity, req.referral_code)
    response.headers['Cache-Control'] = 'no-store'
    _set_cookie(response, token)
    await growth.request_verification(user.user_id, optional=True)
    await growth.deliver_rewards()
    return {'token': token, 'user': public_user(user).model_dump()}


class FacebookRedirectStart(BaseModel):
    model_config = {'extra': 'forbid'}
    referral_code: str | None = Field(default=None, max_length=32, pattern=r'^[A-Za-z0-9]+$')


@router.post('/facebook/redirect/start')
async def facebook_redirect_start(req: FacebookRedirectStart, request: Request, response: Response):
    require_google_origin(request)
    url, cookie = facebook_oauth.begin(req.referral_code, request.headers.get('origin'))
    response.headers['Cache-Control'] = 'no-store'
    response.set_cookie(facebook_oauth.COOKIE, cookie, secure=True, httponly=True,
                        samesite='lax', path='/', max_age=facebook_oauth.TTL)
    return {'authorization_url': url}


async def _facebook_followup(user_id):
    # A slow SMTP server must not hold up the redirect after login succeeded.
    import logging
    for task in (lambda: growth.request_verification(user_id, optional=True), growth.deliver_rewards):
        try:
            await task()
        except Exception:
            logging.getLogger('meow.auth').warning('Facebook post-login task could not complete')


@router.get('/facebook/callback')
async def facebook_redirect_callback(request: Request, background: BackgroundTasks,
        code: str = Query(default='', max_length=8192), state: str = Query(default='', max_length=128),
        error: str = Query(default='', max_length=128)):
    _, frontend, _ = facebook_oauth.settings()
    result = 'failed'
    token = None
    try:
        payload = facebook_oauth.validate_state(request.cookies.get(facebook_oauth.COOKIE), state)
        frontend=payload['frontend_origin']
        if error:
            result = 'cancelled'
        elif not code:
            result = 'failed'
        else:
            identity = await run_in_threadpool(facebook_oauth.exchange_code, code, payload['redirect_uri'])
            token, user = await _facebook_account(identity, payload.get('referral_code'))
            result = 'success'
            background.add_task(_facebook_followup, user.user_id)
    except HTTPException as exc:
        result = {400: 'expired', 401: 'failed', 403: 'inactive', 409: 'existing_account',
                  422: 'email_required', 503: 'unavailable'}.get(exc.status_code, 'failed')
    response = RedirectResponse(frontend + '/auth/facebook/callback?result=' + result, status_code=303)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['Referrer-Policy'] = 'no-referrer'
    response.delete_cookie(facebook_oauth.COOKIE, path='/', secure=True, httponly=True, samesite='lax')
    if token:
        _set_cookie(response, token)
    return response


@router.get("/google/config")
async def google_config(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"enabled": bool(client_id()), "client_id": client_id() or None}


@router.post("/google")
async def google_login(req: GoogleLoginRequest, request: Request, response: Response):
    require_google_origin(request)
    identity = await run_in_threadpool(verify_google_credential, req.credential, req.nonce)
    try:
        async with session_scope() as session:
            row = await session.scalar(select(SQLUser).where(
                SQLUser.google_subject == identity["subject"]).with_for_update())
            if row is None:
                row = await session.scalar(select(SQLUser).where(
                    func.lower(SQLUser.email) == identity["email"]).with_for_update())
                if row is not None:
                    if row.google_subject is not None or not identity["authoritative_email"]:
                        raise HTTPException(409, "Email sudah terdaftar. Silakan masuk dengan metode akun sebelumnya.")
                    row.google_subject = identity["subject"]
                else:
                    row = SQLUser(user_id=gen_id("usr"), email=identity["email"], name=identity["name"],
                                  picture=identity["picture"], google_subject=identity["subject"], provider="google")
                    session.add(row)
                    await session.flush()
                    await growth.attach_referral(session, row, req.referral_code)
            if row.is_active is False:
                raise HTTPException(403, "Akun dinonaktifkan")
            # Keep the original user's password, PIN, name, roles and points.
            if identity.get('authoritative_email') and row.email and row.email.lower() == identity['email'].lower():
                row.email_verified_at = row.email_verified_at or utcnow()
            growth.ensure_code(row)
            await session.flush()
            token, _ = await create_session(row.user_id, session)
            user = User(**await user_dict(session, row))
    except IntegrityError:
        raise HTTPException(409, "Akun sedang diperbarui. Silakan coba masuk kembali.") from None
    response.headers["Cache-Control"] = "no-store"
    _set_cookie(response, token)
    await growth.request_verification(user.user_id, optional=True)
    await growth.deliver_rewards()
    return {"token": token, "user": public_user(user).model_dump()}


@router.get("/me")
async def me(user: User = Depends(authenticated_user)):
    return {"user": public_user(user).model_dump()}


@router.post("/logout")
async def logout(response: Response, user=Depends(current_user_optional)):
    response.delete_cookie("session_token", path="/", secure=True, httponly=True, samesite="none")
    if user:
        async with session_scope() as session:
            await session.execute(delete(UserSession).where(UserSession.user_id == user.user_id))
    return {"ok": True}


@router.post("/pin/setup")
async def setup_pin(req: PinSetupRequest, user: User = Depends(authenticated_user)):
    hashed = hash_secret(req.pin)
    async with session_scope() as session:
        row = await session.scalar(select(SQLUser).where(SQLUser.user_id == user.user_id).with_for_update())
        if row is None or not row.is_active:
            raise HTTPException(403, "Akun dinonaktifkan")
        if row.provider in ('google', 'facebook') and not row.password_hash:
            raise HTTPException(403, 'Buat password terlebih dahulu sebelum mengatur PIN')
        row.pin_hash, row.pin_failed_attempts, row.pin_locked_until = hashed, 0, None
        row.updated_at = utcnow()
    return {"ok": True}


@router.post('/password/setup')
async def setup_password(req: PasswordSetupRequest, user: User = Depends(authenticated_user)):
    hashed = await run_in_threadpool(hash_secret, req.password)
    async with session_scope() as session:
        row = await session.scalar(select(SQLUser).where(SQLUser.user_id == user.user_id).with_for_update())
        if row is None or not row.is_active:
            raise HTTPException(403, 'Akun dinonaktifkan')
        if row.password_hash:
            raise HTTPException(409, 'Password sudah dibuat. Gunakan password yang sudah terdaftar.')
        if row.provider not in ('google', 'facebook'):
            raise HTTPException(403, 'Pembuatan password ini hanya untuk akun Google/Facebook')
        row.password_hash = hashed
        row.updated_at = utcnow()
    return {'ok': True}


@router.post('/password/change')
async def change_password(req: PasswordChangeRequest, request: Request, response: Response,
                          user: User = Depends(current_user)):
    token = request.cookies.get('session_token')
    authorization = request.headers.get('authorization', '')
    if not token and authorization.lower().startswith('bearer '):
        token = authorization.split(' ', 1)[1]
    if not token:
        raise HTTPException(401, 'Tidak terautentikasi')
    digest = token_digest(token)
    async with session_scope() as session:
        row = await session.scalar(select(SQLUser).where(SQLUser.user_id == user.user_id).with_for_update())
        if row is None or not row.is_active:
            raise HTTPException(403, 'Akun dinonaktifkan')
        # Recheck the session after acquiring the account lock so a revoked
        # concurrent request cannot change credentials using stale auth data.
        now = utcnow()
        active = await session.scalar(select(UserSession.session_id).where(
            UserSession.user_id == row.user_id, UserSession.token_hash == digest,
            UserSession.revoked_at.is_(None), UserSession.expires_at > now).with_for_update())
        if active is None:
            raise HTTPException(401, 'Sesi telah berakhir. Silakan masuk kembali.')
        if not row.password_hash:
            raise HTTPException(409, 'Password akun belum dibuat. Lengkapi pembuatan password terlebih dahulu.')
        if not await run_in_threadpool(verify_secret, req.current_password, row.password_hash):
            # A wrong current password must not trigger the client's 401 logout.
            raise HTTPException(400, 'Password saat ini salah.')
        if req.password == req.current_password:
            raise HTTPException(422, 'Password baru harus berbeda dari password saat ini.')
        row.password_hash = await run_in_threadpool(hash_secret, req.password)
        row.updated_at = now
        await session.execute(update(PasswordReset).where(
            PasswordReset.user_id == row.user_id, PasswordReset.used_at.is_(None)).values(used_at=now))
        await session.execute(update(UserSession).where(
            UserSession.user_id == row.user_id, UserSession.token_hash != digest,
            UserSession.revoked_at.is_(None)).values(revoked_at=now))
    response.headers['Cache-Control'] = 'no-store'
    return {'ok': True, 'message': 'Password berhasil diperbarui. Sesi di perangkat lain telah dikeluarkan.'}


@router.post("/pin/verify")
async def verify_pin(req: PinVerifyRequest, user: User = Depends(current_user)):
    await verify_pin_or_raise(user, req.pin)
    return {"ok": True}
