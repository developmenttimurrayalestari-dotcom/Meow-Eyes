"""The credential probe must never expose provider bodies or credential values."""
import json
from types import SimpleNamespace

import pytest
import requests

from check_facebook import check_auth, configuration


def response(status, body):
    return SimpleNamespace(status_code=status, json=lambda: body)


class Session:
    def __init__(self, *responses):
        self.responses = iter(responses)
        self.calls = []

    def get(self, url, **kwargs):
        self.calls.append((url, kwargs))
        assert kwargs['allow_redirects'] is False
        assert kwargs['timeout'] == (5, 10)
        result = next(self.responses)
        if isinstance(result, Exception):
            raise result
        return result


def test_process_environment_overrides_file_without_printing_credentials():
    values = {'FACEBOOK_APP_ID': '123', 'FACEBOOK_APP_SECRET': 'a'*32, 'FACEBOOK_GRAPH_VERSION': 'v27.0'}
    report, effective = configuration(values, {'FACEBOOK_APP_SECRET': 'b'*32})
    assert effective[1] == 'b'*32
    assert report['configured'] is True
    assert report['configuration']['FACEBOOK_APP_SECRET']['matches_file'] is False
    assert 'a'*32 not in json.dumps(report) and 'b'*32 not in json.dumps(report)


def test_empty_values_and_version_default_match_runtime_loading():
    report, _ = configuration({'FACEBOOK_APP_ID': '123', 'FACEBOOK_APP_SECRET': 'a'*32,
                               'FACEBOOK_GRAPH_VERSION': None}, {})
    assert report['configured'] is True and report['graph_version'] == 'v27.0'
    report, _ = configuration({}, {})
    assert report['configured'] is False
    report, _ = configuration({'FACEBOOK_APP_ID': 'not-an-id', 'FACEBOOK_APP_SECRET': 'secret',
                               'FACEBOOK_GRAPH_VERSION': 'invalid'}, {})
    assert report['configured'] is False


def test_valid_credentials_and_version_are_checked_separately():
    session = Session(response(200, {'access_token': 'SECRET_TOKEN'}), response(200, {'id': '123'}))
    result = check_auth('123', 'PRIVATE_SECRET', 'v27.0', session=session)
    assert result['credentials']['ok'] and result['graph_api']['ok']
    assert session.calls[0][0] == 'https://graph.facebook.com/oauth/access_token'
    assert session.calls[1][0] == 'https://graph.facebook.com/v27.0/123'
    assert session.calls[1][1]['headers']['Authorization'] == 'Bearer SECRET_TOKEN'
    assert 'PRIVATE_SECRET' not in json.dumps(result) and 'SECRET_TOKEN' not in json.dumps(result)


def test_wrong_credentials_stop_before_graph_probe_and_redact_meta_message():
    session = Session(response(400, {'error': {'code': 101, 'message': 'PRIVATE_SECRET SECRET_TOKEN'}}))
    result = check_auth('123', 'PRIVATE_SECRET', 'v27.0', session=session)
    assert result['credentials']['ok'] is False and result['credentials']['meta_code'] == 101
    assert len(session.calls) == 1
    assert 'PRIVATE_SECRET' not in json.dumps(result) and 'SECRET_TOKEN' not in json.dumps(result)


def test_valid_credentials_do_not_hide_a_failed_graph_request():
    session = Session(response(200, {'access_token': 'SECRET_TOKEN'}), response(400, {'error': {'code': 12}}))
    result = check_auth('123', 'secret', 'v27.0', session=session)
    assert result['credentials']['ok'] is True
    assert result['graph_api']['ok'] is False and result['graph_api']['meta_code'] == 12


@pytest.mark.parametrize('failure', [requests.Timeout('PRIVATE_SECRET'), requests.ConnectionError('SECRET_TOKEN'),
                                    response(200, []), response(200, {})])
def test_transport_and_malformed_responses_do_not_expose_values(failure):
    result = check_auth('123', 'PRIVATE_SECRET', 'v27.0', session=Session(failure))
    assert not all(row['ok'] for row in result.values())
    assert 'PRIVATE_SECRET' not in json.dumps(result) and 'SECRET_TOKEN' not in json.dumps(result)
