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

/** Her kişi için {id, v: satırlar}. Skorlar kişinin kendi normaline göre hesaplanır. */
export function skorla(ham, { agirlik, kalibrasyon, gozluklu }) {
  const gruplar = new Map();
  for (const s of ham) (gruplar.get(s.id) ?? gruplar.set(s.id, []).get(s.id)).push(s);
  const top = agirlik.bas + agirlik.goz + agirlik.agiz || 1, sonuc = [];
  for (const [id, g] of [...gruplar].sort((a, b) => a[0] - b[0])) {
    const var_ = g.filter((s) => !Number.isNaN(s.yaw + s.pitch + s.ear + s.mar));
    if (!var_.length) continue; // bu kişide hiç yüz ölçülemedi
    let kal = var_.filter((s) => s.t <= var_[0].t + kalibrasyon);
    if (kal.length < 10) kal = var_.slice(0, Math.max(10, Math.min(var_.length, 30)));
    const nYaw = ortanca(kal.map((s) => s.yaw)), nPitch = ortanca(kal.map((s) => s.pitch));
    const nEar = Math.max(ortanca(kal.map((s) => s.ear)), 0.12), nMar = Math.max(ortanca(kal.map((s) => s.mar)), 0.05);
    const gozluk = gozluklu.has(id), esik = gozluk ? 0.72 : 0.78;
    const v = g.map((s) => {
      const o = { t: s.t, ear: s.ear, mar: s.mar, gozOran: s.ear / nEar, dy: NaN, dp: NaN, hp: NaN, ep: NaN, mp: NaN, skor: NaN, koruma: ["olcum_yok"] };
      o.dy = s.yaw - nYaw; o.dp = s.pitch - nPitch;
      if (Number.isNaN(s.yaw + s.pitch + s.ear + s.mar)) return Object.assign(o, { dy: NaN, dp: NaN, sapma: NaN, asagi: false });
      let hp = sinirla((Math.hypot(o.dy / 25, o.dp / 22) - 0.4) / 1.2, 0, 1);
      const ep = o.gozOran >= esik ? 0 : sinirla((esik - o.gozOran) / 0.35, 0, 1);
      let mp = sinirla(((s.mar - nMar) / nMar - 0.35) / 0.9, 0, 1);
      o.koruma = [];
      if (o.dp > 14 && Math.abs(o.dy) < 28 && ep < 0.35) { hp *= 0.45; o.koruma.push("not_alma"); }
      if (mp > 0.4 && ep < 0.2 && hp < 0.25) { mp *= 0.35; o.koruma.push("konusma"); }
      if (mp > 0.55 && hp < 0.25 && ep < 0.25) { mp *= 0.5; o.koruma.push("esneme"); }
      [o.hp, o.ep, o.mp, o.dy, o.dp] = [yuvarla(hp, 4), yuvarla(ep, 4), yuvarla(mp, 4), yuvarla(o.dy, 2), yuvarla(o.dp, 2)];
      o.skor = 100 * (1 - (agirlik.bas * o.hp + agirlik.goz * o.ep + agirlik.agiz * o.mp) / top);
      o.sapma = Math.hypot(o.dy / 25, o.dp / 22);
      o.asagi = o.dp > 12 && Math.abs(o.dy) < 28;
      return o;
    });
    sonuc.push({ id, v });
  }
  return sonuc;
}
