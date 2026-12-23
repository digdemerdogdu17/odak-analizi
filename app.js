// Sayfa: dosya seçimi, sonuçların çizimi, indirme
import { acilariEkle, skorla } from "./skor.js";
import { AYAR, RENKLER, SAYIM_AD, csvOku, incele, isiRengi, olcumCsv, skorCsv, sureYaz } from "./rapor.js";

const $ = (id) => document.getElementById(id);
const el = (ad, ozellik = {}, ...ic) => { const e = Object.assign(document.createElement(ad), ozellik); e.append(...ic); return e; };
const duz = (s) => s.replace(/[<>&]/g, ""); // Plotly yazıyı HTML gibi okur
let kayit = null, isim = {}, gozluklu = new Set(), r = null, iptal = null;

// ---------- Dosya ----------
function goster(yeni) { kayit = yeni; isim = {}; gozluklu = new Set(); $("sonuc").hidden = false; kartlariKur(); ciz(); }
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
    iptal = new AbortController();
    $("durum").hidden = false; $("sonuc").hidden = true;
    const { videoyuIsle } = await import("./olcum.js");
    const s = await videoyuIsle(dosya, Number($("atla").value) || 0, (yazi, oran) => { $("durumYazi").textContent = yazi; $("durumCubuk").style.width = 100 * oran + "%"; }, iptal.signal);
    goster({ ...s, ham: acilariEkle(s.ham), ad: dosya.name });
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
  // ısı haritası
  $("isi").replaceChildren(...r.kisiler.flatMap((k, i) => [el("span", { className: "ad", textContent: k.ad }), el("div", { className: "satir" }, ...r.isi.satir[i].map((s, j) => {
    const kutu = el("i"), b = r.isi.bas[j];
    kutu.style.background = `rgb(${isiRengi(s)})`;
    kutu.onpointerenter = kutu.onclick = () => { $("isiBilgi").textContent = `${k.ad}, ${sureYaz(b)}–${sureYaz(b + r.isi.dilim)}: ${Number.isNaN(s) ? "yüz ölçülemedi" : "skor " + s.toFixed(0)}`; };
    return kutu;
  }))]), el("span"), el("div", { className: "saat" }, ...[0, 0.25, 0.5, 0.75, 1].map((o) => el("span", { textContent: sureYaz(r.isi.bas[0] + o * r.isi.dilim * r.isi.bas.length) }))));
  liste("ozetListe", r.ozet);
  liste("dususListe", r.dususYazi.length ? r.dususYazi : ["Belirgin bir düşüş yok."]);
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
      data = await pdfYap(r, kayit.foto, await Plotly.toImage({ data: iz, layout: { ...duzen, width: 1200, height: 600 } }, { format: "png", width: 1200, height: 600, scale: 1.6 }));
      filename = "odak_raporu.pdf";
    } else [filename, data] = tur === "skor" ? ["skorlar.csv", new Blob([skorCsv(r.kisiler)], { type: "text/csv" })] : ["olcumler.csv", new Blob([olcumCsv(kayit.ham)], { type: "text/csv" })];
    await (await indirici).save({ filename, data });
    bilgi(`${filename} hazır.`);
  } catch (h) { console.error(h); bilgi("İndirilemedi ya da iptal edildi."); }
};
$("kopyala").onclick = async () => {
  const m = ["ÖZET RAPOR", ...r.ozet.map((x) => "• " + x), "", "SKOR NEREDE, NEDEN DÜŞTÜ?", ...r.dususYazi.map((x) => "• " + x), "", "YANLIŞ ALARM OLABİLECEK YERLER", ...r.notlar.map((x) => "• " + x)].join("\n");
  try { await navigator.clipboard.writeText(m); $("indirBilgi").textContent = "Kopyalandı."; } catch { $("indirBilgi").textContent = "Tarayıcı kopyalamaya izin vermedi."; }
};

// ---------- Açılış: sayfa güncellenirse açık olan sonuç kaybolmasın ----------
const hot = window.claude?.hot;
hot?.snapshot?.(() => (kayit && !kayit.ad.startsWith("Örnek") ? { kayit: { ...kayit, ham: olcumCsv(kayit.ham) }, isim, gozluklu: [...gozluklu], ayar: ["bas", "goz", "agiz"].map((k) => $(k).value), kal45: $("kal45").checked } : {}));
function basla(d) {
  if (!d?.kayit) return ornekAc().catch((e) => hata(e.message));
  kayit = { ...d.kayit, ham: acilariEkle(csvOku(d.kayit.ham)) };
  isim = d.isim; gozluklu = new Set(d.gozluklu);
  ["bas", "goz", "agiz"].forEach((k, i) => { $(k).value = d.ayar[i]; });
  $("kal45").checked = d.kal45; $("kalTum").checked = !d.kal45;
  $("sonuc").hidden = false; kartlariKur(); ciz();
}
if (hot?.ready) hot.ready(basla); else basla(hot?.data);
