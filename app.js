// Sayfa: dosya seçimi, sonuçların çizimi, indirme
import { acilariEkle, skorla } from "./skor.js";
import { AYAR, RENKLER, SAYIM_AD, csvOku, incele, isiRengi, olcumCsv, skorCsv, sureYaz } from "./rapor.js";
import { olcumVerisi } from "./olcum-grafik.js";
import { figur, konfeti } from "./kursu.js";

const $ = (id) => document.getElementById(id);
const el = (ad, ozellik = {}, ...ic) => { const e = Object.assign(document.createElement(ad), ozellik); e.append(...ic); return e; };
const duz = (s) => s.replace(/[<>&]/g, ""); // Plotly yazıyı HTML gibi okur
let kayit = null, isim = {}, gozluklu = new Set(), r = null, iptal = null, olcumKisi = null, kutlandi = false;

// ---------- Dosya ----------
function goster(yeni) { kayit = yeni; kayit.anFoto ??= {}; kutlandi = false; durdur(); isim = {}; gozluklu = new Set(); olcumKisi = null; $("sonuc").hidden = false; kartlariKur(); ciz(); }
const resimMi = (x) => typeof x === "string" && /^data:image\/(jpeg|webp|png);base64,[\w+/=]+$/.test(x);
function kaydiAc(yazi) { // "Sonucu fotoğraflarla kaydet" dosyası
  let d;
  try { d = JSON.parse(yazi); } catch { d = null; }
  if (d?.tur !== "odak-kaydi") throw new Error("Bu dosya siteden kaydedilen bir sonuca (odak_kaydi.json) benzemiyor.");
  const foto = Object.fromEntries(Object.entries(d.foto ?? {}).filter((x) => resimMi(x[1])));
  const anFoto = Object.fromEntries(Object.entries(d.anFoto ?? {}).filter((x) => x[1]?.kareler?.length && x[1].kareler.every(resimMi)));
  goster({ ham: acilariEkle(csvOku(d.ham)), foto, anFoto, kimlik: resimMi(d.kimlik) ? d.kimlik : null, kucuk: (d.kucuk ?? []).map(Number), ad: String(d.ad) });
  isim = Object.fromEntries(Object.entries(d.isim ?? {}).map(([k, x]) => [k, String(x)])); gozluklu = new Set((d.gozluklu ?? []).map(Number));
  kartlariKur(); ciz();
}
const kaydiYaz = () => JSON.stringify({ tur: "odak-kaydi", ad: kayit.ad, ham: olcumCsv(kayit.ham), foto: kayit.foto, anFoto: kayit.anFoto, kimlik: kayit.kimlik, kucuk: kayit.kucuk, isim, gozluklu: [...gozluklu] });
function hata(m) { $("hata").hidden = !m; $("hata").querySelector("p").textContent = m || ""; }

async function ornekAc() {
  const c = await fetch("ornek.csv");
  if (!c.ok) throw new Error("Örnek açılamadı. Sayfayı yenileyin.");
  goster({ ham: acilariEkle(csvOku(await c.text())), foto: {}, kucuk: [], ad: "Örnek: 4 dakikalık gerçek bir Teams toplantısı. Görüntü ve isim içermez." });
}

async function ac(dosya) {
  if (!dosya || iptal) return;
  hata();
  try {
    if (/\.csv$/i.test(dosya.name)) return goster({ ham: acilariEkle(csvOku(await dosya.text())), foto: {}, kucuk: [], ad: dosya.name });
    if (/\.json$/i.test(dosya.name)) return kaydiAc(await dosya.text());
    iptal = new AbortController();
    $("durum").hidden = false; $("sonuc").hidden = true;
    const { videoyuIsle } = await import("./olcum.js");
    const s = await videoyuIsle(dosya, Number($("atla").value) || 0, (yazi, oran) => { $("durumYazi").textContent = yazi; $("durumCubuk").style.width = 100 * oran + "%"; }, iptal.signal);
    goster({ ...s, ham: acilariEkle(s.ham), ad: dosya.name, video: dosya });
  } catch (e) {
    if (e.name !== "AbortError") { console.error(e); hata(e.message || "Beklenmeyen bir hata oldu. Sayfayı yenileyip yeniden deneyin."); }
    $("sonuc").hidden = !kayit;
  } finally {
    iptal = null; $("durum").hidden = true; $("dosya").value = "";
  }
}
$("dosya").onchange = (e) => ac(e.target.files[0]);
$("iptal").onclick = () => iptal?.abort();
$("ornek").onclick = () => { if (!iptal) { hata(); ornekAc().catch((e) => hata(e.message)); } };
addEventListener("dragover", (e) => { e.preventDefault(); $("birak").classList.add("ustunde"); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) $("birak").classList.remove("ustunde"); });
addEventListener("drop", (e) => { e.preventDefault(); $("birak").classList.remove("ustunde"); ac(e.dataTransfer.files[0]); });

// ---------- Kartlar (isim yazarken yeniden kurulmaz, sadece sayılar değişir) ----------
function kartlariKur() {
  const idler = [...new Set(kayit.ham.map((s) => s.id))].sort((a, b) => a - b);
  $("kartlar").replaceChildren(...idler.map((id, i) => {
    const renk = RENKLER[i % RENKLER.length];
    const resim = kayit.foto[id] ? el("img", { src: kayit.foto[id], alt: `Kişi ${id}` }) : el("div", { className: "harf", textContent: id });
    resim.style.borderColor = renk; resim.style.color = renk;
    const ad = el("input", { type: "text", id: `isim${id}`, placeholder: `Kişi ${id}`, maxLength: 30, value: isim[id] ?? "", ariaLabel: `Kişi ${id} için isim`, oninput: () => { isim[id] = ad.value.trim(); cizSonra(); } });
    const goz = el("input", { type: "checkbox", id: `gozluk${id}`, checked: gozluklu.has(id), onchange: () => { gozluklu[goz.checked ? "add" : "delete"](id); ciz(); } });
    const kart = el("div", { className: "kart" }, el("div", { className: "ust" }, resim, el("div", {}, ad, el("div", { className: "skor" }))), el("dl"), el("label", { className: "kucuk" }, goz, "Gözlük takıyor"));
    kart.dataset.id = id;
    return kart;
  }));
  $("kimlikKutu").hidden = !kayit.kimlik;
  if (kayit.kimlik) $("kimlik").src = kayit.kimlik;
  $("kucukUyari").textContent = kayit.kucuk.length ? `Kişi ${kayit.kucuk.join(", ")}: yüz çok küçük (60 pikselden dar), göz ve ağız ölçümü yanıltıcı olabilir.` : "";
}
let bekle;
const cizSonra = () => { clearTimeout(bekle); bekle = setTimeout(ciz, 250); };

// ---------- Sonuçlar ----------
const liste = (id, l) => $(id).replaceChildren(...l.map((m) => el("li", { textContent: m })));
const tablo = (id, bas, satir) => $(id).replaceChildren(el("thead", {}, el("tr", {}, ...bas.map((b) => el("th", { textContent: b })))), el("tbody", {}, ...satir.map((s) => el("tr", {}, ...s.map((h) => el("td", { textContent: h }))))));

function ciz() {
  const agirlik = Object.fromEntries(["bas", "goz", "agiz"].map((k) => [k, Number($(k).value)]));
  for (const k in agirlik) $(k + "Y").textContent = agirlik[k].toFixed(2).replace(".", ",");
  const skorlu = skorla(kayit.ham, { agirlik, kalibrasyon: $("kal45").checked ? 45 : Infinity, gozluklu });
  if (!skorlu.length) { hata("Hiçbir yüz ölçülemedi."); return; }
  const sira = [...$("kartlar").children].map((k) => Number(k.dataset.id));
  r = incele(skorlu.map((k) => ({ ...k, ad: isim[k.id] || `Kişi ${k.id}`, renk: RENKLER[sira.indexOf(k.id) % RENKLER.length] })));
  $("puan").replaceChildren(r.ort.toFixed(0), el("small", { textContent: " / 100" }));
  const dusus = r.olaylar.filter((o) => o.tip === "grup");
  $("bulgu").textContent = r.kisiler.length < 2 ? "Ortalama odak skoru" : dusus.length ? `Grubun dikkati ${dusus.length} kez belirgin düştü: ${dusus.slice(0, 5).map((o) => sureYaz(o.bas)).join(", ")}${dusus.length > 5 ? "…" : ""}` : "Grubun dikkatinde belirgin bir düşüş yok";
  $("kaynak").textContent = kayit.ad;
  for (const kart of $("kartlar").children) {
    const k = r.kisiler.find((x) => x.id === Number(kart.dataset.id));
    kart.querySelector(".skor").replaceChildren(k ? k.ort.toFixed(0) : "–", el("small", { textContent: k ? " / 100 ortalama" : " ölçülemedi" }));
    kart.querySelector("dl").replaceChildren(...Object.entries(k?.sayim ?? {}).flatMap(([t, n]) => [el("dt", { textContent: SAYIM_AD[t], className: n ? "" : "sifir" }), el("dd", { textContent: `${n} kez`, className: n ? "" : "sifir" })]));
  }
  grafikCiz();
  olcumSecimi();
  olcumCiz();
  // ısı haritası
  $("isi").replaceChildren(...r.kisiler.flatMap((k, i) => [el("span", { className: "ad", textContent: k.ad }), el("div", { className: "satir" }, ...r.isi.satir[i].map((s, j) => {
    const kutu = el("i"), b = r.isi.bas[j];
    kutu.style.background = `rgb(${isiRengi(s)})`;
    kutu.onpointerenter = kutu.onclick = () => { $("isiBilgi").textContent = `${k.ad}, ${sureYaz(b)}–${sureYaz(b + r.isi.dilim)}: ${Number.isNaN(s) ? "yüz ölçülemedi" : "skor " + s.toFixed(0)}`; };
    return kutu;
  }))]), el("span"), el("div", { className: "saat" }, ...[0, 0.25, 0.5, 0.75, 1].map((o) => el("span", { textContent: sureYaz(r.isi.bas[0] + o * r.isi.dilim * r.isi.bas.length) }))));
  liste("ozetListe", r.ozet);
  liste("dususListe", r.dususYazi.length ? r.dususYazi : ["Belirgin bir düşüş yok."]);
  kursuCiz();
  sahneKur();
  anlariTopla();
  liste("notListe", r.notlar);
  tablo("alarm", ["Kişi", "Göz kapalı (herkese aynı eşik)", "Göz kapalı (kişiye özel)", "Not alma sayılan kare", "Konuşma sayılan kare", "Ölçülemeyen"], r.alarm.map((s) => [s.ad, s.sabit, s.kisisel, s.not, s.konusma, `%${s.yok.toFixed(0)}`]));
  $("olaySayi").textContent = r.olaylar.length;
  tablo("olaylar", ["Kim", "Başlangıç", "Bitiş", "Ne oldu"], r.olaylar.map((o) => [o.kim, sureYaz(o.bas), sureYaz(o.bit), o.aciklama]));
}
for (const k of ["bas", "goz", "agiz"]) $(k).oninput = cizSonra;
$("kalTum").onchange = $("kal45").onchange = () => ciz();

// ---------- Grafik ----------
const ISARET = { esneme: ["circle", "Esneme"], goz: ["square", "Göz kapalı"], bakma: ["triangle-right", "Başka yere bakma"], asagi: ["triangle-down", "Aşağı bakma"], yok: ["x", "Yüz görünmedi"] };

function grafikVerisi(genislik) {
  const dk = (t) => t / 60, iz = [], yazi = [], sekil = [], kisi = r.kisiler, dar = genislik < 620, ilk = r.zamanlar[0], sure = r.son - ilk;
  const bosluk = (d) => d.map((x) => (Number.isNaN(x) ? null : x));
  for (const k of kisi) iz.push({ x: k.t.map(dk), y: bosluk(k.cizgi), name: duz(k.ad), mode: "lines", line: { width: 1.6, color: k.renk }, hovertemplate: "%{y:.0f}" });
  if (kisi.length > 1) iz.push({ x: r.zamanlar.map(dk), y: bosluk(r.grup), name: "Grup ortalaması", mode: "lines", line: { width: 4, color: "#2E1065" }, hovertemplate: "%{y:.0f}" });
  for (const o of r.olaylar) if (o.tip === "grup") sekil.push({ type: "rect", yref: "paper", y0: 0, y1: 1, x0: dk(o.bas), x1: dk(o.bit), fillcolor: "red", opacity: 0.12, line: { width: 0 } });
  sekil.push({ type: "line", xref: "paper", x0: 0, x1: 1, y0: AYAR.esik, y1: AYAR.esik, line: { dash: "dot", width: 1, color: "gray" } });
  const satirY = (id) => -7 - 7 * kisi.findIndex((k) => k.id === id); // olaylar alttaki şeritte, her kişi bir satır
  for (const k of kisi) yazi.push({ xref: "paper", x: -0.01, y: satirY(k.id), text: duz(k.ad.length > 11 ? k.ad.slice(0, 10) + "…" : k.ad), showarrow: false, xanchor: "right", font: { size: 11, color: k.renk } });
  for (const [tip, [symbol, ad]] of Object.entries(ISARET)) {
    const o = r.olaylar.filter((x) => x.tip === tip);
    if (!o.length) continue;
    iz.push({ x: o.map((x) => dk((x.bas + x.bit) / 2)), y: o.map((x) => satirY(x.id)), mode: "markers", showlegend: false, legendgroup: tip, marker: { size: 10, symbol, color: o.map((x) => kisi.find((k) => k.id === x.id).renk) },
      text: o.map((x) => `${duz(x.kim)}: ${x.aciklama} (${sureYaz(x.bas)}–${sureYaz(x.bit)})`), hovertemplate: "%{text}<extra></extra>" });
    iz.push({ x: [null], y: [null], mode: "markers", name: ad, legendgroup: tip, marker: { size: 10, symbol, color: "#666" } });
  }
  // düşüş nedenleri: çizgilerin altındaki boş alana, üst üste binmeden
  const enAlt = Math.min(...kisi.flatMap((k) => k.cizgi.filter((x) => !Number.isNaN(x)))), ust = Math.max(enAlt - 6, 30), yerler = [];
  for (const d of r.secDusus(dar ? 4 : 12)) {
    const m = duz(`${d.k.ad} ${d.neden[0]}`), en = sure * (6.4 * m.length + 10) / (genislik - 110);
    const x = Math.min(Math.max(d.t, ilk + en / 2), r.son - en / 2);
    let y = ust;
    while (y > 6 && yerler.some((e) => Math.abs(x - e.x) < (en + e.en) / 2 && Math.abs(y - e.y) < 5)) y -= 5;
    yerler.push({ x, y, en });
    iz.push({ x: [dk(d.t), dk(x)], y: [d.skor, y + 2.5], mode: "lines", showlegend: false, hoverinfo: "skip", line: { width: 1, color: d.k.renk, dash: "dot" } });
    iz.push({ x: [dk(d.t)], y: [d.skor], mode: "markers", showlegend: false, marker: { size: 8, color: d.k.renk, line: { width: 1.5, color: "white" } }, text: [`${sureYaz(d.t)} ${m} (skor ${d.skor.toFixed(0)})`], hovertemplate: "%{text}<extra></extra>" });
    yazi.push({ x: dk(x), y, text: m, showarrow: false, font: { size: 11, color: d.k.renk }, bgcolor: "rgba(255,255,255,0.85)", borderpad: 1 });
  }
  return [iz, { shapes: sekil, annotations: yazi, hovermode: "closest", font: { family: "system-ui, sans-serif", color: "#2E1065" }, paper_bgcolor: "#fff", plot_bgcolor: "#fff",
    margin: { t: 10, b: 40, l: 78, r: 10 }, legend: { orientation: "h", y: dar ? -0.1 : -0.13, x: 0 }, xaxis: { title: { text: dar ? "" : "Dakika" }, ticksuffix: dar ? " dk" : "", gridcolor: "#EEE8FB", zeroline: false },
    yaxis: { range: [-9 - 7 * kisi.length, 105], tickvals: [0, 25, 50, 75, 100], gridcolor: "#EEE8FB", zeroline: false, title: { text: dar ? "" : "Odak skoru" } } }];
}
const grafikCiz = () => { const g = $("grafik"); return Plotly.react(g, ...grafikVerisi(g.clientWidth || 1100), { responsive: true, displayModeBar: false, scrollZoom: false }); };
let en0 = innerWidth;
addEventListener("resize", () => { if (r && innerWidth !== en0) { en0 = innerWidth; cizSonra(); } });

// ---------- Kafa, göz, ağız grafikleri ----------
function olcumSecimi() {
  if (!r.kisiler.some((k) => k.id === olcumKisi)) olcumKisi = r.kisiler[0].id;
  $("olcumKisi").hidden = r.kisiler.length < 2;
  $("olcumKisi").replaceChildren(...r.kisiler.map((k) => el("label", { className: "kucuk" }, el("input", { type: "radio", name: "olcumKisi", checked: k.id === olcumKisi, onchange: () => { olcumKisi = k.id; olcumCiz(); } }), k.ad)));
}
const olcumCiz = () => { const g = $("olcum"); return Plotly.react(g, ...olcumVerisi(r, r.kisiler.find((k) => k.id === olcumKisi), g.clientWidth || 1100), { responsive: true, displayModeBar: false, scrollZoom: false }); };

// ---------- En dikkatsizler kürsüsü ----------
const avatar = (k, sinif = "") => (kayit.foto[k.id] ? el("img", { src: kayit.foto[k.id], alt: "", className: sinif }) : Object.assign(el("div", { textContent: k.id, className: sinif }), { style: `color:${k.renk}` }));
function kursuCiz() {
  const tek = r.kisiler.length < 2;
  $("anKutu").hidden = $("kursu").hidden = !r.anlar.length;
  $("kursuAciklama").textContent = r.anlar.length ? (tek ? "Kişinin en uzun süren üç dikkatsiz anı." : "Herkes en uzun süren dikkatsiz anıyla yarışır.") : "Kürsüye çıkan olmadı: bu kayıtta dikkatsiz bir an bulunmadı.";
  $("kursu").replaceChildren(...r.kursu.map((x, i) => {
    const li = el("li", { className: `s${i + 1}` }), an = kayit.anFoto[x.anahtar];
    li.innerHTML = figur(i, x.k, kayit.foto[x.k.id], an?.kesik && (an.kareler[an.ana] ?? an.kareler[0]));
    if (an?.kesik) li.kareler = an.kareler;
    li.append(el("div", { className: "basamak" }, el("span", { className: "no", textContent: `${i + 1}.` }), el("b", { textContent: x.k.ad }), el("span", { className: "ne", textContent: x.yazi }), el("span", { className: "an", textContent: x.ne })));
    return li;
  }));
  $("anListe").replaceChildren(...r.anlar.slice(0, 10).map((x, i) => {
    const kare = kayit.anFoto["kare_" + x.anahtar]?.kareler[0];
    return el("li", {}, el("span", { className: "sayi", textContent: i + 1 }), kare ? el("img", { src: kare, alt: "" }) : avatar(x.k, "bos"), el("div", {}, el("b", { textContent: x.k.ad }), x.yazi, el("small", { textContent: x.ne })));
  }));
}
// kürsüdeki fotoğraflar o anın kısa tekrarını oynatır (ileri geri)
const sakin = matchMedia("(prefers-reduced-motion: reduce)");
let adim = 0;
setInterval(() => {
  if (sakin.matches || document.hidden) return;
  adim++;
  for (const li of $("kursu").children) if (li.kareler?.length > 1) {
    const n = li.kareler.length, i = adim % (2 * n - 2);
    li.querySelector("image")?.setAttribute("href", li.kareler[i < n ? i : 2 * n - 2 - i]);
  }
}, 320);
new IntersectionObserver((g) => { if (g[0].isIntersecting && r?.kursu.length && !kutlandi) { kutlandi = true; konfeti($("kursuBolum")); } }, { threshold: 0.6 }).observe($("kursu"));

/** Dikkatsiz anların karelerini videodan keser. Video yoksa (örnek, CSV) numaralar kalır. */
let toplaniyor = false;
async function anlariTopla() {
  if (toplaniyor || !kayit.video) return;
  const benim = kayit, istekler = [];
  const ekle = (x, anahtar, kesilsin) => {
    if (benim.anFoto[anahtar]) return;
    const { kutu: [bx, by, bx1, by1], yuz } = benim.bolge[x.k.id], ic = x.k.v.filter((s) => s.t >= x.o.bas && s.t <= x.o.bit);
    // andaki yüz yerleri: [göz ortası x, y, göz-çene uzaklığı]
    const yer = benim.ham.filter((s) => s.id === x.k.id && s.t >= x.o.bas && s.t <= x.o.bit && !Number.isNaN(s.poz[0])).map(({ poz: p }) => [bx + (p[4] + p[6]) / 2, by + (p[5] + p[7]) / 2, Math.hypot((p[4] + p[6]) / 2 - p[2], (p[5] + p[7]) / 2 - p[3])]);
    if (!yer.length) yer.push([(yuz[0] + yuz[2]) / 2, yuz[1] + 0.35 * (yuz[3] - yuz[1]), 0.6 * (yuz[3] - yuz[1])]);
    const boy = Math.max(yer.map((y) => y[2]).sort((a, b) => a - b)[yer.length >> 1], 0.45 * (yuz[3] - yuz[1])), xs = yer.map((y) => y[0]), ys = yer.map((y) => y[1]);
    const x0 = Math.max(bx, Math.min(...xs) - 1.35 * boy), x1 = Math.min(bx1, Math.max(...xs) + 1.35 * boy), y0 = Math.max(by, Math.min(...ys) - 1.5 * boy), y1 = Math.min(by1, Math.max(...ys) + 1.9 * boy);
    // en belirgin kare: esnemede ağız en açık, gözde en kapalı, bakmada baş en dönük
    const puan = (s) => ({ esneme: s.kapaliEsneme ? 1 - s.gozOran + (s.el === 1) : s.mar, goz: -s.gozOran, bakma: s.sapma, asagi: s.dp })[x.o.tip] ?? 0;
    const en = ic.reduce((a, s) => ((Number.isNaN(puan(s)) ? -9 : puan(s)) > (Number.isNaN(puan(a)) ? -9 : puan(a)) ? s : a), ic[ic.length >> 1]).t;
    // tekrar, anın dışına taşmaz: en belirgin karenin çevresinden en çok 2 saniye
    const b = Math.max(x.o.bas, Math.min(en - 0.8, x.o.bit - 2)), e = Math.min(x.o.bit, b + 2);
    istekler.push({ anahtar, kes: kesilsin, ana: kesilsin ? Math.round(5 * (en - b) / (e - b || 1)) : 0, kutu: [x0, y0, x1 - x0, y1 - y0], zamanlar: kesilsin ? [0, 1, 2, 3, 4, 5].map((f) => b + (e - b) * f / 5) : [en] });
  };
  for (const x of r.kursu) ekle(x, x.anahtar, true);
  for (const x of r.anlar.slice(0, 10)) ekle(x, "kare_" + x.anahtar, false);
  if (!istekler.length) return;
  toplaniyor = true;
  try {
    const { anlariCek } = await import("./olcum.js");
    await anlariCek(benim.video, istekler, (anahtar, x) => { benim.anFoto[anahtar] = x; if (kayit === benim) kursuCiz(); }, () => kayit !== benim);
  } catch (e) { console.error(e); benim.video = null; } finally { toplaniyor = false; }
  if (kayit.video) anlariTopla(); // bu sırada ağırlık ya da kayıt değiştiyse eksikler tamamlanır
}

// ---------- Kaydı 20 saniyede izle ----------
let oynuyor = 0;
function durdur() { cancelAnimationFrame(oynuyor); oynuyor = 0; $("oynat").textContent = "Oynat"; }
function sahneKur() {
  $("sahne").replaceChildren(...r.kisiler.map((k) => el("div", { className: "oyuncu" }, el("div", { className: "balon" }), el("div", { className: "halka" }, avatar(k)), el("b", { textContent: k.ad }), el("div", { className: "puan" }))));
  sahneCiz();
}
function sahneCiz() {
  const ilk = r.zamanlar[0], t = ilk + (r.son - ilk) * $("an").value / 1000;
  $("anSaat").textContent = `${sureYaz(t)} / ${sureYaz(r.son)}`;
  r.kisiler.forEach((k, i) => {
    const [balon, halka, , puan] = $("sahne").children[i].children, j = Math.max(0, k.t.findIndex((x) => x >= t)), s = k.cizgi[j], x = Number.isNaN(s) ? 0 : s, d = Math.min(1, Math.max(0, (x - 40) / 50));
    halka.style.background = `conic-gradient(${k.renk} ${x}%, var(--cizgi) 0)`;
    halka.style.transform = `scale(${0.72 + 0.28 * d})`;
    halka.firstChild.style.filter = `grayscale(${1 - d}) brightness(${0.8 + 0.2 * d})`;
    puan.textContent = Number.isNaN(s) ? "–" : s.toFixed(0);
    const o = k.olay.find((y) => t >= y.bas - 0.5 && t <= y.bit + 0.5); // hızlı oynarken kısa olaylar da okunabilsin
    balon.classList.toggle("var", Boolean(o));
    if (o) balon.textContent = o.kisa;
  });
}
$("an").oninput = () => { durdur(); sahneCiz(); };
$("oynat").onclick = () => {
  if (oynuyor) return durdur();
  if ($("an").value >= 1000) $("an").value = 0;
  $("oynat").textContent = "Durdur";
  let konum = Number($("an").value), once = performance.now();
  oynuyor = requestAnimationFrame(function kare(z) {
    konum += Math.max(0, z - once) / 20; once = z; // 1000 adım = 20 sn
    $("an").value = Math.min(1000, konum);
    sahneCiz();
    if (konum < 1000) oynuyor = requestAnimationFrame(kare); else durdur();
  });
};

// ---------- İndirme ----------
const claudeda = Boolean(window.claude?.use); // claude.ai içinde açıldıysa indirme onun izniyle yapılır
const indirici = claudeda ? window.claude.use("downloads").catch(() => null) : Promise.resolve({
  save: async ({ filename, data }) => {
    const a = el("a", { download: filename, href: URL.createObjectURL(data) });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  },
});
if (claudeda) { $("indir").hidden = true; indirici.then((d) => { $("indir").hidden = !d; }); }
$("indir").onclick = async (e) => {
  const tur = e.target.dataset.tur;
  if (!tur || !r) return;
  const bilgi = (m) => { $("indirBilgi").textContent = m; };
  try {
    let filename, data;
    if (tur === "pdf") {
      bilgi("PDF hazırlanıyor…");
      const [{ pdfYap }, [iz, duzen]] = [await import("./pdf.js"), grafikVerisi(1200)];
      data = await pdfYap(r, kayit.foto, await Plotly.toImage({ data: iz, layout: { ...duzen, width: 1200, height: 600 } }, { format: "png", width: 1200, height: 600, scale: 1.6 }), kayit.anFoto);
      filename = "odak_raporu.pdf";
    } else if (tur === "kayit") {
      if (toplaniyor) return bilgi("Fotoğraflar hâlâ kesiliyor, birkaç saniye sonra yeniden deneyin.");
      [filename, data] = ["odak_kaydi.json", new Blob([kaydiYaz()], { type: "application/json" })];
    } else [filename, data] = tur === "skor" ? ["skorlar.csv", new Blob([skorCsv(r.kisiler)], { type: "text/csv" })] : ["olcumler.csv", new Blob([olcumCsv(kayit.ham)], { type: "text/csv" })];
    await (await indirici).save({ filename, data });
    bilgi(`${filename} hazır.`);
  } catch (h) { console.error(h); bilgi("İndirilemedi ya da iptal edildi."); }
};
$("kopyala").onclick = async () => {
  const m = ["ÖZET RAPOR", ...r.ozet.map((x) => "• " + x), "", "SKOR NEREDE, NEDEN DÜŞTÜ?", ...r.dususYazi.map((x) => "• " + x), "", "EN DİKKATSİZ ANLAR", ...r.anYazi.map((x, i) => `${i + 1}. ${x}`), "", "YANLIŞ ALARM OLABİLECEK YERLER", ...r.notlar.map((x) => "• " + x)].join("\n");
  try { await navigator.clipboard.writeText(m); $("indirBilgi").textContent = "Kopyalandı."; } catch { $("indirBilgi").textContent = "Tarayıcı kopyalamaya izin vermedi."; }
};

// ---------- Açılış: sayfa güncellenirse açık olan sonuç kaybolmasın ----------
const hot = window.claude?.hot;
hot?.snapshot?.(() => (kayit && !kayit.ad.startsWith("Örnek") ? { yazi: kaydiYaz(), ayar: ["bas", "goz", "agiz"].map((k) => $(k).value), kal45: $("kal45").checked } : {}));
function basla(d) {
  if (!d?.yazi) return ornekAc().catch((e) => hata(e.message));
  ["bas", "goz", "agiz"].forEach((k, i) => { $(k).value = d.ayar[i]; });
  $("kal45").checked = d.kal45; $("kalTum").checked = !d.kal45;
  kaydiAc(d.yazi);
}
if (hot?.ready) hot.ready(basla); else basla(hot?.data);
