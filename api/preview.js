const { safeUrl, get } = require('./_lib');
const { parse } = require('./_parse');
module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  const u = safeUrl(req.query.url);
  if (!u) return res.status(400).json({ error: 'Lien invalide' });
  try {
    const r = await get(u.href, 'text/html,application/xhtml+xml', 9000);
    if (!r.ok) return res.status(502).json({ error: 'Le site a refusé (' + r.status + ')' });
    const html = (await r.text()).slice(0, 3000000);
    const out = parse(html, r.url || u.href);
    out.url = u.href;
    res.status(200).json(out);
  } catch (e) {
    res.status(502).json({ error: 'Site injoignable' });
  }
};
