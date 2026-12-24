// Kafa açısı, kişiye özel normal ve odak skoru (skor.py'nin tarayıcı sürümü)
export const POZ = { nose_tip: 1, chin: 152, left_eye_outer: 33, right_eye_outer: 263, left_mouth: 61, right_mouth: 291 };
const MODEL = [[0, 0, 0], [0, -63.6, -12.5], [-43.3, 32.7, -26], [43.3, 32.7, -26], [-28.9, -28.9, -24.1], [28.9, -28.9, -24.1]];

export const ortanca = (d) => {
  const s = d.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b), n = s.length;
  return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : NaN;
};
export const ortalama = (d) => {
  const s = d.filter((x) => !Number.isNaN(x));
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : NaN;
};
const sinirla = (x, a, b) => Math.min(b, Math.max(a, x));
const yuvarla = (x, n) => Math.round(x * 10 ** n) / 10 ** n;

// Dönme vektörü -> 3x3 matris (Rodrigues)
function dondur(r) {
  const a = Math.hypot(...r);
  if (a < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const [x, y, z] = r.map((v) => v / a), c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s,
    y * x * k + z * s, c + y * y * k, y * z * k - x * s,
    z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}

function coz(A, b) { // 6x6 doğrusal sistem, Gauss
  const n = b.length, M = A.map((s, i) => [...s, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    if (Math.abs(M[p][i]) < 1e-14) return null;
    [M[i], M[p]] = [M[p], M[i]];
    for (let j = i + 1; j < n; j++) {
      const f = M[j][i] / M[i][i];
      for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k];
    }
  }
  const x = Array(n);
  for (let i = n - 1; i >= 0; i--) {
    x[i] = M[i][n];
    for (let k = i + 1; k < n; k++) x[i] -= M[i][k] * x[k];
    x[i] /= M[i][i];
  }
  return x;
}

/** 6 yüz noktasından (piksel) kafa açısı: [yaw, pitch] derece. pitch > 0: baş aşağı. OpenCV solvePnP ile aynı hesap. */
export function kafaAcisi(p, w, h) {
  const fark = (q) => {
    const R = dondur(q.slice(0, 3)), out = [];
    MODEL.forEach(([X, Y, Z], i) => {
      const z = R[6] * X + R[7] * Y + R[8] * Z + q[5];
      out.push(w * (R[0] * X + R[1] * Y + R[2] * Z + q[3]) / z + w / 2 - p[2 * i],
        w * (R[3] * X + R[4] * Y + R[5] * Z + q[4]) / z + h / 2 - p[2 * i + 1]);
    });
    return out;
  };
  const kare = (e) => e.reduce((a, b) => a + b * b, 0);
  let q = [Math.PI, 0, 0, 0, 0, 600], e = fark(q), hata = kare(e), lam = 1e-3; // başlangıç: yüz kameraya bakıyor
  for (let tur = 0; tur < 20; tur++) { // OpenCV de 20 turda durur
    const J = q.map((v, k) => {
      const d = k < 3 ? 1e-6 : 1e-4, q2 = [...q];
      q2[k] += d;
      return fark(q2).map((x, i) => (x - e[i]) / d);
    });
    const g = J.map((s) => -s.reduce((a, x, i) => a + x * e[i], 0));
    let ilerledi = false, adim = 0;
    for (let dene = 0; dene < 12 && !ilerledi; dene++) {
      const A = J.map((s, i) => J.map((t, j) => s.reduce((a, x, k) => a + x * t[k], 0) * (i === j ? 1 + lam : 1)));
      const d = coz(A, g);
      if (d) {
        const q2 = q.map((v, i) => v + d[i]), e2 = fark(q2), h2 = kare(e2);
        if (h2 < hata) {
          adim = hata - h2;
          [q, e, hata, lam, ilerledi] = [q2, e2, h2, Math.max(lam / 10, 1e-12), true];
        }
      }
      if (!ilerledi) lam *= 10;
    }
    if (!ilerledi || adim < 1e-10 * (hata + 1e-10)) break;
  }
  const R = dondur(q.slice(0, 3)), [fx, fy, fz] = [R[2], R[5], R[8]], der = 180 / Math.PI;
  return [sinirla(Math.atan2(fx, -fz) * der, -75, 75), sinirla(Math.atan2(fy, Math.hypot(fx, fz)) * der, -65, 65)];
}

/** Ham ölçüm satırlarına kafa açısını bir kez ekler. */
export function acilariEkle(ham) {
  for (const s of ham) {
    if (s.ear > 0.6) s.ear = NaN; // hatalı göz ölçümü
    [s.yaw, s.pitch] = Number.isNaN(s.poz[0]) ? [NaN, NaN] : kafaAcisi(s.poz, s.w, s.h);
  }
  return ham;
}

// ---------- Kurallar (skor.py ile aynı sayılar) ----------
const NOT_DERECE = 14, ASAGI_DERECE = 12; // baş, kişinin normalinden bu kadar aşağı eğik
const YOK_SN = 2, YOK_UZUN_SN = 10; // yüz bu kadar görünmezse önce kafa, sonra göz cezası da tam
const ASAGI_KORUMA_SN = 5, ASAGI_ARTIS_SN = 3; // ilk 5 sn not alıyor olabilir; sonraki 3 sn'de ceza tama çıkar
const GOZ_YAN = 0.085, GOZ_YUKARI = 0.04, GOZ_SN = 1, GOZ_EN_AZ_PX = 8; // göz bebeğinin normalinden kayması (göz genişliğine oran)
export const ESNEME_MAR = 0.30; // ağız bundan açıksa konuşma değil, esneme adayı
const EL = { sn: 0.7, onceMar: 0.25, onceSn: 1.2, gozSn: 0.7, gozEnCok: 6, gozOran: 0.50, ceza: 0.9 }; // elle kapatılan esneme

/** Koşulun doğru kaldığı [başlangıç, bitiş] süreleri. Tek karelik kesintiler birleştirilir. */
export function araliklar(zaman, kosul, enAz, bosluk = 0.9) {
  const ham = [];
  zaman.forEach((t, i) => {
    if (!kosul(i)) return;
    if (ham.length && t - ham.at(-1)[1] <= bosluk) ham.at(-1)[1] = t; else ham.push([t, t]);
  });
  return ham.filter(([b, s]) => s - b >= enAz);
}

/** Tek karelik gözlük tanıma yanılmalarını eler: 5 karenin ortancası. 0 = yok, 1 = şeffaf, 2 = güneş gözlüğü */
function gozlukDuzelt(g) {
  const var_ = (i, kod) => ortanca(g.slice(Math.max(0, i - 2), i + 3).map((s) => (Number.isNaN(s.gozluk) ? NaN : +(s.gozluk === kod)))) > 0.5;
  return g.map((_, i) => (var_(i, 2) ? 2 : var_(i, 1) ? 1 : 0));
}

/** Baş sabitken göz bebeği en az 1 sn yana ya da yukarı kayarsa kafa cezası tam sayılır. */
function gozKaymasi(v, g) {
  const normal = ortanca(v.map((o) => o.ear)), kullan = v.map((o, i) => o.ear / normal > 0.6 && g[i].gozPx >= GOZ_EN_AZ_PX);
  if (!kullan.includes(true)) return;
  const orta = [0, 1, 2, 3].map((j) => ortanca(g.filter((_, i) => kullan[i]).map((s) => s.bebek[j])));
  const aday = v.map((o, i) => {
    if (!kullan[i]) return false;
    const [x1, y1, x2, y2] = g[i].bebek.map((b, j) => b - orta[j]), x = (x1 + x2) / 2, y = (y1 + y2) / 2;
    const ayni = Math.sign(x1) === Math.sign(x2) && Math.min(Math.abs(x1), Math.abs(x2)) > 0.04; // tek gözdeki kayma çoğunlukla ölçüm hatası
    const toplam = o.dy + Math.asin(sinirla(x / 0.4, -1, 1)) * 180 / Math.PI; // baş bir yana, göz ters yana dönükse kişi hâlâ ekrana bakıyordur
    const yana = Math.abs(x) > GOZ_YAN && ayni && Math.abs(toplam) > 12;
    const yukari = o.ear / normal > 0.9 && y < -GOZ_YUKARI && Math.max(y1, y2) < -0.02;
    return Math.hypot(o.dy / 25, o.dp / 19) < 1 && (yana || yukari);
  });
  for (const [b, s] of araliklar(v.map((o) => o.t), (i) => aday[i], GOZ_SN))
    v.forEach((o, i) => { if (aday[i] && o.t >= b && o.t <= s) Object.assign(o, { gozKaydi: true, hp: 1, koruma: ["goz_kaydi"] }); });
}

/** El ağzı kapatıyor VE (hemen önce ağız açılıyordu YA DA o sırada gözler kısılıyor) -> esneme */
function elleKapaliEsneme(v) {
  const z = v.map((o) => o.t);
  for (const [b, s] of araliklar(z, (i) => v[i].el === 1, EL.sn)) {
    const agiz = v.some((o) => o.t >= b - EL.onceSn && o.t <= b && o.mar > EL.onceMar);
    const goz = araliklar(z, (i) => z[i] >= b && z[i] <= s && v[i].gozOran < EL.gozOran && !v[i].asagi, EL.gozSn).some(([i, e]) => e - i <= EL.gozEnCok);
    if (agiz || goz) for (const o of v) if (o.t >= b && o.t <= s) {
      o.kapaliEsneme = true;
      if (o.mp < EL.ceza) o.mp = EL.ceza;
    }
  }
}

/** Uzun süre aşağı bakan ve kadrajdan çıkan kişinin puanı düşer. */
function acigiKapat(v) {
  const z = v.map((o) => o.t);
  for (const [b, s] of araliklar(z, (i) => v[i].dp > ASAGI_DERECE && Math.abs(v[i].dy) < 28, ASAGI_KORUMA_SN))
    for (const o of v) if (o.t >= b + ASAGI_KORUMA_SN && o.t <= s) {
      const ceza = sinirla((o.t - b - ASAGI_KORUMA_SN) / ASAGI_ARTIS_SN, 0, 1);
      if (ceza > o.hp) Object.assign(o, { hp: yuvarla(ceza, 4), koruma: ["uzun_asagi"] });
    }
  for (const [b, s] of araliklar(z, (i) => v[i].yuzYok, YOK_SN))
    for (const o of v) if (o.yuzYok && o.t >= b && o.t <= s) Object.assign(o, { hp: 1, ep: +(o.t - b > YOK_UZUN_SN), mp: 0, koruma: ["kadraj_disi"] });
}

/** Her kişi için {id, v: satırlar}. Skorlar kişinin kendi normaline göre hesaplanır. */
export function skorla(ham, { agirlik, kalibrasyon, gozluklu }) {
  const gruplar = new Map();
  for (const s of ham) (gruplar.get(s.id) ?? gruplar.set(s.id, []).get(s.id)).push(s);
  const sonuc = [];
  for (const [id, g] of [...gruplar].sort((a, b) => a[0] - b[0])) {
    const gozluk = gozlukDuzelt(g);
    const v = g.map((s, i) => ({ t: s.t, ear: gozluk[i] === 2 ? NaN : s.ear, mar: s.mar, el: s.el, gozluk: gozluk[i], gizli: gozluk[i] === 2, yuzYok: Number.isNaN(s.yaw),
      dy: NaN, dp: NaN, hp: NaN, ep: NaN, mp: NaN, skor: NaN, gozKaydi: false, kapaliEsneme: false, koruma: ["olcum_yok"] }));
    // güneş gözlüğünde göz ölçülemez ama kafa ve ağız kullanılır
    const olculdu = v.map((o, i) => !Number.isNaN(g[i].yaw + g[i].pitch + o.mar) && (o.gizli || !Number.isNaN(o.ear)));
    const yer = v.map((_, i) => i).filter((i) => olculdu[i]);
    if (!yer.length) continue; // bu kişide hiç yüz ölçülemedi
    let kal = yer.filter((i) => v[i].t <= v[yer[0]].t + kalibrasyon);
    if (kal.length < 10) kal = yer.slice(0, Math.max(10, Math.min(yer.length, 30)));
    const nYaw = ortanca(kal.map((i) => g[i].yaw)), nPitch = ortanca(kal.map((i) => g[i].pitch)), nMar = Math.max(ortanca(kal.map((i) => v[i].mar)), 0.05);
    let nEar = ortanca(kal.map((i) => v[i].ear));
    if (Number.isNaN(nEar)) nEar = ortanca(yer.map((i) => v[i].ear)); // ilk saniyelerde güneş gözlüğü varsa
    nEar = Math.max(nEar, 0.12);
    const esik = gozluklu.has(id) ? 0.70 : 0.76;
    const gozCezasi = v.map((o, i) => { o.gozOran = o.ear / nEar; return olculdu[i] && !o.gizli ? (o.gozOran >= esik ? 0 : sinirla((esik - o.gozOran) / 0.33, 0, 1)) : NaN; });
    v.forEach((o, i) => {
      if (!olculdu[i]) return;
      const dy = g[i].yaw - nYaw, dp = g[i].pitch - nPitch;
      let hp = sinirla(Math.hypot(dy / 25, dp / 19) - 0.37, 0, 1), ep = o.gizli ? 0 : gozCezasi[i], mp = sinirla(((o.mar - nMar) / nMar - 2) / 3, 0, 1);
      o.koruma = [];
      if (gozCezasi[i] > 0.3 && gozCezasi[i - 1] < 0.1 && gozCezasi[i + 1] < 0.1) { ep *= 0.35; o.koruma.push("goz_kirpma"); } // tek karelik kapalı göz
      if (dp > NOT_DERECE && Math.abs(dy) < 28 && ep < 0.35) { hp *= 0.45; o.koruma.push("not_alma"); }
      if (mp > 0.4 && ep < 0.2 && hp < 0.25 && o.mar <= ESNEME_MAR) { mp *= 0.35; o.koruma.push("konusma"); }
      if (mp > 0.55 && hp < 0.25 && ep < 0.25) { mp *= 0.9; o.koruma.push("esneme"); }
      Object.assign(o, { hp: yuvarla(hp, 4), ep: o.gizli ? NaN : yuvarla(ep, 4), mp: yuvarla(mp, 4), dy: yuvarla(dy, 2), dp: yuvarla(dp, 2) });
    });
    for (const o of v) { o.sapma = Math.hypot(o.dy / 25, o.dp / 22); o.asagi = o.dp > ASAGI_DERECE && Math.abs(o.dy) < 28; }
    gozKaymasi(v, g);
    elleKapaliEsneme(v);
    acigiKapat(v);
    for (const o of v) { // göz ölçülemediyse ağırlığı kafa ve ağza dağıtılır
      const gozVar = !Number.isNaN(o.ep), top = agirlik.bas + agirlik.agiz + (gozVar ? agirlik.goz : 0);
      o.skor = top > 0 ? 100 * (1 - (agirlik.bas * o.hp + (gozVar ? agirlik.goz * o.ep : 0) + agirlik.agiz * o.mp) / top) : agirlik.goz > 0 ? NaN : 100;
    }
    sonuc.push({ id, v });
  }
  return sonuc;
}
