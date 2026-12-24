// Videodan kişileri bulma ve yüz ölçümü (bolge_bul.py + yuz_olcumleri.py). Her şey tarayıcıda çalışır, video hiçbir yere gönderilmez.
import { FaceDetector, FaceLandmarker, HandLandmarker, ImageSegmenter } from "./vision_bundle.mjs";
import { POZ, ortanca } from "./skor.js";

const SANIYEDE = 2.5; // saniyede ölçülen kare
const KARE_SAYISI = 30; // kişileri bulmak için videonun 30 farklı anına bakılır
const PARCALAR = [1, 2, 3]; // uzak yüzler için kare 2x2 ve 3x3 parça hâlinde de taranır
const SAG_GOZ = [33, 160, 158, 133, 153, 144], SOL_GOZ = [362, 385, 387, 263, 373, 380];

const IYI_GOZ = 0.56; // bir göz iki gözün toplam genişliğinin %56'sından fazlaysa baş dönüktür, yalnız yakın göz kullanılır
const GOZ_BEBEGI = [[33, 133, 468], [362, 263, 473]]; // sol köşe, sağ köşe, göz bebeği
const AVUC = 9, EL_YAKIN = 0.45; // avuç ortası ağza yüz genişliğinin %45'inden yakınsa "ağzı kapatıyor"
const GOZLUK_BOY = 256; // gözlük modelinin istediği resim boyu

// vision_bundle.mjs içindeki kullanım istatistiği adresi kapatıldı: sayfa dışarıya hiçbir şey göndermez.
let modeller;
export function modelleriYukle() {
  modeller ??= (async () => {
    const ayar = { wasmLoaderPath: new URL("vision_wasm_internal.js", import.meta.url).href, wasmBinaryPath: new URL("vision_wasm_internal.wasm", import.meta.url).href };
    const oku = async (ad) => {
      const c = await fetch(new URL(ad, import.meta.url));
      if (!c.ok) throw new Error(`Yüz tanıma modeli indirilemedi (${ad}).`);
      return new Uint8Array(await c.arrayBuffer());
    };
    const [b, n] = await Promise.all([oku("blaze_face_full_range.tflite"), oku("face_landmarker.task")]);
    const bulucu = await FaceDetector.createFromOptions(ayar, { baseOptions: { modelAssetBuffer: b, delegate: "CPU" }, runningMode: "IMAGE", minDetectionConfidence: 0.5 });
    const nokta = await FaceLandmarker.createFromOptions(ayar, { baseOptions: { modelAssetBuffer: n, delegate: "CPU" }, runningMode: "IMAGE", numFaces: 1, minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5 });
    // el ve gözlük modeli açılamazsa analiz onlarsız devam eder
    const [el, gozluk] = await Promise.all([
      oku("hand_landmarker.task").then((m) => HandLandmarker.createFromOptions(ayar, { baseOptions: { modelAssetBuffer: m, delegate: "CPU" }, runningMode: "IMAGE", numHands: 2, minHandDetectionConfidence: 0.7 })).catch((e) => { console.error(e); return null; }),
      oku("gozluk.onnx").then(gozlukModeli).catch((e) => { console.error(e); return null; }),
    ]);
    return { bulucu, nokta, el, gozluk };
  })().catch((e) => { modeller = undefined; throw e; });
  return modeller;
}

const tuval = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const kes = (kaynak, x, y, w, h, hedef = tuval(w, h)) => {
  hedef.getContext("2d", { willReadFrequently: true }).drawImage(kaynak, x, y, w, h, 0, 0, hedef.width, hedef.height);
  return hedef;
};

function videoyuAc(dosya) {
  return new Promise((tamam, hata) => {
    const v = Object.assign(document.createElement("video"), { muted: true, playsInline: true, preload: "auto" });
    v.onerror = () => hata(new Error("Tarayıcı bu videoyu açamadı. MP4 (H.264) olarak kaydedip yeniden deneyin."));
    v.onloadeddata = () => (v.videoWidth ? tamam(v) : hata(new Error("Bu dosyada görüntü yok.")));
    v.src = URL.createObjectURL(dosya);
  });
}

function git(v, t) { // videoyu t. saniyeye götürür
  return new Promise((tamam, hata) => {
    if (Math.abs(v.currentTime - t) < 1e-3 && v.readyState >= 2) return tamam();
    const sure = setTimeout(() => hata(new Error("Video okunurken takıldı. Sayfayı yenileyip yeniden deneyin.")), 20000);
    v.addEventListener("seeked", () => { clearTimeout(sure); tamam(); }, { once: true });
    v.currentTime = t;
  });
}

function ortusme(a, b) { // ortak alan / küçük olanın alanı
  const en = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), boy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return en <= 0 || boy <= 0 ? 0 : en * boy / Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]));
}

function karedekiYuzler(bulucu, kare) {
  const w = kare.width, h = kare.height, aday = [];
  for (const n of PARCALAR) {
    const pw = Math.floor(w / n * (n > 1 ? 1.25 : 1)), ph = Math.floor(h / n * (n > 1 ? 1.25 : 1)); // parçalar biraz üst üste biner
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const x = n === 1 ? 0 : Math.floor((w - pw) * c / (n - 1)), y = n === 1 ? 0 : Math.floor((h - ph) * r / (n - 1));
      for (const d of bulucu.detect(n === 1 ? kare : kes(kare, x, y, pw, ph)).detections) {
        const k = d.boundingBox;
        aday.push([d.categories[0].score, [x + k.originX, y + k.originY, x + k.originX + k.width, y + k.originY + k.height]]);
      }
    }
  }
  const secilen = [];
  for (const [, k] of aday.sort((a, b) => b[0] - a[0])) if (secilen.every((s) => ortusme(k, s) < 0.4)) secilen.push(k);
  return secilen;
}

const orta = (k) => [(k[0] + k[2]) / 2, (k[1] + k[3]) / 2];
const ortancaKutu = (l) => [0, 1, 2, 3].map((i) => ortanca(l.map((k) => k[i])));

function yuzKes(kare, k) { // kişi kartı için kare fotoğraf
  const w = kare.width, h = kare.height, r = Math.min(0.95 * (k[2] - k[0]), w / 2, h / 2), sinir = (x, a, b) => Math.min(b, Math.max(a, x));
  const [ox, oy] = orta(k), cx = sinir(ox, r, w - r), cy = sinir(oy - 0.1 * r, r, h - r);
  return kes(kare, cx - r, cy - r, 2 * r, 2 * r, tuval(200, 200));
}

async function kisileriBul(v, bas, bulucu, ilerle) {
  const w = v.videoWidth, h = v.videoHeight, son = v.duration - 0.1, kare = tuval(w, h), kisiler = [];
  let ornek = null, enCok = -1;
  for (let i = 0; i < KARE_SAYISI; i++) {
    await git(v, bas + (son - bas) * i / (KARE_SAYISI - 1));
    kes(v, 0, 0, w, h, kare);
    const yuzler = karedekiYuzler(bulucu, kare), bos = new Set(kisiler);
    if (yuzler.length > enCok) { enCok = yuzler.length; ornek = kes(kare, 0, 0, w, h); }
    for (const y of yuzler) {
      let en = null, uzak = Infinity;
      for (const k of bos) {
        const m = ortancaKutu(k.kutular), [a, b] = [orta(m), orta(y)], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (d < 1.5 * Math.max(y[2] - y[0], m[2] - m[0]) && d < uzak) { en = k; uzak = d; } // en fazla 1,5 yüz boyu oynamış olabilir
      }
      if (en) bos.delete(en); else kisiler.push((en = { kutular: [], fotolar: [] }));
      en.kutular.push(y);
      en.fotolar.push(yuzKes(kare, y));
    }
    await ilerle(i / KARE_SAYISI);
  }
  const kalan = kisiler.filter((k) => k.kutular.length >= Math.max(2, 0.2 * KARE_SAYISI)); // karelerin %20'sinden azında görünen sayılmaz
  kalan.forEach((k) => { k.m = ortancaKutu(k.kutular); [k.cx, k.cy] = orta(k.m); k.boy = k.m[2] - k.m[0]; });
  for (const k of kalan) {
    const uc = (i, f) => f(...k.kutular.map((b) => b[i])), p = 0.8 * k.boy;
    let [x0, y0, x1, y1] = [uc(0, Math.min) - p, uc(1, Math.min) - p, uc(2, Math.max) + p, uc(3, Math.max) + p];
    for (const o of kalan) if (o !== k) { // bölge komşuya taşmasın: iki yüzün ortasında kes
      if (Math.abs(o.cx - k.cx) >= Math.abs(o.cy - k.cy)) { if (o.cx < k.cx) x0 = Math.max(x0, (k.cx + o.cx) / 2); else x1 = Math.min(x1, (k.cx + o.cx) / 2); }
      else if (o.cy < k.cy) y0 = Math.max(y0, (k.cy + o.cy) / 2); else y1 = Math.min(y1, (k.cy + o.cy) / 2);
    }
    k.bolge = [Math.max(0, x0), Math.max(0, y0), Math.min(w, x1), Math.min(h, y1)].map(Math.floor);
    const fark = k.kutular.map((b) => b.reduce((s, x, i) => s + Math.abs(x - k.m[i]), 0));
    k.foto = k.fotolar[fark.indexOf(Math.min(...fark))].toDataURL("image/jpeg", 0.88); // kişinin en alışılmış duruşu
  }
  // soldan sağa numarala; aynı sütundakiler (Teams'te alt alta kutular) yukarıdan aşağı
  kalan.sort((a, b) => a.cx - b.cx);
  kalan.forEach((k, i) => { k.sutun = i ? kalan[i - 1].sutun + (k.cx - kalan[i - 1].cx > 0.5 * k.boy) : 0; });
  kalan.sort((a, b) => a.sutun - b.sutun || a.cy - b.cy);
  // kim kaç numara resmi
  const o = Math.min(1, 1100 / w), resim = kes(ornek, 0, 0, w, h, tuval(w * o, h * o)), c = resim.getContext("2d");
  Object.assign(c, { strokeStyle: "#A78BFA", lineWidth: 3, font: "700 26px sans-serif", textBaseline: "top" });
  kalan.forEach((k, i) => {
    const [x0, y0, x1, y1] = k.bolge.map((x) => x * o);
    c.strokeRect(x0, y0, x1 - x0, y1 - y0);
    c.fillStyle = "#5B21B6"; c.fillRect(x0, y0, 34, 34);
    c.fillStyle = "#fff"; c.fillText(i + 1, x0 + 9, y0 + 5);
  });
  return { kisiler: kalan, kimlik: resim.toDataURL("image/jpeg", 0.85) };
}

async function gozlukModeli(veri) { // glasses-detector (MIT): güneş gözlüğü ve şeffaf gözlük sınıflandırıcıları
  const ort = await import("./ort.wasm.min.mjs");
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: new URL("ort-wasm-simd-threaded.mjs", import.meta.url).href, wasm: new URL("ort-wasm-simd-threaded.wasm", import.meta.url).href };
  const oturum = await ort.InferenceSession.create(veri), n = GOZLUK_BOY * GOZLUK_BOY, yuz = tuval(GOZLUK_BOY, GOZLUK_BOY), c = yuz.getContext("2d", { willReadFrequently: true });
  /** 0 = gözlük yok, 1 = şeffaf, 2 = güneş gözlüğü */
  return async (resim, p) => {
    const w = resim.width, h = resim.height, sinir = (x, a, b) => Math.min(b, Math.max(a, x)), gx = (p[33][0] + p[263][0]) / 2, gy = (p[33][1] + p[263][1]) / 2;
    const boy = Math.hypot(p[152][0] - gx, p[152][1] - gy), r = Math.max(8, Math.trunc(1.3 * boy)); // yüz ve biraz çevresi
    const x0 = sinir(Math.trunc((gx + p[152][0]) / 2), 0, w - 1) - r, y0 = sinir(Math.trunc((gy + p[152][1]) / 2 - 0.2 * boy), 0, h - 1) - r;
    const [sx, sy, ex, ey] = [Math.max(0, x0), Math.max(0, y0), Math.min(w, x0 + 2 * r), Math.min(h, y0 + 2 * r)], o = GOZLUK_BOY / (2 * r);
    const [a, b, d, e] = [(sx - x0) * o, (sy - y0) * o, (ex - x0) * o, (ey - y0) * o];
    c.drawImage(resim, sx, sy, ex - sx, ey - sy, a, b, d - a, e - b);
    // yüz kenardaysa taşan yer kenar pikseliyle doldurulur
    const B = GOZLUK_BOY, ia = Math.ceil(a), ib = Math.ceil(b), id = Math.floor(d), ie = Math.floor(e);
    if (ia > 0) c.drawImage(yuz, ia, 0, 1, B, 0, 0, ia, B);
    if (id < B) c.drawImage(yuz, id - 1, 0, 1, B, id, 0, B - id, B);
    if (ib > 0) c.drawImage(yuz, 0, ib, B, 1, 0, 0, B, ib);
    if (ie < B) c.drawImage(yuz, 0, ie - 1, B, 1, 0, ie, B, B - ie);
    const px = c.getImageData(0, 0, B, B).data, x = new Float32Array(3 * n);
    for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) x[k * n + i] = (px[4 * i + k] / 255 - [0.485, 0.456, 0.406][k]) / [0.229, 0.224, 0.225][k];
    const { y } = await oturum.run({ x: new ort.Tensor("float32", x, [1, 3, B, B]) });
    return y.data[0] > 0 ? 2 : y.data[1] > 0 ? 1 : 0;
  };
}

const BOS = { ear: NaN, mar: NaN, w: NaN, h: NaN, poz: Array(12).fill(NaN), gozluk: NaN, bebek: Array(4).fill(NaN), gozPx: NaN, el: NaN };

/** Bir bölgedeki yüz: göz ve ağız açıklığı, kafa noktaları, göz bebeği, ağzı kapatan el, gözlük */
async function olc({ nokta, el, gozluk }, resim) {
  const w = resim.width, h = resim.height, lm = nokta.detect(resim).faceLandmarks[0];
  if (!lm) return BOS;
  const p = lm.map((q) => [q.x * w, q.y * h]), uz = (a, b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]);
  const goz = ([a, b, c, d, e, f]) => (uz(b, f) + uz(c, e)) / (2 * uz(a, d) + 1e-9), sag = goz(SAG_GOZ), sol = goz(SOL_GOZ);
  const sagEn = uz(33, 133), solEn = uz(362, 263), pay = sagEn / (sagEn + solEn + 1e-9);
  const bebek = GOZ_BEBEGI.flatMap(([a, b, c]) => { // yana ve aşağı kayma, göz genişliğine oranla
    const ex = p[b][0] - p[a][0], ey = p[b][1] - p[a][1], vx = p[c][0] - (p[a][0] + p[b][0]) / 2, vy = p[c][1] - (p[a][1] + p[b][1]) / 2, k = ex * ex + ey * ey + 1e-9;
    return [(vx * ex + vy * ey) / k, (ex * vy - ey * vx) / k];
  });
  const agiz = [(p[13][0] + p[14][0]) / 2, (p[13][1] + p[14][1]) / 2], yuzEni = uz(234, 454) + 1e-9;
  return {
    ear: pay > IYI_GOZ ? sag : pay < 1 - IYI_GOZ ? sol : (sag + sol) / 2, mar: (uz(13, 14) + uz(82, 87) + uz(312, 317)) / 3 / (uz(78, 308) + 1e-9), w, h, poz: Object.values(POZ).flatMap((i) => p[i]),
    bebek, gozPx: (sagEn + solEn) / 2, gozluk: gozluk ? await gozluk(resim, p) : NaN,
    el: el ? +el.detect(resim).landmarks.some((e) => Math.hypot(e[AVUC].x * w - agiz[0], e[AVUC].y * h - agiz[1]) / yuzEni < EL_YAKIN) : NaN,
  };
}

/** Videoyu işler. durum(yazı, oran 0-1) ilerlemeyi bildirir; iptal.aborted olunca durur. */
export async function videoyuIsle(dosya, bas, durum, iptal) {
  let v, soluk = performance.now();
  const ilerle = async (yazi, oran) => {
    if (iptal.aborted) throw new DOMException("İptal edildi", "AbortError");
    if (performance.now() - soluk < 40) return;
    durum(yazi, oran);
    await new Promise((r) => { const k = new MessageChannel(); k.port1.onmessage = r; k.port2.postMessage(0); }); // sayfa donmasın
    soluk = performance.now();
  };
  try {
    durum("Video açılıyor", 0);
    v = await videoyuAc(dosya);
    if (!Number.isFinite(v.duration)) { await git(v, 1e7); await git(v, 0); } // bazı ekran kayıtlarında süre yazmaz
    if (!(v.duration > 5)) throw new Error("Video çok kısa. En az 5 saniyelik bir kayıt seçin.");
    if (bas > v.duration - 5) bas = 0;
    durum("Yüz tanıma modeli yükleniyor (yaklaşık 45 MB, ilk seferde biraz sürebilir)", 0.01);
    const model = await modelleriYukle();
    const { kisiler, kimlik } = await kisileriBul(v, bas, model.bulucu, (o) => ilerle("Kişiler bulunuyor", 0.02 + 0.13 * o));
    if (!kisiler.length) throw new Error("Videoda yüz bulunamadı. Yüzler çok küçük ya da karanlık olabilir.");
    const ham = [], resim = kisiler.map((k) => tuval(k.bolge[2] - k.bolge[0], k.bolge[3] - k.bolge[1])), n = Math.floor((v.duration - 0.1 - bas) * SANIYEDE);
    const t0 = performance.now();
    for (let i = 0; i <= n; i++) {
      const t = bas + i / SANIYEDE;
      await git(v, t);
      for (const [j, k] of kisiler.entries()) {
        const [x0, y0] = k.bolge;
        ham.push({ t: Math.round(t * 100) / 100, id: j + 1, ...await olc(model, kes(v, x0, y0, resim[j].width, resim[j].height, resim[j])) });
      }
      const kalan = (performance.now() - t0) / (i + 1) * (n - i) / 1000;
      await ilerle(`${kisiler.length} kişinin yüzü ölçülüyor` + (i > 15 ? `, yaklaşık ${kalan > 90 ? Math.round(kalan / 60) + " dk" : Math.ceil(kalan / 5) * 5 + " sn"} kaldı` : ""), 0.15 + 0.85 * i / n);
    }
    return { ham, kimlik, bolge: Object.fromEntries(kisiler.map((k, i) => [i + 1, { kutu: k.bolge, yuz: k.m }])), foto: Object.fromEntries(kisiler.map((k, i) => [i + 1, k.foto])), kucuk: kisiler.flatMap((k, i) => (k.boy < 60 ? [i + 1] : [])) };
  } finally {
    if (v) { URL.revokeObjectURL(v.src); v.removeAttribute("src"); v.load(); }
  }
}

// ---------- Dikkatsiz anların fotoğrafları ----------
let kesici;
const kesiciYukle = () => (kesici ??= (async () => {
  const c = await fetch(new URL("selfie_segmenter.tflite", import.meta.url));
  if (!c.ok) throw new Error("Fotoğraf kesme modeli indirilemedi.");
  return ImageSegmenter.createFromOptions({ wasmLoaderPath: new URL("vision_wasm_internal.js", import.meta.url).href, wasmBinaryPath: new URL("vision_wasm_internal.wasm", import.meta.url).href },
    { baseOptions: { modelAssetBuffer: new Uint8Array(await c.arrayBuffer()), delegate: "CPU" }, runningMode: "IMAGE", outputConfidenceMasks: true, outputCategoryMask: false });
})().catch((e) => { console.error(e); kesici = undefined; return null; }));

function arkaPlaniSil(model, resim) {
  const w = resim.width, h = resim.height, c = resim.getContext("2d"), sonuc = model.segment(resim), maske = sonuc.confidenceMasks[0].getAsFloat32Array(), px = c.getImageData(0, 0, w, h);
  for (let i = 0; i < w * h; i++) { const x = Math.min(1, Math.max(0, (maske[i] - 0.35) / 0.4)); px.data[4 * i + 3] = 255 * x * x * (3 - 2 * x); }
  sonuc.close();
  c.putImageData(px, 0, 0);
  return resim;
}

/** Teams'in kutucukların çevresine koyduğu siyah şeritleri fotoğrafın dışında bırakır. */
function siyahSeridiAt(v, [x, y, w, h]) {
  const r = kes(v, x, y, w, h), en = r.width, boy = r.height, px = r.getContext("2d").getImageData(0, 0, en, boy).data;
  const siyah = (i) => Math.max(px[4 * i], px[4 * i + 1], px[4 * i + 2]) < 14;
  const sinir = (n, m, yer) => { // baştan ve sondan bütünüyle siyah satır ya da sütunlar
    const dolu = (a) => { let k = 0; for (let b = 0; b < m; b += 2) k += !siyah(yer(a, b)); return k > 0.04 * m / 2; };
    let bas = 0, son = n;
    while (bas < n && !dolu(bas)) bas++;
    while (son > bas && !dolu(son - 1)) son--;
    return bas || son < n ? [bas && bas + 2, son < n ? son - 2 : n] : [0, n];
  };
  const [y0, y1] = sinir(boy, en, (a, b) => a * en + b), [x0, x1] = sinir(en, boy, (a, b) => b * en + a);
  return x1 - x0 < 40 || y1 - y0 < 40 ? [x, y, w, h] : [x + x0, y + y0, x1 - x0, y1 - y0];
}

/** Kesilmiş karelerin çevresindeki boşluğu atar. Kişi zıplamasın diye bütün kareler aynı yerden kırpılır. */
function bosluguKirp(kareler) {
  const { width: w, height: h } = kareler[0], say = [new Uint32Array(w), new Uint32Array(h)];
  for (const r of kareler) {
    const px = r.getContext("2d").getImageData(0, 0, w, h).data;
    for (let i = 0; i < w * h; i++) if (px[4 * i + 3] > 128) { say[0][i % w]++; say[1][(i / w) | 0]++; }
  }
  const [[x0, x1], [y0, y1]] = say.map((d) => [d.findIndex((n) => n > 4), d.findLastIndex((n) => n > 4) + 1]);
  return x1 - x0 < 20 || y1 - y0 < 20 ? kareler : kareler.map((r) => kes(r, x0, y0, x1 - x0, y1 - y0));
}

/** istekler: [{anahtar, kutu: [x, y, w, h], zamanlar, ana, kes}]. Her biri bitince hazir(anahtar, [resim]) çağrılır. */
export async function anlariCek(dosya, istekler, hazir, dursun) {
  const v = await videoyuAc(dosya);
  try {
    if (!Number.isFinite(v.duration)) { await git(v, 1e7); await git(v, 0); }
    const model = istekler.some((x) => x.kes) ? await kesiciYukle() : null;
    for (const { anahtar, kutu, zamanlar, ana, kes: kesilsin } of istekler) {
      await git(v, Math.min(zamanlar[0], v.duration - 0.05));
      const [x, y, w, h] = siyahSeridiAt(v, kutu);
      const o = Math.min(1, (kesilsin ? 380 : 220) / w), kareler = [];
      for (const t of zamanlar) {
        if (dursun()) return;
        await git(v, Math.min(t, v.duration - 0.05));
        const r = kes(v, x, y, w, h, tuval(w * o, h * o));
        kareler.push(kesilsin && model ? arkaPlaniSil(model, r) : r);
        await new Promise((f) => setTimeout(f)); // sayfa donmasın
      }
      const kesik = Boolean(kesilsin && model);
      hazir(anahtar, { kareler: (kesik ? bosluguKirp(kareler) : kareler).map((r) => r.toDataURL(kesik ? "image/webp" : "image/jpeg", 0.85)), kesik, ana });
    }
  } finally { URL.revokeObjectURL(v.src); v.removeAttribute("src"); v.load(); }
}
