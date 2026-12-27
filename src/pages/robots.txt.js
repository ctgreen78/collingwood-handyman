// robots.txt. Crawling stays allowed so search engines can read the noindex tags in preview.
// Only the real sitemap is listed (the live site also lists a Make webhook, removed per handoff F12).
import { site } from '../data/site.js';
import access from '../data/ai-access.json'; // Local Nest AI access job (2026-12-27)

export function GET() {
  const A = access;
  const text = 'User-agent: *\nAllow: /\n' + A.disallow.map((p) => `Disallow: ${p}\n`).join('') + '\n'
    + A.blocked_bots.map((b) => `User-agent: ${b}\nDisallow: /\n\n`).join('') + `Sitemap: ${site.url}${A.sitemap}\n`;
  return new Response(text, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
