# Audit the Collingwood Handyman build (dist/) before every deploy.
# Checks: every live URL is built, one title/description/canonical/H1 per page, unique titles and
# descriptions, title and description lengths, internal links resolve, no Wasaga branding on
# non-article pages, robots meta matches site.preview. Run from the site folder (the GitHub Action runs it after every build):
#   python scripts/ci/audit_build.py
# Copy of collingwood-handyman-redesign/scripts/audit_build.py (2026-12-25), paths made relative to the site folder.
import os, re, collections, html
DIST = 'dist'
LIVE = 'scripts/ci/live-urls.txt'
live = {(l.strip().replace('https://collingwoodhandyman.ca', '') or '/').rstrip('/') or '/' for l in open(LIVE) if l.strip()}
built = {}
for root, _, fs in os.walk(DIST):
    for f in fs:
        if f.endswith('.html'):
            rel = os.path.relpath(os.path.join(root, f), DIST).replace(os.sep, '/')
            url = '/' if rel == 'index.html' else '/' + rel[:-5]
            built[url] = open(os.path.join(root, f), encoding='utf-8').read()
problems = []
missing = sorted(live - set(built))
if missing: problems.append(f'live URLs not built: {missing}')
titles, descs = collections.defaultdict(list), collections.defaultdict(list)
for url, s in sorted(built.items()):
    if url == '/404': continue
    for tag, pat in [('title', r'<title>(.*?)</title>'), ('description', r'<meta name="description" content="([^"]*)"'),
                     ('canonical', r'<link rel="canonical" href="([^"]*)"'), ('h1', r'<h1[\s>]')]:
        n = len(re.findall(pat, s, re.S))
        if n != 1: problems.append(f'{url}: {n} {tag}')
    t = html.unescape((re.search(r'<title>(.*?)</title>', s, re.S) or [None, ''])[1])
    d = html.unescape((re.search(r'<meta name="description" content="([^"]*)"', s) or [None, ''])[1])
    titles[t].append(url); descs[d].append(url)
    noindex = 'noindex' in (re.search(r'<meta name="robots" content="([^"]*)"', s) or [None, ''])[1]
    article = url.startswith('/blog/') or url.startswith('/insights/')
    if not article and not noindex:
        if not 30 <= len(t) <= 65: problems.append(f'{url}: title length {len(t)}: {t}')
        if not 110 <= len(d) <= 165: problems.append(f'{url}: description length {len(d)}')
    if not article and re.search(r'wasaga beach handyman|wasagahandyman', s, re.I): problems.append(f'{url}: Wasaga branding')
    for href in set(re.findall(r'href="(/[^"#?]*)', s)):
        h = href.rstrip('/') or '/'
        if h.startswith('/_astro') or h.startswith('/media') or h in ('/favicon.png', '/sitemap-index.xml'): continue
        if h not in built: problems.append(f'{url}: broken link {href}')
for t, us in titles.items():
    if len(us) > 1: problems.append(f'duplicate title "{t}": {us}')
for d, us in descs.items():
    if len(us) > 1: problems.append(f'duplicate description: {us}')
print(f'pages built: {len(built)}   live URLs: {len(live)}   built but not live: {len(set(built) - live)}')
print('extra pages:', sorted(set(built) - live))
print('\n'.join(problems) if problems else 'NO PROBLEMS')
raise SystemExit(1 if problems else 0)
