// Añade a la copia publicada de index.html una política de seguridad de contenido (CSP):
// el navegador solo ejecuta el código de la app y solo se conecta a los servicios de abajo.
// Se calcula al publicar porque depende del código exacto; así index.html se edita como siempre.
// Si la app empieza a usar otro servicio de internet, hay que añadirlo aquí.
// Uso: node scripts/csp.mjs _site/index.html
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const archivo = process.argv[2];
if (!archivo) throw new Error("falta la ruta de index.html");
const html = await readFile(archivo, "utf8");

const huellas = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(m => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
const politica = [
  "default-src 'none'",
  `script-src 'self' ${huellas.join(" ")}`,
  "style-src 'self' 'unsafe-inline'", // los colores de cada ficha van en atributos style
  "img-src 'self' data: https://tile.openstreetmap.org",
  "font-src 'self'",
  "connect-src 'self' https://api.open-meteo.com",
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

const marca = '<meta charset="utf-8">';
if (!huellas.length || !html.includes(marca)) throw new Error("index.html ha cambiado de forma: revisa scripts/csp.mjs");
await writeFile(archivo, html.replace(marca, () => `${marca}\n<meta http-equiv="Content-Security-Policy" content="${politica}">`));
