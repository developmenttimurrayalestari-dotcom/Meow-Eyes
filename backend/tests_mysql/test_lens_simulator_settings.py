from integrations import lens_simulator


def test_simulator_settings_read_literal_env_file_and_allow_process_overrides(tmp_path,monkeypatch):
    path=tmp_path/'simulator.env'
    path.write_text('LENS_SIMULATOR_MYSQL_HOST=127.0.0.1\nLENS_SIMULATOR_MYSQL_DATABASE=simulator_test\nLENS_SIMULATOR_MYSQL_USER=readonly\nLENS_SIMULATOR_MYSQL_PASSWORD="literal-${PASSWORD}-secret"\n',encoding='utf-8')
    monkeypatch.setattr(lens_simulator,'DEFAULT_ENV_FILE',path)
    for key in list(lens_simulator.os.environ):
        if key.startswith('LENS_SIMULATOR_MYSQL_'):monkeypatch.delenv(key)
    monkeypatch.setenv('LENS_SIMULATOR_MYSQL_PORT','3307')
    monkeypatch.setenv('APP_ENV','test')
    config=lens_simulator.settings()
    assert config.password=='literal-${PASSWORD}-secret' and config.database=='simulator_test'
    assert config.port==3307 and config.username=='readonly'


def test_simulator_honors_file_environment_and_relative_tls_paths(tmp_path,monkeypatch):
    path=tmp_path/'simulator.env'
    path.write_text('APP_ENV=production\nLENS_SIMULATOR_MYSQL_HOST=127.0.0.1\nLENS_SIMULATOR_MYSQL_DATABASE=simulator_test\nLENS_SIMULATOR_MYSQL_USER=readonly\nLENS_SIMULATOR_MYSQL_PASSWORD=example-password\nLENS_SIMULATOR_MYSQL_SSL_MODE=verify_identity\nLENS_SIMULATOR_MYSQL_SSL_CA=ca.pem\n',encoding='utf-8')
    (tmp_path/'ca.pem').write_text('placeholder: settings validation only',encoding='utf-8')
    monkeypatch.setattr(lens_simulator,'DEFAULT_ENV_FILE',path)
    for key in list(lens_simulator.os.environ):
        if key.startswith('LENS_SIMULATOR_MYSQL_') or key=='APP_ENV':monkeypatch.delenv(key)
    config=lens_simulator.settings()
    assert config.app_env=='production' and config.ssl_mode=='verify_identity'
    assert config.ssl_ca==tmp_path/'ca.pem'
