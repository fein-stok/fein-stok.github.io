/* Fein stok ekranı.
   Bütün kayıtlar Neon'daki veritabanında durur. Bu cihaz bir kopya ve gönderilmeyi bekleyen
   kayıtların kuyruğunu tutar; internet kesilince satış durmaz, bağlantı gelince kuyruk gönderilir. */
(() => {
'use strict';
const API = 'https://br-morning-rain-bh80dif2-stok.compute.c-10.eu-central-1.aws.neon.tech/';

const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const tl = n => Math.round(n).toLocaleString('tr-TR') + ' TL';
const kucuk = s => s.toLocaleLowerCase('tr');
const topla = (L, f) => L.reduce((a, x) => a + f(x), 0);
const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const KAT = ['Dış Giyim', 'Elbise', 'The Luxury Touch', 'Abaya', 'Abiye', 'Aksesuar'];
const YER = { D: 'Dükkan', O: 'Online' };

/* Saatler dükkânın saatidir (İstanbul, UTC+3), ekranı açan cihaz başka ülkede olsa da. */
const TR = 180 * 6e4;
const yt = t => new Date(t + TR);                       // yalnız getUTC... ile okunur
const gunNo = t => Math.floor((t + TR) / 864e5);
const saat = t => yt(t).toISOString().slice(11, 16);
const gunay = t => yt(t).getUTCDate() + ' ' + AY[yt(t).getUTCMonth()];
const ayk = t => yt(t).toISOString().slice(0, 7);
const ayad = k => AY[k.slice(5) - 1] + ' ' + k.slice(0, 4);
const cihazSaatiyle = t => t + TR + new Date(t).getTimezoneOffset() * 6e4;   // Excel için

/* ---------- Cihazdaki kopya ve kuyruk ---------- */
const ON = 'fein-canli-';
const depo = {
  al(k, yoksa = null) { try { return JSON.parse(localStorage.getItem(ON + k)) ?? yoksa } catch { return yoksa } },
  koy(k, v) { try { localStorage.setItem(ON + k, JSON.stringify(v)) } catch {} },
  sil(k) { try { localStorage.removeItem(ON + k) } catch {} }
};
let bellek = [];                                        // tarayıcı hafızası kapalıysa kuyruk burada
const bek = () => depo.al('kuyruk', bellek);
const bekYaz = L => { bellek = L; depo.koy('kuyruk', L) };

/* S: v ürünler, g girişler (gelen mal, sayım), s satışlar, q tükenmişken soranlar, son: eşitleme sayısı */
const bosKayit = yer => ({ yer, son: 0, fark: 0, v: [], g: [], s: [], q: [] });
let oturum = depo.al('oturum'), S = depo.al('kayit') || bosKayit('TR');
const simdi = () => Date.now() + (S.fark || 0);
const yeniNo = () => Date.now().toString(36) + '-' + [...crypto.getRandomValues(new Uint8Array(7))].map(b => (b % 36).toString(36)).join('');

const KIM = { v: 'id', g: 'i', s: 'i', q: 'i' };
function uygula(t, r) {                                 // tek bir değişikliği bu cihazdaki kopyaya işler
  const { sil, foto, ...y } = r, a = KIM[t], L = S[t], i = L.findIndex(x => x[a] === r[a]);
  if (foto) y.f = 'data:image/jpeg;base64,' + foto;
  if (sil) { if (i >= 0) L.splice(i, 1) }
  else if (i >= 0) L[i] = { ...L[i], ...y };
  else if ((t === 'v' ? y.n : y.u) != null) L.push(y);
}
function yap(...L) {                                    // ekrandaki her işlem buradan geçer
  L.forEach(([t, r]) => uygula(t, r));
  bekYaz([...bek(), ...L.map(([t, r]) => [yeniNo(), t, r])]);
  depo.koy('kayit', S);
  ciz();
  esitle();
}

/* ---------- Eşitleme ---------- */
let suren = null, tekrar = false, hataSay = 0, sonEs = 0, sonDeneme = 0, dokunma = Date.now();
async function cagir(g) {
  const k = new AbortController(), z = setTimeout(() => k.abort(), 20000);
  try {
    const y = await (await fetch(API, { method: 'POST', body: JSON.stringify(g), signal: k.signal })).json();
    if (y.hata === 'sunucu' || y.hata === 'buyuk') throw Error(y.hata);
    return y;
  } finally { clearTimeout(z) }
}
function esitle() {
  if (!oturum || $('uyg').hidden) return Promise.resolve();
  if (suren) { tekrar = true; return suren }
  return suren = birTur().finally(() => { suren = null; if (tekrar) { tekrar = false; return esitle() } });
}
async function birTur() {
  const L = []; let boy = 0, y;
  for (const b of bek()) { boy += JSON.stringify(b).length; if (L.length && (boy > 1e6 || L.length >= 100)) break; L.push(b) }
  sonDeneme = Date.now();
  try {
    y = await cagir({ is: 'esitle', oturum: oturum.anahtar, son: S.son, kayit: L.map(([, t, r]) => [t, r]) });
    if (y.hata && y.hata !== 'giris') throw Error(y.hata);
  } catch { hataSay++; if (!$('uyg').hidden) { if (!S.son) ciz(); else bant() } return }
  if (!oturum || $('uyg').hidden) return;
  if (y.hata) { oturum = null; depo.sil('oturum'); return kapiyiAc('Oturum kapandı. Şifreyi tekrar yaz.') }

  const g = new Set(L.map(b => b[0])), kalan = bek().filter(b => !g.has(b[0])), ilk = !S.son, T = ['v', 'g', 's', 'q'];
  hataSay = 0; sonEs = Date.now(); S.fark = y.saat - sonEs; S.son = y.son;
  bekYaz(kalan);
  if (ilk) T.forEach(t => S[t] = y[t]); else T.forEach(t => y[t].forEach(r => uygula(t, r)));
  if (y.red.length) {                                   // olmaması gerekir; olursa veritabanındaki doğru hali baştan alınır
    console.warn('Kabul edilmeyen kayıtlar', y.red);
    bildir(`${y.red.length} kayıt kaydedilemedi. Ekran yenilendi, son yaptığın işleme bak.`);
    S.son = 0; tekrar = true;
  }
  kalan.forEach(([, t, r]) => uygula(t, r));            // bu arada yapılanlar üstte kalsın
  if (kalan.length) tekrar = true;
  if (ilk || y.red.length || T.some(t => y[t].length)) { depo.koy('kayit', S); ciz() } else { bant(); sonYaz() }
}
/* Ekran kullanılırken 25 saniyede bir sorar, üç dakika dokunulmazsa durur. Dokununca hemen yeniler. */
let cizilenGun = 0;
setInterval(() => {
  const n = bek().length, b = Date.now();
  if (!oturum || $('uyg').hidden || (document.hidden && !n)) return;
  if (cizilenGun && cizilenGun !== gunNo(simdi())) ciz();
  if (b - sonDeneme >= (hataSay ? Math.min(6e4, 4e3 * 2 ** hataSay) : 25e3) && (n || b - dokunma < 18e4)) esitle();
}, 4000);
const dokundu = () => { dokunma = Date.now(); if (dokunma - sonDeneme > 15e3) esitle() };
addEventListener('pointerdown', dokundu, { capture: true, passive: true });
addEventListener('keydown', dokundu, { capture: true, passive: true });
addEventListener('online', () => esitle());
document.addEventListener('visibilitychange', () => { if (!document.hidden) dokundu() });

/* ---------- Hesap: kalan adet hiçbir yerde yazılı durmaz ---------- */
let tab = 'satis', kat = '', stf = '', saf = '', ay = '', acik = null, zaman, H = new Map(), sayim = false;
const sayilan = new Map();                              // bu sayımda yazılanlar
const ciroda = s => !s.d.startsWith('İade') && s.d !== 'İptal';
const stoktan = s => s.d !== 'İptal' && s.d !== 'İade: stoğa döndü';
const U = id => S.v.find(v => v.id === id);
const ad = v => v ? v.n + (v.c ? ', ' + v.c : '') : 'Silinmiş ürün';
const mal = s => s.m ?? U(s.u)?.m ?? null;
const bugunku = () => S.s.filter(s => gunNo(s.t) === gunNo(simdi())).sort((a, b) => b.t - a.t);
function hesapla() {
  S.v.sort((a, b) => a.z - b.z);
  H = new Map(S.v.map(v => [v.id, { kal: 0, har: false }]));
  S.g.forEach(g => { const h = H.get(g.u); if (h) { h.kal += g.n; h.har = true } });
  S.s.forEach(s => { const h = H.get(s.u); if (h) { h.har = true; if (stoktan(s)) h.kal -= s.n } });
}
function durum(v) {
  const h = H.get(v.id), k = h.kal;
  return !h.har ? ['', 'Adet girilmedi', 'bos'] : k > 2 ? [k, 'adet', 'var'] : k > 0 ? [k, 'kaldı', 'az']
    : v.o ? [k < 0 ? -k : '', k < 0 ? 'ön sipariş' : 'Ön sipariş', 'on'] : [k < 0 ? -k : '', k < 0 ? 'eksik' : 'Tükendi', 'yok'];
}
const kacTane = k => S.v.filter(v => durum(v)[2] === k).length;

/* ---------- Çizim ---------- */
const stokYazi = v => { const [n, t, k] = durum(v); return `<em class="${k === 'var' || k === 'bos' ? '' : 'kir'}">${n !== '' ? `<strong>${n}</strong> ` : ''}${t}</em>` };
const fotoAdresi = v => v.f === 1 ? `foto/${v.id}.jpg` : typeof v.f === 'string' ? v.f : `${API}foto/${v.id}-${v.f}.jpg`;
const foto = (v, buyuk) => `<span class="foto${buyuk ? ' buyukfoto' : ''}">${v?.f ? `<img src="${esc(fotoAdresi(v))}" alt="" loading="lazy" width="480" height="640">` : 'Fotoğraf yok'}</span>`;

function bildir(t, geri) {
  clearTimeout(zaman);
  const b = $('toast');
  b.hidden = false;
  b.firstElementChild.textContent = t;
  b.lastElementChild.hidden = !geri;
  b.lastElementChild.onclick = () => { b.hidden = true; geri() };
  zaman = setTimeout(() => b.hidden = true, 8000);
}
// Aynı ürünler duruyorsa yalnız sayıları değiştirir; fotoğraflar yeniden yüklenmez, yazılan kutu silinmez.
function listele(el, L, tur, kur, tazele, bos) {
  const k = tur + L.map(v => [v.id, v.n, v.c, v.p, v.m, typeof v.f === 'string' ? v.f.length : v.f]).join('|');
  if (el.dataset.k !== k || !L.length) {
    const a = document.activeElement, yazilan = el.contains(a) && a.dataset.say ? [a.dataset.say, a.value] : null;
    el.dataset.k = k;
    el.innerHTML = L.map(kur).join('') || `<p class="mut">${bos}</p>`;
    const e = yazilan && el.querySelector(`[data-say="${CSS.escape(yazilan[0])}"]`);
    if (e) { e.value = yazilan[1]; e.focus() }
  }
  L.forEach((v, i) => tazele(el.children[i], v));
}
const secenek = (el, L, sec, ne) => el.innerHTML = L.map(([k, t]) => `<button data-${ne}="${esc(k)}" aria-pressed="${k === sec}">${esc(t)}</button>`).join('');
function satir(s, uzun) {
  const v = U(s.u), yer = YER[s.k] + (s.d ? ', ' + (s.d === 'İade: stoğa döndü' ? 'iade' : s.d === 'İade: kusurlu' ? 'kusurlu iade' : kucuk(s.d)) : '');
  return `<button class="sat${ciroda(s) ? '' : ' iptal'}" data-s="${esc(s.i)}">${uzun ? `<span class="zam mut">${gunay(s.t)} ${saat(s.t)}</span>` : ''}${foto(v)}<span><b>${esc(v ? v.n : 'Silinmiş ürün')}</b><span class="mut">${esc(v?.c)}${uzun ? `<span class="kz"> ${gunay(s.t)} ${saat(s.t)}</span>` : `${v?.c ? ', ' : ''}${saat(s.t)} ${yer}`}</span></span>${uzun ? `<span class="yer mut">${/Hazır|Ön sip/.test(s.d) ? `<span class="kir">${yer}</span>` : yer}</span>` : ''}<span class="tut">${tl(s.p * s.n)}</span></button>`;
}

function satis() {
  secenek($('kat'), [['', 'Tümü'], ...KAT.filter(k => S.v.some(v => v.k === k)).map(k => [k, k])], kat, 'kat');
  const q = kucuk($('ara').value).trim(), L = S.v.filter(v => (!kat || v.k === kat) && kucuk(ad(v)).includes(q));
  listele($('grid'), L, 'kart',
    v => `<button class="kart" data-u="${esc(v.id)}">${foto(v)}<b>${esc(v.n)}</b><span class="mut">${esc(v.c) || '&nbsp;'}</span><em></em></button>`,
    (e, v) => { e.lastElementChild.outerHTML = stokYazi(v); e.classList.toggle('yok', durum(v)[2] === 'yok') },
    S.son ? 'Bu aramaya uyan ürün yok.' : hataSay ? 'Ürünler yüklenemedi. Bağlantı gelince kendiliğinden açılır.' : 'Ürünler yükleniyor.');
  const B = bugunku();
  $('bugun').innerHTML = `<p class="mut">Bugün</p><p class="buyuk">${tl(topla(B.filter(ciroda), s => s.p * s.n))}</p><p class="mut">${B.length ? B.length + ' satış. Düzeltmek ya da iade almak için üstüne dokun.' : 'Henüz satış yok. Satmak için ürüne dokun.'}</p><div>${B.map(s => satir(s)).join('')}</div>`;
}
function stok() {
  const bos = kacTane('bos');
  $('stokb').textContent = sayim ? 'Sayım' : 'Stok';
  $('stokt').textContent = sayim
    ? `Dükkandaki adedi yaz, sıradaki kutuya geçince kaydedilir. Hiç yoksa 0 yaz. ${S.v.length - bos} / ${S.v.length} çeşidin adedi girildi.`
    : `${topla(S.v, v => Math.max(0, H.get(v.id).kal))} parça, ${S.v.length} çeşit${bos ? `. ${bos} çeşidin adedi girilmedi` : ''}`;
  $('sayim').textContent = sayim ? 'Sayımı bitir' : 'Sayım yap';
  $('sayim').classList.toggle('ana', sayim);
  $('yeni').hidden = sayim;
  const bosSec = bos || stf === 'bos' ? [['bos', `Adedi girilmeyen (${bos})`]] : [];
  secenek($('stf'), sayim ? [['', 'Hepsi'], ...bosSec] : [['', 'Hepsi'], ...bosSec, ['yok', `Tükendi (${kacTane('yok')})`], ['az', `Son 1-2 (${kacTane('az')})`], ['on', `Ön sipariş (${kacTane('on')})`]], stf, 'stf');
  const L = S.v.filter(v => !stf || durum(v)[2] === stf || (sayim && sayilan.has(v.id)));
  if (sayim) listele($('liste'), L, 'sayim',
    v => `<div class="urun say">${foto(v)}<div><b>${esc(v.n)}</b><p class="mut">${esc(v.c)}</p></div><em></em><span><input type="number" min="0" max="9999" step="1" inputmode="numeric" placeholder="Adet" data-say="${esc(v.id)}" aria-label="${esc(ad(v))}, sayılan adet"><small></small></span></div>`,
    (e, v) => {
      const y = sayilan.get(v.id), k = e.querySelector('input');
      e.children[2].outerHTML = durum(v)[2] === 'bos' ? '<em></em>' : stokYazi(v);
      e.classList.toggle('tamam', !!y);
      e.querySelector('small').textContent = y?.yazi || '';
      if (document.activeElement !== k) k.value = y ? y.yazilan : '';
    }, 'Bütün ürünlerin adedi girildi.');
  else listele($('liste'), L, 'stok',
    v => `<div class="urun">${foto(v)}<div><b>${esc(v.n)}</b><p class="mut">${esc(v.c)}${v.c ? ', ' : ''}${tl(v.p)}${v.m != null ? ', maliyet ' + tl(v.m) : ''}</p></div><em></em><button class="ana" data-mal="${esc(v.id)}">Mal ekle</button><button class="duz" data-ed="${esc(v.id)}">Düzenle</button></div>`,
    (e, v) => e.children[2].outerHTML = stokYazi(v), S.son ? 'Bu durumda ürün yok.' : 'Ürünler yükleniyor.');
  $('gelen').innerHTML = [...S.g].sort((a, b) => b.t - a.t).slice(0, 30).map(g => `<div class="gir"><div>${esc(ad(U(g.u)))}<p class="mut">${gunay(g.t)} ${saat(g.t)}${g.x ? ', ' + esc(g.x) : ''}</p></div><div style="text-align:end"><strong>${g.n > 0 ? '+' : ''}${g.n}</strong><br><button class="duz" data-gs="${esc(g.i)}" aria-label="${esc(ad(U(g.u)))} girişini sil">Sil</button></div></div>`).join('')
    || '<p class="mut">Atölyeden mal gelince ürünün yanındaki "Mal ekle"ye dokun, adedi yaz.</p>';
}
function rapor() {
  const A = [...new Set([ayk(simdi()), ...S.s.map(s => ayk(s.t))])].sort().reverse();
  if (!A.includes(ay)) ay = A[0];
  const sec = A.map(k => `<option value="${k}"${k === ay ? ' selected' : ''}>${ayad(k)}</option>`).join('');
  if ($('ay').dataset.k !== sec) { $('ay').dataset.k = sec; $('ay').innerHTML = sec }
  const R = S.s.filter(s => ayk(s.t) === ay).sort((a, b) => b.t - a.t), G = R.filter(ciroda), c = s => s.p * s.n;
  const [y, m] = ay.split('-'), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), gd = Array(n).fill(0), go = Array(n).fill(0);
  G.forEach(s => (s.k === 'O' ? go : gd)[yt(s.t).getUTCDate() - 1] += c(s));
  const tp = gd.map((x, i) => x + go[i]), mx = Math.max(...tp), en = tp.indexOf(mx), km = G.filter(s => mal(s) != null), ia = R.filter(s => s.d.startsWith('İade'));
  const kutu = [
    ['Ciro', tl(topla(G, c))], ['Satılan', topla(G, s => s.n) + ' adet'],
    ['Dükkan', tl(topla(G.filter(s => s.k === 'D'), c))], ['Online', tl(topla(G.filter(s => s.k === 'O'), c))],
    ['İade', topla(ia, s => s.n) + ' adet'],
    ['Ürün kârı, giderler hariç', km.length ? tl(topla(km, s => c(s) - s.n * mal(s))) : G.length ? 'Maliyet gir' : '-', G.length > km.length && km.length ? `${G.length - km.length} satışın maliyeti yok` : '']];
  $('rap').innerHTML = `<div class="kpi">${kutu.map(([a, b, n]) => `<div><span class="mut">${a}</span><b>${b}</b>${n ? `<span class="kir">${n}</span>` : ''}</div>`).join('')}</div>
    ${mx ? `<h2>En iyi gün ${en + 1} ${AY[m - 1]}, ${tl(mx)}</h2>` : '<h2>Bu ay henüz satış yok</h2>'}
    <div class="gunler" role="img" aria-label="Günlük ciro, dükkan ve online">${tp.map((x, i) => `<span title="${i + 1} ${AY[m - 1]}: ${tl(x)}"><i style="height:${mx ? gd[i] / mx * 100 : 0}%"></i><i style="height:${mx ? go[i] / mx * 100 : 0}%"></i></span>`).join('')}</div>
    <div class="eks"><span>1 ${AY[m - 1]}</span><span>Dükkan<i>Online</i></span><span>${n} ${AY[m - 1]}</span></div>`;
  const bekleyen = R.filter(s => /Hazır|Ön sip|Kargoda/.test(s.d)), F = { '': R, D: R.filter(s => s.k === 'D'), O: R.filter(s => s.k === 'O'), B: bekleyen };
  secenek($('saf'), [['', 'Hepsi'], ['D', 'Dükkan'], ['O', 'Online'], ['B', `Bekleyen (${bekleyen.length})`]], saf, 'saf');
  $('sats').innerHTML = F[saf].map(s => satir(s, 1)).join('') || '<p class="mut">Burada satış yok.</p>';
  const say = L => Object.entries(L.reduce((a, s) => (a[s.u] = (a[s.u] || 0) + (s.n || 1), a), {})).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const cub = (L, e, b) => L.length ? L.map(([u, k]) => `<div class="cub"><p><span>${esc(ad(U(u)))}</span><span>${k} ${e}</span></p><u style="width:${k / L[0][1] * 100}%"></u></div>`).join('') : `<p class="mut">${b}</p>`;
  $('yan').innerHTML = `<h2>En çok satanlar</h2>${cub(say(G), 'adet', 'Bu ay satış yok.')}<h2>Tükenmişken sorulanlar</h2>${cub(say(S.q.filter(q => ayk(q.t) === ay)), 'kişi', 'Bu ay kayıt yok.')}`;
  sonYaz();
}
const sonYaz = () => $('son').textContent = sonEs ? `Son eşitleme ${saat(sonEs + (S.fark || 0))}` : 'Bu açılışta henüz eşitlenmedi';
function bant() {
  const n = bek().length, bos = S.v.length ? kacTane('bos') : 0, b = $('bant');
  const t = hataSay ? n ? `Bağlantı yok. ${n} kayıt bu cihazda bekliyor, bağlantı gelince kendiliğinden gider.` : 'Bağlantı yok. Satış yapabilirsin, kayıtlar bağlantı gelince gider.'
    : bos && tab !== 'stok' ? `${bos} ürünün adedi henüz girilmedi.` : '';
  b.hidden = !t;
  b.firstElementChild.textContent = t;
  b.lastElementChild.hidden = !!hataSay;
  b.lastElementChild.textContent = 'Sayım yap';
  document.documentElement.style.setProperty('--ust', document.querySelector('header').offsetHeight + 'px');
}
function ciz() {
  hesapla();
  cizilenGun = gunNo(simdi());
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
  ['satis', 'stok', 'rapor'].forEach(t => $(t).hidden = t !== tab);
  const B = bugunku().filter(ciroda);
  $('gun').textContent = `Bugün ${B.length} satış, ${tl(topla(B, s => s.p * s.n))}`;
  ({ satis, stok, rapor })[tab]();
  bant();
  if (acik?.tip === 'sat') pencereTazele();
}

/* ---------- Pencereler ---------- */
const DLG = {
  sat(id) {
    const v = U(id), h = H.get(id), [, , k] = durum(v), yok = k === 'yok', on = k === 'on', bos = k === 'bos';
    return `<div>${foto(v, 1)}<div class="ic"><h2 id="dt">${esc(v.n)}</h2><p class="mut">${esc(v.c)}</p>
      <p>${h.kal > 0 ? `Stokta <b>${h.kal} adet</b>` : on ? `Stokta yok, ön sipariş alınıyor${h.kal < 0 ? `. ${-h.kal} kişi bekliyor` : ''}.` : bos ? 'Bu ürünün adedi henüz girilmedi.' : '<span class="kir">Stokta yok.</span>'}</p>
      ${yok || bos ? `${yok ? '<button class="ana" data-sor>Müşteri sordu, kaydet</button>' : ''}<button class="ikinci" data-mal="${esc(id)}">${yok ? 'Stok yanlışsa düzelt' : 'Adedi gir'}</button>`
        : `<label>Satış fiyatı (TL)<input id="sp" type="number" min="0" step="1" inputmode="decimal" value="${+v.p}"></label><button class="ana" data-ver="D">${on ? 'Dükkandan ön sipariş al' : 'Dükkanda satıldı'}</button><button class="ikinci" data-ver="O">${on ? 'Online ön sipariş al' : 'Online satıldı'}</button>`}</div></div>`;
  },
  mal(id) {
    const v = U(id), { kal, har } = H.get(id);
    return `<form><div class="ic"><h2 id="dt">${har ? 'Kaç adet geldi?' : 'Dükkanda kaç adet var?'}</h2><p>${esc(ad(v))}</p>
      <label><span class="mut">Adet</span><input id="gn" type="number" step="1" min="-9999" max="9999" inputmode="numeric" placeholder="${har ? 50 : 0}" required></label>
      <div class="hiz">${[5, 10, 20, 50].map(n => `<button type="button" data-hiz="${n}">${n}</button>`).join('')}</div>
      <p class="mut" id="gs">${malYazi(0, kal, har)}</p>
      <label>Nereden, not<input id="gx" maxlength="200" value="${har ? 'Atölyeden geldi' : 'İlk sayım'}"></label>
      <button class="ana">${har ? 'Stoğa ekle' : 'Kaydet'}</button></div></form>`;
  },
  urun(id) {
    const v = U(id) || { k: KAT[0] }, sil = id && !S.s.some(s => s.u === id);
    return `<form><div class="ic"><h2 id="dt">${id ? 'Ürünü düzenle' : 'Yeni ürün'}</h2>
      <label>Ürün adı<input id="fn" required maxlength="120" value="${esc(v.n)}"></label>
      <div class="cift"><label>Renk<input id="fc" maxlength="60" value="${esc(v.c)}"></label><label>Kategori<select id="fk">${KAT.map(k => `<option${k === v.k ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
      <label>Satış fiyatı (TL)<input id="fp" type="number" min="0" step="0.01" inputmode="decimal" required value="${v.p ?? ''}"></label><label>Maliyet (TL)<input id="fm" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Girilmedi" value="${v.m ?? ''}"></label></div>
      <label>Fotoğraf${v.f ? ' (değiştirmek istersen)' : ''}<input id="ff" type="file" accept="image/*"></label>
      <label class="on"><input id="fo" type="checkbox"${v.o ? ' checked' : ''}>Stok bitince ön sipariş al</label>
      <button class="ana">Kaydet</button>${sil ? '<button type="button" class="duz" data-us>Ürünü sil</button>' : ''}</div></form>`;
  },
  kayit(i) {
    const s = S.s.find(s => s.i === i), v = U(s.u);
    const durumlar = [['', 'Tamamlandı'], ['Hazırlanıyor'], ['Kargoda'], ['Teslim edildi'], ['Ön sipariş'], ['İptal', 'İptal edildi']];
    return `<form>${foto(v, 1)}<div class="ic"><h2 id="dt">${esc(v ? v.n : 'Silinmiş ürün')}</h2><p class="mut">${esc(v?.c)}${v?.c ? ', ' : ''}${gunay(s.t)} ${saat(s.t)}</p>
      ${s.d.startsWith('İade') ? `<p class="kir">${s.d === 'İade: kusurlu' ? 'Kusurlu iade alındı. Ciroya ve stoğa sayılmıyor.' : 'İade alındı. Ürün stoğa döndü.'}</p><button type="button" class="ikinci" data-iade="">İadeyi geri al</button>`
        : `<div class="cift"><label>Satış yeri<select id="ky">${Object.entries(YER).map(([k, t]) => `<option value="${k}"${k === s.k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Fiyat (TL)<input id="kp" type="number" min="0" step="0.01" inputmode="decimal" required value="${+s.p}"></label>
      <label>Durum<select id="kd">${durumlar.map(([k, t]) => `<option value="${k}"${k === s.d ? ' selected' : ''}>${t || k}</option>`).join('')}</select></label>
      <label>Sipariş no<input id="kn" maxlength="60" value="${esc(s.no)}"></label></div><button class="ana">Kaydet</button>
      <p class="mut">Müşteri geri getirdiyse:</p><div class="cift"><button type="button" data-iade="İade: stoğa döndü">İade, stoğa dönsün</button><button type="button" data-iade="İade: kusurlu">İade, ürün kusurlu</button></div>`}
      <button type="button" class="duz" data-ks>Yanlış kayıt, sil</button></div></form>`;
  },
  sifre: () => `<form><div class="ic"><h2 id="dt">Şifreyi değiştir</h2>
      <label>Şimdiki şifre<input id="s0" type="password" autocomplete="current-password" required></label>
      <label>Yeni şifre, en az 8 karakter<input id="s1" type="password" autocomplete="new-password" minlength="8" required></label>
      <label>Yeni şifreyi tekrar yaz<input id="s2" type="password" autocomplete="new-password" required></label>
      <p class="kir" id="sh" role="alert"></p><button class="ana">Değiştir</button>
      <p class="mut">Öteki cihazlar çıkış yapar, oralarda yeni şifreyle tekrar girilir.</p></div></form>`,
  cik: () => `<div><div class="ic"><h2 id="dt">Bu cihazdan çıkılsın mı?</h2><p>Kayıtlar silinmez. Tekrar açmak için şifre gerekir.</p><button class="ana" data-cik>Çık</button></div></div>`
};
let sonPencere = '';
function ac(tip, id) {
  if (tip === 'kayit' && !S.s.some(s => s.i === id)) return bildir('Bu kayıt başka bir cihazdan silinmiş.');
  acik = { tip, id };
  const d = $('d');
  d.className = /sat|kayit/.test(tip) ? '' : 'dar';
  sonPencere = DLG[tip](id);
  d.innerHTML = sonPencere + '<button id="kap" aria-label="Kapat" type="button">×</button>';
  if (!d.open) d.showModal();
  ($({ mal: 'gn', sifre: 's0' }[tip]) || $('kap')).focus();
}
function pencereTazele() {                              // açık satış penceresinde stok başka cihazdan değiştiyse
  if (!U(acik.id)) return kapat();
  if (DLG.sat(acik.id) === sonPencere) return;
  const e = $('sp'), f = e && e.value !== e.defaultValue ? e.value : null, odak = document.activeElement === e;
  ac('sat', acik.id);
  if (f != null && $('sp')) $('sp').value = f;
  if (odak) $('sp')?.focus();
}
let donus = null;
const kapat = () => { donus = acik; acik = null; $('d').close() };
$('d').addEventListener('close', () => {                // Esc ile kapanınca da çalışır
  const a = donus || acik;
  if (donus) donus = null; else acik = null;
  if (a?.id) document.querySelector(`[data-u="${CSS.escape(a.id)}"],[data-mal="${CSS.escape(a.id)}"],[data-s="${CSS.escape(a.id)}"]`)?.focus({ preventScroll: true });
});
$('d').addEventListener('click', e => { if (e.target === $('d')) kapat() });

/* ---------- İşlemler ---------- */
function satVer(id, k, p) {
  const v = U(id), on = H.get(id).kal <= 0, i = yeniNo();
  kapat();
  yap(['s', { i, t: simdi(), u: id, k, n: 1, l: v.p, p, m: v.m, d: on ? 'Ön sipariş' : k === 'O' ? 'Hazırlanıyor' : '', o: null, no: '', x: '' }]);
  bildir((on ? 'Ön sipariş alındı: ' : k === 'O' ? 'Online satıldı: ' : 'Dükkanda satıldı: ') + ad(v) + (on ? '' : '. Kalan ' + H.get(id).kal), () => yap(['s', { i, sil: true }]));
}
const malYazi = (n, k, har) => !har ? 'Hiç yoksa 0 yaz.'
  : n > 0 && k < 0 ? `${-k} ön sipariş düşülünce ${k + n < 0 ? 'yine ' + -(k + n) + ' kişi bekler' : k + n + ' adet kalır'}.`
  : n ? `Şu an ${k}, eklenince ${k + n} olacak.` : `Şu an ${k}. Sayımda eksik çıktıysa eksi yaz, örnek: -1.`;
const malYaz = n => { const { kal, har } = H.get(acik.id); $('gs').textContent = malYazi(n, kal, har) };
function sayimYaz(id, n) {
  // Aynı sayımda ikinci kez yazılırsa ilk yazılan düzeltilir, üstüne fark eklenmez.
  const v = U(id), h = H.get(id), e = sayilan.get(id), eski = e && (!e.i || S.g.some(g => g.i === e.i)) ? e : null;
  const har = eski ? eski.har : h.har, kal = h.kal - (eski ? eski.fark : 0), sistem = v.o ? Math.max(0, kal) : kal;
  const fark = har ? n - sistem : n, i = har && !fark ? null : yeniNo(), L = [];
  if (eski?.i) L.push(['g', { i: eski.i, sil: true }]);
  if (i) L.push(['g', { i, t: simdi(), u: id, n: fark, x: har ? 'Sayım farkı' : 'İlk sayım' }]);
  sayilan.set(id, { i, har, fark, yazilan: n, yazi: !har ? 'Kaydedildi' : fark ? `${Math.abs(fark)} ${fark < 0 ? 'eksik' : 'fazla'} çıktı` : 'Sayım tuttu' });
  if (L.length) yap(...L); else ciz();
}
async function kucult(f) {                              // fotoğrafı 3:4 keser, 360x480 JPEG yapar
  const b = await createImageBitmap(f), c = document.createElement('canvas');
  c.width = 360; c.height = 480;
  const o = Math.max(360 / b.width, 480 / b.height), w = b.width * o, h = b.height * o;
  c.getContext('2d').drawImage(b, (360 - w) / 2, (480 - h) * .3, w, h);
  return c.toDataURL('image/jpeg', .8).split(',')[1];
}
function sekme(t) { tab = t; if (t !== 'stok') { sayim = false; sayilan.clear() } $('toast').hidden = true; ciz(); scrollTo(0, 0) }

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset, id = acik?.id;
  if (d.tab) { sekme(d.tab); if (tab === 'rapor') hazirla().catch(() => {}) }
  else if (b.id === 'gun') { ay = ''; sekme('rapor') }
  else if (b.id === 'sayim' || b.parentElement.id === 'bant') {
    sayim = b.id !== 'sayim' || !sayim; sayilan.clear(); stf = sayim && kacTane('bos') ? 'bos' : ''; sekme('stok');
  }
  else if (d.kat != null) { kat = d.kat; satis() }
  else if (d.stf != null) { stf = d.stf; stok() }
  else if (d.saf != null) { saf = d.saf; rapor() }
  else if (b.id === 'kap') kapat();
  else if (b.id === 'yeni') ac('urun', null);
  else if (b.id === 'sifre') ac('sifre');
  else if (b.id === 'cik') ac('cik');
  else if (d.u) ac('sat', d.u);
  else if (d.mal) ac('mal', d.mal);
  else if (d.ed) ac('urun', d.ed);
  else if (d.s) ac('kayit', d.s);
  else if (d.ver) { const p = $('sp'); if (p.value === '' || !p.reportValidity()) return p.focus(); satVer(id, d.ver, +p.value) }
  else if ('sor' in d) { const i = yeniNo(); kapat(); yap(['q', { i, t: simdi(), u: id }]); bildir('Kaydedildi, raporda görünür: ' + ad(U(id)), () => yap(['q', { i, sil: true }])) }
  else if (d.hiz) { $('gn').value = d.hiz; malYaz(+d.hiz) }
  else if (d.gs) { const g = S.g.find(g => g.i === d.gs); yap(['g', { i: g.i, sil: true }]); bildir('Giriş silindi: ' + ad(U(g.u)), () => yap(['g', { ...g, sil: false }])) }
  else if ('iade' in d) {
    const s = S.s.find(s => s.i === id);
    kapat();
    if (!s) return bildir('Bu kayıt başka bir cihazdan silinmiş.');
    yap(['s', d.iade ? { i: id, d: d.iade, o: s.d } : { i: id, d: s.o ?? (s.k === 'O' ? 'Teslim edildi' : '') }]);
    bildir(!d.iade ? 'İade geri alındı: ' + ad(U(s.u)) : d.iade === 'İade: kusurlu' ? 'Kusurlu iade alındı, stoğa eklenmedi: ' + ad(U(s.u)) : `İade alındı: ${ad(U(s.u))}. Kalan ${H.get(s.u)?.kal}`, () => yap(['s', { i: id, d: s.d, o: s.o }]));
  }
  else if ('ks' in d) {
    const s = S.s.find(s => s.i === id);
    kapat();
    if (s) { yap(['s', { i: id, sil: true }]); bildir('Kayıt silindi: ' + ad(U(s.u)), () => yap(['s', { ...s, sil: false }])) }
  }
  else if ('us' in d) {
    const v = U(id), G = S.g.filter(g => g.u === id);
    kapat();
    yap(['v', { id, sil: true }], ...G.map(g => ['g', { i: g.i, sil: true }]));
    bildir('Ürün silindi: ' + ad(v), () => yap(['v', { ...v, sil: false }], ...G.map(g => ['g', { ...g, sil: false }])));
  }
  else if ('cik' in d) { kapat(); cik() }
});

$('d').addEventListener('submit', async e => {
  e.preventDefault();
  const { tip, id } = acik;
  if (tip === 'mal') {
    const n = Math.trunc(+$('gn').value), x = $('gx').value.trim(), i = yeniNo(), { har } = H.get(id);
    if (har ? !n : n < 0) return $('gn').focus();
    kapat();
    yap(['g', { i, t: simdi(), u: id, n, x }]);
    bildir(har ? `${ad(U(id))}: ${n > 0 ? '+' : ''}${n}. Stok ${H.get(id).kal} oldu.` : `${ad(U(id))}: stok ${n} olarak girildi.`, () => yap(['g', { i, sil: true }]));
  }
  if (tip === 'urun') {
    const f = $('ff').files[0], a = { n: $('fn').value.trim(), c: $('fc').value.trim(), k: $('fk').value, p: +$('fp').value, m: $('fm').value === '' ? null : +$('fm').value, o: $('fo').checked };
    if (S.v.some(v => v.id !== id && kucuk(ad(v)) === kucuk(ad(a)))) {
      $('fn').setCustomValidity('Bu ürün ve renk zaten var.');
      $('fn').reportValidity();
      $('fn').oninput = $('fc').oninput = () => $('fn').setCustomValidity('');
      return;
    }
    if (f) try { a.foto = await kucult(f) } catch { return bildir('Bu fotoğraf açılamadı. JPG ya da PNG dene.') }
    kapat();
    yap(['v', id ? { id, ...a } : { id: 'y' + yeniNo(), s: '', f: 0, z: Math.min(1, ...S.v.map(v => v.z)) - 1, ...a }]);
    bildir(id ? 'Kaydedildi: ' + ad(a) : ad(a) + ' eklendi. Adedini "Mal ekle" ile gir.');
  }
  if (tip === 'kayit') {
    const s = S.s.find(s => s.i === id), a = { i: id, k: $('ky').value, p: +$('kp').value, d: $('kd').value, no: $('kn').value.trim() };
    kapat();
    if (!s) return bildir('Bu kayıt başka bir cihazdan silinmiş.');
    yap(['s', a]);
    bildir('Kaydedildi: ' + ad(U(s.u)));
  }
  if (tip === 'sifre') {
    const h = t => $('sh').textContent = t, b = e.target.querySelector('.ana');
    if ($('s1').value !== $('s2').value) return h('Yeni şifreler aynı değil.');
    b.disabled = true;
    try {
      const y = await cagir({ is: 'sifre', oturum: oturum.anahtar, eski: $('s0').value, yeni: $('s1').value });
      if (y.hata) h(y.hata === 'sifre' ? 'Şimdiki şifre yanlış.' : KAPI[y.hata] || KAPI.ag);
      else { kapat(); bildir('Şifre değişti.') }
    } catch { h(KAPI.ag) }
    b.disabled = false;
  }
});
$('d').addEventListener('input', e => { if (e.target.id === 'gn') malYaz(Math.trunc(+e.target.value)) });
$('liste').addEventListener('change', e => {
  const id = e.target.dataset.say, n = Math.trunc(+e.target.value);
  if (id && e.target.value !== '' && e.target.reportValidity()) sayimYaz(id, n);
});
$('liste').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.dataset.say) return;
  const K = [...$('liste').querySelectorAll('[data-say]')], s = K[K.indexOf(e.target) + 1];
  s ? s.focus() : e.target.blur();
});
// Fare tekerleği seçili sayı kutusunu fark ettirmeden değiştirmesin.
addEventListener('wheel', () => { if (document.activeElement?.type === 'number') document.activeElement.blur() }, { passive: true });
$('ara').oninput = satis;
$('ay').onchange = e => { ay = e.target.value; rapor() };

/* ---------- Excel: bütün aylar, her zaman aynı defter ---------- */
let paket;
const hazirla = () => paket ??= Promise.all([fetch('excel-sablon.json').then(r => r.text()), fetch('logo.png').then(r => r.arrayBuffer())]).catch(e => { paket = null; throw e });
async function resim(id) {
  const v = U(id);
  if (!v.f) return null;
  const r = await fetch(v.f === 1 ? `kucuk/${id}.jpg` : fotoAdresi(v));
  return r.ok ? r.arrayBuffer() : null;
}
async function defter() {
  const [sablon, logo] = await hazirla(), sira = new Intl.Collator('tr'), z = cihazSaatiyle;
  return FeinExcel.yap({
    sablon: JSON.parse(sablon), logo, JSZip: self.JSZip, resim, ornek: false, simdi: z(simdi()),
    urunler: [...S.v].sort((a, b) => sira.compare(a.n, b.n) || sira.compare(a.c, b.c)).map(v => ({ id: v.id, ad: v.n, renk: v.c, site: v.s, bas: null, fiyat: v.p, maliyet: v.m })),
    girisler: S.g.filter(g => U(g.u)).map(g => ({ t: z(g.t), id: g.u, n: g.n, not: g.x })),
    satislar: S.s.filter(s => U(s.u)).map(s => ({ t: z(s.t), id: s.u, k: s.k, n: s.n, liste: s.l, fiyat: s.p, maliyet: mal(s), durum: s.d, no: s.no, not: s.x }))
  });
}
$('xls').onclick = async () => {
  const b = $('xls');
  if (!self.JSZip || !self.FeinExcel) return bildir('Excel parçası yüklenemedi. İnterneti kontrol edip sayfayı yenile.');
  b.disabled = true; b.textContent = 'Hazırlanıyor';
  try {
    await Promise.race([esitle(), new Promise(r => setTimeout(r, 6000))]);
    const u = URL.createObjectURL(await defter()), a = document.createElement('a'), t = simdi();
    a.href = u; a.download = `Fein satış ve stok ${gunay(t)} ${yt(t).getUTCFullYear()}.xlsx`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 6e4);
    if (hataSay) bildir('Bağlantı yok. Excel bu cihazdaki son kayıtlarla hazırlandı.');
  } catch (e) { bildir(/^Excel|geçti/.test(e?.message) ? e.message : 'Excel indirilemedi. Tekrar dene.') }
  b.disabled = false; b.textContent = 'Excel indir';
};

/* ---------- Giriş, ilk kurulum, çıkış ---------- */
const KAPI = {
  sifre: 'Şifre yanlış.', kisa: 'Şifre en az 8 karakter olsun.', bekle: 'Çok fazla yanlış deneme oldu. 15 dakika sonra tekrar dene.',
  kod: 'Bu kurulum linki kullanılmış ya da süresi geçmiş. Şifren varsa buradan gir.', ag: 'Bağlanamadı. İnterneti kontrol edip tekrar dene.'
};
let kur = /^#kur=([0-9a-f]{32})$/.exec(location.hash)?.[1];
function kapiyiAc(mesaj = '') {
  if ($('d').open) kapat();
  $('toast').hidden = true; $('uyg').hidden = true; $('kapi').hidden = false;
  $('k-baslik').textContent = kur ? 'Şifreni belirle' : 'Stok ekranı';
  $('k-aciklama').textContent = kur ? 'Tablette ve telefonda bu şifreyle girilir. En az 8 karakter olsun.' : '';
  $('k-ad').textContent = kur ? 'Yeni şifre' : 'Şifre';
  $('k-s1').autocomplete = kur ? 'new-password' : 'current-password';
  $('k-tekrar').hidden = !kur; $('k-s2').required = !!kur;
  $('k-dugme').textContent = kur ? 'Kaydet ve aç' : 'Giriş yap';
  $('k-hata').textContent = mesaj;
  $('k-s1').focus();
  if (!kur) cagir({ is: 'durum' }).then(y => { if (!y.kurulu) $('k-aciklama').textContent = 'Bu ekranın şifresi henüz belirlenmedi. Önce kurulum linkiyle aç.' }).catch(() => {});
}
$('k-goster').onclick = e => {
  const ac = $('k-s1').type === 'password';
  $('k-s1').type = $('k-s2').type = ac ? 'text' : 'password';
  e.target.textContent = ac ? 'Şifreyi gizle' : 'Şifreyi göster';
};
$('k-form').addEventListener('submit', async e => {
  e.preventDefault();
  const s = $('k-s1').value, h = t => $('k-hata').textContent = t, b = $('k-dugme');
  if (kur && s.length < 8) return h(KAPI.kisa);
  if (kur && s !== $('k-s2').value) return h('İki şifre aynı değil.');
  b.disabled = true; h('');
  try {
    const y = await cagir(kur ? { is: 'kur', kod: kur, sifre: s } : { is: 'giris', sifre: s });
    if (y.hata === 'kod') { kur = null; history.replaceState(null, '', location.pathname); kapiyiAc(KAPI.kod) }
    else if (y.hata) h(KAPI[y.hata] || KAPI.ag);
    else {
      if (S.yer !== y.yer.kod) { S = bosKayit(y.yer.kod); bekYaz([]) }
      oturum = { anahtar: y.oturum, yer: y.yer };
      depo.koy('oturum', oturum);
      kur = null; history.replaceState(null, '', location.pathname);
      e.target.reset();
      uygulamayiAc();
    }
  } catch { h(KAPI.ag) }
  b.disabled = false;
});
function uygulamayiAc() { $('kapi').hidden = true; $('uyg').hidden = false; tab = 'satis'; ciz(); esitle() }
async function cik() {
  await esitle();
  const n = bek().length;
  if (n) return bildir(`${n} kayıt henüz gönderilmedi. Bağlantı gelince tekrar dene.`);
  if (oturum) try { await cagir({ is: 'cikis', oturum: oturum.anahtar }) } catch {}
  oturum = null; S = bosKayit('TR'); bellek = [];
  ['oturum', 'kayit', 'kuyruk'].forEach(depo.sil);
  kapiyiAc();
}
addEventListener('hashchange', () => location.reload());
addEventListener('resize', () => { if (!$('uyg').hidden) bant() });

if (oturum && !kur) uygulamayiAc(); else kapiyiAc();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
