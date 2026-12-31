// Cloudflare Pages Function: POST /api/lead
// Receives the quote form, checks it, and emails the lead through the Emailit API.
//
// Settings (Cloudflare Pages > collingwood-handyman > Settings > Variables and secrets):
//   LEADS_ENABLED     "true" to send. Anything else = switched off (form is accepted, nothing is sent).
//   EMAILIT_API_KEY   Emailit sending key (store as a SECRET, never in code or GitHub).
//   LEAD_TO           Who receives leads, e.g. "info@collingwoodhandyman.ca" (comma-separate for several).
//   LEAD_FROM         Sender on a domain verified in Emailit, e.g. "Collingwood Handyman <leads@collingwoodhandyman.ca>".
//   LEAD_BCC          Optional copy to a second address.
//   TURNSTILE_SECRET  Optional. When set, a valid Cloudflare Turnstile token is required. Publish the site key
//                     (src/data/site.js, turnstileSiteKey) first, or the form stops working.
//
// Spam checks (2026-12-31, from harrison-dentures): bot trap field, same-site posts only, page script and time check,
// real North American phone number, limit per visitor, Turnstile. Sales pitches are never dropped: they arrive marked
// [Possible spam], in case one is a real customer. A POST without an Origin answers bot_check on or off.
//
// Privacy: lead details are only placed in the email. Nothing is logged or stored here.

const EMAILIT_URL = 'https://api.emailit.com/v2/emails';
const MAX = { name: 100, phone: 40, town: 100, email: 200, service: 100, details: 4000, source_page: 300 };

const RATE = { max: 5, windowMs: 60 * 60 * 1000 }; // emails per visitor IP, per server instance
const MIN_MS = 3000; // nobody fills in the form faster than this

const hits = new Map();
function limited(ip) {
  if (!ip) return false;
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < RATE.windowMs);
  if (list.length >= RATE.max) return true;
  list.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(ip, list);
  return false;
}

const LINK = /https?:|www\.|\[url|<\/?a\b|\b[a-z0-9-]+\.(com|net|org|info|biz|io|co|ru|cn|xyz|top|shop|store|online|site|website|link|click|club|live|pro|agency|icu|vip|ly|me)\b/i;
const hasLink = (s) => LINK.test(s.replace(/[^\s@]+@[^\s@]+/g, ' '));

// 10 digits, or 11 starting with 1. Area code and exchange never start with 0 or 1. An extension is allowed.
function phoneOk(phone) {
  const digits = phone.replace(/\s*(x|ext\.?|extension)\s*\d+\s*$/i, '').replace(/\D/g, '');
  return /^1?[2-9]\d{2}[2-9]\d{6}$/.test(digits);
}

// Two or more signs of a sales pitch, or a name of random letters. A web link counts as one sign only,
// because customers paste product links.
const PITCH = [/\bseo\b|search engine/i, /back ?links?|guest post/i, /(rank|first page|page one|top) (on|of|in) google|google rank/i,
  /web ?(site)? ?(re)?design|redesign/i, /digital marketing|marketing (agency|services|company)|lead generation/i,
  /more (traffic|leads|customers|clients)|website traffic/i, /crypto|bitcoin|casino|forex/i, /business loan|working capital|merchant cash/i,
  /virtual assistant|outsourc|offshore/i, /free (audit|proposal)/i, /your (website|site|business|company)\b/i, /unsubscribe|opt[- ]?out/i];
function looksLikeSpam(lead) {
  const signs = PITCH.filter((re) => re.test(lead.details)).length + (hasLink(lead.details) ? 1 : 0);
  const randomName = /^\S{10,}$/.test(lead.name) && (lead.name.match(/[a-z][A-Z]/g) || []).length >= 4;
  return signs >= 2 || randomName;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);

function wantsJson(request) {
  return (request.headers.get('Accept') || '').includes('application/json');
}

// Browsers without JavaScript post the form normally: send them to a page instead of raw JSON.
function reply(request, ok, payload, status) {
  if (wantsJson(request)) return json(payload, status);
  const to = ok ? '/thanks' : '/contact?error=1#quote';
  return Response.redirect(new URL(to, request.url).toString(), 303);
}

async function readForm(request) {
  const type = request.headers.get('Content-Type') || '';
  if (type.includes('application/json')) return await request.json();
  const fd = await request.formData();
  return Object.fromEntries(fd.entries());
}

// Returns '' when the visitor passes, or the error to answer with.
async function turnstileError(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return '';
  if (!token) return 'verification_failed';
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  // If Cloudflare's check itself is down, let the visitor through. The other checks still apply.
  let r;
  try { r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body }); } catch { return ''; }
  if (r.status >= 500) return '';
  const data = await r.json().catch(() => ({}));
  if (data.success === true) return '';
  // Our own key is wrong or was replaced: that must not cost us a customer. Real tokens are long, so a short
  // one is still refused, and posting a short one shows which case it is (bad_secret = fix TURNSTILE_SECRET).
  if ((data['error-codes'] || []).some((c) => /-input-secret$/.test(c))) return token.length > 100 ? '' : 'bad_secret';
  return 'verification_failed';
}

function buildEmail(lead, when) {
  const rows = [
    ['Name', esc(lead.name)],
    ['Phone', `<a href="tel:${esc(lead.phone.replace(/[^\d+]/g, ''))}">${esc(lead.phone)}</a>`],
    ['Email', lead.email ? `<a href="mailto:${esc(lead.email)}">${esc(lead.email)}</a>` : 'Not given'],
    ['Town or postcode', esc(lead.town)],
    ['Service', esc(lead.service || 'Not selected')],
    ['Sent from page', esc(lead.source_page || '/')],
    ['Received', esc(when)],
  ];
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#142f3a;line-height:1.5">
<h2 style="margin:0 0 12px">New quote request: ${esc(lead.service || 'Handyman work')} in ${esc(lead.town)}</h2>
<table cellpadding="6" style="border-collapse:collapse">${rows.map(([k, v]) =>
    `<tr><td style="font-weight:bold;vertical-align:top;border-bottom:1px solid #d8e1e1">${k}</td><td style="border-bottom:1px solid #d8e1e1">${v}</td></tr>`).join('')}</table>
<h3 style="margin:18px 0 6px">Project details</h3>
<p style="white-space:pre-wrap;margin:0">${esc(lead.details)}</p>
<p style="margin-top:18px;font-size:12px;color:#4a5d64">Sent by the collingwoodhandyman.ca quote form.</p>
</body></html>`;
  const text = [
    `New quote request: ${lead.service || 'Handyman work'} in ${lead.town}`,
    '',
    ...rows.map(([k]) => `${k}: ${({ Name: lead.name, Phone: lead.phone, Email: lead.email || 'Not given', 'Town or postcode': lead.town, Service: lead.service || 'Not selected', 'Sent from page': lead.source_page || '/', Received: when })[k]}`),
    '',
    'Project details:',
    lead.details,
  ].join('\n');
  return { html, text };
}

// Emailit takes 2 emails a second for the whole account (all our sites share it) and answers 429 above that.
// Wait and try again, up to 4 tries. The Idempotency-Key stops a retry from delivering the same email twice.
const TRIES = 4;
const RETRY = [409, 429, 500, 502, 503, 504];
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
async function sendEmail(env, payload) {
  const headers = {
    Authorization: `Bearer ${env.EMAILIT_API_KEY}`,
    'Content-Type': 'application/json',
    'Idempotency-Key': crypto.randomUUID(),
  };
  const body = JSON.stringify(payload);
  for (let attempt = 1; ; attempt++) {
    let res, failure;
    try { res = await fetch(EMAILIT_URL, { method: 'POST', headers, body }); } catch (e) { failure = e; }
    if (res && !RETRY.includes(res.status)) return res;
    const asked = Number(res?.headers.get('retry-after')) || 0; // seconds. Very long = the daily limit, no point waiting.
    if (attempt === TRIES || asked > 5) {
      if (failure) throw failure;
      return res;
    }
    await pause(Math.max(asked, 1) * 1000 + Math.random() * 400);
  }
}

// Settings can pick up stray spaces or line breaks when pasted, so trim them all.
function settings(env) {
  const t = (v) => (typeof v === 'string' ? v.trim() : v);
  return {
    LEADS_ENABLED: (t(env.LEADS_ENABLED) || '').toLowerCase(),
    EMAILIT_API_KEY: t(env.EMAILIT_API_KEY),
    LEAD_TO: t(env.LEAD_TO),
    LEAD_FROM: t(env.LEAD_FROM),
    LEAD_BCC: t(env.LEAD_BCC),
    TURNSTILE_SECRET: t(env.TURNSTILE_SECRET),
  };
}

export async function onRequestPost({ request, env: rawEnv }) {
  const env = settings(rawEnv);
  // Same-site browsers only. Browsers always send Origin with a form post.
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return json({ ok: false, error: 'origin', bot_check: env.TURNSTILE_SECRET ? 'on' : 'off' }, 403);
  }
  let raw;
  try { raw = await readForm(request); } catch { return reply(request, false, { ok: false, error: 'bad_request' }, 400); }

  // Hidden trap field. Browser autofill sometimes fills it for real people, so a filled trap never drops a request
  // behind a thank-you page: with Turnstile passed it is sent marked [Possible spam], without Turnstile it is refused.
  const trapped = !!clean(raw.hp_extra || raw.company, 200);

  const lead = Object.fromEntries(Object.entries(MAX).map(([k, max]) => [k, clean(raw[k], max)]));
  // Only accept a site path like /services/deck-repair as the source page.
  if (!/^\/[a-z0-9\-\/]*$/i.test(lead.source_page)) lead.source_page = '/';
  const missing = ['name', 'phone', 'town', 'details'].filter((k) => !lead[k]);
  if (!phoneOk(lead.phone)) missing.push('phone');
  if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) missing.push('email');
  if (missing.length) return reply(request, false, { ok: false, error: 'invalid', fields: [...new Set(missing)] }, 422);

  // The page script adds how long the visitor spent on the page. Bots post without it, or within a second or two.
  if (!(Number(raw.spent_ms) >= MIN_MS)) return reply(request, false, { ok: false, error: 'too_fast' }, 403);
  if (hasLink(lead.name)) return reply(request, false, { ok: false, error: 'invalid', fields: ['name'] }, 422);

  const ip = request.headers.get('CF-Connecting-IP');
  const failed = await turnstileError(env, clean(raw['cf-turnstile-response'], 2048), ip);
  if (failed) return reply(request, false, { ok: false, error: failed }, 403);
  if (trapped && !env.TURNSTILE_SECRET) return reply(request, false, { ok: false, error: 'verification_failed' }, 403);

  // Switched off: accept the request but send nothing (preview and test links).
  if (env.LEADS_ENABLED !== 'true') return reply(request, true, { ok: true, sent: false, reason: 'leads_disabled' });

  const missingSettings = ['EMAILIT_API_KEY', 'LEAD_TO', 'LEAD_FROM'].filter((k) => !env[k]);
  if (missingSettings.length) {
    // Names only, never values.
    return reply(request, false, { ok: false, error: 'not_configured', missing: missingSettings }, 503);
  }

  if (limited(ip)) return reply(request, false, { ok: false, error: 'too_many' }, 429);

  const when = new Date().toLocaleString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' });
  const { html, text } = buildEmail(lead, when);
  const payload = {
    from: env.LEAD_FROM,
    to: env.LEAD_TO,
    subject: `${trapped || looksLikeSpam(lead) ? '[Possible spam] ' : ''}New quote request: ${lead.service || 'Handyman work'} in ${lead.town}`,
    html,
    text,
    tracking: false,
    meta: { source: 'collingwoodhandyman.ca', page: lead.source_page || '/', service: lead.service || '' },
  };
  if (lead.email) payload.reply_to = lead.email;
  if (env.LEAD_BCC) payload.bcc = env.LEAD_BCC;

  try {
    const r = await sendEmail(env, payload);
    if (!r.ok) return reply(request, false, { ok: false, error: 'send_failed', status: r.status }, 502);
    return reply(request, true, { ok: true, sent: true });
  } catch {
    return reply(request, false, { ok: false, error: 'send_failed' }, 502);
  }
}

// Anything other than POST gets a plain 405.
export function onRequest() {
  return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
}
