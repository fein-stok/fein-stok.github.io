-- Fein stok: tablolar. Neon projesi: fein-stok, veritabanı: fein.
-- Kalan adet hiçbir yerde yazılı durmaz; her zaman girişler eksi satışlar diye hesaplanır.

create schema if not exists fein;
create schema if not exists api;
create extension if not exists pgcrypto with schema fein;

-- Her yerin stoğu ayrıdır. Şimdilik yalnız TR var; Avrupa için bir satır daha eklenir.
create table fein.yer (
  kod   text primary key check (kod ~ '^[A-Z]{2}$'),
  ad    text not null,
  sifre text                                   -- bcrypt özeti, şifrenin kendisi durmaz
);

-- Tek kullanımlık kurulum linkleri: şifreyi ilk kez belirlemek ya da unutulunca yenilemek için.
create table fein.kurulum (
  ozet  bytea primary key,
  yer   text not null references fein.yer,
  bitis timestamptz not null
);

create table fein.deneme (zaman timestamptz not null default now());   -- yanlış şifre denemeleri

create table fein.oturum (
  ozet   bytea primary key,                    -- cihazdaki anahtarın özeti
  yer    text not null references fein.yer,
  acildi timestamptz not null default now(),
  son    timestamptz not null default now()
);

-- Her yazma işi bu sayıyı bir artırır. Cihazlar "şu sayıdan sonra ne değişti" diye sorar.
create table fein.sayac (
  tek boolean primary key default true check (tek),
  n   bigint not null
);

create table fein.urun (
  id         text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  ad         text not null check (length(ad) between 1 and 120),
  renk       text not null default '' check (length(renk) <= 60),
  kategori   text not null check (length(kategori) between 1 and 60),
  fiyat      numeric(12,2) not null check (fiyat >= 0),
  maliyet    numeric(12,2) check (maliyet >= 0),
  site       text not null default '',         -- sitede yazan durum
  on_siparis boolean not null default false,
  foto       bigint not null default 0,        -- 0 yok, 1 sayfadaki dosya, üstü fein.foto'daki sürüm
  sira       integer not null default 0,
  silindi    boolean not null default false,
  surum      bigint not null
);
create unique index urun_ad_renk on fein.urun (lower(ad), lower(renk)) where not silindi;

create table fein.foto (
  urun  text primary key references fein.urun,
  surum bigint not null,
  veri  bytea not null check (octet_length(veri) between 100 and 400000)
);

create table fein.giris (                      -- gelen mal, ilk sayım, sayım farkı (eksi olabilir)
  id       text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  yer      text not null references fein.yer,
  zaman    timestamptz not null,
  urun     text not null references fein.urun,
  adet     integer not null check (adet between -9999 and 9999),
  aciklama text not null default '' check (length(aciklama) <= 200),
  silindi  boolean not null default false,
  surum    bigint not null
);

create table fein.satis (
  id         text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  yer        text not null references fein.yer,
  zaman      timestamptz not null,
  urun       text not null references fein.urun,
  kanal      text not null check (kanal in ('D', 'O')),          -- dükkan, online
  adet       integer not null default 1 check (adet between 1 and 999),
  liste      numeric(12,2) not null check (liste >= 0),          -- etiket fiyatı
  fiyat      numeric(12,2) not null check (fiyat >= 0),          -- satılan fiyat
  maliyet    numeric(12,2) check (maliyet >= 0),
  durum      text not null default '' check (durum in
             ('', 'Hazırlanıyor', 'Kargoda', 'Teslim edildi', 'Ön sipariş', 'İptal', 'İade: stoğa döndü', 'İade: kusurlu')),
  onceki     text,                                               -- iadeden önceki durum
  siparis_no text not null default '' check (length(siparis_no) <= 60),
  aciklama   text not null default '' check (length(aciklama) <= 200),
  silindi    boolean not null default false,
  surum      bigint not null
);

create table fein.soran (                      -- tükenmişken soran müşteriler
  id      text primary key check (id ~ '^[a-z0-9-]{1,60}$'),
  yer     text not null references fein.yer,
  zaman   timestamptz not null,
  urun    text not null references fein.urun,
  silindi boolean not null default false,
  surum   bigint not null
);

create index on fein.urun  (surum);
create index on fein.giris (yer, surum);
create index on fein.satis (yer, surum);
create index on fein.soran (yer, surum);

-- Eldeki adet. Adedi hiç girilmemiş ürünlerde kalan boştur.
create view fein.stok as
select y.kod as yer, u.id, u.ad, u.renk, u.fiyat,
       case when g.urun is null and s.urun is null then null
            else coalesce(g.adet, 0) - coalesce(s.adet, 0) end as kalan
from fein.yer y
cross join fein.urun u
left join (select yer, urun, sum(adet) as adet from fein.giris where not silindi group by 1, 2) g
       on g.yer = y.kod and g.urun = u.id
left join (select yer, urun, sum(adet) filter (where durum not in ('İptal', 'İade: stoğa döndü')) as adet
           from fein.satis where not silindi group by 1, 2) s
       on s.yer = y.kod and s.urun = u.id
where not u.silindi;

insert into fein.yer (kod, ad) values ('TR', 'İstanbul');
insert into fein.sayac (n) values (10);
