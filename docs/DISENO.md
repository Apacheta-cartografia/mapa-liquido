# Diseño

## Referencia

La identidad visual toma la paleta, la tipografía y el tono editorial del carrusel de presentación y de la cuenta [@mapaliquido](https://www.instagram.com/mapaliquido/): fondos ciruela casi negros, lavanda profunda, acentos magenta, títulos en serif con itálicas y etiquetas pequeñas en mayúsculas.

La v1 traslada esa identidad a un visor funcional. **No replica el carrusel como secuencia de pantallas**: prioriza un mapa a pantalla completa con encabezado y panel inferior.

## Paleta

Los tokens están en `styles.css`, dentro de `:root`.

| Token | Hex / valor | Uso |
|---|---|---|
| `--bg` | `#0d0614` | Fondo base del mapa. |
| `--bg-deep` | `#090410` | Fondo del documento. |
| `--surface` | `#170b22` | Superficie general. |
| `--surface-2` | `#1d0e2a` | Panel y tarjetas. |
| `--surface-3` | `#281437` | Superficie elevada. |
| `--cream` | `#f8eef4` | Texto principal, títulos. |
| `--lilac-100` | `#eee2fa` | Texto destacado, chips activos. |
| `--lilac-200` | `#ddc9f1` | Texto secundario claro. |
| `--lilac-300` | `#c7a9e5` | Íconos y énfasis. |
| `--lilac-400` | `#aa85cc` | Texto auxiliar. |
| `--pink-200` | `#f1bed9` | Énfasis rosado. |
| `--pink-300` | `#e7a6c8` | Etiquetas y acentos. |
| `--pink-500` | `#c94586` | Botón principal, marcadores. |
| `--muted` | `#b5a0c7` | Texto de apoyo. |
| `--line` | `rgba(214,192,238,.15)` | Bordes y separadores. |

La paleta del mapa está en `map-style.json`. Se partió del estilo dark de OpenFreeMap y se reemplazaron los grises por ciruela, violeta y rosa, manteniendo el contraste de las etiquetas.

## Tipografías

| Rol | Fuente | Dónde se usa |
|---|---|---|
| Marca | **Parisienne** | Wordmark "Mapa Líquido" y título del modal. |
| Títulos editoriales | **Cormorant Garamond** | Títulos del panel, nombres de bares, itálicas. |
| Interfaz | **Inter** | Chips, textos, etiquetas, botones y datos. |

Se cargan desde Google Fonts con `display=swap`. Son equivalentes libres elegidas a partir de la referencia; no son necesariamente las fuentes originales de la marca. Si el proyecto consigue los archivos originales, se puede reemplazar la familia en `:root` sin cambiar la estructura.

El wordmark actual es **tipográfico provisorio**: no se recibió el logo vectorial original. Para usar el logo definitivo, reemplazar el bloque `.brand` y el `favicon.svg`, manteniendo el tamaño y el espacio reservado.

## Jerarquía y gestos visuales

- **Serif editorial** para lo que el visitante recuerda: el nombre de la marca, el título del panel, los nombres de los bares.
- **Itálica** para "by Flavia" y para matices de los títulos; se usa con moderación.
- **Mayúsculas pequeñas con tracking amplio** para etiquetas, categorías y estados.
- **Lavanda sobre ciruela** como contraste principal; **magenta** solo para acciones, marcadores y acentos.
- **Destellos** (sparkles) como motivo gráfico, en SVG, sin imágenes externas.
- **Superficies redondeadas**: panel inferior 28 px, chips y botones tipo píldora, modal 26 px.
- **Modal claro**: el panel "Acerca de" es la única superficie clara principal, como contrapunto editorial al mapa oscuro.

## Componentes

### Encabezado

- Wordmark y línea "by Flavia · Bares del Gran Mendoza".
- Botón "i" para abrir "Acerca de".
- Chips de zona con scroll horizontal, sin barra visible.
- Fondo degradado que se desvanece sobre el mapa.

### Mapa

- MapLibre GL JS 5.24.2 por CDN.
- Sin controles nativos de MapLibre; se usan botones propios de zoom.
- Clusters circulares lavanda con conteo; bares como círculos magenta con borde claro.
- Bar seleccionado invertido: relleno claro y borde magenta.
- Clic en cluster: acerca al grupo. Clic en bar: abre la ficha.
- Se desactivan rotación y pitch para privilegiar una lectura simple.

### Panel inferior

- Tres tamaños: solo el título, medio y completo. En el teléfono se arrastra desde la manija o el título, o se toca la manija; al costado se abre y se cierra con la flecha.
- Handle superior táctil; el botón alterna entre la altura normal y la ampliada.
- Lista compacta: nombre serif y una línea con zona, estilo, precio y dirección. Pasar por un bar lo resalta en el mapa.
- El mapa muestra el nombre de cada bar. Dentro de una zona casi no agrupa pins.
- Estado vacío con explicación honesta y botón para volver a todos los bares.
- Créditos OSM/OpenFreeMap siempre visibles en el pie del panel.

### Ficha de bar

- Botón "Volver".
- Zona y localidad, nombre serif, categoría en píldora, dirección.
- Bloque de verificación: pendiente o verificado.
- Datos disponibles: horario, web, redes, teléfono, descripción.
- Acciones: "Cómo llegar" (Google Maps) y "Ver en OSM".
- Nota de actualización al pie.

### Pantallas anchas

Desde 900 px de ancho, o en un teléfono apaisado, el panel pasa a una columna a la izquierda y el mapa queda entero al lado. La consulta de tamaño está en `styles.css`, `admin.css` y `app.js` (`sideLayout`); si cambia, cambia en las tres.

### Filtros

- Fila horizontal de píldoras debajo del título de la lista, con los estilos y precios en uso.
- El contador avisa cuántos bares quedan afuera por no estar clasificados.

### Edición de Flavia y reseñas

- Las herramientas aparecen en el mismo panel inferior al entrar; el público no las ve.
- El pin en edición es claro con borde magenta y se arrastra. "Mover el pin" usa un pin fijo al centro y se mueve el mapa, más preciso con el dedo.
- Estilo y precio son botones de opción; en la ficha son píldoras. El precio se muestra como $, $$ o $$$.
- La reseña de Flavia va en serif; las del público, en sans y más abajo.
- Los campos usan 16 px para que iOS no acerque la pantalla.

### Acerca de

- Modal con fondo oscuro desenfocado y tarjeta clara.
- Relato breve del proyecto, créditos, licencia de datos, enlace a Instagram.
- Cierre por botón, fondo, Escape y trampa de foco.

## Accesibilidad

- Contraste alto entre texto claro y fondos oscuros; el modal usa tinta ciruela sobre lavanda clara.
- Foco visible (`:focus-visible`) en todos los controles.
- Botones con nombres accesibles; los íconos decorativos llevan `aria-hidden="true"`.
- Lista de bares navegable por teclado como alternativa al mapa.
- Objetivos táctiles grandes (chips de 34 px de alto, controles de 40 px, botones de 46 px).
- `prefers-reduced-motion` reduce transiciones y animaciones.
- Áreas seguras de iOS mediante `env(safe-area-inset-*)`.

## Qué no se usó

- No hay fotos de bares ni imágenes de la cuenta: no se recibieron archivos con licencia clara. El diseño se sostiene con tipografía, color, SVG y mapa.
- No hay fuentes propietarias ni assets de terceros.
- No hay carrusel de onboarding en v1.

## Cómo cambiar el diseño

1. Ajustar tokens en `styles.css` (`:root`).
2. Cambiar colores de capas en `map-style.json`; probar contraste de etiquetas.
3. Si se cambia el wordmark, actualizar también `favicon.svg` y el título del modal.
4. Revisar 360–430 px y escritorio. El panel debe mantener al menos ~40% de mapa visible en estado base.
