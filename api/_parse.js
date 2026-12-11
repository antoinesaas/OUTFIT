// Extrait nom, marque, prix, image d'une page produit (balises og/meta + JSON-LD Product).
function decode(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16))).replace(/\s+/g, ' ').trim();
}
function metas(html) {
  const out = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const k = (tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i) || [])[1];
    const v = (tag.match(/\bcontent\s*=\s*"([^"]*)"/i) || tag.match(/\bcontent\s*=\s*'([^']*)'/i) || [])[1];
    if (k && v != null && !(k.toLowerCase() in out)) out[k.toLowerCase()] = decode(v);
  }
  return out;
}
function findProduct(node, depth) {
  if (!node || typeof node !== 'object' || depth > 6) return null;
  if (Array.isArray(node)) { for (const n of node) { const r = findProduct(n, depth + 1); if (r) return r; } return null; }
  const t = node['@type'];
  if (t === 'Product' || (Array.isArray(t) && t.includes('Product')) || t === 'ProductGroup') return node;
  for (const k of ['@graph', 'mainEntity', 'itemListElement', 'item']) { const r = findProduct(node[k], depth + 1); if (r) return r; }
  return null;
}
function ld(html) {
  for (const m of html.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { const p = findProduct(JSON.parse(m[1].trim()), 0); if (p) return p; } catch (e) {}
  }
  return null;
}
const pick = v => Array.isArray(v) ? pick(v[0]) : (v && typeof v === 'object' ? (v.url || v.contentUrl || v['@id'] || v.name) : v);
function fmtPrice(amount, cur) {
  if (amount == null || amount === '') return '';
  const n = parseFloat(String(amount).replace(',', '.'));
  if (!isFinite(n)) return String(amount);
  const sym = { EUR: ' €', USD: ' $', GBP: ' £', CHF: ' CHF' }[String(cur || 'EUR').toUpperCase()] || (cur ? ' ' + cur : ' €');
  return n.toFixed(n % 1 ? 2 : 0).replace('.', ',') + sym;
}
function parse(html, base) {
  const m = metas(html), p = ld(html) || {};
  let offers = p.offers || (p.hasVariant && pick(p.hasVariant) && p.hasVariant[0] && p.hasVariant[0].offers) || {};
  if (Array.isArray(offers)) offers = offers[0] || {};
  const name = decode(pick(p.name) || m['og:title'] || m['twitter:title'] || (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '');
  let brand = decode(pick(p.brand) || m['product:brand'] || m['og:brand'] || '');
  const site = decode(m['og:site_name'] || '') || new URL(base).hostname.replace(/^www\./, '');
  if (!brand) brand = site.split('.')[0].replace(/^./, c => c.toUpperCase());
  const amount = offers.price ?? offers.lowPrice ?? (offers.priceSpecification && offers.priceSpecification.price) ?? m['product:price:amount'] ?? m['og:price:amount'];
  const cur = offers.priceCurrency || m['product:price:currency'] || m['og:price:currency'];
  let img = pick(p.image) || m['og:image:secure_url'] || m['og:image'] || m['twitter:image'] || m['twitter:image:src'] || '';
  try { img = img ? new URL(decode(img), base).href : ''; } catch (e) { img = ''; }
  return { name: name.slice(0, 120), brand: brand.slice(0, 40), price: fmtPrice(amount, cur), image: img, site };
}
module.exports = { parse };
