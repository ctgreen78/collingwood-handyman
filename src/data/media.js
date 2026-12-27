// ============================================================
// Images: the same illustrative set as Wasaga Beach Handyman (Chris 2026-11-26), moved to different pages
// so no page shows the picture Wasaga shows in that place (Chris 2026-11-26). Where no related picture fits,
// the image is mirrored instead (carpentry, ceiling fan, dryer vent, deck, fence, pressure washing,
// cottage closing, general contractor, property manager maintenance).
// services/drywall-repair.jpg: new AI image made for Collingwood 2026-11-26 (prompt in IMAGE-PROMPTS.txt).
// services/snow-removal.jpg: new AI image made for Collingwood 2026-11-28 (prompt in IMAGE-PROMPTS.txt).
// home-hero.jpg: AI cottage scene (was Wasaga's cottage-open image).
// services/cottage-maintenance.jpg: Unsplash photo (Clay Banks), Wasaga's home hero.
// Rank-and-rent rule: images are illustrative, never presented as a customer project
// or as the service provider. Captions stay hidden while site.showImageCaptions is false.
// The real job photos from the old site were removed 2026-11-26.
// ============================================================

import M from './media.json';
import heroImg from '../assets/home-hero.jpg';

const svc = import.meta.glob('../assets/services/*.jpg', { eager: true, import: 'default' });

export const AI_CAPTION = 'Illustrative image created with AI. Not a completed customer project.';

export const homeHero = {
  src: heroImg,
  alt: M.homeHero,
};

// The alt text lives in media.json (Local Nest image alt text job adds missing ones, 2026-12-27).
const alts = M.alts;

// cottage-maintenance.jpg is a real photo (Unsplash, Clay Banks), not AI.
const captions = { 'cottage-maintenance': 'Photo: Clay Banks on Unsplash.' };

// Pages without their own image borrow the closest one.
const aliases = { 'tenant-placement': 'painting-and-finishing' };

export function serviceImage(slug) {
  const key = svc[`../assets/services/${slug}.jpg`] ? slug : aliases[slug];
  const src = key && svc[`../assets/services/${key}.jpg`];
  return src ? { src, alt: alts[key] ?? '', caption: captions[key] ?? AI_CAPTION } : null;
}

// Articles reuse the closest service image. First matching rule wins.
const articleRules = [
  [/fence/, 'fence-repair'],
  [/deck/, 'deck-repair'],
  [/drywall/, 'drywall-repair'],
  [/pressure-washing/, 'pressure-washing'],
  [/caulk/, 'shower-tub-caulking'],
  [/tile|tiling/, 'tiling'],
  [/vanity|bathroom/, 'bathroom-renovation'],
  [/cabinet/, 'kitchen-cabinet-painting'],
  [/kitchen/, 'kitchen-remodel'],
  [/basement/, 'basement-renovation'],
  [/flooring/, 'flooring'],
  [/dryer-vent/, 'dryer-vent-cleaning'],
  [/tv|shelving|furniture/, 'tv-mounting'],
  [/electrical|light-fixtures|ceiling-fan/, 'ceiling-fan-installation'],
  [/faucet|plumbing|pipes/, 'plumbing-fixture-install'],
  [/siding|soffit|eavestrough|gutter|window/, 'home-maintenance'],
  [/turnover|painting/, 'painting'],
  [/cottage/, 'cottage-maintenance'],
  [/rental|landlord|tenant|property-manager/, 'property-manager-maintenance'],
  [/maintenance/, 'property-maintenance'],
  [/contractor|renovation/, 'renovations'],
];
export function articleImage(slug) {
  const hit = articleRules.find(([re]) => re.test(slug));
  return serviceImage(hit ? hit[1] : 'general-repairs') ?? serviceImage('home-repair');
}
