// Dice qué textos de la app no están traducidos y qué traducciones sobran.
// Uso: node scripts/textos.mjs [idioma]   (sin nada, inglés). Termina con error si falta alguno.
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const idioma = process.argv[2] || "en";
const raiz = new URL("../", import.meta.url);
const html = (await readFile(new URL("index.html", raiz), "utf8")).replace(/\/\*[\s\S]*?\*\//g, ""); // sin comentarios
const caja = { MG: { textos: {} } };
vm.runInNewContext(await readFile(new URL(`idiomas/${idioma}.js`, raiz), "utf8"), caja);
const { textos } = caja.MG.textos[idioma];

const usados = new Set();
// en el código: T("…") y N("…")
for (const m of html.matchAll(/\b[TN]\(("(?:[^"\\]|\\.)*")/g)) usados.add(JSON.parse(m[1]));
// en el HTML fijo: los textos y las etiquetas para el lector de pantalla
const fijo = html.slice(html.indexOf("<body>")).replace(/<(script|svg)\b[\s\S]*?<\/\1>/g, "")
  .replace(/<(\w+)[^>]*translate="no"[^>]*>[\s\S]*?<\/\1>/g, "");
for (const m of fijo.matchAll(/(?:aria-label|placeholder)="([^"]+)"/g)) usados.add(m[1]);
for (const m of fijo.matchAll(/>([^<]+)</g)) usados.add(m[1].replace(/\s+/g, " ").trim());
// los nombres de las fuentes llegan en data.json
for (const x of JSON.parse(await readFile(new URL("data.json", raiz), "utf8")).sources || []) usados.add(x);

const faltan = [...usados].filter(t => /\p{L}/u.test(t) && !Object.hasOwn(textos, t));
const sobran = Object.keys(textos).filter(t => !usados.has(t));
// los datos entre llaves, como {n}, tienen que estar en los dos idiomas
const huecos = s => (s.match(/\{\w+\}/g) || []).sort().join();
const rotos = Object.entries(textos).filter(([a, b]) => huecos(a) !== huecos(b)).map(([a]) => a);
for (const [que, l] of [["Faltan por traducir", faltan], ["Ya no se usan", sobran], ["Con los {datos} cambiados", rotos]])
  if (l.length) console.log(`${que} (${l.length}):\n` + l.map(t => "  " + JSON.stringify(t)).join("\n"));
if (faltan.length || rotos.length) process.exit(1);
console.log(`Todo traducido: ${usados.size} textos.`);
