import asyncio
import logging
from types import SimpleNamespace
from unittest.mock import AsyncMock
from urllib.parse import parse_qs, urlsplit

from fastapi import FastAPI, HTTPException
import httpx
import pytest
import requests
from sqlalchemy import func, select

import facebook_oauth as oauth
from mysql import models as m
from database import session_scope, read_session
from routes_auth import router
from mysql import customer_growth as growth
from tests_mysql.sql_helpers import isolated_database

ORIGIN = 'https://shop.example.test'


def test_access_log_does_not_print_authorization_code_or_state():
    record = logging.LogRecord('uvicorn.access', logging.INFO, '', 0, '%s - "%s %s HTTP/%s" %d',
        ('client', 'GET', '/api/auth/facebook/callback?code=PRIVATE_CODE&state=PRIVATE_STATE', '1.1', 303), None)
    assert oauth.CallbackAccessFilter().filter(record)
    assert 'PRIVATE' not in record.getMessage()
    assert '/api/auth/facebook/callback' in record.getMessage()


@pytest.fixture(autouse=True)
def config(monkeypatch):
    for key, value in {'FACEBOOK_APP_ID':'12345', 'FACEBOOK_APP_SECRET':'a'*32,
            'FACEBOOK_GRAPH_VERSION':'v27.0', 'PUBLIC_FRONTEND_URL':ORIGIN,
            'CORS_ORIGINS':ORIGIN, 'APP_ENV':'test'}.items():
        monkeypatch.setenv(key, value)
    monkeypatch.delenv('FACEBOOK_REDIRECT_URI', raising=False)


def test_state_is_random_signed_bound_to_callback_and_expires(monkeypatch):
    url, cookie = oauth.begin('REFERRAL')
    query = parse_qs(urlsplit(url).query)
    state = query['state'][0]
    assert query['response_type'] == ['code']
    assert query['scope'] == ['public_profile,email']
    assert oauth.validate_state(cookie, state)['referral_code'] == 'REFERRAL'
    assert oauth.begin()[1] != cookie
    for bad_cookie, bad_state in [(None,state),(cookie,state+'x'),(cookie+'x',state),('bad.cookie',state)]:
        with pytest.raises(HTTPException): oauth.validate_state(bad_cookie,bad_state)
    monkeypatch.setattr(oauth.time, 'time', lambda: 1)
    with pytest.raises(HTTPException): oauth.validate_state(cookie,state)
    monkeypatch.setenv('FACEBOOK_REDIRECT_URI','https://api.example.test/api/auth/facebook/callback')
    with pytest.raises(HTTPException): oauth.validate_state(cookie,state)


def test_expired_state_rejected(monkeypatch):
    now = oauth.time.time()
    monkeypatch.setattr(oauth.time,'time',lambda:now)
    url,cookie=oauth.begin()
    state=parse_qs(urlsplit(url).query)['state'][0]
    monkeypatch.setattr(oauth.time,'time',lambda:now+oauth.TTL+1)
    with pytest.raises(HTTPException):oauth.validate_state(cookie,state)


def test_www_callback_uses_the_same_host_as_the_oauth_cookie(monkeypatch):
    www='https://www.shop.example.test'
    monkeypatch.setenv('CORS_ORIGINS',ORIGIN+','+www)
    monkeypatch.setenv('FACEBOOK_REDIRECT_URI',ORIGIN+'/api/auth/facebook/callback')
    url,cookie=oauth.begin(frontend_origin=www)
    query=parse_qs(urlsplit(url).query)
    assert query['redirect_uri']==[www+'/api/auth/facebook/callback']
    payload=oauth.validate_state(cookie,query['state'][0])
    assert payload['frontend_origin']==www
    with pytest.raises(HTTPException):oauth.begin(frontend_origin='https://evil.test')
    monkeypatch.setenv('FACEBOOK_REDIRECT_URI','https://api.example.test/api/auth/facebook/callback')
    url,_=oauth.begin(frontend_origin=www)
    assert parse_qs(urlsplit(url).query)['redirect_uri']==['https://api.example.test/api/auth/facebook/callback']


def test_www_login_returns_to_www_after_success(monkeypatch):
    www='https://www.shop.example.test'
    monkeypatch.setenv('CORS_ORIGINS',ORIGIN+','+www)
    monkeypatch.setenv('FACEBOOK_REDIRECT_URI',ORIGIN+'/api/auth/facebook/callback')
    monkeypatch.setattr(oauth,'exchange_code',lambda *args:{'subject':'999','email':'www@example.com','name':'WWW','picture':None})
    monkeypatch.setattr(growth,'request_verification',AsyncMock())
    monkeypatch.setattr(growth,'deliver_rewards',AsyncMock())
    async def run():
        async with isolated_database():
            app=FastAPI();app.include_router(router,prefix='/api')
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url=www) as client:
                start=await client.post('/api/auth/facebook/redirect/start',json={},headers={'Origin':www})
                assert start.status_code==200
                state=parse_qs(urlsplit(start.json()['authorization_url']).query)['state'][0]
                callback=await client.get('/api/auth/facebook/callback',params={'code':'CODE','state':state})
                assert callback.headers['location']==www+'/auth/facebook/callback?result=success'
                assert (await client.get('/api/auth/me')).status_code==200
    asyncio.run(run())


def test_www_can_also_be_the_configured_canonical_frontend(monkeypatch):
    www='https://www.shop.example.test'
    monkeypatch.setenv('PUBLIC_FRONTEND_URL',www)
    monkeypatch.setenv('CORS_ORIGINS',ORIGIN+','+www)
    monkeypatch.setenv('FACEBOOK_REDIRECT_URI',ORIGIN+'/api/auth/facebook/callback')
    url,_=oauth.begin(frontend_origin=www)
    assert parse_qs(urlsplit(url).query)['redirect_uri']==[www+'/api/auth/facebook/callback']
    url,_=oauth.begin(frontend_origin=ORIGIN)
    assert parse_qs(urlsplit(url).query)['redirect_uri']==[ORIGIN+'/api/auth/facebook/callback']


@pytest.mark.parametrize('frontend', ['http://shop.example.test','https://shop.example.test/path',
                                    'https://user:password@shop.example.test','https://shop.example.test?next=evil'])
def test_redirect_only_uses_configured_https_origins(monkeypatch, frontend):
    monkeypatch.setenv('PUBLIC_FRONTEND_URL',frontend)
    with pytest.raises(HTTPException):oauth.begin()


def test_code_exchange_uses_server_secret_and_verifies_token(monkeypatch):
    calls=[]
    class Session:
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def get(self,url,**kwargs):
            calls.append((url,kwargs))
            return SimpleNamespace(status_code=200,json=lambda:{'access_token':'PRIVATE_TOKEN'})
    monkeypatch.setattr(oauth.requests,'Session',Session)
    verify=[]
    monkeypatch.setattr(oauth,'verify_facebook_token',lambda token:verify.append(token) or {'subject':'999'})
    assert oauth.exchange_code('PRIVATE_CODE',ORIGIN+'/api/auth/facebook/callback')=={'subject':'999'}
    assert verify==['PRIVATE_TOKEN']
    assert calls[0][1]['params']['client_secret']=='a'*32
    assert calls[0][1]['params']['code']=='PRIVATE_CODE'
    assert calls[0][1]['timeout']==(5,10) and calls[0][1]['allow_redirects'] is False


def test_failed_exchange_does_not_echo_provider_body_or_exception(monkeypatch):
    class Session:
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def get(self,*args,**kwargs):raise requests.Timeout('PRIVATE_TOKEN PRIVATE_CODE')
    monkeypatch.setattr(oauth.requests,'Session',Session)
    with pytest.raises(HTTPException) as error:oauth.exchange_code('PRIVATE_CODE','callback')
    assert error.value.status_code==503 and 'PRIVATE' not in error.value.detail


def client_for_app():
    app=FastAPI();app.include_router(router,prefix='/api')
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url=ORIGIN)


async def begin(client):
    response=await client.post('/api/auth/facebook/redirect/start',json={'referral_code':None},headers={'Origin':ORIGIN})
    assert response.status_code==200,response.text
    assert 'no-store' in response.headers['cache-control']
    assert all(value in response.headers['set-cookie'] for value in ['HttpOnly','Secure','SameSite=lax','Path=/'])
    return parse_qs(urlsplit(response.json()['authorization_url']).query)['state'][0]


def test_start_requires_trusted_origin_and_ignores_no_user_redirects():
    async def run():
        async with client_for_app() as client:
            result=await client.post('/api/auth/facebook/redirect/start',json={},headers={'Origin':'https://evil.test'})
            assert result.status_code==403 and 'set-cookie' not in result.headers
            result=await client.post('/api/auth/facebook/redirect/start',json={'redirect_uri':'https://evil.test'},headers={'Origin':ORIGIN})
            assert result.status_code==422
    asyncio.run(run())


@pytest.mark.parametrize('outcome', ['success','cancelled','state_missing','state_wrong','existing_account','email_required','inactive','unavailable'])
def test_callback_creates_cookie_session_only_after_valid_state_and_identity(monkeypatch,outcome):
    identity={'subject':'999','email':'customer@example.com','name':'Customer','picture':None}
    if outcome=='email_required':identity['email']=None
    # The route runs this synchronous verifier in its thread pool.
    verified=[]
    def exchange_code(*args):
        verified.append(args)
        if outcome=='unavailable':raise HTTPException(503,'not exposed')
        return identity
    monkeypatch.setattr(oauth,'exchange_code',exchange_code)
    monkeypatch.setattr(growth,'request_verification',AsyncMock())
    monkeypatch.setattr(growth,'deliver_rewards',AsyncMock())
    async def run():
        async with isolated_database():
            if outcome in ('existing_account','inactive'):
                async with session_scope() as s:
                    s.add(m.User(user_id='existing',email='customer@example.com',name='Existing',
                        facebook_subject='999' if outcome=='inactive' else None,is_active=outcome!='inactive'))
            async with client_for_app() as client:
                state=await begin(client)
                if outcome=='state_missing':client.cookies.clear()
                if outcome=='state_wrong':state='x'*43
                params={'state':state,'code':'PRIVATE_CODE'}
                if outcome=='cancelled':params['error']='access_denied'
                response=await client.get('/api/auth/facebook/callback',params=params)
                expected='expired' if outcome.startswith('state_') else outcome
                assert response.status_code==303
                assert response.headers['location']==ORIGIN+'/auth/facebook/callback?result='+expected
                assert 'PRIVATE' not in response.headers['location']
                assert response.headers['referrer-policy']=='no-referrer'
                async with read_session() as s:
                    sessions=await s.scalar(select(func.count()).select_from(m.UserSession))
                    assert sessions==(1 if outcome=='success' else 0)
                if outcome=='success':
                    me=await client.get('/api/auth/me')
                    assert me.status_code==200 and me.json()['user']['provider']=='facebook'
                    assert me.json()['user']['has_password'] is False and me.json()['user']['has_pin'] is False
                    assert oauth.COOKIE not in client.cookies
                    repeat=await client.get('/api/auth/facebook/callback',params=params)
                    assert repeat.headers['location'].endswith('result=expired')
                if outcome in ('cancelled','state_missing','state_wrong'):assert not verified
    asyncio.run(run())
