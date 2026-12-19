/* Tabletteki kayıtlardan "Fein satış ve stok defteri"ni doldurur.
   Sayfa düzeni ve formüller excel-sablon.json'da durur; burası yalnız verileri ve
   formüllerin önizlemede görünen sonuçlarını yazar. Excel dosyayı açınca her şeyi yeniden hesaplar. */
self.FeinExcel=(()=>{
const AY=['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
const AYLAR=Array.from({length:13},(_,k)=>({y:k?2027:2026,m:k?k-1:11})),isim=a=>AY[a.m]+' '+a.y;
const N=13,P0=6,URUN=120,SATIS=500,GIRIS=400;                       // sablondaki satir sinirlari
const esc=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const kol=n=>{let s='';for(n++;n;n=(n-1)/26|0)s=String.fromCharCode(65+(n-1)%26)+s;return s};
const gun=t=>{const d=new Date(t);return Math.round((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-Date.UTC(1899,11,30))/864e5)};
const saat=t=>{const d=new Date(t);return(d.getHours()*60+d.getMinutes())/1440};
const aySira=t=>{const d=new Date(t);return(d.getFullYear()-2026)*12+d.getMonth()-11};
const elle=v=>({v});                                                 // formulun yerine deger yazar
const top=(a,f=x=>x)=>a.reduce((s,x)=>s+f(x),0);

function satirDoldur(x,D){
  return x.replace(/<c r="([A-Z]+)(\d+)"( s="\d+")?(?: t="\w+")?(?:\/>|>([\s\S]*?)<\/c>)/g,(m,c,r,s='',ic='')=>{
    let d=D[c];if(d===undefined)return m;
    const f=d&&typeof d==='object'?(d=d.v,''):(ic.match(/<f>[\s\S]*?<\/f>/)||[''])[0],h=`<c r="${c+r}"${s}`;
    if(d===''||d==null)return f?`${h} t="str">${f}<v></v></c>`:`${h}/>`;
    if(typeof d==='number')return`${h}>${f}<v>${d}</v></c>`;
    return f?`${h} t="str">${f}<v>${esc(d)}</v></c>`:`${h} t="inlineStr"><is><t xml:space="preserve">${esc(d)}</t></is></c>`;
  });
}
function sayfaKur(s,D,degis=x=>x){
  const o=[s.bas];
  for(const[a,b,t]of s.satir)for(let r=a;r<=b;r++){
    let x=a===b?t:t.replaceAll('§',r).replaceAll('¶',r-1).replace('‡',r-129);
    if(D[r])x=satirDoldur(x,D[r]);
    o.push(degis(x,r));
  }
  return o.join('')+s.son;
}

/* urunler: {id,ad,renk,site,bas(null|adet),fiyat,maliyet(null|TL)}; girisler: {t,id,n,not};
   satislar: {t,id,k:'D'|'O',n,liste,fiyat,maliyet,durum,no,not}; resim(id) -> ArrayBuffer|null */
async function yap({sablon,JSZip,urunler,girisler,satislar,ornek,resim,logo,simdi=Date.now()}){
  if(urunler.length>URUN)throw Error(`Excel en fazla ${URUN} çeşit ürün alıyor.`);
  if(girisler.length>GIRIS)throw Error(`Excel en fazla ${GIRIS} mal girişi alıyor.`);
  const parca={},sayfa={};for(const k of sablon)k.tur==='parca'?parca[k.yol]=k.metin:sayfa[k.ad]=k;
  const ad=u=>u.ad+(u.renk?' - '+u.renk:''),I=new Map(urunler.map((u,i)=>[u.id,i])),bos=()=>urunler.map(()=>Array(N).fill(0));
  const dk=bos(),on=bos(),ku=bos(),ci=bos(),ay=AYLAR.map(()=>[]);
  for(const s of[...satislar].sort((a,b)=>a.t-b.t)){const k=aySira(s.t);if(k>=0&&k<N&&I.has(s.id))ay[k].push(s)}
  const uzun=ay.findIndex(a=>a.length>SATIS);if(uzun>=0)throw Error(`${isim(AYLAR[uzun])} ${SATIS} satışı geçti, Excel'e sığmıyor.`);
  const D={};for(const n in sayfa)D[n]={};
  const koy=(n,r,o)=>D[n][r]=Object.assign(D[n][r]||{},o);

  // ay sayfalari
  const ozet=ay.map((L,k)=>{
    const n=isim(AYLAR[k]),g=[],o={ciro:0,adet:0,dk:0,on:0,kar:0,iade:0,bek:0,yok:0,karli:0,gunD:Array(31).fill(0),gunO:Array(31).fill(0)};let say=0;
    L.forEach((s,j)=>{
      const r=P0+j,i=I.get(s.id),liste=Math.max(s.liste??s.fiyat,s.fiyat),ind=(liste-s.fiyat)*s.n,tutar=s.n*s.fiyat,m=s.maliyet>0?s.maliyet:null,kar=m==null?'':tutar-s.n*m;
      const iade=(s.durum||'').startsWith('İade'),gecerli=!iade&&s.durum!=='İptal',bek=['Hazırlanıyor','Kargoda','Ön sipariş'].includes(s.durum);
      if(iade)o.iade+=s.n;if(s.durum==='İade: kusurlu')ku[i][k]+=s.n;if(kar!=='')o.karli++;
      if(gecerli){o.ciro+=tutar;o.adet+=s.n;const d=new Date(s.t).getDate()-1;if(s.k==='O'){o.on+=tutar;on[i][k]+=s.n;o.gunO[d]+=tutar}else{o.dk+=tutar;dk[i][k]+=s.n;o.gunD[d]+=tutar}
        ci[i][k]+=tutar;if(kar==='')o.yok++;else o.kar+=kar}
      if(bek){say++;if(s.durum!=='Kargoda')o.bek++;g.push(s)}
      koy(n,r,{A:j+1,B:gun(s.t),C:saat(s.t),D:s.k==='O'?'Online':'Dükkan',E:ad(urunler[i]),F:s.n,G:elle(liste),H:ind||'',I:tutar,J:m==null?'':elle(m),K:kar,L:s.durum||'',M:s.no||'',N:s.not||'',O:s.n,P:say});
    });
    for(let r=P0+L.length;r<P0+SATIS&&say;r++)koy(n,r,{P:say});
    koy(n,4,{B:o.ciro,D:o.adet,E:o.dk,F:o.on,H:o.karli?o.kar:'-',J:o.iade,L:o.bek,M:o.yok?o.yok+' satışın maliyeti girilmemiş':'',O:o.yok});
    o.bekleyen=g;return o;
  });

  // urunler, stok, urun satislari
  const st=urunler.map((u,i)=>{
    const r=P0+i,gel=top(girisler.filter(g=>g.id===u.id),g=>g.n),f=top(dk[i]),o=top(on[i]),q=top(ku[i]),b=u.bas??'',kal=(u.bas||0)+gel-f-o-q,m=u.maliyet>0?u.maliyet:'',c=top(ci[i]);
    const dur=b===''&&!gel?'Adet girilmedi':kal<0?-kal+' ön sipariş bekliyor':!kal?'Tükendi':kal<=2?'Son '+kal:'Var',deg=kal>0&&m?kal*m:'';
    const x={A:i+1,B:u.ad,C:u.renk||'',D:u.site||'',E:b};for(let k=0;k<N;k++){x[kol(5+k)]=u.fiyat||'';x[kol(19+k)]=m}koy('Ürünler',r,x);
    koy('Stok',r,{B:ad(u),C:u.fiyat||'Fiyat yok',D:u.bas||0,E:gel,F:f,G:o,H:q,I:kal,J:dur,K:deg});
    const z={A:ad(u),B:f+o,C:c};for(let k=0;k<N;k++)z[kol(3+k)]=dk[i][k]+on[i][k];koy('Ürün Satışları',r,z);
    const y={A:ad(u),B:f,C:o,Q:q,AE:c,AS:f+o>0?f+o+c/1e8-r/1e12:0,BG:dur!=='Adet girilmedi'&&kal<=2?1+f+o-r/1e6:0};
    [[3,dk],[17,on],[31,ku],[45,ci]].forEach(([b,M])=>M[i].forEach((v,k)=>y[kol(b+k)]=v));koy('Hesap',r,y);
    return{i,ad:ad(u),adet:f+o,ciro:c,kal,dur,deg,fiyat:u.fiyat||'Fiyat yok'};
  });
  const deg=st.filter(s=>s.deg!=='');
  koy('Stok',4,{B:top(st,s=>Math.max(0,s.kal)),C:st.filter(s=>s.dur==='Tükendi').length,E:st.filter(s=>s.kal>0&&s.kal<3).length,G:top(st,s=>Math.max(0,-s.kal)),J:deg.length?top(deg,s=>s.deg):'-'});
  [...girisler].sort((a,b)=>a.t-b.t).forEach((g,j)=>koy('Mal Girişi',P0+j,{A:j+1,B:gun(g.t),C:ad(urunler[I.get(g.id)]),D:g.n,E:g.not||''}));

  // siparis takibi
  const bek=ozet.flatMap((o,k)=>o.bekleyen.map(s=>({s,k,r:ay[k].indexOf(s)+1}))),bugun=gun(simdi),kac=d=>bek.filter(b=>b.s.durum===d).length;let gec=0;
  bek.slice(0,150).forEach(({s,k,r},j)=>{const g=bugun-gun(s.t),u=s.durum==='Hazırlanıyor'&&g>3||s.durum==='Ön sipariş'&&g>18;gec+=u;
    koy('Sipariş Takibi',P0+j,{A:j+1,B:gun(s.t),C:saat(s.t),D:s.k==='O'?'Online':'Dükkan',E:ad(urunler[I.get(s.id)]),F:s.n,G:s.durum,H:s.no||'',I:s.not||'',J:g,K:u?'Gecikti':'',L:k+1,M:r})});
  koy('Sipariş Takibi',4,{B:kac('Hazırlanıyor'),D:kac('Kargoda'),E:kac('Ön sipariş'),F:gec});

  // ozet
  const T=f=>top(ozet,f),karAy=ozet.filter(o=>o.karli),tk=karAy.length?top(karAy,o=>o.kar):'-',sonAy=Math.max(0,ozet.findLastIndex?.(o=>o.adet)??0);
  koy('Özet',5,{B:T(o=>o.ciro),C:T(o=>o.dk),D:T(o=>o.on),E:tk,F:T(o=>o.adet),G:T(o=>o.iade),H:D.Stok[4].B,I:T(o=>o.bek)});
  koy('Özet',6,{E:T(o=>o.yok)?'Bazı maliyetler eksik':'',H:D.Stok[4].C?D.Stok[4].C+' çeşit tükendi':''});
  ozet.forEach((o,k)=>{const sat=st.map(s=>dk[s.i][k]+on[s.i][k]),e=Math.max(0,...sat);koy('Özet',27+k,{C:o.dk,D:o.on,E:o.ciro,F:o.adet,G:o.iade,H:o.karli?o.kar:'-',I:e?`${st[sat.indexOf(e)].ad}, ${e} adet`:''})});
  koy('Özet',40,{C:T(o=>o.dk),D:T(o=>o.on),E:T(o=>o.ciro),F:T(o=>o.adet),G:T(o=>o.iade),H:tk});
  koy('Özet',42,{G:isim(AYLAR[sonAy])});
  const alindi=new Date(simdi).toLocaleString('tr-TR',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});
  koy('Özet',2,{B:(ornek?'Örnek veriler: satışlar, maliyetler ve stok adetleri gerçek değildir.':alindi+' itibarıyla stok ekranından alındı.')+' Ürün kârı = satış - ürün maliyeti; kargo, kira, reklam ve vergi düşülmemiştir.'});
  koy('Ürünler',3,{B:ornek?"Maliyetler ve eldeki adetler örnektir. Ürün adları ve fiyatlar 19 Aralık 2026'da feintr.com'dan alındı.":alindi+' itibarıyla stok ekranından alındı.'});
  const sec=(r0,c,L)=>L.slice(0,10).forEach((s,j)=>{koy('Özet',r0+j,{B:s.ad,F:s.adet,G:s.kal,H:s.fiyat,I:s.dur});koy('Hesap',165+j,{[c]:s.i+1})});
  sec(61,'B',st.filter(s=>s.adet>0).sort((a,b)=>b.adet-a.adet||b.ciro-a.ciro||a.i-b.i));
  sec(74,'C',st.filter(s=>s.kal<=2&&s.dur!=='Adet girilmedi').sort((a,b)=>b.adet-a.adet||a.i-b.i));
  koy('Hesap',2,{B:Math.max(1,urunler.length)});koy('Hesap',3,{B:sonAy+1});
  for(let g=0;g<31;g++){const y={B:ozet[sonAy].gunD[g],C:ozet[sonAy].gunO[g]};ozet.forEach((o,k)=>{y[kol(3+k)]=o.gunD[g];y[kol(17+k)]=o.gunO[g]});koy('Hesap',130+g,y)}
  {const a={},b={};let t=0;ozet.forEach((o,k)=>{a[kol(3+k)]=o.bekleyen.length;b[kol(3+k)]=t;t+=o.bekleyen.length});koy('Hesap',177,a);koy('Hesap',178,{...b,Q:t})}
  const say=f=>`${urunler.filter(f).length} / ${urunler.length} çeşit`;
  koy('Başla',18,{C:say(u=>u.bas!=null)});koy('Başla',19,{C:say(u=>u.fiyat>0)});koy('Başla',20,{C:say(u=>u.maliyet>0)});

  // grafiklerin ilk gorunen degerleri
  const gor=(yol,seri)=>{let i=0;parca[yol]=parca[yol].replace(/<c:numCache><c:formatCode>General<\/c:formatCode><c:ptCount val="\d+"\/>(?:<c:pt[\s\S]*?<\/c:pt>)*<\/c:numCache>/g,m=>{
    const v=seri(i++);return v?`<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${v.length}"/>${v.map((x,j)=>`<c:pt idx="${j}"><c:v>${x}</c:v></c:pt>`).join('')}</c:numCache>`:m})};
  gor('xl/charts/chart1.xml',i=>[ozet.map(o=>o.dk),ozet.map(o=>o.on)][i]);
  const g31=Array.from({length:31},(_,i)=>i+1);gor('xl/charts/chart2.xml',i=>[g31,ozet[sonAy].gunD,g31,ozet[sonAy].gunO][i]);

  // fotograflar
  const zip=new JSZip(),cap=[],rel=[],foto=new Set();
  await Promise.all(urunler.map(async(u,i)=>{const b=await resim(u.id).catch(()=>null);if(b){foto.add(P0+i);zip.file(`xl/media/image${i+3}.jpeg`,b)}}));
  urunler.forEach((u,i)=>{if(!foto.has(P0+i))return;const E=9525,q=P0+i-1,no=i+1;rel.push(`<Relationship Id="rId${no}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${i+3}.jpeg"/>`);
    cap.push(`<xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>${13*E}</xdr:colOff><xdr:row>${q}</xdr:row><xdr:rowOff>${3*E}</xdr:rowOff></xdr:from><xdr:to><xdr:col>0</xdr:col><xdr:colOff>${54*E}</xdr:colOff><xdr:row>${q}</xdr:row><xdr:rowOff>${58*E}</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${no+1}" name="Foto ${no}" descr="${esc(ad(u))}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId${no}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${41*E}" cy="${55*E}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>`)});
  const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  parca['xl/drawings/drawing3.xml']=`${xml}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${cap.join('')}</xdr:wsDr>`;
  parca['xl/drawings/_rels/drawing3.xml.rels']=`${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel.join('')}</Relationships>`;
  zip.file('xl/media/image1.png',logo);

  // yazdirma alani dolu satirlarda biter, dosya Ozet'te acilir
  const alan=(n,r)=>parca['xl/workbook.xml']=parca['xl/workbook.xml'].replace(new RegExp(`(Print_Area" localSheetId="\\d+">'?${n}'?!\\$A\\$1:\\$[A-Z]+\\$)\\d+`),`$1${r}`);
  ay.forEach((L,k)=>alan(isim(AYLAR[k]),Math.max(30,P0+L.length+1)));
  for(const n of['Stok','Ürün Satışları','Ürünler'])alan(n,P0+urunler.length+1);alan('Mal Girişi',Math.max(30,P0+girisler.length+1));alan('Sipariş Takibi',Math.max(30,P0+bek.length+1));
  parca['xl/workbook.xml']=parca['xl/workbook.xml'].replace('<workbookView ','<workbookView activeTab="1" ');
  sayfa['Başla'].bas=sayfa['Başla'].bas.replace(' tabSelected="1"','');sayfa['Özet'].bas=sayfa['Özet'].bas.replace('<sheetView ','<sheetView tabSelected="1" ');
  for(const n in sayfa)zip.file(sayfa[n].yol,sayfaKur(sayfa[n],D[n],n==='Stok'?(x,r)=>r>=P0&&r<P0+urunler.length?x.replace(/ ht="[\d.]+"/,' ht="46"'):x:undefined));
  for(const y in parca)zip.file(y,parca[y]);
  return zip.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
return{yap};
})();
