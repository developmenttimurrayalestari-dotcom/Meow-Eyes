"""Authenticated password changes preserve the current session and revoke others."""
import asyncio
from datetime import timedelta
import hashlib

import httpx
import pytest
from fastapi import FastAPI

from auth import create_session, hash_secret, token_digest, verify_secret
from database import read_session, session_scope
from mysql import models as m
from mysql.base import utcnow
from routes_auth import router
from tests_mysql.sql_helpers import isolated_database

OLD = 'OriginalPassword123'
NEW = 'UpdatedPassword456'
BODY = {'current_password': OLD, 'password': NEW, 'confirm_password': NEW}


async def seed(provider='password'):
    hashed = hash_secret(OLD)
    pin_hash = hash_secret('123456')
    async with session_scope() as s:
        s.add_all([
            m.User(user_id='owner', email='owner@example.com', name='Owner', provider=provider,
                   password_hash=hashed, pin_hash=pin_hash, points_balance=25),
            m.User(user_id='other', email='other@example.com', name='Other', password_hash=hashed),
        ])
        await s.flush()
        current, _ = await create_session('owner', s)
        previous, _ = await create_session('owner', s)
        other, _ = await create_session('other', s)
        s.add_all([m.PasswordReset(id=identity, user_id=user_id,
                                  token_hash=hashlib.sha256(token.encode()).hexdigest(),
                                  expires_at=utcnow()+timedelta(hours=1))
                   for identity, user_id, token in [('reset-owner', 'owner', 'a'*43), ('reset-other', 'other', 'b'*43)]])
    return current, previous, other, hashed, pin_hash


def client():
    app = FastAPI()
    app.include_router(router, prefix='/api')
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test')


def bearer(token):
    return {'Authorization': 'Bearer '+token}


@pytest.mark.parametrize('provider', ['password', 'google', 'facebook'])
@pytest.mark.parametrize('transport', ['bearer', 'cookie'])
def test_change_updates_only_owned_password_and_revokes_other_sessions_and_reset_links(provider, transport):
    async def run():
        async with isolated_database():
            current, previous, other, old_hash, pin_hash = await seed(provider)
            async with client() as c:
                headers = bearer(current) if transport == 'bearer' else {'Cookie': 'session_token='+current}
                response = await c.post('/api/auth/password/change', json=BODY, headers=headers)
                assert response.status_code == 200, response.text
                assert response.json()['ok'] and response.headers['cache-control'] == 'no-store'
                assert not any(secret in response.text for secret in (OLD, NEW, old_hash, current, previous))
                assert (await c.get('/api/auth/me', headers=bearer(current))).status_code == 200
                assert (await c.get('/api/auth/me', headers=bearer(previous))).status_code == 401
                assert (await c.get('/api/auth/me', headers=bearer(other))).status_code == 200
                async with read_session() as s:
                    owner = await s.get(m.User, 'owner')
                    assert owner.password_hash != old_hash and verify_secret(NEW, owner.password_hash)
                    assert owner.pin_hash == pin_hash and owner.points_balance == 25 and owner.provider == provider
                    assert (await s.get(m.User, 'other')).password_hash == old_hash
                    assert (await s.get(m.PasswordReset, 'reset-owner')).used_at is not None
                    assert (await s.get(m.PasswordReset, 'reset-other')).used_at is None
                assert (await c.post('/api/auth/reset-password', json={'token': 'a'*43, 'password': OLD, 'confirm_password': OLD})).status_code == 400
                # A retried stale password change must not overwrite the new one.
                assert (await c.post('/api/auth/password/change', json=BODY, headers=bearer(current))).status_code == 400
                assert (await c.post('/api/auth/login', json={'email': 'owner@example.com', 'password': OLD})).status_code == 401
                assert (await c.post('/api/auth/login', json={'email': 'owner@example.com', 'password': NEW})).status_code == 200
    asyncio.run(run())


@pytest.mark.parametrize('overrides,status', [
    ({'current_password': 'WrongPassword'}, 400),
    ({'current_password': ''}, 422),
    ({'current_password': '🐱'*20}, 422),
    ({'password': 'short', 'confirm_password': 'short'}, 422),
    ({'password': '🐱'*20, 'confirm_password': '🐱'*20}, 422),
    ({'confirm_password': 'AnotherPassword123'}, 422),
    ({'password': OLD, 'confirm_password': OLD}, 422),
    ({'user_id': 'other'}, 422),
])
def test_invalid_change_preserves_credentials_sessions_and_reset_tokens(overrides, status):
    async def run():
        async with isolated_database():
            current, previous, _, old_hash, _ = await seed()
            async with client() as c:
                response = await c.post('/api/auth/password/change', json={**BODY, **overrides}, headers=bearer(current))
                assert response.status_code == status, response.text
                assert (await c.get('/api/auth/me', headers=bearer(current))).status_code == 200
                assert (await c.get('/api/auth/me', headers=bearer(previous))).status_code == 200
            async with read_session() as s:
                assert (await s.get(m.User, 'owner')).password_hash == old_hash
                assert (await s.get(m.PasswordReset, 'reset-owner')).used_at is None
    asyncio.run(run())


def test_missing_revoked_expired_and_disabled_sessions_cannot_change_password():
    from sqlalchemy import select
    async def run():
        async with isolated_database():
            current, previous, _, old_hash, _ = await seed()
            async with session_scope() as s:
                old = await s.scalar(select(m.UserSession).where(m.UserSession.token_hash == token_digest(previous)))
                old.revoked_at = utcnow()
                expired, _ = await create_session('owner', s)
                await s.flush()
                (await s.scalar(select(m.UserSession).where(m.UserSession.token_hash == token_digest(expired)))).expires_at = utcnow()-timedelta(seconds=1)
            async with client() as c:
                for headers in ({}, bearer(previous), bearer(expired), bearer('invalid-token')):
                    assert (await c.post('/api/auth/password/change', json=BODY, headers=headers)).status_code == 401
                async with session_scope() as s:
                    (await s.get(m.User, 'owner')).is_active = False
                assert (await c.post('/api/auth/password/change', json=BODY, headers=bearer(current))).status_code == 403
            async with read_session() as s:
                assert (await s.get(m.User, 'owner')).password_hash == old_hash
    asyncio.run(run())
