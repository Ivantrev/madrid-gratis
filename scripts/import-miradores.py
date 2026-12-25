#!/usr/bin/env python3
"""Convierte un export GeoJSON de Overpass Turbo (tourism=viewpoint, OpenStreetMap, ODbL) en data/miradores.json.
Uso: python3 scripts/import-miradores.py export.geojson AAAA-MM-DD"""
import json, math, sys

# nombres que no parecen un mirador, o que no conviene publicar sin poder comprobarlos
NO_MIRADOR = {"8074369517", "6363691987", "6363692486", "6481335785", "5982700808", "1977844690", "4741211623",
              "7395480186", "6186971858", "12715789101", "13333980102", "286305868", "2267359588", "11136788706"}
# tienen ficha propia o la visita es de pago
CON_FICHA_O_PAGO = {"285895835", "3524628677", "3508344484", "2512284205", "4011219772", "722360391"}
# el mismo sitio dos veces
REPETIDO = {"5689902041", "2385257629", "12480721564", "2990937803", "1427507331", "14207679801"}
NOMBRE = {"285899197": "Segundo mirador de Abantos", "5689902040": "Mirador de la Pelona",
          "3191634885": "Mirador Los Ermitaños", "12480721565": "Mirador del Azud de El Pardo",
          "3966123901": "Mirador de Valpalomero", "9893235036": "Mirador de aviones (Zona Spotters)"}
HORARIO = {"9893235036": "15 jun–15 sep: 7:30–21:30 · resto del año: 8:00–19:00"}
# dentro del término municipal de Madrid (asignados a mano; los dudosos quedan como «Comunidad de Madrid»)
CAPITAL = {"316810700", "317381105", "324814372", "9776559820", "1052390712", "1175067767", "1214427655", "1214427656",
           "7780516724", "11079060545", "1437313599", "1802463643", "2402463674", "2261383461", "3966123901",
           "2990946539", "8911186061", "4680308296", "6922981305", "12208873393", "12480721565", "13059588443",
           "9893235036", "11052461412"}

origen, fecha = sys.argv[1:3]
out = []
for f in json.load(open(origen, encoding="utf-8"))["features"]:
    p = f["properties"]
    tipo, num = p["@id"].split("/")
    nombre = (p.get("name") or "").strip()
    if not nombre or num in NO_MIRADOR | CON_FICHA_O_PAGO | REPETIDO: continue
    lon, lat = f["geometry"]["coordinates"]
    nombre = NOMBRE.get(num, nombre)
    nota = "Punto señalado como mirador en OpenStreetMap por personas voluntarias: no consta precio ni estado del acceso."
    desc = " ".join((p.get("description") or "").split())
    if desc: nota += " " + desc[:220]
    it = {"id": "mi" + num, "k": "mirador", "c": [], "t": nombre, "dow": [0, 1, 2, 3, 4, 5, 6],
          "h": HORARIO.get(num, "No consta horario"), "w": nombre, "z": "Comunidad de Madrid", "pr": "gratis",
          "g": ["aire", "vistas"], "n": nota, "ll": [round(lat, 5), round(lon, 5)], "mun": "Comunidad de Madrid",
          "rev": fecha, "src": "https://www.openstreetmap.org/" + p["@id"], "ficha": 1, "osm": 1,
          "sinh": None if num in HORARIO else 1}
    if num in CAPITAL: it.update(mun="Madrid", z="Otros distritos")
    out.append({k: v for k, v in it.items() if v is not None})
with open("data/miradores.json", "w", encoding="utf-8") as fh:
    fh.write('{"items":[\n' + ",\n".join(json.dumps(i, ensure_ascii=False) for i in out) + "\n]}\n")
print(len(out), "miradores")
