// Turn whatever Google Maps link an admin pastes into an embeddable map + a directions link.
// Accepts: share links (maps.app.goo.gl/…), full google.com/maps/… URLs, embed URLs, or a whole <iframe> snippet.

const SHORT = /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)\//i;

async function expand(url) {
  let current = url;
  for (let i = 0; i < 6; i++) {
    const res = await fetch(current, { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) });
    const loc = res.headers.get('location');
    if (!loc) break;
    current = new URL(loc, current).toString();
    const cont = /consent\.google/.test(current) && new URL(current).searchParams.get('continue');
    if (cont) current = cont;
    if (!SHORT.test(current) && !/consent\.google/.test(current)) break;
  }
  return current;
}

function queryFrom(u) {
  const url = new URL(u);
  const q = url.searchParams.get('q') || url.searchParams.get('query') || url.searchParams.get('destination');
  if (q) return q;
  const place = url.pathname.match(/\/place\/([^/]+)/);
  const at = url.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  const pin = u.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/); // exact pin of a place
  if (pin) return `${pin[1]},${pin[2]}`;
  if (place) return decodeURIComponent(place[1].replace(/\+/g, ' '));
  if (at) return `${at[1]},${at[2]}`;
  return null;
}

async function normalizeMap(input) {
  let raw = String(input || '').trim();
  if (!raw) return { map_embed: '', map_directions: '' };
  const iframe = raw.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  if (iframe) raw = iframe[1].replace(/&amp;/g, '&');
  if (!/^https?:\/\//i.test(raw)) {
    // plain address or coordinates
    const q = encodeURIComponent(raw);
    return { map_embed: `https://www.google.com/maps?q=${q}&z=16&output=embed`, map_directions: `https://www.google.com/maps/dir/?api=1&destination=${q}` };
  }
  let url = raw;
  try { if (SHORT.test(url)) url = await expand(url); } catch { /* keep the short link for directions */ }
  if (/google\.[a-z.]+\/maps\/embed/i.test(url)) {
    const pb = url.match(/!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/); // embed links carry the pin as !2d<lng>!3d<lat>
    const dir = SHORT.test(raw) ? raw : pb ? `https://www.google.com/maps/dir/?api=1&destination=${pb[2]},${pb[1]}` : '';
    return { map_embed: url, map_directions: dir };
  }
  let q = null;
  try { q = queryFrom(url); } catch { q = null; }
  if (!q) return { map_embed: '', map_directions: raw };
  const enc = encodeURIComponent(q);
  return {
    map_embed: `https://www.google.com/maps?q=${enc}&z=16&output=embed`,
    map_directions: SHORT.test(raw) ? raw : `https://www.google.com/maps/dir/?api=1&destination=${enc}`,
  };
}

module.exports = { normalizeMap };
