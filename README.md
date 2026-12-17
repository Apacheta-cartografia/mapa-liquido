# Mapa Líquido

Visor web mobile-first para recorrer los bares del Gran Mendoza. Nace de la cuenta de Instagram de Flavia, [@mapaliquido](https://www.instagram.com/mapaliquido/), y forma parte de [Apacheta Cartografía](https://github.com/Apacheta-cartografia).

**Sitio publicado:** https://apacheta-cartografia.github.io/mapa-liquido/

> v1 · datos de OpenStreetMap · pendientes de verificación

## Estado de esta versión

- Visor estático, sin backend, login, build ni dependencias locales.
- Mapa con [MapLibre GL JS](https://maplibre.org/) y un estilo oscuro propio.
- Datos de bares en `data/bares.geojson`; metadatos de zonas en `data/zonas.json`.
- 32 bares cargados: 18 en Arístides, 2 en Alameda, 0 en Emilio Civit, 7 en San Martín y 5 en Chacras.
- Filtro por zona, búsqueda visual en el mapa, lista de bares y ficha de cada lugar.
- Fichas con dirección, horario, contacto y sitio cuando OpenStreetMap los tiene; el resto queda visiblemente sin completar.
- Cada bar muestra si está **pendiente de verificación** o **verificado**. Todos empiezan pendientes.
- Emilio Civit está en el mapa pero no tiene bares cargados: OpenStreetMap no tiene bares con los criterios actuales en ese corredor. La zona queda preparada para que Flavia los sume.

La primera versión prioriza ser simple y confiable antes que sumar funciones. El plan futuro (sugerencias con moderación, valoraciones, reseñas, PWA con React/Vite, Supabase y Vercel) no está implementado.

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
app.js              Carga de datos, mapa, filtros, lista, fichas y modal.
map-style.json      Estilo de mapa personalizado (base OpenFreeMap).
favicon.svg         Marca provisoria.
data/bares.geojson  Fuente de verdad de los bares.
data/zonas.json     Zonas, localidades y límites de encuadre del mapa.
docs/DATOS.md       Criterios de extracción, esquema y verificación.
docs/DISENO.md      Paleta, tipografías, componentes y decisiones de diseño.
AGENTS.md           Guía de traspaso para futuros agentes de IA.
```

## Datos y atribución

Los datos de bares provienen de [OpenStreetMap](https://www.openstreetmap.org/copyright) y se publican como base derivada bajo [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). Cualquier uso debe mantener la atribución a OpenStreetMap y a sus colaboradores.

El mapa base usa teselas de [OpenFreeMap](https://openfreemap.org) y datos de [OpenMapTiles](https://www.openmaptiles.org/). Las tipografías se cargan desde Google Fonts: Cormorant Garamond, Inter y Parisienne.

La licencia del código del sitio está pendiente de definición por el proyecto.

## Flavia y la verificación

En esta v1 no hay login. El rol de editora de Flavia se resuelve con permisos de GitHub:

1. Flavia debe tener permiso de escritura en el repositorio (como colaboradora del repo o miembro del equipo de la org).
2. Los cambios se hacen sobre `data/bares.geojson`. Para verificar un bar se completa `estado`, `verificado_por` y `verificado_en`; el sitio lo muestra automáticamente.
3. Para sugerencias del público, la etapa siguiente puede usar issues de GitHub con un formulario y moderación de Flavia. No está implementado en esta versión.

Los pasos concretos, el esquema y las reglas de extracción están en [docs/DATOS.md](docs/DATOS.md).

## Publicar

GitHub Pages sirve el sitio directamente desde la raíz de la rama `main`. No hay build ni workflow de Actions.

- Editor de GitHub Pages: **Settings → Pages → Deploy from a branch → main / (root)**.
- Cada push a `main` actualiza el sitio en uno o dos minutos.
- El archivo `.nojekyll` evita que GitHub intente procesar el sitio con Jekyll.
- No subir credenciales, tokens ni datos personales al repositorio.

## Para retomar el proyecto

Antes de modificar código o datos, leer [AGENTS.md](AGENTS.md). Ahí están las reglas de stack, los acuerdos visuales y el flujo de publicación. Para datos y diseño, ver `docs/`.
