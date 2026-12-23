// PDF rapor: grafik, kişi kartları, ısı haritası ve yazılı özet
import { isiRengi, sureYaz, SAYIM_AD } from "./rapor.js";

const MOR = [124, 58, 237], KOYU = [46, 16, 101];
let yazi;
async function hazirla() {
  await new Promise((tamam, hata) => {
    if (window.jspdf) return tamam();
    document.head.append(Object.assign(document.createElement("script"), { src: "jspdf.umd.min.js", onload: tamam, onerror: () => hata(new Error("PDF aracı yüklenemedi.")) }));
  });
  yazi ??= await Promise.all(["DejaVuSans.ttf", "DejaVuSans-Bold.ttf"].map(async (ad) => {
    const b = new Uint8Array(await (await fetch(ad)).arrayBuffer());
    let s = "";
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s);
  }));
}

export async function pdfYap(r, foto, grafikPng) {
  await hazirla();
  const pdf = new window.jspdf.jsPDF({ unit: "mm", format: "a4", compress: true }), SOL = 12, EN = 186, ALT = 283;
  ["normal", "bold"].forEach((s, i) => { pdf.addFileToVFS(s + ".ttf", yazi[i]); pdf.addFont(s + ".ttf", "D", s); });
  let y = 0;
  const kalem = (kalin, boy, renk = KOYU) => pdf.setFont("D", kalin ? "bold" : "normal").setFontSize(boy).setTextColor(...renk);
  const yer = (mm) => { if (y + mm > ALT) { pdf.addPage(); y = 15; } };
  const bolum = (ad, gerek = 20) => { y += 5; yer(gerek); kalem(1, 13, MOR).text(ad, SOL, y + 4); y += 9; };
  const liste = (l) => l.forEach((m) => {
    kalem(0, 9.5);
    const s = pdf.splitTextToSize(m, EN - 5);
    yer(s.length * 4.8);
    pdf.text("•", SOL, y + 3.2).text(s, SOL + 5, y + 3.2);
    y += s.length * 4.8 + 0.8;
  });
  const sigdir = (m, en) => { while (pdf.getTextWidth(m) > en && m.length > 2) m = m.slice(0, -2) + "…"; return m; };

  pdf.setFillColor(...MOR).rect(0, 0, 210, 25, "F");
  kalem(1, 18, [255, 255, 255]).text("Odak Analizi Raporu", SOL, 16);
  y = 25;
  bolum("Zaman içinde dikkat");
  pdf.addImage(grafikPng, "PNG", SOL, y, EN, EN * 0.5); y += EN * 0.5;
  bolum("Özet"); liste(r.ozet);
  bolum("Kişiler", 55);
  const ke = (EN - 8) / 3, kb = 44;
  r.kisiler.forEach((k, i) => {
    if (i && i % 3 === 0) { y += kb + 4; }
    if (i % 3 === 0) yer(kb);
    const x = SOL + (i % 3) * (ke + 4);
    let s = x + 4;
    pdf.setFillColor(243, 238, 255).roundedRect(x, y, ke, kb, 3, 3, "F");
    if (foto[k.id]) { pdf.addImage(foto[k.id], "JPEG", x + 4, y + 4, 14, 14); s += 17; }
    kalem(1, 10); pdf.text(sigdir(k.ad, x + ke - s - 3), s, y + 9);
    kalem(0, 9).text(`${k.ort.toFixed(0)} / 100`, s, y + 15);
    kalem(0, 8);
    Object.entries(k.sayim).forEach(([t, n], j) => pdf.text(SAYIM_AD[t], x + 4, y + 24 + 4 * j).text(`${n} kez`, x + ke - 4, y + 24 + 4 * j, { align: "right" }));
  });
  y += kb;
  bolum("Kim ne zaman koptu?", 28 + 8 * r.kisiler.length);
  kalem(0, 8.5).text("Koyu mor: dikkat düşük. Açık mor: odaklı. Gri: yüz ölçülemedi.", SOL, y + 2); y += 5;
  const n = r.isi.bas.length, hx = SOL + 26, he = (EN - 26) / n;
  r.kisiler.forEach((k, i) => {
    kalem(0, 8); pdf.text(sigdir(k.ad, 24), SOL, y + 5);
    r.isi.satir[i].forEach((s, j) => pdf.setFillColor(...isiRengi(s)).rect(hx + j * he, y, Math.max(he - 0.3, he * 0.8), 7, "F"));
    y += 8;
  });
  kalem(0, 7.5);
  const adim = Math.ceil(n / 12);
  r.isi.bas.forEach((s, j) => { if (j % adim === 0) pdf.text(sureYaz(s), hx + j * he, y + 3); });
  y += 4;
  bolum("Skor nerede, neden düştü?"); liste(r.dususYazi.length ? r.dususYazi : ["Belirgin bir düşüş yok."]);
  bolum("Yanlış alarm olabilecek yerler"); liste(r.notlar);
  return pdf.output("blob");
}
