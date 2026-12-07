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
  if (SHORT.test(current)) {
    // some servers answer the short link only when redirects are followed
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) });
    if (res.url && !SHORT.test(res.url)) current = res.url;
  }
  return current;
}

function queryFrom(u) {
  const url = new URL(u);
  const q = url.searchParams.get('q') || url.searchParams.get('query') || url.searchParams.get('destination');
  if (q) return q;
  const place = url.pathname.match(/\/(?:place|search)\/([^/@]+)/);
  const dir = url.pathname.match(/\/dir\/[^/]*\/([^/@]+)/); // directions link: the destination
  const at = url.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  const pin = u.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/); // exact pin of a place
  if (pin) return `${pin[1]},${pin[2]}`;
  if (place) return decodeURIComponent(place[1].replace(/\+/g, ' '));
  if (dir) return decodeURIComponent(dir[1].replace(/\+/g, ' '));
  if (at) return `${at[1]},${at[2]}`;
  return null;
}

async function normalizeMap(input, fallbackAddress) {
  let raw = String(input || '').trim().replace(/&amp;/g, '&').replace(/[?&]g_st=[^&#]*/, '');
  if (!raw) return { map_embed: '', map_directions: '' };
  const iframe = raw.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  if (iframe) raw = iframe[1].replace(/&amp;/g, '&');
  if (!/^https?:\/\//i.test(raw)) {
    // plain address or coordinates
    const q = encodeURIComponent(raw);
    return { map_embed: `https://www.google.com/maps?q=${q}&z=16&output=embed`, map_directions: `https://www.google.com/maps/dir/?api=1&destination=${q}` };
  }
  let url = raw;
  let resolved = '';
  try { if (SHORT.test(url)) { url = await expand(url); resolved = url; } } catch (e) { resolved = `error: ${e.message}`; }
  if (/google\.[a-z.]+\/maps\/embed/i.test(url)) {
    const pb = url.match(/!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/); // embed links carry the pin as !2d<lng>!3d<lat>
    const dir = SHORT.test(raw) ? raw : pb ? `https://www.google.com/maps/dir/?api=1&destination=${pb[2]},${pb[1]}` : '';
    return { map_embed: url, map_directions: dir, map_resolved: resolved };
  }
  let q = null;
  try { q = queryFrom(url); } catch { q = null; }
  if (!q && fallbackAddress) q = fallbackAddress; // link could not be read: show the showroom address instead
  if (!q) return { map_embed: '', map_directions: raw, map_resolved: resolved };
  const enc = encodeURIComponent(q);
  return {
    map_embed: `https://www.google.com/maps?q=${enc}&z=16&output=embed`,
    map_directions: SHORT.test(raw) ? raw : `https://www.google.com/maps/dir/?api=1&destination=${enc}`,
    map_resolved: resolved,
  };
}

/** Make sure map_embed / map_directions match the current map link (rebuilds once after any change). */
async function syncMap(db) {
  const [rows] = await db.query("SELECT `key`, `value` FROM settings WHERE `key` IN ('map_embed_url', 'map_source', 'contact_address', 'map_resolved', 'map_tried_at')");
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value || '']));
  const link = (s.map_embed_url || '').trim();
  const address = (s.contact_address || '').trim();
  // The map link wins; with no link, the showroom address is placed on the map.
  const source = link || (address ? `address:${address}` : '');
  // A share link that could not be opened last time is retried at most every 10 minutes
  const failed = /^error/.test(s.map_resolved || '') && Date.now() - Number(s.map_tried_at || 0) > 10 * 60 * 1000;
  if (source === (s.map_source || '') && !failed) return false;
  const m = link ? await normalizeMap(link, address) : address ? await normalizeMap(address.replace(/\s*\n\s*/g, ', ')) : { map_embed: '', map_directions: '' };
  for (const [k, v] of Object.entries({ map_resolved: '', ...m, map_source: source, map_tried_at: String(Date.now()) })) {
    await db.query('INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)', [k, v]);
  }
  return true;
}

module.exports = { normalizeMap, syncMap };
