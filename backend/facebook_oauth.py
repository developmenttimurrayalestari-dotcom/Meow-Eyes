"""Facebook authorization-code login for browsers that cannot open SDK popups."""
import base64
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import time
from urllib.parse import urlencode, urlsplit

from fastapi import HTTPException
import requests

from facebook_identity import facebook_config, verify_facebook_token

COOKIE = '__Host-meow-facebook-state'
TTL = 600


class CallbackAccessFilter(logging.Filter):
    """Do not put OAuth authorization codes in Uvicorn access logs."""
    def filter(self, record):
        if isinstance(record.args, tuple) and len(record.args) == 5:
            path = record.args[2]
            if isinstance(path, str) and path.partition('?')[0] == '/api/auth/facebook/callback':
                parts = list(record.args)
                parts[2] = '/api/auth/facebook/callback'
                record.args = tuple(parts)
        return True


def settings(frontend_origin=None):
    config = facebook_config()
    if not config['enabled']:
        raise HTTPException(503, 'Login Facebook belum dikonfigurasi')
    frontend = os.environ.get('PUBLIC_FRONTEND_URL', '').strip().rstrip('/')
    parsed = urlsplit(frontend)
    if (parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password
            or parsed.path or parsed.query or parsed.fragment):
        raise HTTPException(503, 'Login Facebook tanpa popup memerlukan PUBLIC_FRONTEND_URL berupa origin HTTPS')
    callback = os.environ.get('FACEBOOK_REDIRECT_URI', '').strip() or frontend + '/api/auth/facebook/callback'
    target = urlsplit(callback)
    if (target.scheme != 'https' or not target.hostname or target.username or target.password
            or target.path != '/api/auth/facebook/callback' or target.query or target.fragment):
        raise HTTPException(503, 'FACEBOOK_REDIRECT_URI harus berupa URL HTTPS callback Facebook backend')
    if frontend_origin is not None and frontend_origin != frontend:
        allowed={value.strip().rstrip('/') for value in os.environ.get('CORS_ORIGINS','').split(',') if value.strip()}
        origin=urlsplit(frontend_origin)
        if (frontend_origin not in allowed or origin.scheme!=parsed.scheme or origin.port!=parsed.port
                or (origin.hostname or '').removeprefix('www.')!=parsed.hostname.removeprefix('www.')
                or origin.username or origin.password or origin.path or origin.query or origin.fragment):
            raise HTTPException(400, 'Domain login Facebook tidak diizinkan')
        frontend=frontend_origin
    # A configured callback on either alias still belongs to this storefront.
    # Keep its host consistent with the state cookie in either direction.
    if (target.scheme==parsed.scheme and target.port==parsed.port
            and target.hostname.removeprefix('www.')==parsed.hostname.removeprefix('www.')):
        callback=frontend+target.path
    return config, frontend, callback


def signature(encoded):
    key = os.environ.get('FACEBOOK_APP_SECRET', '').strip().encode()
    return hmac.new(key, b'meow-facebook-redirect-v1\0' + encoded.encode(), hashlib.sha256).hexdigest()


def begin(referral_code=None, frontend_origin=None):
    config, frontend, callback = settings(frontend_origin)
    state = secrets.token_urlsafe(32)
    payload = {'nonce': state, 'issued': int(time.time()), 'redirect_uri': callback, 'referral_code': referral_code,
               'frontend_origin':frontend}
    encoded = base64.urlsafe_b64encode(json.dumps(payload, separators=(',', ':')).encode()).decode().rstrip('=')
    cookie = encoded + '.' + signature(encoded)
    url = f"https://www.facebook.com/{config['version']}/dialog/oauth?" + urlencode({
        'client_id': config['app_id'], 'redirect_uri': callback, 'state': state,
        'response_type': 'code', 'scope': 'public_profile,email', 'auth_type': 'rerequest'})
    return url, cookie


def validate_state(cookie, state):
    try:
        if not cookie or len(cookie) > 2048 or not re.fullmatch(r'[A-Za-z0-9_-]{43}', state or ''):
            raise ValueError
        encoded, signed = cookie.split('.')
        if not hmac.compare_digest(signature(encoded), signed):
            raise ValueError
        payload = json.loads(base64.urlsafe_b64decode(encoded + '=' * (-len(encoded) % 4)))
        _, frontend, callback=settings(payload.get('frontend_origin'))
        issued = payload.get('issued')
        if (type(issued) is not int or not 0 <= time.time() - issued < TTL
                or payload.get('redirect_uri') != callback
                or not isinstance(payload.get('nonce'), str)
                or not hmac.compare_digest(payload['nonce'], state)):
            raise ValueError
        payload['frontend_origin']=frontend
        return payload
    except (ValueError, TypeError, AttributeError, UnicodeError):
        raise HTTPException(400, 'Sesi login Facebook tidak berlaku. Mulai login kembali.') from None


def exchange_code(code, callback):
    config = facebook_config()
    if not config['enabled']:
        raise HTTPException(503, 'Login Facebook belum dikonfigurasi')
    try:
        with requests.Session() as session:
            response = session.get(f"https://graph.facebook.com/{config['version']}/oauth/access_token",
                params={'client_id': config['app_id'], 'client_secret': os.environ['FACEBOOK_APP_SECRET'].strip(),
                        'redirect_uri': callback, 'code': code}, timeout=(5, 10), allow_redirects=False)
            if response.status_code != 200:
                raise HTTPException(503 if response.status_code >= 500 else 401, 'Facebook belum dapat memverifikasi login. Silakan coba lagi.')
            token = response.json().get('access_token')
            if not isinstance(token, str) or not token or len(token) > 8192:
                raise ValueError
    except requests.RequestException:
        raise HTTPException(503, 'Facebook sementara tidak dapat dihubungi') from None
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(401, 'Respons Facebook tidak valid') from None
    # Reuse all SDK-path checks: app, token lifetime, user identity, appsecret_proof.
    return verify_facebook_token(token)
