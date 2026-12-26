// Disegna monete e banconote (disegni originali, non riproduzioni) in src/money/*.webp.
// Serve Playwright, più: npm i d3-geo@3 topojson-client@3 world-atlas@2 in una cartella passata come GEO.
// Uso: GEO=/percorso/node_modules node tools/money.cjs
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const GEO = process.env.GEO;
const OUT = path.join(__dirname, "../src/money");

async function europe() {
  const { geoAzimuthalEqualArea, geoPath } = await import(path.join(GEO, "d3-geo/dist/d3-geo.mjs"));
  const { feature, mesh } = await import(path.join(GEO, "topojson-client/src/index.js"));
  const world = JSON.parse(fs.readFileSync(path.join(GEO, "world-atlas/countries-50m.json")));
  const names = "Albania Austria Belgium Bulgaria Belarus Croatia Czechia Denmark Estonia Finland France Germany Greece Hungary Ireland Italy Latvia Lithuania Luxembourg Macedonia Moldova Montenegro Netherlands Norway Poland Portugal Romania Serbia Slovakia Slovenia Spain Sweden Switzerland Ukraine United_Kingdom Kosovo Bosnia_and_Herz. Cyprus".split(" ").map((n) => n.replace("_and_", " and ").replace("United_", "United "));
  const g = world.objects.countries;
  const picked = { type: "GeometryCollection", geometries: g.geometries.filter((x) => names.includes(x.properties.name)) };
  const proj = geoAzimuthalEqualArea().rotate([-13, -52]).scale(1150).translate([0, 0]).clipAngle(24).precision(0.5);
  const p = geoPath(proj);
  return { land: p(feature(world, picked)), borders: p(mesh(world, picked, (a, b) => a !== b)) };
}

const star = (cx, cy, r, extra = "") => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2, k = i % 2 ? r * 0.4 : r;
    return `${(cx + Math.cos(a) * k).toFixed(1)},${(cy + Math.sin(a) * k).toFixed(1)}`;
  });
  return `<polygon points="${pts}" ${extra}/>`;
};

// --- Monete -----------------------------------------------------------------

const METAL = {
  gold: { hi: "#fff0b8", mid: "#dcae49", lo: "#8d6315", light: "#fff3c9" },
  silver: { hi: "#ffffff", mid: "#c3c8cb", lo: "#747c82", light: "#ffffff" },
  copper: { hi: "#ffd2b0", mid: "#c9794a", lo: "#7a3a1b", light: "#ffe0c8" },
};

function coin(v, map) {
  const cents = v < 100, n = cents ? v : v / 100;
  const outer = v === 200 ? "silver" : v === 100 ? "gold" : v >= 10 ? "gold" : "copper";
  const inner = v === 200 ? "gold" : v === 100 ? "silver" : outer;
  const two = v >= 100;
  // 20 centesimi: bordo a "fiore spagnolo", con sette tacche.
  const edge = v === 20
    ? `M${Array.from({ length: 360 }, (_, i) => { const a = (i * Math.PI) / 180, d = ((i % (360 / 7)) + 360 / 7) % (360 / 7), k = Math.min(d, 360 / 7 - d), r = 292 - (k < 4.5 ? 13 * Math.cos((k / 4.5) * (Math.PI / 2)) : 0); return `${(300 + r * Math.sin(a)).toFixed(1)} ${(300 - r * Math.cos(a)).toFixed(1)}`; }).join("L")}Z`
    : "M300 8A292 292 0 1 1 299.9 8Z";
  const grad = (id, m) => `<linearGradient id="${id}" x1=".15" y1="0" x2=".85" y2="1"><stop offset="0" stop-color="${m.hi}"/><stop offset=".38" stop-color="${m.mid}"/><stop offset=".62" stop-color="${m.mid}"/><stop offset="1" stop-color="${m.lo}"/></linearGradient>`;
  const relief = (id, m, depth, blur) => `<filter id="${id}" x="0" y="0" width="600" height="600" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceAlpha" stdDeviation="${blur}" result="b"/>
      <feSpecularLighting in="b" surfaceScale="${depth}" specularConstant="1.1" specularExponent="16" lighting-color="${m.light}" result="s"><feDistantLight azimuth="235" elevation="42"/></feSpecularLighting>
      <feComposite in="s" in2="SourceAlpha" operator="in" result="spec"/>
      <feDropShadow in="SourceGraphic" dx="4" dy="5" stdDeviation="2.2" flood-color="#000" flood-opacity=".55" result="sh"/>
      <feMerge><feMergeNode in="sh"/><feMergeNode in="spec"/></feMerge></filter>`;
  const O = METAL[outer], I = METAL[inner];
  const field = two ? 212 : 262;
  const stars = Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; const r = two ? 246 : 234; return star(300 + r * Math.sin(a), 300 - r * Math.cos(a), two ? 17 : 15); }).join("");
  const num = String(n);
  const small = v <= 5;
  const size = two ? 370 : num.length > 1 ? 262 : 350;
  const nx = two ? 192 : num.length > 1 ? 206 : 176;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs>
    ${grad("o", O)}${grad("i", I)}
    <radialGradient id="shine" cx=".32" cy=".24" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></radialGradient>
    <linearGradient id="sweep" x1="0" y1="0" x2="1" y2="1"><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".42" stop-color="#fff" stop-opacity=".3"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".68" stop-color="#fff" stop-opacity=".16"/><stop offset=".76" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <filter id="grain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".55 .9" numOctaves="3" seed="${v}"/><feColorMatrix values="0 0 0 0 .1  0 0 0 0 .06  0 0 0 0 0  0 0 0 .9 -.38"/></filter>
    <filter id="wear" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="3" seed="${v + 3}"/><feColorMatrix values="0 0 0 0 .2  0 0 0 0 .1  0 0 0 0 0  0 0 0 1.3 -.55"/></filter>
    ${relief("rel", I, 9, 2.4)}${relief("relo", O, 8, 1.8)}
    <clipPath id="c"><path d="${edge}"/></clipPath><clipPath id="f"><circle cx="300" cy="300" r="${field - 6}"/></clipPath></defs>
    <path d="${edge}" fill="url(#o)"/>
    <g clip-path="url(#c)">
      ${Array.from({ length: 150 }, (_, i) => `<path d="M300 6V20" stroke="#000" stroke-opacity=".28" stroke-width="3.5" transform="rotate(${i * 2.4} 300 300)"/>`).join("")}
      <circle cx="300" cy="300" r="279" fill="none" stroke="${O.lo}" stroke-width="5"/>
      <circle cx="300" cy="300" r="283" fill="none" stroke="${O.hi}" stroke-width="4"/>
      <circle cx="300" cy="300" r="274" fill="url(#o)"/><circle cx="300" cy="300" r="273" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="5"/>
      ${two ? `<circle cx="300" cy="300" r="${field}" fill="url(#i)"/><circle cx="300" cy="300" r="${field}" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="4"/><circle cx="301" cy="302" r="${field + 3}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2.5"/>` : ""}
      ${two ? "" : `<g filter="url(#rel)" fill="${I.mid}">${Array.from({ length: 6 }, (_, i) => `<path d="M${318 + i * 34} 60V540" stroke="${I.mid}" stroke-width="3.5" fill="none" opacity=".55" clip-path="url(#f)"/>`).join("")}</g>`}
      <g clip-path="url(#f)"><g filter="url(#rel)">
        ${small ? `<circle cx="372" cy="300" r="138" fill="${I.lo}" fill-opacity=".28" stroke="${I.mid}" stroke-width="7"/>${[-70, 0, 70].map((d) => `<ellipse cx="372" cy="300" rx="${Math.abs(d) || 2}" ry="138" fill="none" stroke="${I.mid}" stroke-width="2.5"/><path d="M${372 - Math.sqrt(138 ** 2 - d ** 2)} ${300 + d}H${372 + Math.sqrt(138 ** 2 - d ** 2)}" stroke="${I.mid}" stroke-width="2.5"/>`).join("")}` : ""}
        <g transform="translate(${two ? 392 : small ? 372 : 398} ${two ? 306 : 300}) scale(${two ? 0.44 : small ? 0.27 : 0.42})"><path d="${map.land}" fill="${I.mid}"/></g></g>
        <g transform="translate(${two ? 392 : small ? 372 : 398} ${two ? 306 : 300}) scale(${two ? 0.44 : small ? 0.27 : 0.42})"><path d="${map.borders}" fill="none" stroke="${I.lo}" stroke-opacity=".7" stroke-width="5"/></g>
      </g>
      <g filter="url(#relo)" fill="${O.mid}">${stars}</g>
      <text x="${nx + 3}" y="${two ? 434 : small ? 420 : 388}" font-family="Figtree" font-weight="800" text-anchor="middle" font-size="${size}" letter-spacing="-12" fill="none" stroke="${I.lo}" stroke-opacity=".85" stroke-width="16" stroke-linejoin="round" clip-path="url(#f)">${num}</text>
      <g filter="url(#rel)" fill="${I.hi}" font-family="Figtree" font-weight="800" text-anchor="middle">
        <text x="${nx}" y="${two ? 430 : small ? 416 : 384}" font-size="${size}" letter-spacing="-12">${num}</text>
        ${two ? `<text x="394" y="${222}" font-size="58" letter-spacing="3" stroke="${I.mid}" stroke-width="2">EURO</text>` : `<text x="300" y="${small ? 494 : 468}" font-size="46" letter-spacing="3">EURO CENT</text>`}
      </g>
      <path d="${edge}" fill="#fff" filter="url(#wear)" opacity=".5"/>
      <rect width="600" height="600" filter="url(#grain)" opacity=".35"/>
      <rect width="600" height="600" fill="url(#shine)"/><rect width="600" height="600" fill="url(#sweep)"/>
    </g></svg>`;
}

// --- Banconote --------------------------------------------------------------

const NOTES = {
  5: { w: 120, h: 62, a: "#8e989b", b: "#c9b9a4", d: "#454f55", t: "#5b6b74" },
  10: { w: 127, h: 67, a: "#d8705f", b: "#efb49a", d: "#8c2a24", t: "#b33a30" },
  20: { w: 133, h: 72, a: "#5d92c9", b: "#a9cbe6", d: "#1f4a86", t: "#2a5fa5" },
  50: { w: 140, h: 77, a: "#e99a47", b: "#f7cf93", d: "#9a4a10", t: "#c0621a" },
  100: { w: 147, h: 77, a: "#6fb27a", b: "#bfdca6", d: "#1d6a42", t: "#2b8354" },
  200: { w: 153, h: 77, a: "#d8b83f", b: "#f1e096", d: "#7d6410", t: "#9c7f16" },
  500: { w: 160, h: 82, a: "#9d79bd", b: "#d6bde2", d: "#54307c", t: "#6d4299" },
};

/** Porta o finestra, con uno stile d'epoca diverso per taglio. Riquadro 0..420 x 0..460. */
function arch(v, c) {
  const L = (d, w = 4, o = 1) => `<path d="${d}" fill="none" stroke="${c.d}" stroke-width="${w}" stroke-opacity="${o}"/>`;
  const F = (d, o) => `<path d="${d}" fill="${c.d}" fill-opacity="${o}"/>`;
  const column = (x, w = 44) => F(`M${x} 130h${w}v300h${-w}z`, 0.2) + Array.from({ length: 5 }, (_, i) => L(`M${x + 5 + (i * (w - 10)) / 4} 134V426`, 2.5, 0.65)).join("") + F(`M${x - 9} 112h${w + 18}v18h${-w - 18}z M${x - 9} 428h${w + 18}v20h${-w - 18}z`, 0.6);
  const open = (d) => `<path d="${d}" fill="#fff" fill-opacity=".72"/>`;
  const rings = (f, k) => Array.from({ length: k }, (_, i) => L(f(i * 13), 3.5, 0.85 - i * 0.12)).join("");
  switch (v) {
    case 5: return column(20) + column(356) + open("M100 448V210A110 110 0 0 1 320 210V448Z") + rings((d) => `M${100 - d} 448V210A${110 + d} ${110 + d} 0 0 1 ${320 + d} 210V448`, 3) + F("M0 60h420v34H0z", 0.5) + F("M0 36h420v12H0z", 0.35) + Array.from({ length: 14 }, (_, i) => F(`M${10 + i * 29} 66h14v22h-14z`, 0.5)).join("");
    case 10: return open("M120 448V230A90 90 0 0 1 300 230V448Z") + rings((d) => `M${120 - d} 448V230A${90 + d} ${90 + d} 0 0 1 ${300 + d} 230V448`, 7) + column(0, 34) + column(386, 34) + F("M0 40h420v18H0z", 0.45) + Array.from({ length: 11 }, (_, i) => L(`M${i * 38 + 2} 104a18 18 0 0 1 36 0`, 4)).join("");
    case 20: return open("M80 448V200Q90 90 210 20Q330 90 340 200V448Z") + rings((d) => `M${80 - d} 448V200Q${90 - d} 90 210 ${20 - d}Q${330 + d} 90 ${340 + d} 200V448`, 3) + L("M145 448V250Q150 180 210 150Q270 180 275 250V448M210 150V448M80 300H340") + [[210, 118, 34], [140, 214, 24], [280, 214, 24]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.a}" fill-opacity=".45" stroke="${c.d}" stroke-width="4"/>${Array.from({ length: 6 }, (_, i) => `<circle cx="${x + r * 0.5 * Math.cos(i * 1.047)}" cy="${y + r * 0.5 * Math.sin(i * 1.047)}" r="${r * 0.24}" fill="#fff" fill-opacity=".85" stroke="${c.d}" stroke-width="2"/>`).join("")}`).join("");
    case 50: return F("M10 96L210 8L410 96Z", 0.4) + open("M60 88L210 26L360 88Z") + L("M10 96L210 8L410 96Z", 6) + column(14) + column(362) + open("M96 448V190H324V448Z") + rings((d) => `M${96 - d * 0.6} 448V${190 - d * 0.6}H${324 + d * 0.6}V448`, 3) + L("M210 190V448M96 300H324", 5) + F("M0 98h420v14H0z", 0.7);
    case 100: return open("M90 448V200C90 130 150 150 160 100C180 60 240 60 260 100C270 150 330 130 330 200V448Z") + rings((d) => `M${90 - d} 448V200C${90 - d} ${130 - d} 150 ${150 - d} 160 ${100 - d}C180 ${60 - d} 240 ${60 - d} 260 ${100 - d}C270 ${150 - d} ${330 + d} ${130 - d} ${330 + d} 200V448`, 4) + column(0, 38) + column(382, 38) + `<ellipse cx="210" cy="170" rx="34" ry="44" fill="${c.a}" fill-opacity=".5" stroke="${c.d}" stroke-width="5"/>` + L("M176 170q-40 -30 -50 10M244 170q40 -30 50 10", 5);
    case 200: return open("M40 448V230A170 170 0 0 1 380 230V448Z") + rings((d) => `M${40 - d} 448V230A${170 + d} ${170 + d} 0 0 1 ${380 + d} 230V448`, 3) + Array.from({ length: 9 }, (_, i) => L(`M210 230L${210 + 170 * Math.cos(Math.PI + (i * Math.PI) / 8)} ${230 + 170 * Math.sin(Math.PI + (i * Math.PI) / 8)}`, 4)).join("") + [60, 115].map((r) => L(`M${210 - r} 230A${r} ${r} 0 0 1 ${210 + r} 230`)).join("") + Array.from({ length: 6 }, (_, i) => L(`M${40 + i * 68} 230V448`)).join("") + [230, 302, 375].map((y) => L(`M40 ${y}H380`)).join("");
    default: return Array.from({ length: 6 }, (_, i) => Array.from({ length: 7 }, (_, j) => `<path d="M${20 + i * 64} ${20 + j * 62 + i * 5}h52v${50}h-52z" fill="${(i + j) % 3 ? "#fff" : c.a}" fill-opacity="${(i + j) % 3 ? 0.65 : 0.5}" stroke="${c.d}" stroke-width="4"/>`).join("")).join("");
  }
}

function note(v, map) {
  const c = NOTES[v], W = c.w * 10, H = c.h * 10;
  const wave = (k, amp, y0, f, ph) => `M0 ${Array.from({ length: 61 }, (_, i) => { const x = (W * i) / 60; return `${i ? "L" + x.toFixed(0) + " " : ""}${(y0 + amp * Math.sin((x / W) * f + ph + k * 0.16) * Math.cos((x / W) * 2.2 + k * 0.05)).toFixed(1)}`; }).join("")}`;
  const lines = Array.from({ length: 34 }, (_, k) => `<path d="${wave(k, H * 0.32, H * (0.08 + k * 0.026), 9, 0)}" fill="none" stroke="${k % 2 ? c.a : c.t}" stroke-width="1.7" stroke-opacity=".34"/>`).join("");
  const rosette = (x, y, r) => Array.from({ length: 24 }, (_, i) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * (i % 2 ? 0.12 : 0.3)}" fill="none" stroke="${c.t}" stroke-width="1.6" stroke-opacity=".4" transform="rotate(${i * 7.5} ${x} ${y})"/>`).join("");
  const ring = (x, y, r, s, fill) => Array.from({ length: 12 }, (_, i) => star(x + r * Math.sin((i * Math.PI) / 6), y - r * Math.cos((i * Math.PI) / 6), s, `fill="${fill}"`)).join("");
  const serial = `SP${String(v * 73856093).slice(0, 10).padEnd(10, "7")}`;
  const hx = W - W * 0.15, hw = W * 0.095;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2=".25"><stop offset="0" stop-color="${c.b}"/><stop offset=".3" stop-color="${c.a}" stop-opacity=".75"/><stop offset=".55" stop-color="${c.b}"/><stop offset=".8" stop-color="${c.a}" stop-opacity=".6"/><stop offset="1" stop-color="${c.b}"/></linearGradient>
    <linearGradient id="holo" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#eef3f5"/><stop offset=".14" stop-color="#a9b8c2"/><stop offset=".26" stop-color="#d9f0e4"/><stop offset=".38" stop-color="#f3d9ee"/><stop offset=".5" stop-color="#b9cdea"/><stop offset=".62" stop-color="#f7f3cf"/><stop offset=".76" stop-color="#9fb0ba"/><stop offset=".88" stop-color="#e2edf5"/><stop offset="1" stop-color="#a5b4bd"/></linearGradient>
    <linearGradient id="em" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stop-color="#0c6b52"/><stop offset=".45" stop-color="#2fae7c"/><stop offset=".6" stop-color="#1c7fa0"/><stop offset="1" stop-color="#0d3f6d"/></linearGradient>
    <linearGradient id="fold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".14"/><stop offset=".06" stop-color="#fff" stop-opacity=".16"/><stop offset=".47" stop-color="#fff" stop-opacity=".06"/><stop offset=".497" stop-color="#000" stop-opacity=".16"/><stop offset=".505" stop-color="#fff" stop-opacity=".34"/><stop offset=".56" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient>
    <filter id="paper" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".04 .5" numOctaves="4" seed="${v}"/><feColorMatrix values="0 0 0 0 .25  0 0 0 0 .2  0 0 0 0 .12  0 0 0 .8 -.36"/></filter>
    <filter id="ink" x="-5%" y="-5%" width="110%" height="110%"><feDropShadow dx="1.5" dy="2" stdDeviation=".6" flood-color="#fff" flood-opacity=".7"/></filter>
    <clipPath id="r"><rect width="${W}" height="${H}" rx="9"/></clipPath></defs>
    <g clip-path="url(#r)">
      <rect width="${W}" height="${H}" fill="#f7f2e6"/><rect width="${W}" height="${H}" fill="url(#bg)" opacity=".82"/>
      ${lines}${rosette(W * 0.7, H * 0.52, H * 0.4)}
      <g transform="translate(${W * 0.62} ${H * 0.55}) scale(${H / 1050})" opacity=".34"><path d="${map.land}" fill="${c.t}"/></g>
      ${ring(W * 0.63, H * 0.5, H * 0.34, H * 0.034, c.t)}
      <g transform="translate(${W * (v >= 100 ? 0.285 : 0.25)} ${H * 0.13}) scale(${(H * 0.83) / 460})" filter="url(#ink)">${arch(v, c)}</g>
      <g font-family="Figtree" font-weight="800" fill="${c.d}">
        <text x="${W * 0.6}" y="${H * 0.9}" font-size="${H * 0.07}" letter-spacing="2">EURO <tspan font-weight="600">ΕΥΡΩ</tspan></text>
        <text x="${W * 0.832}" y="${H * 0.33}" font-size="${H * (v >= 100 ? 0.27 : 0.33)}" text-anchor="end" letter-spacing="-6" filter="url(#ink)">${v}</text>
        <text x="${W * 0.028}" y="${H * 0.93}" font-size="${H * (v >= 100 ? 0.33 : 0.42)}" fill="url(#em)" letter-spacing="-6" filter="url(#ink)">${v}</text>
        <text x="${W * 0.6}" y="${H * 0.965}" font-size="${H * 0.045}" font-weight="600" letter-spacing="3">SPICCY · 2026</text>
        <text transform="translate(${W * 0.195} ${H * 0.52}) rotate(-90)" font-size="${H * 0.056}" font-weight="700" letter-spacing="2">${serial}</text>
      </g>
      <g><rect x="${W * 0.028}" y="${H * 0.075}" width="${W * 0.105}" height="${W * 0.072}" rx="3" fill="#1f3f94"/>${ring(W * 0.0805, H * 0.075 + W * 0.036, W * 0.025, W * 0.0058, "#ffd84a")}</g>
      <path d="M${W * 0.028} ${H * 0.47}q22 -34 40 -4t44 -10q-10 34 22 14t42 -6" fill="none" stroke="${c.d}" stroke-width="4"/>
      <g><rect x="${hx}" width="${hw}" height="${H}" fill="url(#holo)"/>
        ${Array.from({ length: 16 }, (_, i) => `<path d="M${hx} ${i * H * 0.07 - 30}l${hw} 46" stroke="#fff" stroke-opacity=".5" stroke-width="5"/>`).join("")}
        <rect x="${hx + 5}" y="${H * 0.1}" width="${hw - 10}" height="${H * 0.28}" rx="6" fill="#f4f9fb" fill-opacity=".72" stroke="#7f909b" stroke-width="3"/>
        <g font-family="Figtree" font-weight="800" text-anchor="middle" fill="#5b6c78"><text x="${hx + hw / 2}" y="${H * 0.31}" font-size="${H * 0.2}">€</text><text x="${hx + hw / 2}" y="${H * 0.62}" font-size="${H * (v >= 100 ? 0.11 : 0.16)}">${v}</text></g>
        ${ring(hx + hw / 2, H * 0.8, hw * 0.34, hw * 0.075, "#6f818d")}</g>
      ${Array.from({ length: 9 }, (_, i) => `<path d="M${W - 26} ${H * 0.2 + i * H * 0.07}l22 -12" stroke="${c.d}" stroke-width="6" stroke-opacity=".6"/>`).join("")}
      <rect width="${W}" height="${H}" filter="url(#paper)" opacity=".5"/>
      <rect width="${W}" height="${H}" fill="url(#fold)"/>
      <rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="8" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="3"/>
    </g></svg>`;
}

(async () => {
  const map = await europe();
  const font = fs.readFileSync(path.join(__dirname, "../node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2")).toString("base64");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(`<style>@font-face{font-family:Figtree;src:url(data:font/woff2;base64,${font});font-weight:300 900}body{margin:0;font-family:Figtree}svg{display:block}</style><b>x</b><div id="a"></div>`);
  await page.evaluate(() => document.fonts.load("800 20px Figtree"));
  const all = [...[1, 2, 5, 10, 20, 50, 100, 200].map((v) => ["c" + v, coin(v, map), 264, 264]), ...Object.keys(NOTES).map((v) => ["n" + v, note(+v, map), NOTES[v].w * 3.1, NOTES[v].h * 3.1])];
  for (const [name, svg, w, h] of all) {
    const [W, H] = [Math.round(w), Math.round(h)];
    await page.setViewportSize({ width: W, height: H });
    await page.evaluate(([svg, W, H]) => { document.body.innerHTML = svg; const s = document.querySelector("svg"); s.setAttribute("width", W); s.setAttribute("height", H); }, [svg, W, H]);
    const png = (await page.screenshot({ omitBackground: true })).toString("base64");
    const webp = await page.evaluate(async (b64) => {
      const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; c.getContext("2d").drawImage(img, 0, 0);
      return c.toDataURL("image/webp", 0.86).split(",")[1];
    }, png);
    fs.writeFileSync(path.join(OUT, name + ".webp"), Buffer.from(webp, "base64"));
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
