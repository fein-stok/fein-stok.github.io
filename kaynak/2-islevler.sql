-- Fein stok: ekranın çağırdığı işlevler. Dışarıdan yalnız api.istek ve api.foto çağrılır.

create or replace function fein.ms(t timestamptz) returns bigint
language sql immutable as $$ select round(extract(epoch from t) * 1000)::bigint $$;

-- Yeni oturum açar, anahtarı bir kez geri verir.
create or replace function fein.oturum_ac(y text) returns jsonb
language plpgsql set search_path = fein, pg_temp as $$
declare a text := encode(gen_random_bytes(32), 'hex');
begin
  insert into oturum (ozet, yer) values (digest(a, 'sha256'), y);
  return jsonb_build_object('tamam', true, 'oturum', a,
    'yer', (select jsonb_build_object('kod', kod, 'ad', ad) from yer where kod = y));
end $$;

-- Tek kullanımlık kurulum kodu üretir: select fein.kurulum_ac('TR');
create or replace function fein.kurulum_ac(y text, sure interval default '7 days') returns text
language plpgsql set search_path = fein, pg_temp as $$
declare a text := encode(gen_random_bytes(16), 'hex');
begin
  delete from kurulum where yer = y;
  insert into kurulum values (digest(a, 'sha256'), y, now() + sure);
  return a;
end $$;

-- Cihazdan gelen tek bir kaydı yazar. Aynı kayıt iki kez gelirse ikinci bir satır açılmaz.
create or replace function fein.uygula(tip text, k jsonb, sr bigint, y text) returns void
language plpgsql set search_path = fein, pg_temp as $$
declare
  no text := coalesce(k->>'i', k->>'id');
  sl boolean := (k->>'sil')::boolean;
  z  timestamptz := to_timestamp((k->>'t')::double precision / 1000);
begin
  if no is null then raise exception 'numarası yok'; end if;
  if z > now() + interval '1 day' then raise exception 'tarihi ileride'; end if;

  if tip = 's' then
    update satis set
      kanal      = coalesce(k->>'k', kanal),
      adet       = coalesce((k->>'n')::int, adet),
      fiyat      = coalesce((k->>'p')::numeric, fiyat),
      maliyet    = case when k ? 'm' then (k->>'m')::numeric else maliyet end,
      durum      = coalesce(k->>'d', durum),
      onceki     = case when k ? 'o' then k->>'o' else onceki end,
      siparis_no = coalesce(k->>'no', siparis_no),
      aciklama   = coalesce(k->>'x', aciklama),
      silindi    = coalesce(sl, silindi),
      surum      = sr
    where id = no and yer = y;
    if not found and sl is not true then
      insert into satis (id, yer, zaman, urun, kanal, adet, liste, fiyat, maliyet, durum, onceki, siparis_no, aciklama, surum)
      values (no, y, z, k->>'u', k->>'k', coalesce((k->>'n')::int, 1), (k->>'l')::numeric, (k->>'p')::numeric,
              (k->>'m')::numeric, coalesce(k->>'d', ''), k->>'o', coalesce(k->>'no', ''), coalesce(k->>'x', ''), sr);
    end if;

  elsif tip = 'g' then
    update giris set
      adet     = coalesce((k->>'n')::int, adet),
      aciklama = coalesce(k->>'x', aciklama),
      silindi  = coalesce(sl, silindi),
      surum    = sr
    where id = no and yer = y;
    if not found and sl is not true then
      insert into giris (id, yer, zaman, urun, adet, aciklama, surum)
      values (no, y, z, k->>'u', (k->>'n')::int, coalesce(k->>'x', ''), sr);
    end if;

  elsif tip = 'q' then
    update soran set silindi = coalesce(sl, silindi), surum = sr where id = no and yer = y;
    if not found and sl is not true then
      insert into soran (id, yer, zaman, urun, surum) values (no, y, z, k->>'u', sr);
    end if;

  elsif tip = 'v' then
    update urun set
      ad         = coalesce(k->>'n', ad),
      renk       = coalesce(k->>'c', renk),
      kategori   = coalesce(k->>'k', kategori),
      fiyat      = coalesce((k->>'p')::numeric, fiyat),
      maliyet    = case when k ? 'm' then (k->>'m')::numeric else maliyet end,
      on_siparis = coalesce((k->>'o')::boolean, on_siparis),
      silindi    = coalesce(sl, silindi),
      surum      = sr
    where id = no;
    if not found and sl is not true then
      insert into urun (id, ad, renk, kategori, fiyat, maliyet, on_siparis, sira, surum)
      values (no, k->>'n', coalesce(k->>'c', ''), k->>'k', (k->>'p')::numeric, (k->>'m')::numeric,
              coalesce((k->>'o')::boolean, false), (select coalesce(min(sira), 1) - 1 from urun), sr);
    end if;
    if k ? 'foto' then
      if substring(decode(k->>'foto', 'base64') from 1 for 3) <> '\xffd8ff'::bytea then
        raise exception 'fotoğraf JPEG değil';
      end if;
      insert into foto values (no, sr, decode(k->>'foto', 'base64'))
        on conflict (urun) do update set surum = excluded.surum, veri = excluded.veri;
      update urun set foto = sr where id = no;
    end if;

  else raise exception 'bilinmeyen tür';
  end if;
end $$;

-- Ekranın tek kapısı. g: {is: 'durum' | 'kur' | 'giris' | 'cikis' | 'sifre' | 'esitle', ...}
create or replace function api.istek(g jsonb) returns jsonb
language plpgsql security definer set search_path = fein, pg_temp as $$
declare
  ne text := g->>'is';
  y text; oz bytea; sr bigint; bas bigint; e jsonb; red jsonb := '[]';
  cok boolean := (select count(*) >= 20 from deneme where zaman > now() - interval '15 minutes');
begin
  if ne = 'durum' then
    return jsonb_build_object('tamam', true, 'kurulu', exists (select 1 from yer where sifre is not null));

  elsif ne = 'kur' then
    if coalesce(length(g->>'sifre'), 0) < 8 then return '{"hata":"kisa"}'; end if;
    delete from kurulum where ozet = digest(coalesce(g->>'kod', ''), 'sha256') and bitis > now() returning kurulum.yer into y;
    if y is null then return '{"hata":"kod"}'; end if;
    update yer set sifre = crypt(g->>'sifre', gen_salt('bf', 10)) where kod = y;
    delete from oturum where yer = y;
    return oturum_ac(y);

  elsif ne = 'giris' then
    if cok then return '{"hata":"bekle"}'; end if;
    select kod into y from yer where sifre = crypt(coalesce(g->>'sifre', ''), sifre);
    if y is null then
      insert into deneme default values;
      delete from deneme where zaman < now() - interval '1 day';
      delete from oturum where son < now() - interval '120 days';
      return '{"hata":"sifre"}';
    end if;
    return oturum_ac(y);
  end if;

  -- Buradan sonrası için geçerli bir oturum gerekir.
  oz := digest(coalesce(g->>'oturum', ''), 'sha256');
  select o.yer into y from oturum o where o.ozet = oz and o.son > now() - interval '120 days';
  if y is null then return '{"hata":"giris"}'; end if;

  if ne = 'cikis' then
    delete from oturum where ozet = oz;
    return '{"tamam":true}';

  elsif ne = 'sifre' then
    if cok then return '{"hata":"bekle"}'; end if;
    if coalesce(length(g->>'yeni'), 0) < 8 then return '{"hata":"kisa"}'; end if;
    update yer set sifre = crypt(g->>'yeni', gen_salt('bf', 10)) where kod = y and sifre = crypt(coalesce(g->>'eski', ''), sifre);
    if not found then
      insert into deneme default values;
      return '{"hata":"sifre"}';
    end if;
    delete from oturum where yer = y and ozet <> oz;
    return '{"tamam":true}';

  elsif ne = 'esitle' then
    update oturum set son = now() where ozet = oz and son < now() - interval '1 hour';
    if jsonb_array_length(coalesce(g->'kayit', '[]')) > 0 then
      -- Bu satır kilidi yazanları sıraya sokar; küçük sayı her zaman önce biter.
      update sayac set n = n + 1 returning n into sr;
      for e in select value from jsonb_array_elements(g->'kayit') loop
        begin
          perform uygula(e->>0, e->1, sr, y);
        exception when others then
          red := red || jsonb_build_object('i', coalesce(e->1->>'i', e->1->>'id'), 'neden', sqlerrm);
        end;
      end loop;
    end if;
    -- Önce sayı, sonra satırlar okunur: arada biten bir yazma bir sonraki soruşta yine gelir.
    select n into sr from sayac;
    bas := coalesce((g->>'son')::bigint, 0);
    return jsonb_build_object('tamam', true, 'son', sr, 'saat', ms(clock_timestamp()), 'red', red,
      'v', (select coalesce(jsonb_agg(case when silindi then jsonb_build_object('id', id, 'sil', true)
              else jsonb_build_object('id', id, 'n', ad, 'c', renk, 'k', kategori, 'p', fiyat, 'm', maliyet,
                                      's', site, 'o', on_siparis, 'f', foto, 'z', sira) end), '[]')
            from urun where surum > bas and (bas > 0 or not silindi)),
      'g', (select coalesce(jsonb_agg(case when silindi then jsonb_build_object('i', id, 'sil', true)
              else jsonb_build_object('i', id, 't', ms(zaman), 'u', urun, 'n', adet, 'x', aciklama) end), '[]')
            from giris where yer = y and surum > bas and (bas > 0 or not silindi)),
      's', (select coalesce(jsonb_agg(case when silindi then jsonb_build_object('i', id, 'sil', true)
              else jsonb_build_object('i', id, 't', ms(zaman), 'u', urun, 'k', kanal, 'n', adet, 'l', liste, 'p', fiyat,
                                      'm', maliyet, 'd', durum, 'o', onceki, 'no', siparis_no, 'x', aciklama) end), '[]')
            from satis where yer = y and surum > bas and (bas > 0 or not silindi)),
      'q', (select coalesce(jsonb_agg(case when silindi then jsonb_build_object('i', id, 'sil', true)
              else jsonb_build_object('i', id, 't', ms(zaman), 'u', urun) end), '[]')
            from soran where yer = y and surum > bas and (bas > 0 or not silindi)));
  end if;

  return '{"hata":"bilinmeyen"}';
end $$;

create or replace function api.foto(no text, sr bigint) returns text
language sql security definer set search_path = fein, pg_temp as $$
  select translate(encode(veri, 'base64'), E'\n', '') from foto where urun = no and surum = sr
$$;
