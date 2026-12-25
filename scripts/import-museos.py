#!/usr/bin/env python3
"""Convierte «Museos de la ciudad de Madrid» (Ayuntamiento, CC BY 4.0, descargado a mano) en data/museos.json.
Solo se marca como gratis lo que el propio texto de la ficha dice; el resto sale como «Consulta el precio».
Uso: python3 scripts/import-museos.py museos.json AAAA-MM-DD"""
import json, sys, importlib.util, os
sp = importlib.util.spec_from_file_location("f", os.path.join(os.path.dirname(os.path.abspath(__file__)), "import-fichas.py"))
src = open(sp.origin, encoding="utf-8").read().split("parques, mercados, fecha")[0]
exec(src)  # utilidades comunes: limpio, recorta, calle, zona

# id municipal: ya tienen ficha propia, o no son un museo que se pueda visitar
FUERA = {"2058", "5349304", "2099", "2050", "2091", "2115", "2059", "4112", "2054", "6469186", "103331", "58353",
         "2064", "2107", "3362", "4707297"}
# (precio, frase que lo justifica en la ficha municipal)
PRECIO = {
    "4847190": ("gratis", "Entrada gratuita, con visita guiada y reserva obligatoria."),
    "2071": ("gratis", "Entrada libre en la calle, abierto las 24 horas."),
    "2213": ("gratis", "Las áreas expositivas son gratuitas; las proyecciones necesitan entrada."),
    "12329440": ("franja", "Gratis de lunes a jueves no festivos, de 18 a 20 h."),
    "3348": ("franja", "Gratis miércoles y jueves de 16 a 18:30 h."),
    "3349": ("franja", "Gratis miércoles y jueves de 16 a 18:30 h."),
    "2056": ("franja", "Gratis martes de 15 a 17 h y domingos de 18:30 a 20 h."),
    "2061": ("franja", "Gratis miércoles y domingos de 15 a 18 h."),
    "2062": ("franja", "Gratis de lunes a jueves por la tarde (16–18 h en invierno, 17–19 h en verano)."),
    "2087": ("franja", "La visita de los lunes a las 10 h es gratuita."),
    "50361458": ("franja", "Entrada libre fines de semana y festivos; de martes a viernes hay que reservar."),
}
# días de apertura (0 = domingo) según el horario de la ficha; los no indicados: todos
LUN = [0, 2, 3, 4, 5, 6]
DOW = {"6017808": [1, 2, 3, 4, 5], "4847190": LUN, "5682031": [0, 6], "2069": [1, 2, 3, 4, 5, 6], "12324237": LUN,
       "79870": LUN, "3348": [0, 2, 3, 4, 5, 6], "5873478": [2, 3, 4, 5, 6], "2067": [0, 1, 2, 3, 4, 5], "2072": LUN,
       "10091450": [6], "10237457": [1, 3, 5], "2075": None, "18176": LUN, "6019032": [0, 5, 6], "2053": LUN,
       "2057": LUN, "2055": LUN, "2056": LUN, "2101": [2, 3, 4, 5, 6], "2068": LUN, "83922": LUN, "5727435": [1, 3, 4, 5],
       "2054": LUN, "2112": LUN, "85301": [1, 2, 3, 4], "4566286": [1, 2, 3, 4, 5, 6], "2095": [1, 2, 3, 4, 5],
       "2073": [1, 2, 3, 4, 5], "2114": LUN, "2086": [3, 4], "2061": LUN, "50361458": LUN, "2079": LUN, "2213": LUN,
       "3349": LUN, "20605": LUN, "2087": [1, 2, 3, 4, 5]}

# franjas gratuitas estructuradas (w0 = domingo), para la lista «Museos gratis hoy»
def franjas(dias, a, b): return {"w%d" % d: [[a, b]] for d in dias}
FRANJA = {"12329440": franjas([1, 2, 3, 4], "18:00", "20:00"), "3348": franjas([3, 4], "16:00", "18:30"),
          "3349": franjas([3, 4], "16:00", "18:30"), "2056": {**franjas([2], "15:00", "17:00"), **franjas([0], "18:30", "20:00")},
          "2061": franjas([3, 0], "15:00", "18:00"), "2062": franjas([1, 2, 3, 4], "16:00", "18:00"),
          "2087": franjas([1], "10:00", "10:00")}

origen, fecha = sys.argv[1:3]
out = []
for x in json.load(open(origen, encoding="utf-8-sig"), strict=False)["@graph"]:
    i, loc, o = x["id"], x.get("location") or {}, x.get("organization") or {}
    if i in FUERA or not loc.get("latitude"): continue
    desc, hor = limpio(o.get("organization-desc")), limpio(o.get("schedule"))
    m = re.search(r"Metro ?:.*$", desc)
    if m: desc = desc[:m.start()].strip()
    pr, motivo = PRECIO.get(i, ("consulta", "La ficha municipal no indica el precio: compruébalo antes de ir."))
    a = x.get("address") or {}
    it = {"id": "mu" + i, "k": "museo", "c": [], "t": limpio(x["title"]), "dow": DOW.get(i) or [0, 1, 2, 3, 4, 5, 6],
          "h": recorta(hor, 420) or "La ficha municipal no indica horario",
          "w": calle(a.get("street-address")) or limpio(x["title"]), "z": zona(x), "pr": pr, "g": ["cubierto", "arte"],
          "n": (motivo + " " + recorta(desc, 220)).strip(), "tr": recorta(m.group(0), 200) if m else None,
          "ll": [round(loc["latitude"], 5), round(loc["longitude"], 5)], "mun": "Madrid", "rev": fecha,
          "src": (x.get("relation") or "").replace("http://", "https://"), "ficha": 1, "sinh": None if hor else 1}
    if i in FRANJA: it["hrs"] = {"*": [], **FRANJA[i]}
    if i == "2071": it["g"] = ["aire", "arte"]
    out.append({k: v for k, v in it.items() if v is not None})
with open("data/museos.json", "w", encoding="utf-8") as fh:
    fh.write('{"items":[\n' + ",\n".join(json.dumps(i, ensure_ascii=False) for i in out) + "\n]}\n")
print(len(out), "museos;", sum(i["pr"] != "consulta" for i in out), "con entrada gratis o franja")
