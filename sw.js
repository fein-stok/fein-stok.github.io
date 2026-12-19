/* İnternet yokken de sayfa açılabilsin diye dosyaların bir kopyasını tutar.
   Sayfa ve kodlar önce internetten istenir, ulaşılamazsa kopya kullanılır. Fotoğraf ve yazı tipleri önce kopyadan gelir.
   Satış ve stok kayıtları buradan geçmez. */
const AD = 'fein-stok-1';
const TEMEL = ['./', 'stil.css', 'uygulama.js', 'excel.js', 'jszip.min.js', 'excel-sablon.json', 'logo.png'];

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(AD).then(c => c.addAll(TEMEL))) });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), bizim = u.origin === location.origin, yazi = /^fonts\.g(oogleapis|static)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || !(bizim || yazi)) return;
  e.respondWith(yazi || /\/(foto|kucuk)\//.test(u.pathname) ? oncekopya(e.request) : onceinternet(e.request));
});
async function sakla(istek, r) {
  if (r.ok) await (await caches.open(AD)).put(istek, r.clone());
  return r;
}
const oncekopya = async istek => await caches.match(istek) || sakla(istek, await fetch(istek));
async function onceinternet(istek) {
  try { return await sakla(istek, await fetch(istek, { cache: 'no-cache' })) }
  catch (h) {
    const k = await caches.match(istek, { ignoreSearch: true }) || (istek.mode === 'navigate' && await caches.match('./'));
    if (k) return k;
    throw h;
  }
}
