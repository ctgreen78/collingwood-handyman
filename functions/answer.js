// Cloudflare Pages Function: /answer  (added 2026-12-17, Chris: "Handyman Yes/No email")
// The review email asks "Did you end up working with us?" with two buttons:
//   /answer?t=<token>&a=yes  -> records Yes (page script, so link scanners record nothing) and opens the Google review page
//   /answer?t=<token>&a=no   -> asks to confirm; the confirm button (POST) records No, then we stop emailing about it
// Clicks go to n8n workflow "HANDYMAN - Review answers [n8n]" (table handyman_answers). The review list task reads them.
// No customer data is stored here. Same file in wasaga-handyman with that site's values.

const SITE = 'collingwood';
const BRAND = 'Collingwood Handyman';
const REVIEW_URL = 'https://g.page/r/Ceqk57kwj8neECE/review';
const NAVY = '#1e3049';
const RECORD_URL = 'https://n8n.certtechweb.com/webhook/handyman/answer';

const TOKEN_RE = /^[A-Za-z0-9_-]{16,48}$/;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function page(title, body, extraHead = '') {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc(title)} | ${esc(BRAND)}</title>${extraHead}
<style>body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#1d2b33;background:#f4f6f7;line-height:1.5}
.box{max-width:520px;margin:48px auto;padding:32px 28px;background:#fff;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,.08)}
h1{font-size:22px;margin:0 0 12px;color:${NAVY}}.brand{font-size:14px;color:#5b6b73;margin:0 0 20px}
.btn{display:inline-block;padding:12px 20px;border:0;border-radius:4px;background:${NAVY};color:#fff;font-size:16px;text-decoration:none;cursor:pointer}
.btn.alt{background:#fff;color:${NAVY};border:1px solid ${NAVY}}a{color:${NAVY}}</style></head>
<body><main class="box"><p class="brand">${esc(BRAND)}</p>${body}</main></body></html>`;
  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
  });
}

async function record(token, answer, request) {
  if (!TOKEN_RE.test(token)) return false;
  try {
    const r = await fetch(RECORD_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ t: token, a: answer, site: SITE, ua: (request.headers.get('User-Agent') || '').slice(0, 120) }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

function yesPage(token) {
  // The answer is sent by the page script, so an email scanner that only fetches the link does not count as a Yes.
  const t = JSON.stringify(token);
  const script = `<script>(function(){var d=new FormData();d.append('t',${t});d.append('a','yes');d.append('js','1');
try{fetch('/answer',{method:'POST',body:d,keepalive:true}).finally(function(){location.replace(${JSON.stringify(REVIEW_URL)})});}
catch(e){location.replace(${JSON.stringify(REVIEW_URL)});}
setTimeout(function(){location.replace(${JSON.stringify(REVIEW_URL)})},2500);})();</script>`;
  return page('Thank you', `<h1>Thank you for working with us</h1>
<p>We are opening our Google page so you can share how the job went. It only takes a minute.</p>
<p><a class="btn" href="${esc(REVIEW_URL)}">Leave a review on Google</a></p>${script}`);
}

function noPage(token) {
  return page('Did not go ahead', `<h1>Thanks for letting us know</h1>
<p>Please confirm that you did not end up working with us, and we will not email you about this request again.</p>
<form method="post" action="/answer"><input type="hidden" name="t" value="${esc(token)}"><input type="hidden" name="a" value="no">
<p><button class="btn" type="submit">Confirm: we did not work together</button></p></form>
<p>Did we get it wrong? <a href="/answer?t=${encodeURIComponent(token)}&a=yes">We did work together</a>.</p>`);
}

export async function onRequestGet({ request }) {
  const u = new URL(request.url);
  const token = u.searchParams.get('t') || '';
  const a = (u.searchParams.get('a') || '').toLowerCase();
  if (a === 'yes') return yesPage(token);
  if (a === 'no') return noPage(token);
  return Response.redirect(new URL('/', request.url).toString(), 302);
}

export async function onRequestPost({ request }) {
  let fd;
  try {
    fd = await request.formData();
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  const token = String(fd.get('t') || '');
  const a = String(fd.get('a') || '').toLowerCase();
  if (a !== 'yes' && a !== 'no') return new Response('Bad request', { status: 400 });
  await record(token, a, request);
  if (fd.get('js') === '1') return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  if (a === 'yes') return Response.redirect(REVIEW_URL, 303);
  return page('Thank you', `<h1>Thank you</h1>
<p>We will not email you about this request again. If you need help with another job, we are here.</p>
<p><a class="btn alt" href="/">Back to ${esc(BRAND)}</a></p>`);
}
