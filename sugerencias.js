(() => {
  'use strict';

  // El público sugiere bares. Quien sugiere lo ve enseguida en su mapa, como "Sujeto a aprobación";
  // el resto lo ve cuando Flavia lo aprueba.
  const { servicio, combinar, DatosError } = window.MapaLiquidoDatos;
  const app = window.MapaLiquido;
  if (!servicio) return;

  const KEY = 'mapa-liquido-sugeridos';
  const SAME_BAR_METERS = 300;
  const $ = (id) => document.getElementById(id);
  const form = $('suggestForm');
  let sending = null; // id de la sugerencia en curso: si se reintenta, no se duplica

  $('suggestBar').addEventListener('click', () => {
    sending = window.crypto.randomUUID();
    form.reset();
    $('suggestError').hidden = true;
    app.panel.startSuggesting();
  });
  $('suggestBack').addEventListener('click', () => app.panel.close());
  $('suggestMove').addEventListener('click', () => app.panel.moveSuggestion());
  form.addEventListener('submit', send);

  app.onReady.push(() => {
    show();
    checkStatus();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !app.editing) checkStatus();
  });

  function readMine() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || [];
    } catch (error) {
      return [];
    }
  }

  function writeMine(items) {
    localStorage.setItem(KEY, JSON.stringify(items));
    show();
  }

  function show() {
    app.setSuggested(readMine().map((item) => {
      const zone = app.panel.zoneAt([item.lon, item.lat]);
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [item.lon, item.lat] },
        properties: {
          id: `sugerencia-${item.id}`, nombre: item.nombre, categoria: 'bar', categoria_label: 'Bar',
          zona: zone ? zone.id : null, localidad: zone ? zone.localidad : null,
          direccion: item.direccion, instagram: item.instagram, estado: 'sugerido'
        }
      };
    }));
  }

  async function checkStatus() {
    const mine = readMine();
    if (!mine.length) return;
    try {
      const rows = await servicio.estadosSugerencias(mine.map(({ id }) => id));
      const status = new Map(rows.map(({ id, estado }) => [id, estado]));
      const approved = mine.filter(({ id }) => status.get(id) === 'aprobada');
      const waiting = mine.filter(({ id }) => status.get(id) === 'pendiente');
      if (waiting.length === mine.length) return;

      if (approved.length) app.setBars(combinar(app.state.bars, await servicio.cambios()));
      writeMine(waiting);
      const rejected = mine.find(({ id }) => status.get(id) === 'rechazada');
      if (approved.length) app.panel.toast(`Flavia aprobó ${approved[0].nombre}. Ya lo ve todo el mundo.`);
      else if (rejected) app.panel.toast(`Flavia no sumó ${rejected.nombre} al mapa.`);
    } catch (error) {
      console.warn('No se pudo consultar cómo siguen las sugerencias.', error);
    }
  }

  function isOnMap(name, [lon, lat]) {
    return [...app.state.bars, ...app.state.suggested].some(({ geometry, properties }) => {
      const [barLon, barLat] = geometry.coordinates;
      const meters = Math.hypot((barLon - lon) * 93500, (barLat - lat) * 111000);
      return meters < SAME_BAR_METERS && app.panel.plain(properties.nombre) === app.panel.plain(name);
    });
  }

  async function send(event) {
    event.preventDefault();
    const submit = $('suggestSend');
    if (submit.disabled) return;
    const text = (field) => form.elements[field].value.trim();
    const [lon, lat] = app.panel.suggestionCoords();
    const suggestion = {
      id: sending, nombre: text('nombre'), direccion: text('direccion') || null,
      instagram: text('instagram') || null, comentario: text('comentario') || null, lon, lat
    };
    $('suggestError').hidden = true;

    try {
      if (!suggestion.nombre) throw new DatosError('Escribí el nombre del bar.');
      if (isOnMap(suggestion.nombre, [lon, lat])) throw new DatosError('Ese bar ya está en el mapa.');
    } catch (error) {
      app.panel.showError($('suggestError'), error);
      form.elements.nombre.focus();
      return;
    }

    setSending(true);
    try {
      // El campo oculto solo lo completan los bots.
      if (!form.elements.apellido.value) await servicio.enviarSugerencia(suggestion);
      app.panel.close();
      writeMine([...readMine(), suggestion]);
      const id = `sugerencia-${suggestion.id}`;
      const { zona } = app.state.barById.get(id).properties;
      if (app.state.activeZone !== zona) app.setActiveZone('todos');
      app.clearFilters();
      app.selectBar(id);
      app.panel.toast('¡Gracias! Quedó sujeto a aprobación.');
    } catch (error) {
      app.panel.showError($('suggestError'), error);
    } finally {
      setSending(false);
    }
  }

  function setSending(busy) {
    app.panel.setBusy(busy);
    form.querySelectorAll('input, textarea, button').forEach((field) => { field.disabled = busy; });
    $('suggestBack').disabled = busy;
    $('suggestSend').textContent = busy ? 'Enviando…' : 'Enviar sugerencia';
  }
})();
