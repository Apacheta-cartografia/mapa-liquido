# Mapa Líquido

Visor web mobile-first para recorrer los bares del Gran Mendoza. Nace de la cuenta de Instagram de Flavia, [@mapaliquido](https://www.instagram.com/mapaliquido/), y forma parte de [Apacheta Cartografía](https://github.com/Apacheta-cartografia).

**Sitio publicado:** https://apacheta-cartografia.github.io/mapa-liquido/

> v1 · datos de OpenStreetMap · pendientes de verificación

## Estado de esta versión

- Sitio estático, sin build ni dependencias locales. Usa Supabase para la edición de Flavia y las reseñas del público.
- Mapa con [MapLibre GL JS](https://maplibre.org/) y un estilo oscuro propio.
- Datos de bares en `data/bares.geojson`; metadatos de zonas en `data/zonas.json`.
- 33 bares cargados: 19 en Arístides, 2 en Alameda, 0 en Emilio Civit, 7 en San Martín y 5 en Chacras.
- Filtro por zona, búsqueda visual en el mapa, lista de bares y ficha de cada lugar.
- Fichas con dirección, horario, contacto y sitio cuando OpenStreetMap los tiene; el resto queda visiblemente sin completar.
- Cada bar muestra si está **pendiente de verificación** o **verificado**. Todos empiezan pendientes.
- Emilio Civit está en el mapa pero no tiene bares cargados: OpenStreetMap no tiene bares con los criterios actuales en ese corredor. La zona queda preparada para que Flavia los sume.

La primera versión prioriza ser simple y confiable antes que sumar funciones. No están implementadas las sugerencias de bares ni las valoraciones con puntaje.

## Cómo verlo localmente

No hace falta instalar nada para editar. Para probar el sitio hay que servirlo por HTTP, porque el visor lee archivos JSON con `fetch`:

```bash
python -m http.server 8080
```

Después abrir `http://localhost:8080`. No abrir `index.html` con doble clic: los navegadores bloquean las lecturas locales y el mapa no va a cargar.

## Estructura

```text
index.html          Estructura de la página y del panel "Acerca de".
styles.css          Sistema visual, componentes y adaptación mobile-first.
datos.js            Conexión con Supabase y modo de prueba.
resenas.js          Reseñas del público.
sugerencias.js      Bares sugeridos por el público.
admin.js, admin.css Edición de Flavia.
supabase/           Tablas y permisos de la base.
app.js              Carga de datos, mapa, filtros, lista, fichas y modal.
map-style.json      Estilo de mapa personalizado (base OpenFreeMap).
favicon.svg         Marca provisoria.
data/bares.geojson  Fuente de verdad de los bares.
data/zonas.json     Zonas, localidades y límites de encuadre del mapa.
docs/DATOS.md       Criterios de extracción, esquema y verificación.
docs/EDICION.md     Puesta en marcha y uso de la edición.
docs/DISENO.md      Paleta, tipografías, componentes y decisiones de diseño.
AGENTS.md           Guía de traspaso para futuros agentes de IA.
```

## Datos y atribución

Los datos de bares provienen de [OpenStreetMap](https://www.openstreetmap.org/copyright) y se publican como base derivada bajo [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). Cualquier uso debe mantener la atribución a OpenStreetMap y a sus colaboradores.

El mapa base usa teselas de [OpenFreeMap](https://openfreemap.org) y datos de [OpenMapTiles](https://www.openmaptiles.org/). Las tipografías se cargan desde Google Fonts: Cormorant Garamond, Inter y Parisienne.

La licencia del código del sitio está pendiente de definición por el proyecto.

## Flavia y la verificación

Flavia entra desde "Acerca de" → "Soy Flavia" con su clave, sin cuenta de GitHub. Ahí agrega, mueve, edita y quita bares, los marca como verificados, escribe sus reseñas y aprueba las del público. La puesta en marcha está en [docs/EDICION.md](docs/EDICION.md).

Para probar sin tocar nada publicado, abrir el sitio con `?prueba` al final de la dirección: los cambios quedan solo en ese dispositivo.

Los pasos concretos, el esquema y las reglas de extracción están en [docs/DATOS.md](docs/DATOS.md).

## Publicar

GitHub Pages sirve el sitio directamente desde la raíz de la rama `main`. No hay build ni workflow de Actions.

- Editor de GitHub Pages: **Settings → Pages → Deploy from a branch → main / (root)**.
- Cada push a `main` actualiza el sitio en uno o dos minutos.
- El archivo `.nojekyll` evita que GitHub intente procesar el sitio con Jekyll.
- No subir credenciales, tokens ni datos personales al repositorio.

## Para retomar el proyecto

Antes de modificar código o datos, leer [AGENTS.md](AGENTS.md). Ahí están las reglas de stack, los acuerdos visuales y el flujo de publicación. Para datos y diseño, ver `docs/`.
