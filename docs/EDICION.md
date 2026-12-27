# Edición de Flavia y reseñas

## Cómo se usa

1. En el mapa, tocar la **i** y después **Soy Flavia**. También sirve entrar directo con `https://apacheta-cartografia.github.io/mapa-liquido/#flavia`.
2. Escribir la clave. El dispositivo la recuerda hasta tocar **Salir de la edición**.
3. Tocar un bar y **Editar este bar**, o **+ Agregar bar**.
4. En **Reseñas** aparecen las del público para aprobar o borrar. Ninguna se publica sola.

Los cambios se ven en el mapa apenas se guardan.

## Puesta en marcha (una sola vez)

1. Crear un proyecto en [Supabase](https://supabase.com/dashboard), en el plan gratuito.
2. En **Authentication → Users → Add user → Create new user**, cargar el usuario `flavia@mapaliquido.example` con la clave de Flavia y **Auto Confirm User** marcado. Ese correo es interno y no recibe mensajes. La clave tiene que ser larga (12 caracteres o más) y no se escribe en el repo ni en chats del proyecto.
3. En **SQL Editor**, correr `supabase/esquema.sql`. El resultado final tiene que ser `1`.
4. En `datos.js`, completar `SUPABASE_URL` y `SUPABASE_KEY` con la URL del proyecto y la clave *publishable*.

Mientras esos dos valores estén vacíos, el sitio funciona como antes: sin ingreso ni reseñas.

Para cambiar la clave de Flavia hay que editar ese usuario en Supabase, también desde **Authentication → Users**.

## Permisos

- Cualquiera lee los bares y las reseñas aprobadas, y puede enviar una reseña, que entra pendiente.
- Solo los usuarios de la tabla `editoras` cambian bares y ven, aprueban o borran reseñas.
- Hay un tope de 30 reseñas sin revisar por bar y 300 en total, para frenar el spam.

## Si Supabase no responde

El plan gratuito puede pausar un proyecto que pasa un tiempo sin uso. En ese caso el mapa sigue con los bares de `data/bares.geojson`, sin los cambios de Flavia ni las reseñas, hasta reactivarlo desde el panel de Supabase.

## Probar sin publicar

Con `?prueba` al final de la dirección, el mapa entra en modo de prueba: sirve cualquier clave y todo queda guardado solo en ese navegador.
