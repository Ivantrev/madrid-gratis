// Dibuja las imágenes que llevan el nombre de la app:
//  - icons/compartir.jpg, la tarjeta que sale al mandar el enlace por WhatsApp y similares
//  - los iconos (icon-192, icon-512, icon-maskable-512 e icon-apple-180), con la inicial del nombre
// Coge de index.html el nombre (og:site_name), la frase (og:image:alt, tras los dos puntos), la silueta y los colores
// del atardecer: si cambia algo de eso, se vuelve a ejecutar.
// Uso: node scripts/imagenes.mjs   (necesita Playwright con Chromium)
import { createRequire } from "node:module";
import { readFile, stat } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright");

const raiz = new URL("../", import.meta.url);
const html = await readFile(new URL("index.html", raiz), "utf8");
const saca = (re, que) => { const m = html.match(re); if (!m) throw new Error(`no encuentro ${que} en index.html`); return m[1]; };
const nombre = saca(/property="og:site_name" content="([^"]+)"/, "og:site_name");
const frase = saca(/property="og:image:alt" content="[^":]+: ([^"]+)"/, "la frase de og:image:alt");
const silueta = saca(/(<g id="silueta">[\s\S]*?\n<\/g>)/, "la silueta");
const colores = saca(/\[data-cielo=tarde\]\{(--c1[^}]+)\}/, "los colores del atardecer");
const letra = async f => `url(data:font/woff2;base64,${(await readFile(new URL(`vendor/fonts/${f}.woff2`, raiz))).toString("base64")})`;
const base = `<!DOCTYPE html><meta charset="utf-8"><style>
@font-face{font-family:S;src:${await letra("instrument-serif-latin-400-normal")}}
@font-face{font-family:S;font-style:italic;src:${await letra("instrument-serif-latin-400-italic")}}
@font-face{font-family:I;font-weight:100 900;src:${await letra("inter-latin-wght-normal")}}
body{${colores};margin:0}
`;
const pagina = `${base}body{width:1200px;height:630px;overflow:hidden;position:relative;background:var(--cielo);color:var(--sobre);text-align:center}
h1{font:400 168px/1 S;letter-spacing:-.01em;margin:0;padding-top:88px;white-space:nowrap}h1 span{display:inline-block}
p{font:500 44px/1.2 I;margin:22px 0 0}
svg{position:absolute;left:0;bottom:0;width:1200px;height:270px}
.s1{fill:var(--s1)}.s2{fill:var(--s2)}.s3{fill:var(--s3)}.sl{fill:var(--sl)}
</style><h1><span>${nombre}</span></h1><p>${frase}</p>
<svg viewBox="100 0 889 200" preserveAspectRatio="xMidYMax slice">${silueta}</svg>`;

const nav = await chromium.launch();
try {
  const p = await nav.newPage({ viewport: { width: 1200, height: 630 } });
  await p.setContent(pagina);
  await p.evaluate(async () => {
    await document.fonts.ready;
    // un nombre largo se encoge hasta caber
    const s = document.querySelector("h1 span"), h = s.parentElement;
    for (let t = 168; s.offsetWidth > 1040 && t > 60; t -= 4) h.style.fontSize = t + "px";
  });
  const salida = new URL("icons/compartir.jpg", raiz);
  await p.screenshot({ path: salida.pathname, type: "jpeg", quality: 88 });
  // iconos: fondo entero para Android (maskable) y iPhone, que ya recortan ellos; esquinas redondas en los demás
  for (const [archivo, lado, redondo, letra] of [["icon-192", 192, 1, 78], ["icon-512", 512, 1, 78], ["icon-maskable-512", 512, 0, 62], ["icon-apple-180", 180, 0, 78]]) {
    await p.setViewportSize({ width: lado, height: lado });
    await p.setContent(`${base}body{background:transparent}div{width:100vw;height:100vh;box-sizing:border-box;border-radius:${redondo ? 20 : 0}vw;background:var(--cielo);color:#fff;display:grid;place-items:center;font:italic 400 ${letra}vw/1 S}</style><div><span>${nombre[0]}</span></div>`);
    await p.evaluate(async () => {
      await document.fonts.ready;
      // centra el dibujo de la letra, no su caja
      const e = document.querySelector("span"), c = document.createElement("canvas").getContext("2d"), f = getComputedStyle(e);
      c.font = `italic 400 ${f.fontSize} S`;
      const m = c.measureText(e.textContent), r = e.getBoundingClientRect();
      const base = r.top + (r.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
      const x = r.left + (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, y = base + (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2;
      e.style.transform = `translate(${innerWidth / 2 - x}px,${innerHeight / 2 - y}px)`;
    });
    await p.screenshot({ path: new URL(`icons/${archivo}.png`, raiz).pathname, omitBackground: !!redondo });
  }
  console.log(`icons/compartir.jpg: ${Math.round((await stat(salida)).size / 1024)} KB`);
} finally { await nav.close(); }
