(() => {
  'use strict';

  // Reseñas del público en la ficha: muestra las aprobadas y recibe nuevas.
  const { servicio, DatosError } = window.MapaLiquidoDatos;
  const app = window.MapaLiquido;
  if (!servicio) return;

  app.onDetail.push(({ feature, end }) => {
    if (feature.properties.estado === 'sugerido') return; // todavía no es un bar del mapa
    const barId = feature.properties.id;
    const section = app.element('section', 'reviews');
    const list = app.element('div');
    section.append(app.element('h3', 'reviews__title', 'Lo que dice la gente'), list, createForm(barId));
    end.append(section);

    servicio.resenasDe(barId).then((reviews) => {
      list.replaceChildren(...(reviews.length
        ? reviews.map((review) => app.createReview(review.texto, review.nombre, review.creada))
        : [app.element('p', 'reviews__empty', 'Todavía no hay reseñas. Contá cómo te fue.')]));
    }).catch((error) => {
      // Si la base no responde, el mapa y la ficha siguen funcionando sin esta parte.
      console.warn('No se pudieron leer las reseñas.', error);
      section.remove();
    });
  });

  function createForm(barId) {
    const wrapper = app.element('div');
    const open = app.element('button', 'button button--ghost', 'Dejar una reseña');
    open.type = 'button';

    const form = app.element('form', 'form');
    form.hidden = true;
    form.noValidate = true;
    form.innerHTML = `
      <div class="field"><label for="r-nombre">Tu nombre</label><input id="r-nombre" name="nombre" type="text" maxlength="60" autocomplete="nickname"></div>
      <div class="field"><label for="r-texto">Tu reseña</label><textarea id="r-texto" name="texto" rows="4" maxlength="1000"></textarea>
      <p class="field__hint">Flavia la lee antes de publicarla.</p></div>
      <input class="trap" name="apellido" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="form-error" role="alert" hidden></p>
      <button class="button button--primary button--full" type="submit">Enviar reseña</button>`;

    open.addEventListener('click', () => {
      open.hidden = true;
      form.hidden = false;
      form.elements.nombre.focus();
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const error = form.querySelector('.form-error');
      const submit = form.querySelector('[type="submit"]');
      const nombre = form.elements.nombre.value.trim();
      const texto = form.elements.texto.value.trim();
      error.hidden = Boolean(nombre && texto.length >= 5);
      if (!error.hidden) {
        error.textContent = nombre ? 'Escribí tu reseña.' : 'Escribí tu nombre.';
        form.elements[nombre ? 'texto' : 'nombre'].focus();
        return;
      }

      submit.disabled = true;
      submit.textContent = 'Enviando…';
      try {
        // El campo oculto solo lo completan los bots.
        if (!form.elements.apellido.value) await servicio.enviarResena({ bar_id: barId, nombre, texto });
        wrapper.replaceChildren(app.element('p', 'reviews__thanks', '¡Gracias! Tu reseña aparece cuando Flavia la apruebe.'));
      } catch (failure) {
        error.textContent = failure instanceof DatosError ? failure.message : 'No se pudo enviar. Probá de nuevo.';
        error.hidden = false;
        submit.disabled = false;
        submit.textContent = 'Enviar reseña';
      }
    });

    wrapper.append(open, form);
    return wrapper;
  }
})();
