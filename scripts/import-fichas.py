#!/usr/bin/env python3
"""Convierte los listados de datos abiertos del Ayuntamiento de Madrid (parques y mercados,
CC BY 4.0, descargados a mano) en data/fichas.json.
Uso: python3 scripts/import-fichas.py parques.json mercados.json AAAA-MM-DD"""
import html, json, re, sys, unicodedata

ZONAS = ["Centro", "Retiro", "Salamanca", "Chamberí", "Moncloa", "Arganzuela", "Latina", "Chamartín"]
# ya están como fichas propias, están repetidos o solo se visitan en grupo (viveros)
FUERA = {"El Capricho de la Alameda Osuna", "Jardines de El Buen Retiro", "Jardines de Sabatini",
         "Parque Madrid Río", "Parque Juan Carlos I", "Parque de la Casa de Campo", "Parque Dehesa de la Villa",
         "Parque Quinta de los Molinos", "Jardín del Templo de Debod", "Parque Princesa Leonor",
         "Vivero Estufas de El Retiro", "Vivero de la Casa de Campo", "Vivero municipal de Migas Calientes"}

def limpio(s):
    s = html.unescape(html.unescape(s or ""))
    return " ".join(re.sub(r"<[^>]*>", " ", s).split())

def recorta(s, n):
    if len(s) <= n: return s
    c = s[:n]; p = c.rfind(". ")
    return c[:p + 1] if p > n // 3 else c[:c.rfind(" ")] + "…"

def calle(s):
    t = " ".join(w if i == 0 or w.lower() not in ("de", "del", "la", "las", "los", "y") else w.lower()
                 for i, w in enumerate(limpio(s).title().split()))
    return t

def zona(x):
    raw = (x.get("address", {}).get("district", {}).get("@id") or "").split("/")[-1]
    return next((z for z in ZONAS if raw.lower().startswith(z.lower()[:5])), "Otros distritos")

def dias(horario, kind):
    h = horario.lower().split("parking")[0]
    if kind == "mercado":
        abre_domingo = re.search(r"domingos? (y festivos )?(de )?\d|domingo:|a domingo", h)
        return [0, 1, 2, 3, 4, 5, 6] if abre_domingo else [1, 2, 3, 4, 5, 6]
    if "de lunes a viernes" in h and "festivos cerrado" in h: return [1, 2, 3, 4, 5]
    if "lunes cerrado" in h: return [0, 2, 3, 4, 5, 6]
    if "lunes a sábado" in h: return [1, 2, 3, 4, 5, 6]
    return [0, 1, 2, 3, 4, 5, 6]

def ficha(x, kind, fecha):
    o, loc = x.get("organization") or {}, x.get("location") or {}
    if x["title"] in FUERA or not loc.get("latitude"): return None
    desc, hor = limpio(o.get("organization-desc")), limpio(o.get("schedule"))
    tr = re.search(r"Metro:.*$", desc)
    if tr: desc = desc[:tr.start()].strip()
    g = ["cubierto"] if kind == "mercado" else ["aire", "naturaleza"]
    if "infantil" in (limpio(o.get("services"))).lower(): g.append("ninos")
    a = x.get("address") or {}
    nota = recorta(desc, 260)
    if kind == "mercado": nota = "Entrar es gratis; las compras se pagan. " + nota
    url = (x.get("relation") or "").replace("http://", "https://")
    it = {"id": ("mm" if kind == "mercado" else "pq") + x["id"], "k": kind, "c": [], "t": limpio(x["title"]),
          "dow": dias(hor, kind), "h": recorta(hor, 420) or "La ficha municipal no indica horario",
          "w": calle(a.get("street-address")) or limpio(x["title"]), "z": zona(x), "pr": "gratis", "g": g,
          "n": nota.strip() or None, "tr": recorta(tr.group(0), 200) if tr else None,
          "ll": [round(loc["latitude"], 5), round(loc["longitude"], 5)], "mun": "Madrid", "rev": fecha,
          "src": url, "ficha": 1, "sinh": None if hor else 1}
    return {k: v for k, v in it.items() if v is not None}

parques, mercados, fecha = sys.argv[1:4]
out = []
for f, kind in ((parques, "parque"), (mercados, "mercado")):
    g = json.load(open(f, encoding="utf-8-sig"))["@graph"]
    r = [i for i in (ficha(x, kind, fecha) for x in g) if i]
    print(kind, len(r), "de", len(g))
    out += r
with open("data/fichas.json", "w", encoding="utf-8") as fh:
    fh.write('{"items":[\n' + ",\n".join(json.dumps(i, ensure_ascii=False) for i in out) + "\n]}\n")
