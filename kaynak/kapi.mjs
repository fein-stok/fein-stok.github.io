// Fein stok: ekran ile veritabanı arasındaki kapı. Neon Functions'ta "stok" adıyla çalışır.
// Bütün kurallar veritabanındaki api.istek işlevindedir; burası yalnız isteği taşır.
const VT = process.env.DATABASE_URL;
const ADRES = VT && 'https://' + new URL(VT).hostname.replace(/^[^.]+\./, 'api.') + '/sql';
const IZIN = { 'access-control-allow-origin': '*' };
const JSONB = { ...IZIN, 'content-type': 'application/json', 'cache-control': 'no-store' };

async function sor(query, ...params) {
  const r = await fetch(ADRES, {
    method: 'POST',
    headers: { 'Neon-Connection-String': VT, 'Neon-Raw-Text-Output': 'true', 'Neon-Array-Mode': 'true' },
    body: JSON.stringify({ query, params }),
  });
  if (!r.ok) throw Error(r.status + ' ' + (await r.text()).slice(0, 300));
  return (await r.json()).rows[0][0];
}

const kapi = {
  async fetch(istek) {
    if (istek.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: { ...IZIN, 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
    try {
      if (istek.method === 'POST') {
        const g = await istek.text();
        if (g.length > 2e6) return new Response('{"hata":"buyuk"}', { status: 413, headers: JSONB });
        return new Response(await sor('select api.istek($1)', g), { headers: JSONB });
      }
      const f = new URL(istek.url).pathname.match(/^\/foto\/([a-z0-9-]+)-(\d+)\.jpg$/);
      if (f) {
        const v = await sor('select api.foto($1,$2)', f[1], f[2]);
        return v
          ? new Response(Buffer.from(v, 'base64'), { headers: { ...IZIN, 'content-type': 'image/jpeg', 'cache-control': 'public,max-age=31536000,immutable' } })
          : new Response(null, { status: 404, headers: IZIN });
      }
      return new Response(await sor('select api.istek($1)', '{"is":"durum"}'), { headers: JSONB });
    } catch (e) {
      console.error(String(e));
      return new Response('{"hata":"sunucu"}', { status: 503, headers: JSONB });
    }
  },
};
export default kapi;
