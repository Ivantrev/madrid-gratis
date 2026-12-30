// Dibuja icons/compartir.jpg, la imagen que sale al mandar el enlace de la app por WhatsApp y similares.
// Coge de index.html el nombre (og:site_name), la frase (og:image:alt, tras los dos puntos), la silueta y los colores
// del atardecer: si cambia algo de eso, se vuelve a ejecutar.
// Uso: node scripts/imagen-compartir.mjs   (necesita Playwright con Chromium)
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
// la última palabra va en cursiva, como en la cabecera de la app
const i = nombre.lastIndexOf(" ");
const titulo = i < 0 ? nombre : `${nombre.slice(0, i)} <em>${nombre.slice(i + 1)}</em>`;

const pagina = `<!DOCTYPE html><meta charset="utf-8"><style>
@font-face{font-family:S;src:${await letra("instrument-serif-latin-400-normal")}}
@font-face{font-family:S;font-style:italic;src:${await letra("instrument-serif-latin-400-italic")}}
@font-face{font-family:I;font-weight:100 900;src:${await letra("inter-latin-wght-normal")}}
body{${colores};margin:0;width:1200px;height:630px;overflow:hidden;position:relative;background:var(--cielo);color:var(--sobre);text-align:center}
h1{font:400 168px/1 S;letter-spacing:-.01em;margin:0;padding-top:88px;white-space:nowrap}h1 span{display:inline-block}em{color:var(--gold)}
p{font:500 44px/1.2 I;margin:22px 0 0}
svg{position:absolute;left:0;bottom:0;width:1200px;height:270px}
.s1{fill:var(--s1)}.s2{fill:var(--s2)}.s3{fill:var(--s3)}.sl{fill:var(--sl)}
</style><h1><span>${titulo}</span></h1><p>${frase}</p>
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
  console.log(`icons/compartir.jpg: ${Math.round((await stat(salida)).size / 1024)} KB`);
} finally { await nav.close(); }
