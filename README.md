# Fein stok ekranı

Dükkandaki tablet ve telefonlar için satış, stok ve rapor ekranı.

- **Ekran:** bu repodaki dosyalar, GitHub Pages'te açılır. İçinde satış, adet, maliyet ya da şifre yoktur.
- **Veritabanı:** Neon projesi `fein-stok`, veritabanı `fein`. Ekran veritabanına `stok` adlı Neon işleviyle bağlanır.
- **Kalan adet** hiçbir yerde yazılı durmaz: girişler eksi satışlar.

## Dosyalar

| Dosya | Ne işe yarar |
| --- | --- |
| `index.html`, `stil.css`, `uygulama.js` | Ekran |
| `excel.js`, `excel-sablon.json`, `jszip.min.js` | Rapordaki Excel |
| `foto/`, `kucuk/` | Siteden alınan ürün fotoğrafları |
| `sw.js` | İnternet yokken sayfanın açılması |
| `kaynak/1-tablolar.sql` ... `3-urunler.sql` | Veritabanının kurulumu, sırayla çalıştırılır |
| `kaynak/kapi.mjs` | Neon'daki `stok` işlevi |

## Şifre

İlk şifre ve unutulan şifre, tek kullanımlık bir linkle belirlenir. Neon'un SQL ekranında:

```sql
select fein.kurulum_ac('TR');
```

Çıkan kodla `<ekranın adresi>#kur=<kod>` açılır. Link 7 gün geçerlidir, bir kere çalışır; yeni şifre belirlenince bütün cihazlar çıkış yapar.
