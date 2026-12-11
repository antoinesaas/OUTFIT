// Garde-fous communs : seulement http(s) public, pas d'adresses internes.
const net = require('net');
function safeUrl(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch (e) { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || net.isIP(h.replace(/^\[|\]$/g, ''))) return null;
  return u;
}
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
async function get(u, accept, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 9000);
  try {
    return await fetch(u, { redirect: 'follow', signal: ctl.signal, headers: { 'user-agent': UA, accept, 'accept-language': 'fr-FR,fr;q=0.9,en;q=0.7' } });
  } finally { clearTimeout(t); }
}
module.exports = { safeUrl, get };
