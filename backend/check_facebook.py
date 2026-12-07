"""Inspect Facebook configuration without printing secrets or access tokens.

Run in backend: python -m check_facebook --check-auth
On Linux, add --pid PID to include the backend's startup environment.
"""
import argparse
import json
import os
from pathlib import Path
import re

from dotenv import dotenv_values
import requests

from mysql.config import DEFAULT_ENV_FILE

KEYS = ('FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET', 'FACEBOOK_GRAPH_VERSION')


def configuration(file_values, process_values):
    effective = {**{key: value for key, value in file_values.items() if value is not None}, **process_values}
    report = {}
    for key in KEYS:
        raw = effective.get(key) or ''
        row = {'source': 'process' if key in process_values else 'file' if key in file_values else 'default' if key == 'FACEBOOK_GRAPH_VERSION' else 'missing',
               'present': bool(raw.strip()), 'surrounding_whitespace': raw != raw.strip()}
        if key in process_values:
            row['matches_file'] = process_values[key] == file_values.get(key)
        report[key] = row
    app_id = (effective.get('FACEBOOK_APP_ID') or '').strip()
    secret = (effective.get('FACEBOOK_APP_SECRET') or '').strip()
    version = effective.get('FACEBOOK_GRAPH_VERSION', 'v27.0')
    version = (version or '').strip()
    report['FACEBOOK_APP_ID']['numeric_format'] = bool(re.fullmatch(r'[0-9]+', app_id))
    report['FACEBOOK_APP_SECRET']['expected_hex_format'] = bool(re.fullmatch(r'[0-9a-fA-F]{32}', secret))
    report['FACEBOOK_GRAPH_VERSION']['valid_format'] = bool(re.fullmatch(r'v[0-9]+\.0', version))
    # Same enabling rules as facebook_identity.facebook_config; an enabled flag
    # alone does not prove Meta accepts the credentials or API version.
    ready = bool(re.fullmatch(r'[0-9]+', app_id) and secret and re.fullmatch(r'v[0-9]+\.0', version))
    return {'configuration': report, 'configured': ready, 'graph_version': version if re.fullmatch(r'v[0-9]+\.0', version) else None}, (app_id, secret, version)


def error_result(response, reason):
    result = {'ok': False, 'reason': reason, 'http_status': response.status_code}
    try:
        error = response.json().get('error', {})
        for key in ('code', 'error_subcode'):
            if type(error.get(key)) is int:
                result['meta_' + key] = error[key]
    except (ValueError, AttributeError, TypeError):
        pass
    # Never include provider messages, exception text, URLs, headers or tokens.
    return result


def check_auth(app_id, secret, version, *, session=None):
    client = session or requests.Session()
    try:
        response = client.get('https://graph.facebook.com/oauth/access_token',
            params={'client_id': app_id, 'client_secret': secret, 'grant_type': 'client_credentials'},
            timeout=(5, 10), allow_redirects=False)
        if response.status_code != 200:
            return {'credentials': error_result(response, 'meta_credentials_rejected_or_unavailable')}
        token = response.json().get('access_token')
        if not isinstance(token, str) or not token:
            return {'credentials': {'ok': False, 'reason': 'invalid_meta_response'}}
        credentials = {'ok': True, 'reason': 'app_access_token_received'}
        response = client.get(f'https://graph.facebook.com/{version}/{app_id}',
            params={'fields': 'id'}, headers={'Authorization': 'Bearer ' + token},
            timeout=(5, 10), allow_redirects=False)
        if response.status_code != 200:
            return {'credentials': credentials, 'graph_api': error_result(response, 'graph_request_rejected')}
        matched = response.json().get('id') == app_id
        return {'credentials': credentials, 'graph_api': {'ok': matched,
            'reason': 'app_identity_verified' if matched else 'app_identity_mismatch'}}
    except requests.RequestException:
        return {'credentials': locals().get('credentials', {'ok': False, 'reason': 'not_verified'}),
                'graph_api': {'ok': False, 'reason': 'network_or_tls_error'}}
    except (ValueError, AttributeError, TypeError):
        return {'credentials': locals().get('credentials', {'ok': False, 'reason': 'not_verified'}),
                'graph_api': {'ok': False, 'reason': 'invalid_meta_response'}}
    finally:
        if session is None:
            client.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check-auth', action='store_true', help='Verify the App ID/Secret with Meta; never print the token')
    parser.add_argument('--pid', type=int, help='Linux backend PID for startup environment comparison')
    args = parser.parse_args()
    process_values = dict(os.environ)
    if args.pid is not None:
        if args.pid < 1:
            parser.error('PID must be positive')
        try:
            raw = Path('/proc', str(args.pid), 'environ').read_bytes()
            process_values = dict(entry.decode().split('=', 1) for entry in raw.split(b'\0') if b'=' in entry)
        except (OSError, UnicodeError):
            print(json.dumps({'ok': False, 'reason': 'cannot_read_process_environment'}))
            return 1
    values = dotenv_values(DEFAULT_ENV_FILE, interpolate=False)
    report, credentials = configuration(values, process_values)
    report['env_file_exists'] = DEFAULT_ENV_FILE.is_file()
    report['ok'] = report['configured']
    if args.pid:
        report['note'] = 'Reconstructed from startup environment and CURRENT file; this cannot prove a running process reloaded file changes.'
    if args.check_auth and report['configured']:
        report['authentication'] = check_auth(*credentials)
        report['ok'] = all(row['ok'] for row in report['authentication'].values())
    print(json.dumps(report, indent=2))
    return 0 if report['ok'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
