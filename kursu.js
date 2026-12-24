// En dikkatsizler kürsüsü: elinde kupayla duran figür (sayfada ve PDF'te aynı çizim)
const KUPA = [["#F5B921", "#C98A00"], ["#C9CED8", "#8C94A3"], ["#D98A4E", "#A35A24"]]; // altın, gümüş, bronz
const temiz = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const kupa = (sira) => {
  const [acik, koyu] = KUPA[sira];
  return `<g><path d="M76 14H64Q62 38 84 40M124 14H136Q138 38 116 40" fill="none" stroke="${koyu}" stroke-width="5"/><path d="M75 6H125V20Q125 48 100 50Q75 48 75 20Z" fill="${acik}"/><path d="M83 12V22Q84 34 92 40" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>
<path d="M96 48H104V58H96Z" fill="${koyu}"/><path d="M80 57H120V68H80Z" fill="${koyu}"/><text x="103" y="33" text-anchor="middle" font-family="system-ui,sans-serif" font-size="21" font-weight="800" fill="#2E1065">${sira + 1}</text></g>
<circle cx="74" cy="64" r="9" fill="#F2C9A5"/><circle cx="126" cy="64" r="9" fill="#F2C9A5"/>`;
};

/** Videodan kesilmiş kişi, kupayı başının üstünde tutuyor. */
function kesikFigur(sira, kisi, resim) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 270" width="200" height="270" aria-hidden="true">
<filter id="etiket${sira}" x="-10%" y="-10%" width="120%" height="120%"><feMorphology in="SourceAlpha" operator="dilate" radius="2.6" result="g"/><feFlood flood-color="#fff"/><feComposite in2="g" operator="in" result="k"/><feMerge><feMergeNode in="k"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<g fill="none" stroke="${kisi.renk}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"><path d="M40 262L22 158L72 66"/><path d="M160 262L178 158L128 66"/></g>
<image href="${temiz(resim)}" x="4" y="78" width="192" height="192" preserveAspectRatio="xMidYMax meet" filter="url(#etiket${sira})"/>${kupa(sira)}</svg>`;
}

/** sira: 0, 1, 2. kesik: o andan arka planı silinmiş kare. Yoksa çizim figür; foto da yoksa yüzünde numara yazar. */
export function figur(sira, kisi, foto, kesik) {
  if (kesik) return kesikFigur(sira, kisi, kesik);
  const renk = kisi.renk, kimlik = `yuz${sira}`;
  const yuz = foto ? `<clipPath id="${kimlik}"><circle cx="100" cy="112" r="35"/></clipPath><image href="${temiz(foto)}" x="65" y="77" width="70" height="70" clip-path="url(#${kimlik})" preserveAspectRatio="xMidYMid slice"/>`
    : `<text x="100" y="124" text-anchor="middle" font-family="system-ui,sans-serif" font-size="34" font-weight="700" fill="${renk}">${temiz(kisi.id)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 270" width="200" height="270" aria-hidden="true">
<g fill="none" stroke="${renk}" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"><path d="M76 168L48 116L72 66"/><path d="M124 168L152 116L128 66"/></g>
<path d="M82 212L80 262M118 212L120 262" stroke="#2E1065" stroke-width="19" stroke-linecap="round"/><path d="M66 268h26M108 268h26" stroke="#2E1065" stroke-width="5" stroke-linecap="round"/>
<path d="M68 172Q68 153 88 153H112Q132 153 132 172L128 224H72Z" fill="${renk}"/>
<circle cx="100" cy="112" r="38" fill="#fff" stroke="${renk}" stroke-width="5"/>${yuz}
${kupa(sira)}</svg>`;
}

/** PDF için figürü PNG'ye çevirir. */
export async function figurPng(...a) {
  const r = new Image(400, 540);
  r.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(figur(...a));
  await r.decode();
  const t = Object.assign(document.createElement("canvas"), { width: 400, height: 540 });
  t.getContext("2d").drawImage(r, 0, 0, 400, 540);
  return t.toDataURL("image/png");
}

/** Kutunun üstüne kısa bir konfeti yağmuru. */
export function konfeti(kutu) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const t = Object.assign(document.createElement("canvas"), { width: kutu.clientWidth, height: kutu.clientHeight, className: "konfeti" }), c = t.getContext("2d"), renk = ["#F5B921", "#7C3AED", "#1A9C6D", "#E34948", "#2A78D6", "#D65F8C"];
  kutu.append(t);
  const p = Array.from({ length: Math.min(150, t.width / 5) }, (_, i) => ({ x: Math.random() * t.width, y: -20 - Math.random() * t.height * 0.7, vy: 130 + Math.random() * 170, vx: Math.random() * 50 - 25, a: Math.random() * 6, b: 6 + Math.random() * 6, r: renk[i % renk.length] }));
  const t0 = performance.now();
  let once = t0;
  requestAnimationFrame(function ciz(z) {
    const s = Math.min(0.05, Math.max(0, z - once) / 1000), gecen = (z - t0) / 1000;
    once = z;
    c.clearRect(0, 0, t.width, t.height);
    c.globalAlpha = Math.min(1, Math.max(0, 4.5 - gecen));
    for (const k of p) {
      k.y += k.vy * s; k.x += (k.vx + 30 * Math.sin(k.a)) * s; k.a += 4 * s;
      c.setTransform(Math.cos(k.a), Math.sin(k.a), -Math.sin(k.a), Math.cos(k.a), k.x, k.y);
      c.fillStyle = k.r; c.fillRect(-k.b / 2, -k.b / 4, k.b, k.b / 2);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (gecen < 4.5 && t.isConnected) requestAnimationFrame(ciz); else t.remove();
  });
}
