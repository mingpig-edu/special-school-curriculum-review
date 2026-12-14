"""Local service acceptance on a developer machine, using the Linux launcher."""

from contextlib import contextmanager
from http.client import HTTPConnection
from pathlib import Path
import signal
import socket
from subprocess import PIPE, Popen, TimeoutExpired, run
import sys
import time

HOST = '127.0.0.1'
PORT = 18742
ADDRESS = f'{HOST}:{PORT}'
ORIGIN = f'http://{ADDRESS}'


def request(path='/', method='GET', **headers):
    http = HTTPConnection(HOST, PORT, timeout=2)
    try:
        http.request(method, path, headers=headers)
        response = http.getresponse()
        return response.status, {k.lower(): v for k, v in response.getheaders()}, response.read()
    finally:
        http.close()


def stopped():
    try:
        request()
    except ConnectionRefusedError:
        return
    raise AssertionError('The local port is still open')


@contextmanager
def service(exe, *, abrupt=False):
    stopped()
    with Popen([exe, '-no-browser'], stdout=PIPE, stderr=PIPE, text=True) as server:
        try:
            for _ in range(50):
                try:
                    if request()[0] == 200:
                        break
                except ConnectionRefusedError:
                    if server.poll() is not None:
                        raise AssertionError(server.stderr.read())
                time.sleep(0.04)
            else:
                raise AssertionError('Local service failed to start')
            yield
        finally:
            if server.poll() is None:
                server.send_signal(signal.SIGKILL if abrupt else signal.SIGINT)
                try:
                    log, err = server.communicate(timeout=5)
                except TimeoutExpired:
                    server.kill()
                    server.communicate()
                    raise
                expected = -signal.SIGKILL if abrupt else 0
                assert server.returncode == expected, (log, err)
            stopped()


def main(exe):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as conflict:
        conflict.bind((HOST, PORT))
        conflict.listen()
        failed = run([exe, '-no-browser'], capture_output=True, text=True, timeout=5)
        assert failed.returncode != 0 and '佔用' in failed.stderr
    print('PORT CONFLICT PASS')
    with service(exe):
        status, headers, html = request()
        assert status == 200 and b'<meta' in html
        assert request(method='HEAD')[2] == b''
        assert headers['x-content-type-options'] == 'nosniff'
        assert 'frame-ancestors' in headers['content-security-policy']
        assert 'connect-src \'self\' blob: data:' in headers['content-security-policy']
        assert 'access-control-allow-origin' not in headers
        assert request(Host='localhost:18742')[0] == 403
        assert request(Host='unrelated.invalid:18742')[0] == 403
        assert request(method='POST')[0] == 405
        for path in ('/vendor/', '/vendor', '/%2E%2E/index.html', '/assets/%2E%2E/LICENSE', '/background.js', '/manifest.json'):
            assert request(path)[0] == 404, path
        assert request('/vendor/eng.traineddata', method='HEAD')[0] == 200
        assert request('/vendor/chi_tra.traineddata', method='HEAD')[0] == 200
        assert request('/vendor/worker.min.js', method='HEAD')[1]['content-type'].split(';')[0] in {'text/javascript', 'application/javascript'}
        print('METHOD / HOST / HEADERS / FILE SCOPE / OCR RESOURCES PASS')
        duplicate = run([exe, '-no-browser'], capture_output=True, text=True, timeout=5)
        assert duplicate.returncode != 0 and '原來的瀏覽器分頁' in duplicate.stderr
        assert request()[2] == html
        listeners = run(['ss', '-ltnH', 'sport', '=', f':{PORT}'], text=True, check=True, capture_output=True).stdout.splitlines()
        assert len(listeners) == 1 and listeners[0].split()[3] == ADDRESS, listeners
        print('DUPLICATE START AND LOOPBACK-ONLY LISTENER PASS')
    print('NORMAL STOP AND CLOSED PORT PASS')


if __name__ == '__main__':
    main(Path(sys.argv[1]).resolve())
