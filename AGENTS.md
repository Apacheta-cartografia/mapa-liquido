# Mapa Líquido — guía para agentes de IA

Este archivo es el punto de entrada para cualquier agente que continúe el proyecto. Leer también `README.md`, `docs/DATOS.md` y `docs/DISENO.md`.

## Contexto

Mapa Líquido es un visor de bares del Gran Mendoza para el proyecto de Flavia (bartender y geografía), [@mapaliquido](https://www.instagram.com/mapaliquido/). El repo pertenece a [Apacheta Cartografía](https://github.com/Apacheta-cartografia).

La v1 es un sitio estático mobile-first publicado en GitHub Pages. Flavia es la editora/dueña del contenido y la responsable de verificar los datos. Desde diciembre de 2026 Luis pidió que funcione como una app con Flavia de administradora: ella entra con una clave y edita sobre el mismo mapa, y el público manda reseñas que ella aprueba. Para eso autorizó sumar Supabase. No están implementadas las valoraciones con puntaje ni las sugerencias de bares del público.

## Reglas duras

- **Stack v1 congelado:** HTML, CSS y JavaScript sin build. MapLibre GL JS se carga por CDN (versión fijada en `index.html`). Supabase está autorizado solo para la edición de Flavia y las reseñas, y se usa con `fetch`, sin librería. No introducir React, Vite, TypeScript, otro backend ni gestor de paquetes sin que el proyecto lo pida explícitamente.
- **Publicación:** GitHub Pages desde la raíz de `main`; no hay workflow de deploy. Mantener `.nojekyll` y rutas relativas.
- **Datos:** la base es `data/bares.geojson` y los cambios de Flavia viven en Supabase (tablas `bares` y `zonas`; lo que manda el público entra por `sugerencias` y `resenas`) y mandan sobre ella. Si Supabase no responde, el mapa muestra el archivo. No inventar bares, direcciones, horarios, redes ni teléfonos. Si un dato no está en OpenStreetMap y no fue verificado por Flavia, no se publica.
- **Verificación:** todos los bares arrancan con `estado: "pendiente"`. Solo Flavia (o quien ella indique) puede cambiar un bar a `"verificado"`. No tocar `estado`, `verificado_por` ni `verificado_en` sin instrucción explícita.
- **Trazabilidad:** cada bar debe conservar `osm_tipo`, `osm_id` y `osm_url`. Un bar nuevo sin objeto OSM puede agregarse solo si Flavia lo aportó y quedó registrado en `notas`; usar un `id` estable y documentar la fuente.
- **Atribución:** no eliminar los créditos a OpenStreetMap, OpenFreeMap y OpenMapTiles del pie del panel, del modal "Acerca de" ni de la documentación. Los datos de bares son una base derivada de OSM bajo ODbL 1.0.
- **Secretos:** nunca commitear tokens, credenciales ni configuración local. No imprimir tokens en logs. En `datos.js` solo van la URL y la clave *publishable* de Supabase, que son públicas; nunca una clave *secret* o *service_role*, ni la clave de Flavia.
- **Licencia:** la licencia del código está pendiente de definición. No agregar una licencia nueva sin confirmación del proyecto.
- **Diseño:** mantener la dirección visual y los tokens de `styles.css` (paleta ciruela/lavanda/magenta, serif editorial, sans de interfaz, wordmark tipográfico). No reemplazar por una estética genérica ni sumar fotos de terceros sin permiso.
- **Celular primero:** cualquier componente nuevo debe funcionar a 360–430 px de ancho, con zonas seguras de iOS y un objetivo táctil cómodo. Probar también en escritorio.

## Estructura y responsabilidades

| Archivo | Qué hace |
|---|---|
| `index.html` | Estructura del mapa, encabezado, panel inferior, modal y controles. |
| `styles.css` | Tokens de diseño, layout, componentes y responsive. |
| `app.js` | Carga de datos, mapa, filtros, lista, detalle, foco y modal. |
| `datos.js` | Capa de datos: Supabase, modo de prueba (`?prueba`) y combinación con el GeoJSON. |
| `resenas.js` | Reseñas del público en la ficha. |
| `sugerencias.js` | Bares que sugiere el público y su estado en el navegador de quien sugiere. |
| `admin.js`, `admin.css` | Ingreso de Flavia, edición de bares y pines, aprobación de reseñas. |
| `supabase/esquema.sql` | Tablas y permisos de la base. |
| `manifest.webmanifest`, `icons/` | Para agregar el mapa a la pantalla de inicio. |
| `map-style.json` | Estilo de mapa propio derivado del estilo dark de OpenFreeMap. |
| `data/bares.geojson` | Bares con sus propiedades de verificación. |
| `data/zonas.json` | Zonas, localidad, detalle y `bbox` para el encuadre. |
| `docs/DATOS.md` | Criterios de selección, esquema y flujo de verificación. |
| `docs/EDICION.md` | Puesta en marcha de Supabase y uso de la edición. |
| `docs/DISENO.md` | Sistema visual y comportamiento. |

## Contrato de datos

`data/bares.geojson` es una `FeatureCollection` con `Point` en `[longitud, latitud]`.

Propiedades principales:

- `id`: `osm-{tipo}-{id}`, único y estable.
- `nombre`, `categoria` (`bar|pub|biergarten`), `categoria_label`: presentación.
- `zona`: debe existir en `data/zonas.json`.
- `localidad`, `direccion`, `calle`, `altura`: contexto.
- `horarios`, `web`, `telefono`, `instagram`, `facebook`, `descripcion`: opcionales, siempre desde OSM o verificados.
- `estilos` (lista), `precio` (1, 2 o 3), `resena`, `resena_en`: los completa Flavia; pueden faltar.
- `osm_tipo`, `osm_id`, `osm_url`, `fuente`: trazabilidad.
- `estado`, `verificado_por`, `verificado_en`, `notas`, `actualizado`: control editorial.

Detalle completo en `docs/DATOS.md`.

`data/zonas.json` tiene `bbox` con orden `[oeste, sur, este, norte]`. El id de zona debe coincidir con `zona` en los bares. El orden del array define el orden de los chips.

## Lógica de la app

- Al iniciar: carga `data/zonas.json`, `data/bares.geojson` y `map-style.json`; si los datos fallan se muestra un estado de error en el panel.
- Chips: filtran por `zona`; al cambiar se vuelve a la lista y se encuadra la zona.
- Filtros de estilo y precio: salen de lo que Flavia ya clasificó; sin bares clasificados no se muestran. Entre estilos (o entre precios) suman; estilo y precio juntos restringen.
- Mapa: source GeoJSON con clustering. Los bares muestran un círculo magenta; los grupos, un círculo lavanda con cantidad. Se usa `promoteId: "id"` y `feature-state` para el bar seleccionado.
- Panel inferior: lista de bares o ficha de detalle. El handle amplía/reduce el panel. Al seleccionar un bar se cambia a la vista de detalle y el mapa hace foco en el punto.
- Modal "Acerca de": panel claro, créditos, licencia de datos y enlace a Instagram. Se cierra con botón, fondo, Escape o trampa de foco.
- No hay router, estado en URL ni persistencia local en v1.

## Datos y extracción

Ver `docs/DATOS.md` para el detalle. En resumen:

- Universo: `amenity` en `bar`, `pub`, `biergarten`, con `name`.
- Zonas: corredores de 150 m sobre Arístides Villanueva, Emilio Civit, Av. General San Martín (Alameda), Av. General San Martín / Sur (Godoy Cruz) y el Distrito Chacras de Coria.
- No se incluyen restaurantes, cafés, bares sin nombre ni nightclubs en esta versión.
- Emilio Civit no tiene resultados nombrados con el criterio actual. No rellenar el vacío con restaurantes sin decisión de producto.

Si se actualizan datos desde OSM:

1. Partir de una consulta nueva y **fusionar** con el GeoJSON existente por `id`.
2. Preservar `estado`, `verificado_por`, `verificado_en` y `notas` de los bares existentes.
3. Revisar duplicados, nombres, direcciones y coordenadas.
4. Actualizar `actualizado` solo en los registros tocados.
5. Los bares que Flavia editó o quitó están en la tabla `bares` de Supabase y ganan sobre el archivo.
6. No pisar la verificación de Flavia con una extracción automática.

## Publicación

- Rama `main`, raíz del repo, GitHub Pages activo.
- URL: https://apacheta-cartografia.github.io/mapa-liquido/
- Al cambiar cualquier JS o CSS propio, subir el número `?v=` de todos en `index.html`. GitHub Pages los deja en caché 10 minutos y, sin eso, el navegador puede mezclar versiones.
- Un push a `main` publica en uno o dos minutos. Para cambios importantes conviene rama + PR y revisión de Flavia.
- Flavia no usa GitHub: entra con su clave desde "Acerca de" → "Soy Flavia". Ver `docs/EDICION.md`.

## Pruebas manuales mínimas antes de publicar

1. Servir con `python -m http.server 8080` y abrir en una ventana mobile (360–390 px).
2. Verificar que carguen el mapa, los chips, los 33 bares y los contadores.
3. Probar cada zona, incluida Emilio Civit vacía, y el botón "Ver todos los bares".
4. Abrir un bar desde la lista y desde el mapa; comprobar foco, ficha, "Cómo llegar", "Ver en OSM" y "Volver".
5. Probar el handle del panel (ampliar/reducir) en lista y en detalle.
6. Abrir y cerrar "Acerca de"; probar Escape, fondo y teclado.
7. Verificar que no haya errores en la consola ni scroll horizontal.
8. Comprobar que los créditos de OSM/OpenFreeMap sigan visibles.
9. Con `?prueba`: entrar, agregar, mover, editar y quitar un bar, enviar una reseña y aprobarla.
10. Validar JSON y sintaxis: `python -m json.tool data/bares.geojson` y `node --check app.js` si Node está disponible.

## Futuro (no implementar sin pedido)

- Sugerencias de bares del público.
- Valoraciones con puntaje.
- Migración a React/Vite y deploy en Vercel.
- Fotos propias de los bares, portada tipo carrusel y más zonas.

Cualquier cambio de alcance debe actualizar también este archivo y la documentación de datos/diseño.
