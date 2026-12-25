#!/usr/bin/env python3
"""Convierte las «Sendas por la naturaleza» de la Comunidad de Madrid (SHP, CC BY 4.0, datos de 2018)
en data/rutas.json (fichas) y rutas.json (trazados para el mapa).
Uso: python3 scripts/import-rutas.py carpeta_con_el_shp     (necesita pyshp y pyproj)"""
import glob, json, sys, shapefile
from pyproj import Transformer

tr = Transformer.from_crs(25830, 4326, always_xy=True)
FUENTE = "https://datos.gob.es/es/catalogo/a13002908-sendas-por-la-naturaleza-de-la-comunidad-de-madrid1"

def simplifica(p, tol=20.0):  # Douglas-Peucker, tolerancia en metros
    keep, pila = {0, len(p) - 1}, [(0, len(p) - 1)]
    while pila:
        a, b = pila.pop()
        (x1, y1), (x2, y2) = p[a], p[b]
        dx, dy = x2 - x1, y2 - y1
        L = (dx * dx + dy * dy) ** .5
        best, idx = tol, None
        for i in range(a + 1, b):
            x, y = p[i]
            d = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / L if L else ((x - x1) ** 2 + (y - y1) ** 2) ** .5
            if d > best: best, idx = d, i
        if idx is not None:
            keep.add(idx); pila += [(a, idx), (idx, b)]
    return [p[i] for i in sorted(keep)]

def punto(xy):
    lon, lat = tr.transform(*xy)
    return [round(lat, 5), round(lon, 5)]

t = lambda v: " ".join(str(v or "").split()).rstrip(".")
r = shapefile.Reader(glob.glob(sys.argv[1] + "/*.shp")[0], encoding="utf-8")
items, lineas = [], {}
for sr in r.iterShapeRecords():
    d, s = sr.record.as_dict(), sr.shape
    partes = list(s.parts) + [len(s.points)]
    seg = [[tuple(q[:2]) for q in s.points[a:b]] for a, b in zip(partes, partes[1:]) if b - a > 1]
    if not seg: continue
    ident = "sd%d" % int(d["CDID"])
    ini, fin, km, enp = t(d["DS_INICIO"]), t(d["DS_FINAL"]), t(d["DS_LONGITU"]), t(d["DS_ENP"])
    h = [km + " km"] if km else []
    if ini and ini == fin: h.append("circular desde " + ini)
    elif ini and fin: h.append("de " + ini + " a " + fin)
    elif ini: h.append("desde " + ini)
    nota = "Datos de 2018, solo orientativos: confirma el recorrido antes de ir."
    if "Guadarrama" in enp and "Nacional" in enp:
        nota += " En el Parque Nacional hay zonas de uso restringido: ve solo por los senderos autorizados."
    nota += " " + t(d["DS_CATEGOR"]) + (" · " + enp if enp else "") + "."
    items.append({"id": ident, "k": "ruta", "c": [], "t": t(d["DS_NOMBRE"]), "dow": [0, 1, 2, 3, 4, 5, 6],
                  "h": " · ".join(h) or "Sin datos del recorrido", "w": ini or t(d["DS_NOMBRE"]),
                  "z": "Sierra de Guadarrama" if "Nacional de la Sierra de Guadarrama" in enp else "Comunidad de Madrid",
                  "pr": "gratis", "g": ["aire", "naturaleza"], "n": nota, "ll": punto(seg[0][0]),
                  "mun": "Comunidad de Madrid", "rev": "2018-08-28", "src": FUENTE, "ficha": 1, "ruta": 1})
    lineas[ident] = [[punto(q) for q in simplifica(x)] for x in seg]
with open("data/rutas.json", "w", encoding="utf-8") as fh:
    fh.write('{"items":[\n' + ",\n".join(json.dumps(i, ensure_ascii=False) for i in items) + "\n]}\n")
json.dump(lineas, open("rutas.json", "w"), separators=(",", ":"))
print(len(items), "rutas")
