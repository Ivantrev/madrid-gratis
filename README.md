# Cielia

App web instalable (PWA) con planes en Madrid y la Comunidad: gratis y de pago, con mapa, horarios, filtros y favoritos. Cada noche se actualiza sola con la agenda de datos abiertos del Ayuntamiento de Madrid y, si quieres, con los eventos de Ticketmaster.

## Qué hay en la carpeta

| Archivo | Para qué sirve |
|---|---|
| `index.html` | La app |
| `data.json` | Los planes que lee la app (se regenera cada noche; no lo edites a mano) |
| `fuentes.json` | Las fuentes de agua potable (se regenera cada noche; va aparte porque son miles) |
| `locales.json` | Los bares y las discotecas (se regenera cada noche; va aparte porque son miles) |
| `data/curated.json` | Planes revisados a mano: parques, museos, rutas, planes en bares… **Aquí añades o corriges planes fijos** |
| `scripts/update-data.mjs` | El script que descarga las agendas y regenera `data.json` |
| `scripts/osm.mjs` | Qué se pide a OpenStreetMap y cómo se filtra. **Aquí ocultas o renombras un mirador** |
| `scripts/locales.mjs` | Cómo se preparan los bares y las discotecas. **Aquí ocultas un local** |
| `scripts/csp.mjs` | Al publicar, limita qué código puede ejecutar la app y a qué servicios se conecta. **Si añades un servicio de internet nuevo, ponlo aquí** |
| `privacidad.html`, `fuentes.html`, `legal.css` | La política de privacidad y las fuentes con sus licencias, en español e inglés. **Si la app usa un servicio o una fuente nuevos, actualízalas** |
| `idiomas/en.js` | Los textos de la app en inglés. **Aquí corriges una traducción** |
| `scripts/textos.mjs` | Dice qué textos faltan por traducir |
| `scripts/imagenes.mjs` | Dibuja el icono de la app y `icons/compartir.jpg`, la imagen que sale al mandar el enlace por WhatsApp |
| `data/distritos.json` | Límites de los distritos de Madrid, para el filtro de zona (copia fija) |
| `.github/workflows/actualizar-datos.yml` | Lanza el script cada noche (04:17 en Madrid) |
| `manifest.webmanifest`, `sw.js`, `icons/` | Para instalarla en el móvil y usarla sin conexión |
| `test/` | Datos de ejemplo para probar el script |

## Ponerla en marcha (unos 15 minutos, mejor desde un ordenador)

1. **Crea una cuenta en GitHub** (github.com, gratis) y un repositorio nuevo **público** llamado, por ejemplo, `madrid-gratis`.
2. **Sube los archivos**: en el repositorio, *Add file → Upload files* y arrastra **todo el contenido** de esta carpeta, incluida la carpeta `.github` (en Mac/Windows puede estar oculta: actívalo para ver archivos ocultos). Pulsa *Commit changes*.
   - Si la carpeta `.github` no se sube, créala a mano: *Add file → Create new file*, escribe como nombre `.github/workflows/actualizar-datos.yml` y pega el contenido de ese archivo.
3. **Activa la web**: *Settings → Pages → Build and deployment → Source: **GitHub Actions***. No hace falta elegir rama ni plantilla.
4. **Primera actualización**: pestaña *Actions* → *Actualizar datos cada noche* → *Run workflow*. Cuando salga en verde, la dirección aparece en la propia ejecución: `https://TU-USUARIO.github.io/madrid-gratis/`. Abre el paso «Descargar agendas»: debe decir algo como `Madrid: 850 eventos`.
   - Si al subir los archivos se lanzó solo una ejecución y salió en rojo, es normal: todavía no habías hecho el paso 3.
   - Si dice `Madrid: ERROR`, puede que haya cambiado la dirección del archivo. Busca en datos.madrid.es «Actividades culturales y de ocio municipal en los próximos 100 días», copia el enlace del **JSON** y ponlo el primero en la lista `MADRID_URLS` de `scripts/update-data.mjs`. Mientras tanto la app funciona con los planes fijos.
5. **Instálala en el móvil**: abre la dirección en Chrome (Android: menú ⋮ → *Instalar aplicación*) o en Safari (iPhone: botón Compartir → *Añadir a pantalla de inicio*).

## Opcional: conciertos y espectáculos de Ticketmaster

1. Regístrate en developer.ticketmaster.com y crea una app: te dan una *Consumer Key* gratuita.
2. En tu repositorio: *Settings → Secrets and variables → Actions → New repository secret*. Nombre: `TM_API_KEY`. Valor: tu clave.
3. Vuelve a lanzar el workflow. Ahora el registro dirá también `Ticketmaster: N eventos`.

La clave queda guardada como secreto: no aparece en la web ni en el código.

## Recibir avisos de errores

Al final de `index.html`, busca `const CFG={repo:"",email:""};` y rellena **una** de las dos:
- `repo:"TU-USUARIO/madrid-gratis"`: el botón «Avisar de un error» abre una incidencia en GitHub ya rellenada (la persona necesita cuenta de GitHub).
- `email:"tucorreo@ejemplo.com"`: abre un correo ya rellenado.

Si las dejas vacías, el botón no aparece.

## Las cuatro secciones

- **Hoy** (ideas para hoy), **Explorar** (buscador, filtros y lista), **Mapa** y **Lo mío** (guardados, ruta y hechos). En el móvil van en la barra de abajo; en el ordenador, a la izquierda. En `index.html`, el atributo `data-en` de cada bloque dice en qué secciones sale.
- Explorar y Mapa comparten los filtros. En «Lo mío» no se aplican, y al volver a Explorar siguen como estaban.
- «Filtros» abre un panel con tipo, zona, precio, con quién, hora, día y características. El botón de abajo dice cuántos planes salen, y las opciones que no darían ninguno se ven apagadas. Los filtros puestos quedan a la vista bajo los días y se quitan tocándolos. Si no sale nada, la app propone cuál quitar.

## Buscador y mapa

- El buscador pide que encajen todas las palabras, en cualquier orden. Entiende plurales, palabras parecidas («concierto jazz» encuentra jam sessions) y erratas. Para añadir palabras parecidas, busca `const SIN={` en `index.html`.
- «Buscar en esta zona» deja en la lista solo lo que se ve en el mapa. Se quita con «Zona del mapa ✕», y elegir una zona en los filtros o pulsar «Cerca de mí» también la quita.

## Bares y guardados

- En Bares salen primero los planes puestos a mano y, después, los bares que más tienen de estas tres cosas: horario, web y terraza. Las terrazas son las que señala OpenStreetMap: si no consta, no quiere decir que no haya.
- «Compartir mis guardados» crea un enlace con toda la lista (`#guardados=…`). No pasa por ningún servidor: los planes van en el propio enlace. Quien lo abre los ve aparte y elige si los añade a los suyos.

## Ruta del día y Mi Madrid

- «Añadir a mi ruta», en la ficha de un plan, junta hasta 8. La app prueba todos los órdenes y elige el que menos tarda y llega a cada sitio en su horario (en los museos con franja gratis, cuenta la franja). Si se mueve una parada a mano, respeta ese orden hasta pulsar «Ponerla en el mejor orden».
- Los minutos son aproximados: distancia en línea recta + 30 %, a 4,8 km/h. Los tramos de más de 4 km se cuentan en transporte, a ojo, con un enlace a Google Maps. El tiempo en cada sitio se cambia en la propia ruta; los valores de partida están en `const ESTAR=` de `index.html`.
- «Compartir la ruta» crea un enlace (`#ruta=día~hora~planes`) que no pasa por ningún servidor.
- «Mi Madrid» (en Lo mío → Hechos → «Ver todos los retos y el mapa») enseña en un mapa lo marcado como hecho y los retos. **Los retos se cambian** en `const RETOS=` de `index.html`.
- Todo se guarda solo en el dispositivo: la ruta en `mg-dia` y lo hecho en `mg-v1` y `mg-hechos` (nombre y sitio de cada plan hecho, porque los eventos pasados desaparecen de los datos).

## Idiomas, bienvenida y accesibilidad

- La app sale en español si el navegador está en español, catalán, gallego o euskera, y en inglés en los demás casos. Se cambia en Ajustes (la rueda de arriba). El inglés cubre menús y botones; los textos de cada plan siguen en español.
- Los colores siguen al sol: de día, al atardecer (y al amanecer) y de noche. En Ajustes se puede dejar siempre claro u oscuro. Los tonos de cada cielo están en `index.html`, en `[data-cielo=…]`, y los dibujos por tipo de plan, en los `<symbol id="d-…">`.
- **Para otra ciudad**, el nombre y las coordenadas están en `MG.ciudad` y la silueta en `id="silueta"`, todo en `index.html`. Los datos, las listas, los textos y las zonas siguen siendo de Madrid: habría que hacerlos aparte.
- **Al añadir un texto nuevo** en `index.html`, escríbelo en español dentro de `T("…")` y pon su traducción en `idiomas/en.js`. Con números o nombres dentro: `T("Ver {n} planes",{n})`. Los textos fijos del HTML se traducen solos. `node scripts/textos.mjs` dice cuáles faltan; si falta alguno, la app lo enseña en español.
- La bienvenida (tres pantallas, `const PASOS=`) sale solo la primera vez. Se puede volver a ver en Ajustes → «Cómo funciona la app».
- En Ajustes hay tres tamaños de letra. Por eso los tamaños del CSS van en `rem`, no en `px`.
- El idioma, la letra y la bienvenida vista se guardan solo en el dispositivo (`mg-ajustes` y `mg-bienvenida`).

## Cómo funciona la actualización

- Cada noche se descargan los eventos de los próximos 30 días y se juntan con los planes de `data/curated.json`.
- Los eventos automáticos llevan su enlace oficial y la fecha de la descarga. Solo se muestra lo que viene en las fuentes: si no hay hora o precio, la ficha dice «Consulta».
- Los planes de la agenda que llegan sin coordenadas (cabalgatas, coros en plazas…) salen en la lista con el aviso «Sin ubicación en el mapa». Se descartan cursos, campamentos, servicios y actividades solo para mayores.
- En `data/curated.json`, `rep` evita que un plan sin coordenadas repita uno puesto a mano (se compara con su título, en minúsculas y sin tildes). `cambia` esconde un aviso general cuando la agenda ya trae al menos 3 planes concretos que encajan.
- Si una fuente falla una noche, se conservan sus eventos de la noche anterior (quitando los que ya pasaron).
- Los miradores, las zonas de picnic, los skateparks, las fuentes, los bares y las discotecas se descargan de OpenStreetMap. Si el servidor falla, o si llega menos de la mitad que la noche anterior, se conserva lo que había. `data/miradores.json` es solo la copia inicial.
- Los bares y las discotecas salen con el nombre, la dirección, el horario y la web que tenga OpenStreetMap; si falta el horario, la ficha lo dice. Si un horario no se entiende del todo, no se usa. Se descartan los que no tienen nombre y los locales de sexo.
- Los planes fijos de `data/curated.json` (horarios de museos, planes en bares, rutas…) **no se actualizan solos**: revísalos de vez en cuando.
- Un sitio cerrado una temporada (obras) lleva `"dow": []`: la app dice «Cerrado por ahora» y no lo propone para ningún día. Al reabrir, pon sus días (0 = domingo).
- Los pueblos (`"k": "pueblo"` en `data/curated.json`) llevan en `ver` la lista de lo que hay que ver: `t` nombre, `n` una frase y `ll` coordenadas (sin `ll`, sale en la lista pero no en el mapa). Las rutas, miradores y bares de alrededor los busca la app sola.
- Si GitHub pausa el workflow por inactividad, te avisará por correo: reactívalo en *Actions*.

## Probar el script en tu ordenador

Con Node.js 20 o superior:

```bash
node scripts/update-data.mjs --madrid=test/madrid-sample.json --tm=test/tm-sample.json --osm=test/osm-sample.json --today=2026-12-26
```

El script reescribe `data.json`, `fuentes.json` y `locales.json`: después de probar, recupera los buenos con `git checkout data.json fuentes.json locales.json`.

Para descargar los datos reales, sin argumentos: `node scripts/update-data.mjs`.

## Antes de publicarla en más sitios

- **Privacidad:** la dirección que piden Google Play y App Store es `https://TU-USUARIO.github.io/madrid-gratis/privacidad.html`. Google Play pide además un contacto; ahora es la página de avisos de GitHub.
- **Textos puestos a mano:** toma solo los datos (qué, cuándo, dónde, precio) y escribe la frase con tus palabras. visitmadrid.es y madridcitytourism.com no permiten copiar sus contenidos. Sin fotos ni carteles.
- **Mapa:** el servidor de OpenStreetMap es gratuito, sin garantías, y puede cortar el acceso si hay mucho uso. No se pueden descargar mapas para usarlos sin conexión.
- **Dinero:** con anuncios o suscripciones, el plan gratuito de Open-Meteo deja de valer, y GitHub Pages no sirve para un negocio en línea.

## Cambiar el nombre o la dirección

- **Nombre:** `grep -rn "Cielia" --exclude-dir=.git .` enseña todos los sitios donde sale escrito; el código de la app usa `MG.app`. Después, `node scripts/textos.mjs` comprueba las traducciones y `node scripts/imagenes.mjs` vuelve a dibujar la tarjeta y el icono (la inicial del nombre).
- **Lo que no se cambia:** la app se llamaba «Madrid gratis». El repositorio, la dirección, las claves `mg-…` del dispositivo y el final `@madrid-gratis` de los avisos de calendario siguen igual para que nadie pierda sus guardados ni le salgan planes repetidos.
- **Imagen al compartir:** WhatsApp y otras apps guardan la imagen un tiempo. Al cambiarla, ponle otro nombre de archivo en `og:image` y en el script para que se vea antes la nueva.
- **Dirección de la web:** cambia también `og:image` en `index.html`, que lleva la dirección completa.

## Fuentes

- Agenda de actividades culturales y de ocio municipal (datos abiertos del Ayuntamiento de Madrid).
- Ticketmaster Discovery API (opcional).
- Miradores, zonas de picnic, skateparks, fuentes, bares y discotecas: © colaboradores de OpenStreetMap (ODbL), a través de Overpass API.
- Pueblos: las 11 Villas de Madrid, con datos de visitmadrid.es y de la Comunidad de Madrid, y coordenadas de OpenStreetMap (ODbL).
- El tiempo: Open-Meteo.
- Planes fijos: webs oficiales de museos, ayuntamientos, Comunidad de Madrid, Patrimonio Nacional y guías citadas en cada ficha.

Las licencias y las citas completas están en `fuentes.html`. Los datos que salen de OpenStreetMap (`fuentes.json`, `locales.json`, `data/miradores.json` y los planes con `"osm": 1` de `data.json`) se ofrecen con licencia ODbL 1.0.
