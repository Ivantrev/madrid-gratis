// Sitios de OpenStreetMap (© colaboradores de OpenStreetMap, ODbL) para update-data.mjs:
// miradores, zonas de picnic, skateparks y fuentes de agua potable de la Comunidad de Madrid.
// La consulta trae también los bares y las discotecas, que se preparan en locales.mjs.
// Se piden todos en una sola consulta al día a un servidor público de Overpass.

export const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const SKATE = '"sport"~"(^|;) *skateboard *(;|$)"';
// La segunda salida («out ids») repite, sin etiquetas, los que están en el municipio de Madrid.
export const CONSULTA = `[out:json][timeout:120];
area["ISO3166-2"="ES-MD"]->.cm;
area["name"="Madrid"]["boundary"="administrative"]["admin_level"="8"]->.cap;
(
  nwr["tourism"="viewpoint"]["name"](area.cm);
  nwr["tourism"="picnic_site"](area.cm);
  nwr[${SKATE}](area.cm);
  nwr["leisure"="skatepark"](area.cm);
  nwr["amenity"="drinking_water"](area.cm);
  nwr["amenity"="fountain"]["drinking_water"="yes"](area.cm);
  nwr["amenity"~"^(bar|pub|nightclub)$"]["name"](area.cm);
)->.t;
.t out center;
node["place"~"^(city|town|village|suburb|quarter|neighbourhood)$"]["name"](area.cm);
out;
nwr.t(area.cap);
out ids;`;

/* ---------- miradores: correcciones hechas a mano ---------- */
const lista = s => new Set(s.split(" "));
const OCULTOS = lista(
  // nombres que no parecen un mirador, o que no conviene publicar sin poder comprobarlos
  "8074369517 6363691987 6363692486 6481335785 5982700808 1977844690 4741211623 7395480186 6186971858 12715789101 13333980102 286305868 2267359588 11136788706 " +
  // tienen ficha propia o la visita es de pago
  "285895835 3524628677 3508344484 2512284205 4011219772 722360391 " +
  // el mismo sitio dos veces
  "5689902041 2385257629 12480721564 2990937803 1427507331 14207679801");
const NOMBRE = {
  285899197: "Segundo mirador de Abantos", 5689902040: "Mirador de la Pelona", 3191634885: "Mirador Los Ermitaños",
  12480721565: "Mirador del Azud de El Pardo", 3966123901: "Mirador de Valpalomero", 9893235036: "Mirador de aviones (Zona Spotters)",
};
const HORARIO = { 9893235036: "15 jun–15 sep: 7:30–21:30 · resto del año: 8:00–19:00" };

// pistas de skate de una empresa, o cubiertas y de hockey: no consta que se pueda entrar gratis
const SIN_COMPROBAR = lista("7239592234 221089192");

/* ---------- utilidades ---------- */
export const limpio = (v, max) => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
export const norm = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const metros = (a, b) => Math.hypot((a[0] - b[0]) * 111195, (a[1] - b[1]) * 111195 * Math.cos(40.4 * Math.PI / 180));
export const red = n => Math.round(n * 1e5) / 1e5;
const si = v => !!v && v !== "no";

function tipoDe(t) {
  if (t.tourism === "viewpoint") return "mirador";
  if (t.tourism === "picnic_site") return "picnic";
  if (t.amenity === "drinking_water" || t.amenity === "fountain") return "fuente";
  if (t.leisure === "skatepark" || /(^|;)\s*skateboard\s*(;|$)/.test(t.sport || "")) return "skate";
  return null;
}
// fuera lo privado, lo de pago, lo cerrado y los locales comerciales
const publico = t => !/^(private|no|customers|permit|members)$/.test(t.access || "") && !si(t.fee) && !t.shop && !si(t.disused) && !si(t.abandoned) && !si(t.indoor)
  && !((t.phone || t.email || t["contact:phone"] || t["contact:email"]) && !/government|public/.test(t["operator:type"] || "")) // con teléfono propio suele ser un negocio
  && t.leisure !== "sports_centre" && t.drinking_water !== "no" && !/^(closed|broken|out_of_order|out_of_service|needs_maintenance)$/.test(t.operational_status || "");

/* sitio con nombre más cercano, para que «Zona de picnic» a secas se pueda ubicar */
export function cercaDe(ll, refs, max = 350) {
  let mejor = null, d = max;
  for (const r of refs) { const x = metros(ll, r.ll); if (x < d) { d = x; mejor = r; } }
  return mejor ? mejor.t : "";
}
/* dónde está: junto a un parque o museo conocido; si no, el barrio (en la capital) o el pueblo más cercano */
const BARRIO = /^(suburb|quarter|neighbourhood)$/;
function situar(ll, cap, refs, lugares) {
  return cercaDe(ll, refs) || (cap ? cercaDe(ll, lugares.barrio, 1500) : cercaDe(ll, lugares.pueblo, 6000));
}
const siempre = t => t.opening_hours === "24/7";

function detalles(tipo, t) {
  const d = [];
  if (tipo === "picnic") {
    if (si(t.drinking_water)) d.push("agua potable");
    if (si(t.toilets)) d.push("baños");
    if (si(t.covered) || si(t.shelter)) d.push("zona cubierta");
    if (si(t.bbq) || si(t.barbecue_grill) || si(t.fireplace)) d.push("barbacoa (comprueba si está permitido encenderla)");
  }
  if (si(t.lit) && tipo === "skate") d.push("iluminación");
  if (t.wheelchair === "yes") d.push("acceso en silla de ruedas");
  return d.length ? " Según el mapa tiene: " + d.join(", ") + "." : "";
}

const TEXTO = {
  mirador: { g: ["aire", "vistas"], que: "Punto señalado como mirador" },
  picnic: { g: ["aire", "naturaleza"], que: "Zona de picnic señalada", sin: "Zona de picnic" },
  skate: { g: ["aire"], que: "Pista de skate señalada", sin: "Skatepark" },
};

/** Convierte la respuesta de Overpass en { mirador, picnic, skate, fuente }.
 *  refs: sitios con nombre y coordenadas (parques, museos…) para situar los que no tienen nombre. */
export function mapOsm(json, today, refs) {
  if (json?.remark) throw new Error("respuesta incompleta: " + String(json.remark).slice(0, 160)); // Overpass avisa así, con un 200
  const todos = json?.elements || [], conEtiquetas = todos.filter(e => e.tags);
  const capital = new Set(todos.filter(e => !e.tags).map(e => e.type + e.id));
  if (!conEtiquetas.length) throw new Error("no ha llegado ningún sitio");
  if (!capital.size) throw new Error("no ha llegado la lista de sitios de la capital");
  const lugar = conEtiquetas.filter(e => e.tags.place && e.tags.name).map(e => ({ t: limpio(e.tags.name, 80), ll: [e.lat, e.lon], b: BARRIO.test(e.tags.place) }));
  const lugares = { barrio: lugar.filter(l => l.b), pueblo: lugar.filter(l => !l.b) };
  const out = { mirador: [], picnic: [], skate: [], fuente: [] };
  for (const e of conEtiquetas.sort((a, b) => !a.tags.name - !b.tags.name || a.type.localeCompare(b.type) || a.id - b.id)) {
    const t = e.tags, tipo = tipoDe(t), p = e.center || e;
    if (!tipo || !publico(t) || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
    const ll = [red(p.lat), red(p.lon)], cap = capital.has(e.type + e.id);
    if (tipo === "fuente") {
      // fila compacta (son miles): [id, lat, lon, 1 si es la capital, sitio cercano]
      const igual = out.fuente.some(f => Math.abs(f[1] - ll[0]) < 1e-4 && metros([f[1], f[2]], ll) < 8);
      if (!igual) out.fuente.push([e.type[0] + e.id, ...ll, cap ? 1 : 0, situar(ll, cap, refs, lugares)]);
      continue;
    }
    const x = TEXTO[tipo], nombre = tipo === "mirador" && NOMBRE[e.id] || limpio(t.name, 120);
    if (tipo === "mirador" && (!nombre || OCULTOS.has(String(e.id))) || SIN_COMPROBAR.has(String(e.id))) continue;
    const cerca = tipo === "mirador" ? "" : situar(ll, cap, refs, lugares);
    // los nombres genéricos («Merendero», «Skate Park») también llevan el lugar detrás
    const generico = !nombre || /^(merenderos?( p[uú]blico| polideportivo)?|zona de picnic|[aá]rea recreativa|mini ?skate ?park|skate ?(park|plaza)?|pista (de )?(patinaje|patines|monopat[ií]n))$/i.test(nombre);
    const titulo = (generico ? "" : nombre) || (nombre || x.sin) + (cerca ? " · " + cerca : "");
    // el mismo sitio dibujado dos veces (punto y zona, o varias mesas o rampas juntas)
    if (out[tipo].some(o => metros(o.ll, ll) < 150 && (!nombre || norm(o.t) === norm(titulo)))) continue;
    const desc = limpio(t["description:es"] || t.description, 220);
    const todoElDia = siempre(t);
    out[tipo].push({
      id: { mirador: "mi", picnic: "pi", skate: "sk" }[tipo] + (tipo === "mirador" ? "" : e.type[0]) + e.id, // «mi» + número: así siguen valiendo los guardados
      k: tipo, c: [], t: titulo, dow: [0, 1, 2, 3, 4, 5, 6],
      h: HORARIO[e.id] || (todoElDia ? "Abierto a todas horas, según OpenStreetMap" : "No consta horario"),
      hrs: todoElDia ? { "*": [["00:00", "23:59"]] } : undefined,
      w: tipo === "mirador" ? nombre : (cerca ? "Cerca de " + cerca : "Sin dirección: usa «Cómo llegar»"),
      z: cap ? "Otros distritos" : "Comunidad de Madrid", pr: "gratis", g: x.g,
      n: x.que + " en OpenStreetMap por personas voluntarias: no consta precio ni estado del acceso." + detalles(tipo, t) + (desc ? " " + desc : ""),
      ll, mun: cap ? "Madrid" : "Comunidad de Madrid", rev: today, src: `https://www.openstreetmap.org/${e.type}/${e.id}`,
      ficha: 1, osm: 1, auto: "osm", sinh: HORARIO[e.id] || todoElDia ? undefined : 1,
    });
  }
  return out;
}

/** Si una noche llega menos de la mitad que la anterior, es casi seguro un fallo de la descarga: se conserva lo de antes. */
export const fiable = (nuevo, antes) => nuevo.length > 0 && nuevo.length >= antes.length / 2;
