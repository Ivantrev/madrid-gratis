// Bares y discotecas de OpenStreetMap (© colaboradores de OpenStreetMap, ODbL) para update-data.mjs.
// Llegan en la misma descarga nocturna que los demás sitios (ver CONSULTA en osm.mjs) y van a locales.json,
// aparte de data.json, porque son miles.
// amenity=nightclub es una discoteca; amenity=bar y amenity=pub son bares.
import { cercaDe, limpio, metros, norm, red } from "./osm.mjs";

/* ---------- correcciones hechas a mano: aquí ocultas un local, con el número que sale en su enlace de OpenStreetMap ---------- */
const OCULTOS = new Set((
  // clubes de sexo o de alterne, y un club de pádel marcado como discoteca por error
  "1262044248 4821324021 9202701544 9455397962 11277866104 11529287390").split(" "));
const ADULTOS = /swinger|liberales|intercambio de parejas|er[oó]tic|strip ?(club|tease)|striptease|escort|puticlub|whisker[ií]a|\bnight ?club camelot|gentlem[ae]n|\bsex\b/i;

/* ---------- horarios ---------- */
const DIAS = ["su", "mo", "tu", "we", "th", "fr", "sa"], LETRA = ["D", "L", "M", "X", "J", "V", "S"], ORDEN = [1, 2, 3, 4, 5, 6, 0];
const hhmm = (h, m) => String(h).padStart(2, "0") + ":" + m;

/** «Th-Sa 23:00-06:00; Su off» -> { w0: [], w4: [["23:00","06:00"]], … }. Si la hora final es menor, cierra al día siguiente.
 *  Devuelve null si trae algo que no se entiende del todo: mejor no dar horario que dar uno equivocado. */
export function leerHorario(texto) {
  let t = String(texto || "").toLowerCase().replace(/\s+/g, " ").trim()
    .replace(/(\d\d:\d\d\+?), ?(?=[a-z]{2})/g, "$1; "); // «Mo-Th 08:00-24:00, Fr 08:00-02:00»
  if (!t) return null;
  if (t === "24/7") return { "*": [["00:00", "23:59"]] };
  const sem = {};
  for (const regla of t.split(";").map(r => r.trim()).filter(Boolean)) {
    if (/^(ph|sh)(,(ph|sh))*( .*)?$/.test(regla)) continue; // festivos: la app ya avisa esos días
    const m = regla.replace(/\s*([,-])\s*/g, "$1").match(/^((?:[a-z]{2}(?:-[a-z]{2})?)(?:,[a-z]{2}(?:-[a-z]{2})?)*)?:? ?(off|closed|[\d:,+-]+)$/);
    if (!m) return null;
    let dias = [];
    for (const d of m[1] ? m[1].split(",") : ["mo-su"]) {
      if (d === "ph" || d === "sh") continue;
      const [a, b = a] = d.split("-").map(x => DIAS.indexOf(x));
      if (a < 0 || b < 0) return null;
      for (let i = a; ; i = (i + 1) % 7) { dias.push(i); if (i === b) break; }
    }
    let horas = [];
    if (!/off|closed/.test(m[2])) for (const h of m[2].split(",")) {
      const x = h.match(/^(\d{1,2}):(\d\d)-(\d{1,2}):(\d\d)\+?$/);
      if (!x || +x[1] > 23 || +x[3] > 30 || +x[2] > 59 || +x[4] > 59) return null;
      const ini = hhmm(+x[1], x[2]), fin = hhmm(+x[3] % 24, x[4]);
      if (ini === fin && ini !== "00:00") return null;
      horas.push([ini, fin === "00:00" ? "23:59" : fin]);
    }
    horas.sort((a, b) => a[0].localeCompare(b[0]));
    for (const d of dias) sem["w" + d] = horas;
  }
  if (!Object.values(sem).some(h => h.length)) return null;
  for (let d = 0; d < 7; d++) sem["w" + d] ??= [];
  return sem;
}
/* «V 00:00-06:00» en una discoteca suele querer decir la noche del viernes, pero al pie de la letra es la del jueves:
   se enseña el texto y no se calcula si está abierta */
const dudoso = hrs => !hrs["*"] && Object.values(hrs).flat().some(([a, b]) => a < "05:00" && b <= "08:00" && b > a);

const hora = h => h === "23:59" ? "00:00" : h;
export function textoHorario(hrs) {
  if (hrs["*"]) return "Abierto a todas horas";
  const t = d => hrs["w" + d].map(([a, b]) => hora(a) + "–" + hora(b)).join(" y ");
  const grupos = [];
  for (const d of ORDEN) {
    const g = grupos.at(-1), x = t(d);
    if (g && g.t === x) g.b = d; else grupos.push({ a: d, b: d, t: x });
  }
  if (grupos.length === 1) return "Todos los días " + grupos[0].t;
  return grupos.filter(g => g.t).map(g => (g.a === g.b ? LETRA[g.a] : LETRA[g.a] + "–" + LETRA[g.b]) + " " + g.t).join(" · ");
}

/* ---------- dónde ---------- */
function dentro([lat, lon], anillo) { // punto dentro de un polígono
  let si = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [y1, x1] = anillo[i], [y2, x2] = anillo[j];
    if (y1 > lat !== y2 > lat && lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1) si = !si;
  }
  return si;
}
function web(t) {
  for (const v of [t.website, t["contact:website"], t.url]) {
    try { const u = new URL(String(v || "").split(";")[0].trim()); if (/^https?:$/.test(u.protocol) && u.href.length < 200) return u.href; } catch {}
  }
  return "";
}
const terraza = t => !!t.outdoor_seating && !/^(no|unknown|disused|closed)$/i.test(t.outdoor_seating); // yes, sidewalk, terrace, garden…
const abierto = t => ["disused", "abandoned", "closed"].every(k => !t[k] || t[k] === "no") && !/^(private|no|members)$/.test(t.access || "")
  && !/^(closed|off)$/i.test(t.opening_hours || "") && !/^(closed|out_of_order|out_of_service)$/.test(t.operational_status || "");

/** Convierte la respuesta de Overpass en { bar, disco }. Cada local es una fila:
 *  [id, "b" o "d", nombre, lat, lon, zona, municipio, dirección, horario en texto, horas por día o 0, web, 1 si es un bar con terraza]
 *  distritos: { nombre: [anillo, …] } de los distritos que la app distingue. */
export function mapLocales(json, distritos) {
  const todos = json?.elements || [];
  const capital = new Set(todos.filter(e => !e.tags).map(e => e.type + e.id));
  const sitios = todos.filter(e => e.tags?.place && e.tags.name).map(e => ({ t: limpio(e.tags.name, 80), ll: [e.lat, e.lon], b: /^(suburb|quarter|neighbourhood)$/.test(e.tags.place) }));
  const barrios = sitios.filter(s => s.b), pueblos = sitios.filter(s => !s.b);
  const out = { bar: [], disco: [] }, vistos = new Map();
  // primero las discotecas y lo que trae más datos: es lo que se queda si un local está dos veces
  const peso = e => (e.tags.amenity === "nightclub" ? 4 : 0) + (e.tags.opening_hours ? 2 : 0) + (web(e.tags) ? 1 : 0);
  const locales = todos.filter(e => /^(bar|pub|nightclub)$/.test(e.tags?.amenity || "")).sort((a, b) => peso(b) - peso(a) || a.id - b.id);
  for (const e of locales) {
    const t = e.tags, p = e.center || e, nombre = limpio(t.name, 90);
    if (!nombre || !abierto(t) || OCULTOS.has(String(e.id)) || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
    if (ADULTOS.test([nombre, t.description, t.website, t["contact:website"]].join(" ")) || /^(yes|only)$/.test(t.stripclub || "") || t.swingerclub) continue;
    const ll = [red(p.lat), red(p.lon)], clave = norm(nombre), iguales = vistos.get(clave) || [];
    if (iguales.some(o => metros(o, ll) < 80)) continue;
    vistos.set(clave, [...iguales, ll]);
    const cap = capital.has(e.type + e.id);
    const zona = cap ? Object.keys(distritos).find(d => distritos[d].some(a => dentro(ll, a))) || "Otros distritos" : "Comunidad de Madrid";
    const cerca = cap ? cercaDe(ll, barrios, 1500) : cercaDe(ll, pueblos, 6000);
    const ciudad = limpio(t["addr:city"], 60);
    const mun = cap ? "Madrid" : /^[^\d]+$/.test(ciudad) && ciudad !== "Madrid" ? ciudad : "Comunidad de Madrid";
    const calle = limpio(t["addr:street"], 90), num = limpio(t["addr:housenumber"], 12);
    const donde = calle ? calle + (num ? ", " + num : "") + (cerca && cerca !== mun ? ` (${cerca})` : "") : cerca ? "Cerca de " + cerca : "Sin dirección: usa «Cómo llegar»";
    const hrs = leerHorario(t.opening_hours), disco = t.amenity === "nightclub";
    out[disco ? "disco" : "bar"].push([e.type[0] + e.id, disco ? "d" : "b", nombre, ...ll, zona, mun, donde,
      hrs ? textoHorario(hrs) : "", hrs && !dudoso(hrs) ? hrs : 0, web(t), ...(!disco && terraza(t) ? [1] : [])]);
  }
  for (const k of ["bar", "disco"]) out[k].sort((a, b) => a[2].localeCompare(b[2], "es") || a[0].localeCompare(b[0]));
  return out;
}
