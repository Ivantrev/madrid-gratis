// Actualiza data.json cada noche.
// 1. Planes revisados a mano: data/curated.json (no se tocan).
// 2. Agenda de datos abiertos del Ayuntamiento de Madrid (actividades culturales y de ocio, próximos 100 días).
// 3. Opcional: eventos de Ticketmaster en Madrid, si existe la variable TM_API_KEY.
// 4. Miradores, zonas de picnic, skateparks y fuentes de OpenStreetMap (scripts/osm.mjs). Las fuentes van aparte, en fuentes.json.
// Si una fuente falla, se conservan los eventos de esa fuente de la última vez y el script no rompe la web.
// Uso: node scripts/update-data.mjs            (descarga de internet)
//      node scripts/update-data.mjs --madrid=archivo.json [--tm=archivo.json] [--osm=archivo.json]   (pruebas con archivos locales)

import { readFile, writeFile } from "node:fs/promises";
import { OVERPASS_URLS, CONSULTA, mapOsm, fiable } from "./osm.mjs";
import { mapLocales } from "./locales.mjs";

const DAYS_AHEAD = 30;          // eventos de los próximos 30 días
const MAX_AUTO = 1500;          // tope de eventos automáticos para que la web siga siendo ligera
const MADRID_URLS = [           // si el Ayuntamiento cambia la dirección, añade la nueva aquí arriba
  "https://datos.madrid.es/dataset/206974-0-agenda-eventos-culturales-100/resource/206974-0-agenda-eventos-culturales-100-json/download/206974-0-agenda-eventos-culturales-100.json",
  "https://datos.madrid.es/egob/catalogo/206974-0-agenda-eventos-culturales-100.json",
];
const ZONAS = ["Centro", "Retiro", "Salamanca", "Chamberí", "Moncloa", "Arganzuela", "Latina", "Chamartín"];
const TZ = "Europe/Madrid";

const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, "").split("=")));

/* ---------- utilidades de fechas (en hora de Madrid) ---------- */
function madridToday() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return args.today || p; // AAAA-MM-DD
}
const addDays = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dow = s => new Date(s + "T12:00:00Z").getUTCDay();
const WD = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 0 };
const clean = (v, max = 400) => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const hhmm = v => { const m = String(v ?? "").match(/(\d{1,2}):(\d{2})/); return m ? m[1].padStart(2, "0") + ":" + m[2] : null; };
const httpsOnly = u => /^https?:\/\//.test(u || "") ? String(u).replace(/^http:/, "https:") : "";

async function getJson(url, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "madrid-gratis-update/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) { last = e; await new Promise(res => setTimeout(res, 2000 * (i + 1))); }
  }
  throw last;
}

/* OpenStreetMap: servidores públicos y a menudo saturados; se insiste poco y con pausas largas */
async function fetchOsm(report) {
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    if (vuelta) await new Promise(res => setTimeout(res, 45000));
    for (const u of OVERPASS_URLS) {
      try {
        const r = await fetch(u, {
          method: "POST", body: new URLSearchParams({ data: CONSULTA }), signal: AbortSignal.timeout(130000),
          headers: { "User-Agent": "madrid-gratis-update/1.0", Accept: "application/json" },
        });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const j = await r.json();
        if (j.remark) throw new Error(String(j.remark).slice(0, 160));
        return j;
      } catch (e) { report.push(`OpenStreetMap: ${new URL(u).host} -> ${e.message}`); }
    }
  }
  throw new Error("ningún servidor respondió");
}

/* ---------- 1) Agenda del Ayuntamiento de Madrid ---------- */
function tagsFor(type, audience, title, place) {
  const t = (type + " " + audience + " " + title).toLowerCase();
  const g = new Set(/biblioteca|centro|museo|teatro|sala\b|auditorio/i.test(place) ? ["cubierto"] : []);
  if (/musica|concierto|jazz|flamenco|coro/.test(t)) g.add("musica");
  if (/exposici|teatro|danza|artes|cine|fotograf|museo|pintur/.test(t)) g.add("arte");
  if (/infantil|niñ|familia|cuentacuento|titere|títere|marioneta/.test(t)) g.add("ninos");
  if (/aire libre|paseo|ruta|parque|calle/.test(t)) { g.delete("cubierto"); g.add("aire"); }
  return [...g];
}
function zonaFor(ev) {
  const raw = decodeURIComponent(String(ev?.address?.district?.["@id"] || "")).split("/").pop() || "";
  const n = raw.replace(/([a-z])([A-Z])/g, "$1 $2");
  const hit = ZONAS.find(z => n.toLowerCase().startsWith(z.toLowerCase().slice(0, 5)));
  return hit || "Otros distritos";
}
function expandDays(ev, from, to) {
  const s = String(ev.dtstart || "").slice(0, 10), e = String(ev.dtend || ev.dtstart || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return [];
  const excl = new Set(String(ev["excluded-days"] || "").split(/[;,]/).map(x => x.trim().slice(0, 10)).filter(Boolean));
  const rd = String(ev?.recurrence?.days || "").split(/[,\s]+/).map(x => WD[x.trim().toUpperCase()]).filter(x => x !== undefined);
  const out = [];
  for (let d = s < from ? from : s; d <= e && d <= to; d = addDays(d, 1)) {
    if (excl.has(d)) continue;
    if (rd.length && !rd.includes(dow(d))) continue;
    out.push(d);
  }
  return out;
}
/* Planes que llegan sin coordenadas (cabalgatas, coros en plazas…): salen en la lista, no en el mapa */
const plano = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const NO_PLAN = /centros de mayores|^servicio de|^puntos de intercambio|^campamento|^clases |^cursos? |^talleres monograficos|^iluminacion|^exposiciones en el distrito/;
function planAbierto(ev, type, title, desc) {
  if (/^(CursosTalleres|Campamentos)$/.test(type) || /^\s*Mayores\s*$/i.test(ev.audience || "") || NO_PLAN.test(plano(title))) return false;
  return !!(desc || clean(ev["event-location"]) || /\b(en|parque|plaza|parroquia|mercado)\b/.test(plano(title))); // sin texto ni sitio no se puede ir
}
// el sitio, si la descripción empieza un apartado «Lugar: …» o el título acaba en «en Plaza…»
const EN_SITIO = /\ben (?:el |la )?((?:plaza|plazoleta|explanada|parque|parroquia|mercado|calle|paseo)\b.+)$/i;
const LUGAR = /\bLugar(?: de celebración)?:\s*(.{4,90}?)(?=(?<!\b(?:Avda|Av|C|Pza|Pl|Sta|Sto|S|N))\.(?:\s|$)|\s+(?:Lugar|Fechas?|Horarios?|Hora|Duración|Día|Con motivo|Mago|Compañía|Colabora|Organiza)\b|$)/i;
const lugarDe = (title, desc) => (desc.match(LUGAR) || title.match(EN_SITIO) || [])[1]?.replace(/[\s.,;:]+$/, "") || "";

function mapMadrid(json, today) {
  const to = addDays(today, DAYS_AHEAD), list = json?.["@graph"] || [];
  const out = [];
  const seasonEnd = (+today.slice(0, 4) + (today.slice(5, 7) === "01" ? 0 : 1)) + "-01-07"; // lo que acaba más tarde no es "de Navidad"
  for (const ev of list) {
    const id = String(ev.id || ev.uid || "").replace(/\W/g, "");
    const title = clean(ev.title, 160);
    const lat = +ev?.location?.latitude, lon = +ev?.location?.longitude;
    if (!id || !title || /^\W*(anulad|cancelad|suspendid)/i.test(title)) continue;
    const conSitio = Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0;
    if (conSitio && (lat < 39.8 || lat > 41.2 || lon < -4.6 || lon > -3)) continue;
    const free = Number(ev.free) === 1;
    const s = String(ev.dtstart || "").slice(0, 10), e = String(ev.dtend || ev.dtstart || "").slice(0, 10);
    const long = Number(ev["event-type"] === "larga duración") || (!ev?.recurrence?.days && s && e && (new Date(e) - new Date(s)) / 864e5 > 14);
    const type = decodeURIComponent(String(ev["@type"] || "")).split("/").pop() || "";
    const time = hhmm(ev.time) === "00:00" ? "" : hhmm(ev.time);
    const place = clean(ev["event-location"], 120);
    const street = clean(ev?.address?.area?.["street-address"], 120);
    const price = clean(ev.price, 160);
    const desc = clean(ev.description, conSitio ? 380 : 600);
    if (!conSitio && !planAbierto(ev, type, title, desc)) continue;
    const donde = [place, street].filter(Boolean).join(", ") || (conSitio ? "" : lugarDe(title, desc));
    const barrio = conSitio ? "" : ZONAS.find(z => z !== "Centro" && plano(title).split(" ").includes(plano(z)));
    // sin coordenadas y sin precio: «consulta», salvo las cabalgatas, que son desfiles en la calle
    const base = {
      id: "am" + id, c: e <= seasonEnd && /navid|belén|belen|reyes magos|villancic|nochevieja|campanadas/i.test(title + " " + desc) ? ["navidad"] : [],
      t: title, w: donde || (conSitio ? "Madrid" : desc ? "Lugar o recorrido en la descripción" : "Consulta el lugar en la fuente oficial"), z: barrio || zonaFor(ev), mun: "Madrid",
      pr: free || (!conSitio && !price && /^cabalgatas? /.test(plano(title))) ? "gratis" : !conSitio && !price ? "consulta" : "pago", g: tagsFor(type, String(ev.audience || ""), title, place),
      n: [desc, !free && price ? "Precio: " + price + "." : "", free && price ? price : ""].filter(Boolean).join(" ").slice(0, 600),
      ...(conSitio ? { ll: [Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5] } : { sinll: donde ? 1 : 2 }), // sinll 2: tampoco se sabe el sitio
      src: httpsOnly(ev.link) || "https://www.madrid.es", rev: today, auto: "madrid",
    };
    if (long) {
      if (e < today || s > to) continue;
      out.push({ ...base, k: "expo", dow: [0, 1, 2, 3, 4, 5, 6], from: s > today ? s : undefined, to: e, h: time ? "Desde las " + time + " · consulta el horario" : "Consulta horario" });
    } else {
      const d = expandDays(ev, today, to);
      if (!d.length) continue;
      out.push({ ...base, k: "evento", d, h: time ? (d.length > 1 ? "A las " + time : time) : "Consulta la hora", hrs: time ? { "*": [[time, time]] } : undefined });
    }
  }
  return out;
}

/* Quita los planes sin coordenadas repetidos: entre sí, con los que sí las traen y con los puestos a mano («rep» en curated.json) */
function sinRepetir(list, curatedItems) {
  const reps = curatedItems.filter(i => i.rep).map(i => [new RegExp(i.rep), i]);
  const dias = i => i.d || [i.from || ""];
  const firmas = i => dias(i).flatMap(d => [d + "|" + plano(i.t), ...(i.n.length > 80 ? [d + "|" + plano(i.n).slice(0, 60)] : [])]);
  const vistos = new Set(list.filter(i => !i.sinll).flatMap(firmas));
  const fuera = new Set();
  // primero los que traen descripción, para quedarse con la ficha más completa
  for (const i of list.filter(i => i.sinll).sort((a, b) => (b.n ? 1 : 0) - (a.n ? 1 : 0))) {
    const f = firmas(i);
    if (f.some(x => vistos.has(x)) || reps.some(([re, c]) => re.test(plano(i.t)) && (!c.d || !i.d || i.d.some(x => c.d.includes(x))))) fuera.add(i);
    else f.forEach(x => vistos.add(x));
  }
  return list.filter(i => !fuera.has(i));
}

/* ---------- 2) Ticketmaster (opcional) ---------- */
async function fetchTicketmaster(key, today) {
  const end = addDays(today, DAYS_AHEAD);
  const all = [];
  for (let page = 0; page < 5; page++) {
    const u = "https://app.ticketmaster.com/discovery/v2/events.json?" + new URLSearchParams({
      apikey: key, countryCode: "ES", city: "Madrid", size: "200", page: String(page), sort: "date,asc",
      startDateTime: today + "T00:00:00Z", endDateTime: end + "T23:59:59Z", locale: "*",
    });
    const j = await getJson(u);
    all.push(...(j?._embedded?.events || []));
    if (page + 1 >= (j?.page?.totalPages || 0)) break;
  }
  return { _embedded: { events: all } };
}
function mapTicketmaster(json, today) {
  const out = [], byKey = new Map();
  for (const ev of json?._embedded?.events || []) {
    const v = ev?._embedded?.venues?.[0] || {}, d = ev?.dates?.start?.localDate;
    const lat = +v?.location?.latitude, lon = +v?.location?.longitude;
    if (!d || d < today || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const title = clean(ev.name, 160), key = title.toLowerCase() + "|" + clean(v.name).toLowerCase();
    const time = hhmm(ev?.dates?.start?.localTime);
    const pr = ev?.priceRanges?.[0];
    const seg = (ev?.classifications?.[0]?.segment?.name || "").toLowerCase();
    if (byKey.has(key)) { const o = byKey.get(key); if (!o.d.includes(d)) o.d.push(d); continue; }
    const item = {
      id: "tm" + String(ev.id).replace(/\W/g, ""), k: "evento", c: [], t: title, d: [d],
      h: time ? time : "Consulta la hora", hrs: time ? { "*": [[time, time]] } : undefined,
      w: [clean(v.name, 120), clean(v?.address?.line1, 120)].filter(Boolean).join(", "), z: "Otros distritos", mun: clean(v?.city?.name, 60) || "Madrid",
      pr: "pago", g: ["cubierto", ...(seg.includes("music") ? ["musica"] : seg.includes("arts") ? ["arte"] : []), "noche"],
      n: pr && Number.isFinite(+pr.min) ? `Entradas desde ${(+pr.min).toFixed(2).replace(".", ",")} ${pr.currency || "€"} en Ticketmaster.` : "Precio en Ticketmaster.",
      ll: [Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5], src: httpsOnly(ev.url) || "https://www.ticketmaster.es", rev: today, auto: "ticketmaster",
    };
    byKey.set(key, item); out.push(item);
  }
  out.forEach(i => i.d.sort());
  return out;
}

/* ---------- principal ---------- */
const today = madridToday();
const curated = JSON.parse(await readFile("data/curated.json", "utf8"));
const leer = async f => JSON.parse(await readFile(f, "utf8")).items;
const fichas = [];                      // parques, mercados, rutas y museos de datos abiertos (copia fija)
for (const f of ["data/fichas.json", "data/rutas.json", "data/museos.json"]) fichas.push(...await leer(f));
let previous = { items: [] };
try { previous = JSON.parse(await readFile("data.json", "utf8")); } catch {}
const prevOf = src => (previous.items || []).filter(i => i.auto === src);
const report = [], sources = [];

let madrid;
try {
  let raw;
  if (args.madrid) raw = JSON.parse(await readFile(args.madrid, "utf8"));
  else { for (const u of MADRID_URLS) { try { raw = await getJson(u); break; } catch (e) { report.push(`Madrid: ${u} -> ${e.message}`); } } }
  if (!raw) throw new Error("ninguna dirección respondió");
  madrid = sinRepetir(mapMadrid(raw, today), curated.items);
  if (!madrid.length) report.push("Madrid: formato recibido -> claves " + Object.keys(raw).slice(0, 8).join(",") + " | muestra " + JSON.stringify(raw["@graph"]?.[0] ?? (Array.isArray(raw) ? raw[0] : raw)).slice(0, 900));
  if (!madrid.length) throw new Error("el archivo no trae eventos con el formato esperado");
  report.push(`Madrid: ${madrid.length} eventos (${madrid.filter(i => i.sinll).length} sin ubicación en el mapa)`);
} catch (e) {
  madrid = prevOf("madrid"); report.push(`Madrid: ERROR (${e.message}); se mantienen ${madrid.length} eventos de la última vez`);
}
if (madrid.length) sources.push("agenda de datos abiertos del Ayuntamiento de Madrid");

let tm = [];
const tmKey = process.env.TM_API_KEY;
if (args.tm || tmKey) {
  try {
    const raw = args.tm ? JSON.parse(await readFile(args.tm, "utf8")) : await fetchTicketmaster(tmKey, today);
    tm = mapTicketmaster(raw, today); report.push(`Ticketmaster: ${tm.length} eventos`);
  } catch (e) { tm = prevOf("ticketmaster"); report.push(`Ticketmaster: ERROR (${e.message}); se mantienen ${tm.length}`); }
  if (tm.length) sources.push("Ticketmaster");
}

/* OpenStreetMap: cada tipo se sustituye solo si ha llegado bien; si no, se queda lo de la última vez */
const antes = k => (previous.items || []).filter(i => i.osm && i.k === k);
const osm = { mirador: antes("mirador"), picnic: antes("picnic"), skate: antes("skate") };
if (!osm.mirador.length) osm.mirador = await leer("data/miradores.json"); // copia inicial de los miradores
let fuentes = [];
try { fuentes = await leer("fuentes.json"); } catch {}
const locales = { bar: [], disco: [] }; // bares y discotecas: filas de locales.json
try { for (const l of await leer("locales.json")) locales[l[1] === "d" ? "disco" : "bar"].push(l); } catch {}
// --osm=no: no descargar (al probar solo la agenda con archivos locales tampoco se descarga)
if (args.osm !== "no" && (args.osm || !args.madrid)) {
  try {
    const raw = args.osm ? JSON.parse(await readFile(args.osm, "utf8")) : await fetchOsm(report);
    const refs = [...curated.items, ...fichas].filter(i => i.ll && ["parque", "museo", "mercado"].includes(i.k));
    const nuevo = mapOsm(raw, today, refs);
    for (const k of ["mirador", "picnic", "skate"]) {
      if (fiable(nuevo[k], osm[k])) osm[k] = nuevo[k];
      else report.push(`OpenStreetMap: ${k} trae ${nuevo[k].length}; se mantienen ${osm[k].length}`);
    }
    if (fiable(nuevo.fuente, fuentes)) {
      fuentes = nuevo.fuente;
      await writeFile("fuentes.json", JSON.stringify({ updated: today, items: fuentes }).replace(/\],\[/g, "],\n["));
    } else report.push(`OpenStreetMap: fuente trae ${nuevo.fuente.length}; se mantienen ${fuentes.length}`);
    const nuevos = mapLocales(raw, JSON.parse(await readFile("data/distritos.json", "utf8")));
    let cambia = false;
    for (const k of ["bar", "disco"]) {
      if (fiable(nuevos[k], locales[k])) { locales[k] = nuevos[k]; cambia = true; }
      else report.push(`OpenStreetMap: ${k} trae ${nuevos[k].length}; se mantienen ${locales[k].length}`);
    }
    if (cambia) await writeFile("locales.json", JSON.stringify({ updated: today, items: [...locales.disco, ...locales.bar] }).replace(/\],\["(?=[nwr]\d)/g, '],\n["'));
  } catch (e) { report.push(`OpenStreetMap: ERROR (${e.message}); se mantiene lo de la última vez`); }
}
report.push(`OpenStreetMap: ${osm.mirador.length} miradores, ${osm.picnic.length} zonas de picnic, ${osm.skate.length} skateparks, ${fuentes.length} fuentes, ${locales.bar.length} bares, ${locales.disco.length} discotecas`);
sources.push("sitios de OpenStreetMap");

// quita eventos pasados de lo conservado y limita el total
const live = i => i.k === "evento" ? (i.d = i.d.filter(x => x >= today)).length > 0 : !(i.to && i.to < today);
let auto = [...madrid, ...tm].filter(live);
auto.sort((a, b) => (a.d?.[0] || a.from || today).localeCompare(b.d?.[0] || b.from || today));
if (auto.length > MAX_AUTO) { report.push(`Recortados ${auto.length - MAX_AUTO} eventos por el tope`); auto = auto.slice(0, MAX_AUTO); }

// un aviso general puesto a mano («cambia») sobra cuando la agenda ya trae los planes concretos
const aMano = curated.items.filter(i => !(i.cambia && auto.filter(a => new RegExp(i.cambia).test(plano(a.t))).length >= 3));
const base = [...aMano, ...fichas, ...osm.mirador, ...osm.picnic, ...osm.skate];
const ids = new Set(base.map(i => i.id));
const items = [...base, ...auto.filter(i => !ids.has(i.id))];
const until = items.filter(i => i.k === "evento" && i.auto).flatMap(i => i.d).sort().pop() || addDays(today, DAYS_AHEAD);
const strip = o => JSON.parse(JSON.stringify(o)); // quita los undefined
await writeFile("data.json", JSON.stringify(strip({ updated: today, until, sources, ref: curated.ref, items })).replace(/\},\{"id"/g, '},\n{"id"'));
console.log(report.join("\n") + `\nTotal: ${items.length} planes (${auto.length} automáticos)`);
