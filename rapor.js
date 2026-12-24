// Olaylar, düşüş nedenleri ve yazılı özet (rapor.py'nin tarayıcı sürümü)
import { ESNEME_MAR, araliklar, ortalama, ortanca } from "./skor.js";

export const AYAR = {
  esik: 78, // skor bunun altındaysa "dikkatsiz"
  esnemeMar: ESNEME_MAR, esnemeSn: 0.7, // ağız bu kadar açık, en az bu kadar sürerse esneme
  gozOran: 0.50, gozSn: 2, // göz, kişinin normalinin yarısından az açık
  bakma: 0.80, bakmaSn: 2, asagiSn: 3, yokSn: 3, // 1.0 = 25° yana ya da 22° aşağı/yukarı; süreler ilk ve son kare arası
  grupDusus: 0.20, grupSn: 4, // grup skoru normalinin %20 altında
  yumusatmaSn: 10, // grafikte 10 sn'lik kayan ortalama
  ucFark: 12, ucAraSn: 10, // çizgi kişinin normalinin 12 puan altına inerse "düşüş"
};
export const RENKLER = ["#2a78d6", "#1a9c6d", "#c98500", "#4a3aa7", "#e34948", "#d65f8c", "#d9561f", "#008300"];
export const SAYIM_AD = { esneme: "Esnedi", bakma: "Başka yere baktı", asagi: "Aşağı baktı", goz: "Gözlerini kapattı", yok: "Yüzü görünmedi" };
const KISA = { esneme: "esnedi", goz: "gözlerini kapattı", bakma: "başka yere baktı", asagi: "aşağı baktı", yok: "yüzü görünmedi" };
const UZUN = { ...KISA, goz: "gözlerini kapattı (uyukluyor olabilir)", asagi: "aşağı baktı (not alıyor olabilir)", yok: "yüzü görünmedi (dönmüş, eğilmiş ya da kadrajdan çıkmış olabilir)" };

export const sureYaz = (sn) => `${Math.floor(sn / 60)}:${String(Math.floor(sn % 60)).padStart(2, "0")}`; // 75 -> "1:15"
const olcusuz = (s) => s.yuzYok || Number.isNaN(s.skor);
const tam = (x) => x.toFixed(0);
const tekil = (d) => [...new Set(d)];

export function yumusat(d, w) { // ortalanmış kayan ortalama, ölçülemeyen kareler atlanır
  const sag = (w - 1) >> 1, enAz = Math.max(1, Math.floor(w / 4));
  return d.map((_, i) => {
    const p = d.slice(Math.max(0, i + sag - w + 1), i + sag + 1).filter((x) => !Number.isNaN(x));
    return p.length >= enAz ? ortalama(p) : NaN;
  });
}

/** kisiler: [{id, ad, renk, v}] -> rapordaki her şey */
export function incele(kisiler) {
  const a = AYAR, zamanlar = tekil(kisiler.flatMap((k) => k.v.map((s) => s.t))).sort((x, y) => x - y), son = zamanlar.at(-1);
  const w = Math.max(1, Math.round(a.yumusatmaSn / ortanca(zamanlar.slice(1).map((t, i) => t - zamanlar[i])))) || 1;
  const anlik = new Map(zamanlar.map((t) => [t, []]));
  for (const k of kisiler) {
    k.t = k.v.map((s) => s.t);
    k.cizgi = yumusat(k.v.map((s) => s.skor), w);
    k.ort = ortalama(k.v.map((s) => s.skor));
    k.v.forEach((s) => anlik.get(s.t).push(s.skor));
  }
  const grupHam = zamanlar.map((t) => ortalama(anlik.get(t))), grup = yumusat(grupHam, w);

  // ---------- Olaylar ----------
  const olaylar = [];
  for (const k of kisiler) {
    const ekle = (tip, b, s, kisa = KISA[tip], aciklama = UZUN[tip], uzun = false) => olaylar.push({ id: k.id, kim: k.ad, tip, bas: b, bit: s, kisa, aciklama, uzun });
    const v = k.v, esneme = araliklar(k.t, (i) => v[i].mar > a.esnemeMar || v[i].kapaliEsneme, a.esnemeSn);
    for (const [b, s] of esneme) {
      if (v.some((x) => x.kapaliEsneme && x.t >= b && x.t <= s)) ekle("esneme", b, s, "ağzını eliyle kapatıp esnedi", "muhtemelen esnedi (ağzını eliyle kapattı)");
      else ekle("esneme", b, s);
    }
    for (const [b, s] of araliklar(k.t, (i) => v[i].gozOran < a.gozOran && !v[i].asagi, a.gozSn))
      if (!esneme.some(([eb, es]) => b < es + 3 && s > eb - 1.5)) ekle("goz", b, s); // esnerken göz kısılır, sayma
    // baş çok dönünce yüz ölçülemez; bu yüzden "dönük" ve "ölçülemedi" kareleri birlikte aranır
    for (const [b, s] of araliklar(k.t, (i) => v[i].sapma > a.bakma || olcusuz(v[i]), Math.min(a.bakmaSn, a.asagiSn, a.yokSn))) {
      const ic = v.filter((x) => x.t >= b && x.t <= s), oran = (f) => ic.filter(f).length / ic.length;
      // yüz kaybolurken baş yana dönükse kişi kadrajdan çıkmamış, başını çevirmiştir
      const tip = oran(olcusuz) > 0.6 && !ic.some((x) => Math.abs(x.dy) > 25) ? "yok" : oran((x) => x.asagi) > 0.4 ? "asagi" : "bakma";
      if (s - b < a[tip + "Sn"]) continue;
      if (tip === "asagi" && ic.some((x) => x.koruma.includes("uzun_asagi"))) ekle(tip, b, s, "aşağı baktı", "uzun süre aşağı baktı", true); else ekle(tip, b, s);
    }
    for (const [b, s] of araliklar(k.t, (i) => v[i].gozKaydi, 0)) // baş dönüklüğü olarak yazıldıysa tekrar yazılmaz
      if (!olaylar.some((o) => o.id === k.id && ["bakma", "asagi", "yok"].includes(o.tip) && b < o.bit && s > o.bas))
        ekle("bakma", b, s, "gözüyle başka yere baktı", "başı sabitken gözüyle başka yere baktı");
  }
  if (kisiler.length > 1) {
    const g = yumusat(grupHam, Math.max(1, w >> 1)), normal = ortanca(g);
    for (const [b, s] of araliklar(zamanlar, (i) => g[i] < normal * (1 - a.grupDusus), Math.max(a.grupSn, 0.01 * son))) {
      const dusus = (1 - ortalama(g.filter((_, i) => zamanlar[i] >= b && zamanlar[i] <= s)) / normal) * 100;
      olaylar.push({ id: null, kim: "Grup", tip: "grup", bas: b, bit: s, aciklama: `grubun dikkati %${tam(dusus)} düştü` });
    }
  }
  olaylar.sort((x, y) => x.bas - y.bas);
  for (const k of kisiler) {
    k.olay = olaylar.filter((o) => o.id === k.id);
    k.sayim = Object.fromEntries(Object.keys(SAYIM_AD).map((t) => [t, k.olay.filter((o) => o.tip === t).length]));
  }

  // ---------- Skor nerede, neden düştü? ----------
  const yari = a.yumusatmaSn / 2;
  const neden = (k, t) => { // grafikteki nokta 10 sn'lik ortalama olduğu için ±5 sn'ye bakılır
    const ic = k.v.filter((s) => Math.abs(s.t - t) <= yari), kayip = {};
    for (const o of k.olay) if (o.bas <= t + yari && o.bit >= t - yari)
      kayip[o.tip] = (kayip[o.tip] ?? 0) + ic.filter((s) => s.t >= o.bas && s.t <= o.bit).reduce((x, s) => x + 100 - (s.skor || 0), 0);
    const tipler = Object.keys(kayip).sort((x, y) => (y === "esneme") - (x === "esneme") || kayip[y] - kayip[x]);
    if (tipler.length) return tipler.slice(0, 2).map((x) => KISA[x]);
    const pay = [["kısa süre başını çevirdi", 0.37 * ortalama(ic.map((s) => s.hp))], ["gözlerini kıstı", 0.33 * ortalama(ic.map((s) => s.ep))],
      ["konuşuyor olabilir", 0.3 * ortalama(ic.map((s) => s.mp))]];
    return [pay.reduce((x, y) => ((y[1] || 0) > (x[1] || 0) ? y : x))[0]];
  };
  const dususler = [];
  for (const k of kisiler) {
    const c = k.t.map((t, i) => [t, k.cizgi[i]]).filter((x) => !Number.isNaN(x[1])), sinir = ortanca(c.map((x) => x[1])) - a.ucFark, benim = [];
    for (const [t, skor] of [...c].sort((x, y) => x[1] - y[1])) { // en düşükten başlayarak
      if (skor > sinir) break;
      if (benim.every((d) => Math.abs(d.t - t) > a.ucAraSn) && c.every((x) => Math.abs(x[0] - t) > 4 || x[1] >= skor))
        benim.push({ k, t, skor, neden: neden(k, t), esneme: false });
    }
    for (const o of k.olay.filter((x) => x.tip === "esneme")) { // esnemeler düşüş olmasa da listeye girer
      const t = (o.bas + o.bit) / 2, yakin = benim.find((d) => Math.abs(d.t - t) <= yari);
      if (yakin) yakin.esneme = true;
      else if (c.length) benim.push({ k, t, skor: c.reduce((x, y) => (Math.abs(y[0] - t) < Math.abs(x[0] - t) ? y : x))[1], neden: [KISA.esneme], esneme: true });
    }
    dususler.push(...benim);
  }
  const secDusus = (enCok) => [...dususler].sort((x, y) => y.esneme - x.esneme || x.skor - y.skor).slice(0, enCok).sort((x, y) => x.t - y.t);

  // ---------- En dikkatsiz anlar: en uzun süren başta. Kısa süre aşağı bakan not alıyor olabilir, yarışa girmez ----------
  const anlar = kisiler.flatMap((k) => k.olay.filter((o) => o.tip !== "asagi" || o.uzun).map((o) => {
    const kayip = 100 - ortalama(k.v.filter((s) => s.t >= o.bas && s.t <= o.bit).map((s) => s.skor)), sure = Math.max(1, Math.round(o.bit - o.bas));
    return { k, o, anahtar: `${k.id}_${o.tip}_${o.bas}_${o.bit}`, sure, kayip: kayip || 0, yazi: `${sure} saniye boyunca ${o.kisa}`, ne: `${sureYaz(o.bas)}–${sureYaz(o.bit)}` };
  })).sort((x, y) => (y.o.bit - y.o.bas) - (x.o.bit - x.o.bas) || y.kayip - x.kayip);
  // kürsüde herkes en uzun anıyla bir kez yer alır; kayıtta tek kişi varsa onun en uzun üç anı çıkar
  const kursu = (kisiler.length > 1 ? anlar.filter((x, i) => anlar.findIndex((y) => y.k === x.k) === i) : anlar).slice(0, 3);

  // ---------- Yazılı özet ----------
  const ozet = [`Kayıt ${sureYaz(son)} uzunluğunda, ${kisiler.length} kişi takip edildi. Ortalama odak skoru 100 üzerinden ${tam(ortalama(kisiler.flatMap((k) => k.v.map((s) => s.skor))))}.`];
  for (const o of olaylar.filter((x) => x.tip === "grup")) {
    const kim = kisiler.map((k) => [k, tekil(k.olay.filter((x) => x.bas <= o.bit && x.bit >= o.bas).map((x) => KISA[x.tip]))]).filter((x) => x[1].length);
    ozet.push(`${sureYaz(o.bas)} ile ${sureYaz(o.bit)} arasında ${o.aciklama}${kim.length ? ": " + kim.map(([k, t]) => `${k.ad} ${t.join(" ve ")}`).join(", ") : ""}.`);
  }
  const esneme = olaylar.filter((o) => o.tip === "esneme");
  let onceki = -1;
  for (const o of esneme) { // 30 sn içinde farklı kişiler esnediyse
    const yakin = esneme.filter((x) => x.bas >= o.bas && x.bas <= o.bas + 30), kim = tekil(yakin.map((x) => x.id));
    if (kim.length < 2 || o.bas <= onceki) continue;
    onceki = Math.max(...yakin.map((x) => x.bas));
    ozet.push(`${sureYaz(o.bas)} civarında ${kim.length} kişi üst üste esnedi (${tekil(yakin.map((x) => x.kim)).join(", ")}).`);
  }
  for (const k of kisiler) {
    const s = Object.entries(k.sayim).filter((x) => x[1]).sort((x, y) => y[1] - x[1]).map(([t, n]) => `${n} kez ${KISA[t]}`).join(", ");
    ozet.push(`${k.ad}: ortalama ${tam(k.ort)}; ${s || "belirgin bir olay yok"}.`);
  }
  const sirali = kisiler.filter((k) => !Number.isNaN(k.ort)).sort((x, y) => y.ort - x.ort);
  if (sirali.length > 1) ozet.push(`En yüksek ortalama ${sirali[0].ad} (${tam(sirali[0].ort)}), en düşük ${sirali.at(-1).ad} (${tam(sirali.at(-1).ort)}).`);

  // ---------- Yanlış alarm olabilecek yerler ----------
  const alarm = [], notlar = [];
  for (const k of kisiler) {
    const v = k.v.filter((s) => !Number.isNaN(s.skor)), say = (f) => v.filter(f).length;
    const s = { ad: k.ad, sabit: say((x) => x.ear < 0.2), kisisel: say((x) => x.gozOran < a.gozOran), not: say((x) => x.koruma.includes("not_alma")),
      konusma: say((x) => x.koruma.includes("konusma")), yok: 100 * k.v.filter(olcusuz).length / k.v.length };
    alarm.push(s);
    for (const [kod, m] of [[2, "güneş gözlüğü takılıydı; gözü ölçülemedi, skor yalnız kafa ve ağızdan hesaplandı."], [1, "şeffaf gözlük takılıydı; gözü normal şekilde ölçüldü."]]) {
      const ara = araliklar(k.t, (i) => k.v[i].gozluk === kod, 1.5, 5);
      if (ara.length) notlar.push(`${k.ad}: ${ara.map(([b, e]) => `${sureYaz(b)}–${sureYaz(e)}`).join(", ")} arasında ${m}`);
    }
    if (s.sabit >= 10 && s.sabit > 2 * s.kisisel) notlar.push(`${k.ad}: herkese aynı göz eşiği uygulansaydı ${s.sabit} kare "göz kapalı" sayılacaktı, kişiye özel eşikle ${s.kisisel}. Gözlük, göz şekli ya da aşağı bakış olabilir.`);
    if (s.not >= 5) notlar.push(`${k.ad}: ${s.not} karede başı aşağı eğikti; not alıyor olabilir diye skoru daha az düşürüldü.`);
    if (s.konusma >= 5) notlar.push(`${k.ad}: ${s.konusma} karede ağzı biraz açıktı; konuşma sayılıp skoru daha az düşürüldü.`);
    if (s.yok >= 5) notlar.push(`${k.ad}: karelerin yüzde ${tam(s.yok)} kadarında yüzü ölçülemedi (başı çok dönük, eliyle kapalı ya da kadraj dışı).`);
  }
  if (!notlar.length) notlar.push("Belirgin bir yanlış alarm kaynağı bulunmadı.");

  // ---------- Isı haritası: 10 dakikaya kadar 10 sn'lik, daha uzun kayıtta 1 dakikalık dilimler ----------
  const dilim = son <= 600 ? 10 : 60, ilkDilim = Math.floor(zamanlar[0] / dilim), n = Math.floor(son / dilim) - ilkDilim + 1;
  const isi = { dilim, bas: Array.from({ length: n }, (_, i) => (ilkDilim + i) * dilim),
    satir: kisiler.map((k) => Array.from({ length: n }, (_, i) => ortalama(k.v.filter((s) => Math.floor(s.t / dilim) === ilkDilim + i).map((s) => s.skor)))) };

  return { kisiler, zamanlar, son, grup, olaylar, anlar, kursu, secDusus, ozet, alarm, notlar, isi,
    ort: ortalama(kisiler.flatMap((k) => k.v.map((s) => s.skor))),
    anYazi: anlar.slice(0, 10).map((x) => `${x.k.ad} ${x.yazi} (${x.ne})`),
    dususYazi: secDusus(30).map((d) => `${sureYaz(d.t)} – ${d.k.ad} ${d.neden.join(" ve ")} (skor ${tam(d.skor)})`) };
}

const ISI_RENK = [[0, [59, 7, 100]], [0.35, [124, 58, 237]], [0.7, [196, 181, 253]], [1, [245, 243, 255]]]; // koyu = kopmuş
export function isiRengi(skor) {
  if (Number.isNaN(skor)) return [217, 217, 217];
  const x = Math.min(1, Math.max(0, (skor - 40) / 60)), i = ISI_RENK.findIndex(([s]) => x <= s) || 1;
  const [[a, p], [b, q]] = [ISI_RENK[i - 1], ISI_RENK[i]];
  return p.map((v, j) => Math.round(v + (q[j] - v) * (x - a) / (b - a)));
}

// ---------- CSV ----------
const NOKTA = ["nose_tip", "chin", "left_eye_outer", "right_eye_outer", "left_mouth", "right_mouth"].flatMap((n) => [n + "_x", n + "_y"]);
const BASLIK = ["zaman_sn", "kare_no", "kisi_id", "ear", "mar", "kare_w", "kare_h", ...NOKTA];
const EK = ["gozluk", "bebek_x1", "bebek_y1", "bebek_x2", "bebek_y2", "goz_px", "el_agizda"]; // eski ölçüm dosyalarında bunlar yok

export function csvOku(yazi) {
  const [bas, ...satir] = yazi.replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((s) => s.split(","));
  const yer = BASLIK.map((b) => bas.indexOf(b));
  if (yer.some((i, j) => i < 0 && BASLIK[j] !== "kare_no")) throw new Error("Bu dosya siteden indirilen ölçüm dosyasına (olcumler.csv) benzemiyor.");
  const say = (x) => (x === "" || x === undefined ? NaN : Number(x));
  const ekYer = EK.map((b) => bas.indexOf(b));
  return satir.map((s) => {
    const d = yer.map((i) => say(s[i])), [gozluk, x1, y1, x2, y2, gozPx, el] = ekYer.map((i) => say(s[i]));
    return { t: d[0], id: d[2], ear: d[3], mar: d[4], w: d[5], h: d[6], poz: d.slice(7), gozluk, bebek: [x1, y1, x2, y2], gozPx, el };
  }).filter((s) => !Number.isNaN(s.t + s.id));
}
const yaz = (x, n) => (Number.isNaN(x) ? "" : String(+x.toFixed(n)));
export const olcumCsv = (ham) => [[...BASLIK, ...EK].join(","), ...ham.map((s, i) => [yaz(s.t, 2), i, s.id, yaz(s.ear, 4), yaz(s.mar, 4), yaz(s.w, 0), yaz(s.h, 0), ...s.poz.map((p) => yaz(p, 2)), yaz(s.gozluk, 0), ...s.bebek.map((b) => yaz(b, 4)), yaz(s.gozPx, 1), yaz(s.el, 0)].join(","))].join("\n");
export const skorCsv = (kisiler) => "\uFEFF" + ["zaman_sn,kisi,goz_acikligi,agiz_acikligi,yana_donme_derece,asagi_egme_derece,odak_skoru",
  ...kisiler.flatMap((k) => k.v.map((s) => [yaz(s.t, 2), `"${k.ad.replace(/^[=+\-@]/, "'$&").replaceAll('"', '""')}"`, yaz(s.ear, 4), yaz(s.mar, 4), yaz(s.dy, 2), yaz(s.dp, 2), yaz(s.skor, 2)].join(",")))].join("\n");
