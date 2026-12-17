# Datos de bares

Última extracción: **16 de diciembre de 2026**.

## Resumen

- **Fuente:** OpenStreetMap, vía Overpass API y API de OSM para las trazas de las avenidas.
- **Universo consultado:** `nwr["amenity"~"^(bar|pub|biergarten)$"]` en el área aproximada del Gran Mendoza `(-33.03, -68.92, -32.86, -68.80)`. Devolvió 76 elementos; 67 tenían nombre.
- **Bares seleccionados:** 32, todos con nombre.
- **Distribución:** Arístides 18, Alameda 2, Emilio Civit 0, San Martín 7, Chacras 5.
- **Licencia de los datos:** OpenStreetMap se distribuye bajo [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/). Cualquier base derivada debe mantener la atribución a OpenStreetMap y sus colaboradores.
- **Estado:** todos los registros están pendientes de verificación de Flavia.

OpenStreetMap no tiene la misma cobertura en todas las zonas. Las ausencias de esta base **no significan que no existan bares**: significan que no están cargados en OSM con los criterios actuales.

## Criterios de selección

1. El elemento debe tener `amenity` igual a `bar`, `pub` o `biergarten`.
2. Debe tener un nombre (`name`) para poder mostrarse. Los nodos sin nombre se excluyeron.
3. Se asignó una zona según la cercanía del punto a la traza de la avenida correspondiente:
   - **Arístides:** 150 m a la traza de Arístides Villanueva.
   - **Emilio Civit:** 150 m a la traza de Avenida Emilio Civit.
   - **Alameda:** 150 m a la traza de Avenida General San Martín en el tramo del Paseo Alameda, Ciudad de Mendoza.
   - **San Martín:** 150 m a la traza de Avenida General San Martín y Avenida General San Martín Sur en Godoy Cruz. Incluye Cañada y el tramo sur.
   - **Chacras:** puntos dentro del Distrito Chacras de Coria (relación OSM [2989596](https://www.openstreetmap.org/relation/2989596)).
4. Si un punto caía dentro de dos corredores, se asignaba al más cercano.
5. No se incluyeron restaurantes, cafés, heladerías, bares sin nombre ni nightclubs en esta versión.

### Casos que conviene conocer

- **Emilio Civit quedó con 0 bares.** En OSM el corredor tiene restaurantes, cafés y heladerías, pero ningún `bar`/`pub`/`biergarten` con nombre dentro de los 150 m. *El Botellón* (Sarmiento 685) queda a 152 m de la traza de Emilio Civit y es un bar de otra zona; se excluyó. Es el primer lugar donde Flavia debería sumar bares a mano.
- **Chacras:** *Grita silencio* y *Charco Andino* están en La Puntilla, no en Chacras de Coria; se excluyeron. Los cinco bares de Chacras sí están dentro del distrito.
- **Alameda:** los dos bares seleccionados son *C-Pikó* y *Oh Madrid Bar*. Hay locales gastronómicos no incluidos porque están catalogados como restaurantes o cafés.
- **Arístides:** es la zona con mejor cobertura. Se incluyó *Rabbit Lounge* a 104 m de la traza; el resto está a menos de 20 m.
- **San Martín:** hay bares de Godoy Cruz que quedan a más de 150 m de la avenida y no se incluyeron. Esto es intencional: la zona es el corredor de Av. San Martín, no todo el departamento.

Estos criterios son de la v1. Si Flavia decide sumar restobares o bares de calles laterales, hay que actualizar este documento y el campo `categoria` con un valor nuevo acordado.

## Esquema de `data/bares.geojson`

`FeatureCollection` de `Feature` con geometría `Point`, coordenadas `[longitud, latitud]`. La propiedad `id` es el identificador canónico.

| Propiedad | Tipo | Obligatoria | Descripción |
|---|---|---|---|
| `id` | string | sí | `osm-{tipo}-{id}`; único y estable. |
| `nombre` | string | sí | Nombre visible del bar. |
| `categoria` | string | sí | `bar`, `pub` o `biergarten`. |
| `categoria_label` | string | sí | Versión legible de la categoría. |
| `zona` | string | sí | Debe coincidir con un `id` de `data/zonas.json`. |
| `localidad` | string | sí | Ciudad o distrito para mostrar. |
| `direccion` | string \| null | no | Calle y altura; si falta la altura, solo calle. |
| `calle` | string \| null | no | `addr:street` de OSM. |
| `altura` | string \| null | no | `addr:housenumber` de OSM. |
| `horarios` | string \| null | no | `opening_hours` crudo de OSM. La app traduce los días. |
| `web` | string \| null | no | URL http(s) validada. |
| `telefono` | string \| null | no | `contact:phone` o `phone`. |
| `instagram` | string \| null | no | URL o cuenta; la app la normaliza. |
| `facebook` | string \| null | no | URL o cuenta; la app la normaliza. |
| `descripcion` | string \| null | no | `description` de OSM, si existe. |
| `osm_tipo` | string | sí (si viene de OSM) | `node` o `way`. |
| `osm_id` | integer | sí (si viene de OSM) | ID del objeto en OSM. |
| `osm_url` | string | sí (si viene de OSM) | Enlace al objeto en OpenStreetMap. |
| `fuente` | string | sí | `OpenStreetMap` en la base actual. |
| `estado` | string | sí | `pendiente` o `verificado`. |
| `verificado_por` | string \| null | no | Persona que verificó. |
| `verificado_en` | string \| null | no | Fecha `YYYY-MM-DD` de verificación. |
| `notas` | string | sí | Campo libre para observaciones editoriales. Puede estar vacío. |
| `actualizado` | string | sí | Fecha `YYYY-MM-DD` de la última modificación del registro. |

### `data/zonas.json`

Cada zona tiene `id`, `nombre`, `detalle`, `localidad`, `bbox` y `cantidad`. El `bbox` está en orden `[oeste, sur, este, norte]` y se usa para encuadrar el mapa. El array `zonas` define el orden de los chips.

## Flujo de verificación

La verificación se guarda en los datos, no en una base de usuarios. En v1 no hay login.

Para verificar un bar:

1. Abrir `data/bares.geojson` y localizar el `id`.
2. Confirmar nombre, dirección, categoría y que el bar siga abierto.
3. Cambiar `estado` a `verificado`.
4. Completar `verificado_por` y `verificado_en`.
5. Actualizar `actualizado` y, si hace falta, `notas`.
6. Guardar y publicar. La app muestra el estado automáticamente.

Para sumar un bar que no está en OSM:

1. Confirmar que Flavia lo aportó o lo verificó.
2. Asignarle un `id` estable y único (por ejemplo `manual-{slug}`).
3. Dejar `osm_tipo`, `osm_id` y `osm_url` en `null` si no existe objeto OSM, y registrar la procedencia en `fuente` y `notas`.
4. Usar el mismo esquema de propiedades. Si falta un dato, dejarlo en `null`; no inventarlo.

Para actualizar desde OSM:

1. Hacer una extracción nueva con Overpass.
2. **Fusionar por `id`**, no reemplazar el archivo completo.
3. Conservar siempre `estado`, `verificado_por`, `verificado_en` y `notas` de los registros existentes.
4. Revisar duplicados, nombres y coordenadas.
5. Actualizar `actualizado` solo en los bares modificados.

### Consulta base de POIs

```overpassql
[out:json][timeout:180];
(
  nwr["amenity"~"^(bar|pub|biergarten)$"](-33.03,-68.92,-32.86,-68.80);
);
out center tags;
```

La asignación por corredor requiere además las trazas de las avenidas y el polígono del distrito de Chacras. No reemplazar `data/bares.geojson` con un volcado automático sin aplicar los criterios y la fusión descrita.

## Datos que faltan

- La mayoría de los bares no tiene `contact:instagram` en OSM.
- Hay pocos horarios y sitios web cargados.
- Algunas direcciones solo tienen calle, sin altura.
- OSM puede tener bares cerrados o cambiados de nombre; la revisión de Flavia es indispensable.

Estos huecos se muestran de forma honesta en la interfaz: el bar aparece con los datos disponibles y la ficha indica que está pendiente de verificación.
