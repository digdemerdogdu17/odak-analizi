// Kafa, göz ve ağız için ayrı grafikler: skor neden düştü? (olcum_grafik.py'nin tarayıcı sürümü)
import { AYAR, sureYaz } from "./rapor.js";
import { araliklar, ortanca } from "./skor.js";

const SEMBOL = { esneme: "circle", goz: "square", bakma: "triangle-right", asagi: "triangle-down", yok: "x" };
const KIRMIZI = "rgba(220,38,38,0.13)", GRI = "rgba(120,120,120,0.2)";
const satirNo = (o) => (o.tip === "esneme" ? 2 : o.tip === "goz" || o.kisa.includes("gözüyle") ? 1 : 0); // 0 = kafa, 1 = göz, 2 = ağız
// 3 karelik ortanca tek karelik göz kırpmalarını siler, ölçülemeyen yer boş kalır
const cizgiler = (v) => [v.map((s) => 25 * s.sapma), v.map((s) => 100 * s.gozOran), v.map((s) => 100 * s.mar)]
  .map((d) => d.map((x, i) => (Number.isNaN(x) ? null : ortanca(d.slice(Math.max(0, i - 1), i + 2)))));

export function olcumVerisi(r, kisi, genislik) {
  const dar = genislik < 620, sinir = [25 * AYAR.bakma, 100 * AYAR.gozOran, 100 * AYAR.esnemeMar], herkes = r.kisiler.map((k) => cizgiler(k.v));
  const ust = [45, 150, 60].map((enAz, i) => herkes.reduce((x, c) => c[i].reduce((a, y) => Math.max(a, 1.3 * (y ?? 0)), x), enAz)); // ölçek herkes için aynı
  const cizgi = herkes[r.kisiler.indexOf(kisi)], dk = (t) => t / 60, ilk = r.zamanlar[0], son = r.son, iz = [], sekil = [], yazi = [];
  const eksen = (i) => ({ xaxis: "x", yaxis: "y" + (i ? i + 1 : "") }), alan = [[0.73, 0.95], [0.365, 0.585], [0, 0.22]];
  const bant = (i, b, s, renk) => sekil.push({ type: "rect", xref: "x", yref: eksen(i).yaxis, x0: dk(b), x1: dk(Math.max(s, b + 0.4)), y0: 0, y1: ust[i], fillcolor: renk, line: { width: 0 }, layer: "below" });
  const baslik = dar ? ["<b>Kafa:</b> kaç derece dönük", "<b>Göz:</b> açıklık (normaline göre)", "<b>Ağız:</b> açıklık"]
    : [`<b>Kafa:</b> normalinden kaç derece dönük (${sinir[0].toFixed(0)}° üstü: başka yere bakıyor)`, `<b>Göz:</b> kendi normaline göre açıklık (%${sinir[1].toFixed(0)} altı: kapalı)`, `<b>Ağız:</b> açıklığın ağız genişliğine oranı (%${sinir[2].toFixed(0)} üstü: esneme)`];
  const etiket = [[], [], []];
  for (const o of kisi.olay) {
    const n = satirNo(o);
    etiket[n].push([(o.bas + o.bit) / 2, o.tip === "esneme" ? "esnedi" : o.kisa, `${o.aciklama} (${sureYaz(o.bas)}–${sureYaz(o.bit)})`, SEMBOL[o.tip]]);
    if (o.tip === "yok") [0, 1, 2].forEach((i) => bant(i, o.bas, o.bit, GRI)); else bant(n, o.bas, o.bit, KIRMIZI);
  }
  for (const [b, s] of araliklar(kisi.t, (i) => kisi.v[i].gizli && !kisi.v[i].yuzYok, 1.5, 5)) {
    bant(1, b, s, GRI);
    etiket[1].push([(b + s) / 2, "güneş gözlüğü", `güneş gözlüğü takılı, göz ölçülemedi (${sureYaz(b)}–${sureYaz(s)})`, "x"]);
  }
  cizgi.forEach((c, i) => {
    const birim = i ? "%" : "°";
    iz.push({ ...eksen(i), x: kisi.t.map(dk), y: c, mode: "lines", line: { width: 2, color: kisi.renk }, hovertemplate: "%{text}<extra></extra>",
      text: kisi.v.map((s, j) => (c[j] === null ? "" : `${sureYaz(s.t)}: ${i ? "%" : ""}${c[j].toFixed(0)}${i ? "" : birim}` + (i ? "" : `<br>yana ${Math.abs(s.dy).toFixed(0)}°, ${s.dp > 0 ? "aşağı" : "yukarı"} ${Math.abs(s.dp).toFixed(0)}°`))) });
    sekil.push({ type: "line", xref: "paper", x0: 0, x1: 1, yref: eksen(i).yaxis, y0: sinir[i], y1: sinir[i], line: { dash: "dot", width: 1.5, color: "#777" } });
    yazi.push({ xref: "paper", yref: "paper", x: 0, y: alan[i][1] + 0.008, xanchor: "left", yanchor: "bottom", showarrow: false, text: baslik[i], font: { size: 14 } });
    const e = etiket[i].sort((x, y) => x[0] - y[0]);
    let bitis = -1;
    const kisalar = e.map(([t, m]) => { // yazılar üst üste binecekse yalnız işaret kalır
      const yari = (son - ilk) * (3.4 * m.length + 4) / Math.max(200, genislik - 60), sigar = t - yari > bitis && t - yari > ilk && t + yari < son;
      bitis = sigar ? t + yari : Math.max(bitis, t);
      return sigar ? m : "";
    });
    if (e.length) iz.push({ ...eksen(i), x: e.map((x) => dk(x[0])), y: e.map(() => 0.84 * ust[i]), mode: "markers+text", text: kisalar, textposition: "top center", textfont: { size: 11, color: "#444" },
      marker: { size: 9, symbol: e.map((x) => x[3]), color: kisi.renk, line: { width: 1, color: "white" } }, customdata: e.map((x) => x[2]), hovertemplate: "%{customdata}<extra></extra>" });
  });
  const y = (i) => ({ domain: alan[i], range: [0, ust[i]], gridcolor: "#EEE8FB", zeroline: false, nticks: 4, tickprefix: i ? "%" : "", ticksuffix: i ? "" : "°" });
  return [iz, { shapes: sekil, annotations: yazi, showlegend: false, hovermode: "closest", font: { family: "system-ui, sans-serif", color: "#2E1065" }, paper_bgcolor: "#fff", plot_bgcolor: "#fff", margin: { t: 6, b: 42, l: 48, r: 10 },
    xaxis: { range: [dk(ilk), dk(son)], anchor: "y3", title: { text: dar ? "" : "Dakika" }, ticksuffix: dar ? " dk" : "", gridcolor: "#EEE8FB", zeroline: false }, yaxis: y(0), yaxis2: y(1), yaxis3: y(2) }];
}
