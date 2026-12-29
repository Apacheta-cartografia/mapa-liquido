# Edición de Flavia y reseñas

## Cómo se usa

1. En el mapa, tocar la **i** y después **Soy Flavia**. También sirve entrar directo con `https://apacheta-cartografia.github.io/mapa-liquido/#flavia`.
2. Escribir la clave. El dispositivo la recuerda hasta tocar **Salir de la edición**.
3. Tocar un bar y **Editar este bar**, o **+ Agregar bar**.
4. En **Zonas** se crean zonas nuevas y se cambia el nombre, el área, los bares o la descripción de las que hay. **Agrandar, achicar o mover la zona** muestra un recuadro: las puntas lo estiran y el centro lo mueve. Quitar una zona no borra sus bares: siguen en el mapa, sin zona.
5. En **Aprobar** aparecen los bares sugeridos y las reseñas del público. Un bar se aprueba con un toque, se completa antes de publicarlo o se rechaza. Nada se publica solo.

Los cambios se ven en el mapa apenas se guardan.

## Bares sugeridos por el público

Con **+ Sugerir** cualquiera ubica un bar en el mapa y lo manda. Esa persona lo ve enseguida en su mapa como "Sujeto a aprobación" (la lista queda en su navegador); los demás lo ven cuando Flavia lo aprueba. Al volver a entrar, un aviso le cuenta si se aprobó o no. Un bar aprobado se guarda en `bares` con id `sugerido-{uuid}` y queda pendiente de verificación hasta que Flavia lo marque.

## Puesta en marcha

1. Crear un proyecto en [Supabase](https://supabase.com/dashboard), en el plan gratuito.
2. En **SQL Editor**, correr `supabase/esquema.sql`.
3. En `datos.js`, completar `SUPABASE_URL` y `SUPABASE_KEY` con la URL del proyecto y la clave *publishable*.
4. En **SQL Editor**, correr `supabase/enlace-flavia.sql`. Devuelve un enlace de un solo uso que vence a los 14 días. Flavia lo abre, elige su clave y ya queda adentro.

Si Flavia se olvida la clave, se repite el paso 4. Su clave no la ve nadie: Supabase guarda solo un hash.

El usuario interno es `flavia@mapaliquido.example`, un correo que no existe ni recibe mensajes.

## Permisos

- Cualquiera lee los bares, las zonas y las reseñas aprobadas, y puede enviar una reseña, que entra pendiente.
- Solo los usuarios de la tabla `editoras` cambian bares y zonas, y ven y resuelven sugerencias y reseñas.
- Cualquiera puede mandar una sugerencia, pero no leer las de otros: solo consultar el estado de las propias, con el id que generó su navegador.
- Hay un tope de 200 sugerencias sin revisar.
- Hay un tope de 30 reseñas sin revisar por bar y 300 en total, para frenar el spam.

## Si Supabase no responde

El plan gratuito puede pausar un proyecto que pasa un tiempo sin uso. En ese caso el mapa sigue con los bares de `data/bares.geojson` y las zonas de `data/zonas.json`, sin los cambios de Flavia ni las reseñas, hasta reactivarlo desde el panel de Supabase.

## Probar sin publicar

Con `?prueba` al final de la dirección, el mapa entra en modo de prueba: sirve cualquier clave y todo queda guardado solo en ese navegador.
