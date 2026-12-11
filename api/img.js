const { safeUrl, get } = require('./_lib');
// Relaie une image produit pour que l'app puisse la recadrer et la garder hors ligne.
module.exports = async (req, res) => {
  const u = safeUrl(req.query.u);
  if (!u) return res.status(400).end();
  try {
    const r = await get(u.href, 'image/avif,image/webp,image/png,image/jpeg,image/*', 9000);
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !/^image\//.test(type)) return res.status(502).end();
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 10e6) return res.status(413).end();
    res.setHeader('content-type', type);
    res.setHeader('cache-control', 'public, max-age=86400');
    res.status(200).send(buf);
  } catch (e) { res.status(502).end(); }
};
