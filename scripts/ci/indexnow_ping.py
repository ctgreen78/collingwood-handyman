# IndexNow ping after a deploy: sends every sitemap page of the live site to api.indexnow.org (Bing and the other IndexNow engines).
# Same as `indexnow.py ping-host` on the PC. The key is the public key file in public/ (a 32 character hex name). Never fails the deploy.
# Usage (site folder): python scripts/ci/indexnow_ping.py <host>
import json, os, re, sys, urllib.request

UA = 'Mozilla/5.0 (compatible; SiteCheck/1.0)'
host = sys.argv[1]
keys = [f[:-4] for f in os.listdir('public') if re.fullmatch(r'[0-9a-f]{32}\.txt', f)]
if not keys:
    print('no key file in public/, nothing sent'); raise SystemExit(0)
key = keys[0]


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=30) as r:
        return r.status, r.read().decode('utf-8', 'replace')


try:
    st, body = get('https://%s/%s.txt' % (host, key))
    if st != 200 or body.strip() != key:
        print('live site does not serve the key file, nothing sent'); raise SystemExit(0)
    urls, todo, seen = [], ['https://%s/sitemap-index.xml' % host], set()
    while todo and len(seen) < 25:
        sm = todo.pop(0)
        if sm in seen:
            continue
        seen.add(sm)
        try:
            st, x = get(sm)
        except Exception:
            continue
        if '<sitemapindex' in x:
            todo += re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', x)
        else:
            urls += [u for u in re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', x) if u.startswith('https://%s/' % host)]
    data = json.dumps({'host': host, 'key': key, 'keyLocation': 'https://%s/%s.txt' % (host, key), 'urlList': sorted(set(urls))[:10000]}).encode()
    req = urllib.request.Request('https://api.indexnow.org/indexnow', data=data, headers={'Content-Type': 'application/json; charset=utf-8', 'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        print(host, len(set(urls)), 'pages sent, status', r.status)
except SystemExit:
    raise
except Exception as e:
    print('IndexNow ping failed (deploy is fine):', str(e)[:200])
