"""Send a signed binary request to this project's single HTTPS origin. No private key or redirects."""
from pathlib import Path
import json
import sys
import urllib.error
import urllib.request
from urllib.parse import urlsplit


class DirectOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


target = json.loads(Path(__file__).with_name('target.json').read_text(encoding='utf-8'))
url = sys.argv[1]
parts = urlsplit(url)
if parts.scheme != 'https' or 'https://' + parts.netloc != target['origin']:
    sys.exit('目标地址不一致')
payload = sys.stdin.buffer.read()
headers = {'Content-Type': 'application/octet-stream'} if payload else {}
if parts.path.endswith('/app.js'):
    headers['Range'] = 'bytes=0-63'
request = urllib.request.Request(url, data=payload or None, headers=headers)
try:
    response = urllib.request.build_opener(DirectOnly()).open(request, timeout=110)
except urllib.error.HTTPError as err:
    response = err
except (OSError, TimeoutError) as err:
    sys.exit('连接错误 ' + str(err)[:130])
with response:
    meta = [response.status, response.headers.get_content_type()]
    out = sys.stdout.buffer
    out.write(json.dumps(meta).encode('ascii') + b'\n')
    out.write(response.read(4 * 1024 * 1024))
