(() => {
  'use strict';

  // Herramientas de Flavia sobre el mismo visor: aparecen al entrar con su clave.
  const { servicio, combinar, DatosError } = window.MapaLiquidoDatos;
  const app = window.MapaLiquido;
  if (!servicio) return;

  const EDITOR = 'Flavia';
  const BOUNDS = [[-69.15, -33.2], [-68.55, -32.7]];
  const MIN_PLACE_ZOOM = 14;
  const VIEWS = ['place', 'form', 'pending'];
  const STYLES = ['Coctelería elegante', 'Coctelería de autor', 'Cervecería'];
  const TEXT_FIELDS = ['nombre', 'precio', 'zona', 'localidad', 'direccion', 'resena', 'horarios', 'instagram', 'telefono', 'web', 'facebook', 'descripcion'];

  const $ = (id) => document.getElementById(id);
  const form = $('barForm');
  const reduceMotion = app.state.reduceMotion;

  const state = {
    view: null,    // place | form | pending; null es el visor común
    editing: null, // { id: string|null, coords: [lon, lat], original: valores del formulario }
    pin: null,
    busy: false,
    activation: '', // código del enlace para elegir la clave
    toastTimer: 0
  };

  bindUi();

  function bindUi() {
    $('adminAccess').addEventListener('click', () => {
      app.dom.closeAbout.click();
      if (servicio.esEditora()) logout();
      else openLogin();
    });
    $('loginForm').addEventListener('submit', handleLogin);
    $('loginCancel').addEventListener('click', closeLogin);
    $('addBar').addEventListener('click', () => startPlacing(null));
    $('openPending').addEventListener('click', openPending);
    $('pendingBack').addEventListener('click', finishEditing);
    $('onlyPending').addEventListener('change', syncFilter);
    $('placeOk').addEventListener('click', confirmPlace);
    $('placeHere').addEventListener('click', goToMyLocation);
    $('placeCancel').addEventListener('click', () => (state.editing ? showView('form') : finishEditing()));
    $('movePin').addEventListener('click', () => startPlacing(state.editing.coords));
    $('formBack').addEventListener('click', cancelForm);
    $('removeBar').addEventListener('click', removeBar);
    $('addStyle').addEventListener('click', () => renderStyles(checkedStyles()));
    $('newStyle').addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      renderStyles(checkedStyles());
    });
    $('f-zona').addEventListener('change', syncLocalidad);
    form.addEventListener('submit', saveBar);
    window.addEventListener('beforeunload', (event) => {
      if (state.busy || hasChanges()) event.preventDefault();
    });

    app.onDetail.push(({ feature, top }) => {
      if (!servicio.esEditora()) return;
      const edit = app.element('button', 'button button--primary edit-button', 'Editar este bar');
      edit.type = 'button';
      edit.addEventListener('click', () => editBar(feature));
      top.append(edit);
    });
    app.onReady.push(() => {
      renderZoneOptions();
      syncRole();
      const code = /^#activar=(\w+)$/.exec(window.location.hash);
      if (code) state.activation = code[1];
      if (code || (window.location.hash === '#flavia' && !servicio.esEditora())) openLogin();
    });
  }

  /* ---------- Entrar y salir ---------- */

  function syncRole() {
    const editor = servicio.esEditora();
    $('adminTools').hidden = !editor;
    $('demoNotice').hidden = !servicio.prueba;
    $('adminAccess').hidden = false;
    $('adminAccess').textContent = editor ? 'Salir de la edición' : 'Soy Flavia';
    if (!editor) $('onlyPending').checked = false;
    syncFilter();
    if (app.state.selectedId) app.setBars(app.state.bars);
    if (editor) loadPending().catch((error) => console.warn('No se pudieron leer las reseñas pendientes.', error));
  }

  function syncFilter() {
    app.barFilter = $('onlyPending').checked ? (bar) => bar.estado !== 'verificado' : null;
    app.refreshList();
  }

  function openLogin() {
    const activating = Boolean(state.activation);
    $('loginText').hidden = !activating;
    $('loginKey').type = activating ? 'text' : 'password';
    $('loginKey').autocomplete = activating ? 'new-password' : 'current-password';
    $('loginSubmit').textContent = loginLabel();
    $('loginError').hidden = true;
    $('loginModal').hidden = false;
    $('app').inert = true;
    $('loginKey').focus();
    document.addEventListener('keydown', closeLoginOnEscape);
  }

  function loginLabel() {
    return state.activation ? 'Guardar mi clave' : 'Entrar';
  }

  function closeLogin() {
    $('loginModal').hidden = true;
    $('app').inert = false;
    $('loginKey').value = '';
    document.removeEventListener('keydown', closeLoginOnEscape);
  }

  function closeLoginOnEscape(event) {
    if (event.key === 'Escape') closeLogin();
  }

  async function handleLogin(event) {
    event.preventDefault();
    if ($('loginSubmit').disabled) return;
    const key = $('loginKey').value;
    $('loginError').hidden = true;
    if (!key) {
      showError($('loginError'), new DatosError('Escribí tu clave.'));
      return;
    }
    if (state.activation && (key.length < 10 || new TextEncoder().encode(key).length > 72)) {
      showError($('loginError'), new DatosError(key.length < 10 ? 'Usá 10 caracteres o más.' : 'Es muy larga. Probá con una más corta.'));
      return;
    }
    $('loginSubmit').disabled = true;
    $('loginSubmit').textContent = 'Entrando…';
    try {
      if (state.activation) {
        await servicio.activar(state.activation, key);
        state.activation = '';
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } else {
        await servicio.entrar(key);
      }
      closeLogin();
      syncRole();
      toast('Ya podés editar. Tocá un bar o agregá uno nuevo.');
    } catch (error) {
      showError($('loginError'), error);
    } finally {
      $('loginSubmit').disabled = false;
      $('loginSubmit').textContent = loginLabel();
    }
  }

  async function logout() {
    await servicio.salir();
    syncRole();
    toast('Saliste de la edición.');
  }

  // Una sesión vencida no debe perder lo escrito: se pide la clave encima del formulario.
  function handleExpired(error) {
    if (error.status === 401) openLogin();
  }

  /* ---------- Vistas ---------- */

  function showView(view) {
    state.view = view;
    app.editing = Boolean(view);
    document.body.classList.toggle('is-editing', Boolean(view));
    VIEWS.forEach((name) => { $(`${name}View`).hidden = name !== view; });
    app.dom.listView.hidden = Boolean(view) || Boolean(app.state.selectedId);
    app.dom.detailView.hidden = Boolean(view) || !app.state.selectedId;
    app.dom.sheet.classList.remove('is-expanded', 'is-empty');
    app.dom.sheet.classList.toggle('is-place', view === 'place');
    app.dom.sheet.classList.toggle('is-detail', view ? view !== 'place' : Boolean(app.state.selectedId));
    $('sheetToggle').hidden = view === 'place';
    $('saveBar').hidden = view !== 'form';
    $('crosshair').hidden = view !== 'place';
    app.dom.sheetScroll.scrollTop = 0;
    syncPin();
  }

  function finishEditing() {
    state.editing = null;
    showView(null);
    app.refreshList();
  }

  /* ---------- Formulario ---------- */

  function renderZoneOptions() {
    const options = app.state.zones.map((zone) => new Option(zone.nombre, zone.id));
    $('f-zona').replaceChildren(...options, new Option('Otra zona', ''));
  }

  function editBar(feature) {
    const bar = feature.properties;
    const values = { verificado: bar.estado === 'verificado', estilos: (bar.estilos || []).join('|') };
    TEXT_FIELDS.forEach((field) => { values[field] = String(bar[field] || ''); });
    openForm(bar.id, feature.geometry.coordinates.slice(0, 2), values);
  }

  function openForm(id, coords, values) {
    state.editing = { id, coords, original: { ...values, coords: coords.join() } };
    TEXT_FIELDS.forEach((field) => { form.elements[field].value = values[field] || ''; });
    form.querySelectorAll('[name="precio"]').forEach((radio) => { radio.checked = radio.value === (values.precio || ''); });
    form.elements.verificado.checked = Boolean(values.verificado);
    renderStyles(values.estilos ? values.estilos.split('|') : []);
    $('formTitle').textContent = id ? values.nombre : 'Bar nuevo';
    $('removeBox').hidden = !id;
    $('formError').hidden = true;
    syncLocalidad();
    showView('form');
  }

  // Opciones: las de base más todas las que Flavia ya usó en algún bar.
  function renderStyles(selected) {
    const used = app.state.bars.flatMap(({ properties }) => properties.estilos || []);
    const names = [...new Set([...STYLES, ...used, ...selected])];
    $('styleOptions').replaceChildren(...names.map((name) => {
      const option = app.element('label', 'option');
      const input = app.element('input');
      input.type = 'checkbox';
      input.value = name;
      input.checked = selected.includes(name);
      option.append(input, app.element('span', '', name));
      return option;
    }));
    $('newStyle').value = '';
  }

  function checkedStyles() {
    const checked = [...$('styleOptions').querySelectorAll('input:checked')].map((input) => input.value);
    const typed = typedStyle(); // lo escrito cuenta aunque no se haya tocado "Sumar"
    return typed && !checked.includes(typed) ? [...checked, typed] : checked;
  }

  function typedStyle() {
    const text = $('newStyle').value.replace(/[|\s]+/g, ' ').trim();
    if (!text) return '';
    const existing = [...$('styleOptions').querySelectorAll('input')].find((input) => plain(input.value) === plain(text));
    return existing ? existing.value : text[0].toUpperCase() + text.slice(1);
  }

  function syncLocalidad() {
    // En las zonas del mapa la localidad ya se conoce; solo se pide en "Otra zona".
    $('localidadField').hidden = Boolean(form.elements.zona.value);
  }

  function readForm() {
    const values = { verificado: form.elements.verificado.checked, estilos: checkedStyles().join('|') };
    TEXT_FIELDS.forEach((field) => { values[field] = form.elements[field].value.trim(); });
    return values;
  }

  function changedFields() {
    if (!state.editing) return [];
    const { original, coords } = state.editing;
    const values = { ...readForm(), coords: coords.join() };
    return Object.keys(values).filter((field) => values[field] !== original[field]);
  }

  function hasChanges() {
    return Boolean(state.editing) && (!state.editing.id || changedFields().length > 0);
  }

  async function cancelForm() {
    if (state.busy) return;
    if (hasChanges() && !(await confirmDialog('¿Salir sin guardar?', 'Lo que cambiaste en este bar se va a perder.', 'Salir sin guardar', 'Seguir editando'))) return;
    finishEditing();
  }

  async function saveBar(event) {
    event.preventDefault();
    if (state.busy || !state.editing) return;
    $('formError').hidden = true;

    const values = readForm();
    const { id, coords } = state.editing;
    const changed = changedFields();

    if (!values.nombre) return failField('nombre', 'Falta el nombre del bar.');
    if (!values.zona && !values.localidad) return failField('localidad', 'Escribí la localidad del bar.');
    if (values.web) {
      values.web = normalizeWeb(values.web);
      if (!values.web) return failField('web', 'El sitio web no parece una dirección válida.');
    }
    if (id && !changed.length) {
      finishEditing();
      return;
    }

    setSaving(true);
    try {
      let feature;
      if (id) {
        // Parte de lo último guardado, por si hubo cambios desde otro dispositivo.
        const bars = combinar(app.state.bars, await servicio.cambios());
        const current = bars.find(({ properties }) => properties.id === id);
        if (!current) throw new DatosError('Este bar ya no está en el mapa.');
        feature = structuredClone(current);
      } else {
        feature = newFeature(newId(values.nombre), coords);
      }
      applyValues(feature, values, coords, id ? changed : [...TEXT_FIELDS, 'estilos', 'verificado']);
      await servicio.guardarBar(feature);
      finishEditing();
      app.setBars(combinar(app.state.bars, [{ id: feature.properties.id, feature }]));
      app.selectBar(feature.properties.id);
      toast('Guardado. Ya está en el mapa.');
    } catch (error) {
      showError($('formError'), error);
      handleExpired(error);
    } finally {
      setSaving(false);
    }
  }

  function applyValues(feature, values, coords, changed) {
    const bar = feature.properties;
    const now = today();

    changed.forEach((field) => {
      if (field === 'coords') {
        feature.geometry.coordinates = coords;
      } else if (field === 'estilos') {
        bar.estilos = values.estilos ? values.estilos.split('|') : [];
      } else if (field !== 'verificado') {
        bar[field] = values[field] || null;
        if (field === 'precio') bar.precio = Number(values.precio) || null;
      }
    });

    if (changed.includes('zona') && values.zona) {
      bar.localidad = app.state.zones.find((zone) => zone.id === values.zona).localidad;
    }
    if (changed.includes('direccion')) {
      const match = /^(.+?)\s+(\d+\w?)$/.exec(values.direccion);
      bar.calle = match ? match[1] : values.direccion || null;
      bar.altura = match ? match[2] : null;
    }
    if (changed.includes('resena')) bar.resena_en = values.resena ? now : null;
    if (changed.includes('verificado')) {
      bar.estado = values.verificado ? 'verificado' : 'pendiente';
      bar.verificado_por = values.verificado ? EDITOR : null;
      bar.verificado_en = values.verificado ? now : null;
    }

    const editsData = changed.some((field) => !['resena', 'verificado', 'estilos', 'precio'].includes(field));
    if (bar.fuente === 'OpenStreetMap' && editsData) bar.fuente = 'OpenStreetMap y Flavia';
    bar.actualizado = now;
  }

  function newFeature(id, coords) {
    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: coords },
      properties: {
        id, nombre: null, categoria: 'bar', categoria_label: 'Bar', estilos: [], precio: null, zona: null, localidad: null,
        direccion: null, calle: null, altura: null, horarios: null, web: null, telefono: null,
        instagram: null, facebook: null, descripcion: null, resena: null, resena_en: null,
        osm_tipo: null, osm_id: null, osm_url: null, fuente: EDITOR,
        estado: 'pendiente', verificado_por: null, verificado_en: null,
        notas: 'Cargado desde el panel de edición.', actualizado: today()
      }
    };
  }

  async function removeBar() {
    if (state.busy || !state.editing) return;
    const { id, original } = state.editing;
    const confirmed = await confirmDialog(`¿Quitar ${original.nombre}?`, 'Deja de aparecer en el mapa público.', 'Quitar del mapa', 'Cancelar');
    if (!confirmed) return;

    setSaving(true);
    try {
      await servicio.quitarBar(app.state.barById.get(id));
      finishEditing();
      app.setBars(app.state.bars.filter(({ properties }) => properties.id !== id));
      toast(`${original.nombre} ya no está en el mapa.`);
    } catch (error) {
      showError($('formError'), error);
      handleExpired(error);
    } finally {
      setSaving(false);
    }
  }

  function setSaving(busy) {
    state.busy = busy;
    ['saveBarButton', 'formBack'].forEach((id) => { $(id).disabled = busy; });
    form.querySelectorAll('input, select, textarea, button').forEach((field) => { field.disabled = busy; });
    if (state.pin) state.pin.setDraggable(!busy);
    $('saveBarButton').textContent = busy ? 'Guardando…' : 'Guardar';
  }

  function failField(field, message) {
    showError($('formError'), new DatosError(message));
    form.elements[field].focus();
  }

  /* ---------- Reseñas por aprobar ---------- */

  async function loadPending() {
    try {
      const pending = await servicio.pendientes();
      $('openPending').textContent = pending.length ? `Reseñas (${pending.length})` : 'Reseñas';
      return pending;
    } catch (error) {
      if (error.status === 401) syncRole();
      throw error;
    }
  }

  async function openPending() {
    showView('pending');
    $('pendingList').replaceChildren(app.element('p', 'reviews__empty', 'Cargando reseñas…'));
    try {
      const pending = await loadPending();
      $('pendingList').replaceChildren(...pending.map(createPending));
      syncPendingEmpty();
    } catch (error) {
      const message = app.element('p', 'form-error');
      showError(message, error);
      $('pendingList').replaceChildren(message);
      handleExpired(error);
    }
  }

  function syncPendingEmpty() {
    if (!$('pendingList').children.length) {
      $('pendingList').append(app.element('p', 'reviews__empty', 'No hay reseñas esperando. Las nuevas aparecen acá.'));
    }
  }

  function createPending(review) {
    const bar = app.state.barById.get(review.bar_id);
    const card = app.element('article', 'pending');
    const actions = app.element('div', 'pending__actions');
    const error = app.element('p', 'form-error');
    error.hidden = true;

    const act = async (task, message) => {
      actions.querySelectorAll('button').forEach((button) => { button.disabled = true; });
      error.hidden = true;
      try {
        await task();
        card.remove();
        syncPendingEmpty();
        toast(message);
        await loadPending().catch(() => {});
      } catch (failure) {
        showError(error, failure);
        handleExpired(failure);
        actions.querySelectorAll('button').forEach((button) => { button.disabled = false; });
      }
    };

    const approve = app.element('button', 'button button--primary', 'Aprobar');
    approve.type = 'button';
    approve.addEventListener('click', () => act(() => servicio.aprobarResena(review.id), 'Reseña publicada.'));
    const reject = app.element('button', 'button button--ghost', 'Borrar');
    reject.type = 'button';
    reject.addEventListener('click', async () => {
      if (await confirmDialog('¿Borrar esta reseña?', 'No se puede recuperar.', 'Borrar', 'Cancelar')) {
        act(() => servicio.borrarResena(review.id), 'Reseña borrada.');
      }
    });

    actions.append(approve, reject);
    card.append(
      app.element('p', 'pending__bar', bar ? bar.properties.nombre : 'Bar que ya no está en el mapa'),
      app.createReview(review.texto, review.nombre, review.creada),
      error,
      actions
    );
    return card;
  }

  /* ---------- Ubicar el pin ---------- */

  function syncPin() {
    if (state.pin) state.pin.remove();
    state.pin = null;
    if (state.view !== 'form' || !app.state.map) return;

    const element = app.element('div', 'pin');
    state.pin = new maplibregl.Marker({ element, draggable: true }).setLngLat(state.editing.coords).addTo(app.state.map);
    element.setAttribute('aria-label', 'Pin del bar. Arrastralo para moverlo.');
    state.pin.on('dragend', () => { state.editing.coords = roundCoords(state.pin.getLngLat()); });
    window.setTimeout(() => {
      if (state.view !== 'form') return;
      app.state.map.easeTo({
        center: state.editing.coords,
        zoom: Math.max(app.state.map.getZoom(), 16),
        offset: app.getSheetOffset(),
        duration: reduceMotion ? 0 : 450
      });
    }, reduceMotion ? 0 : 400);
  }

  function startPlacing(coords) {
    if (!app.state.map) {
      toast('El mapa no cargó. Recargá la página para poder ubicar el pin.');
      return;
    }
    if (!startPlacing.ready) {
      startPlacing.ready = true;
      app.state.map.on('zoom', syncPlaceZoom);
      app.state.map.on('click', (event) => {
        if (state.view === 'place') centerOnCrosshair(event.lngLat, app.state.map.getZoom());
      });
    }
    $('placeTitle').textContent = coords ? 'Mover el pin' : '¿Dónde queda?';
    showView('place');
    if (coords) centerOnCrosshair(coords, Math.max(app.state.map.getZoom(), 17));
    syncPlaceZoom();
  }

  function syncPlaceZoom() {
    if (state.view !== 'place') return;
    const close = app.state.map.getZoom() >= MIN_PLACE_ZOOM;
    $('placeOk').disabled = !close;
    $('placeHint').textContent = close
      ? 'Mové el mapa hasta que la punta del pin quede sobre el bar.'
      : 'Acercá el mapa para ubicar el bar con precisión.';
  }

  function crosshairPoint() {
    const pin = $('crosshair').getBoundingClientRect();
    const map = $('map').getBoundingClientRect();
    return { x: pin.left + pin.width / 2 - map.left, y: pin.bottom - map.top, width: map.width, height: map.height };
  }

  function centerOnCrosshair(coords, zoom) {
    const point = crosshairPoint();
    app.state.map.easeTo({
      center: coords,
      zoom,
      offset: [point.x - point.width / 2, point.y - point.height / 2],
      duration: reduceMotion ? 0 : 450
    });
  }

  function confirmPlace() {
    app.state.map.stop();
    const { x, y } = crosshairPoint();
    const coords = roundCoords(app.state.map.unproject([x, y]));
    if (state.editing) {
      state.editing.coords = coords;
      showView('form');
      return;
    }
    const zone = zoneAt(coords);
    openForm(null, coords, { estilos: '', zona: zone ? zone.id : '', verificado: false });
    $('f-nombre').focus({ preventScroll: true });
  }

  function roundCoords({ lng, lat }) {
    return [Number(lng.toFixed(7)), Number(lat.toFixed(7))];
  }

  function goToMyLocation() {
    if (!navigator.geolocation) {
      toast('Este dispositivo no permite usar la ubicación.');
      return;
    }
    $('placeHint').textContent = 'Buscando tu ubicación…';
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (state.view !== 'place') return;
      const { longitude: lon, latitude: lat } = coords;
      const [[west, south], [east, north]] = BOUNDS;
      if (lon < west || lon > east || lat < south || lat > north) {
        toast('Estás fuera del Gran Mendoza. Ubicá el pin moviendo el mapa.');
      } else {
        centerOnCrosshair([lon, lat], 18);
      }
      syncPlaceZoom();
    }, () => {
      toast('No se pudo leer tu ubicación. Revisá el permiso o mové el mapa.');
      syncPlaceZoom();
    }, { enableHighAccuracy: true, timeout: 12000 });
  }

  function zoneAt([lon, lat]) {
    return app.state.zones.find(({ bbox: [west, south, east, north] }) => lon >= west && lon <= east && lat >= south && lat <= north);
  }

  /* ---------- Utilidades ---------- */

  function confirmDialog(title, text, okLabel, cancelLabel) {
    const previous = document.activeElement;
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    $('confirmOk').textContent = okLabel;
    $('confirmCancel').textContent = cancelLabel;
    $('confirmModal').hidden = false;
    $('app').inert = true;
    $('confirmCancel').focus();

    return new Promise((resolve) => {
      const close = (answer) => {
        $('confirmModal').hidden = true;
        $('app').inert = false;
        document.removeEventListener('keydown', onKey);
        if (previous && document.contains(previous)) previous.focus();
        resolve(answer);
      };
      const onKey = (event) => { if (event.key === 'Escape') close(false); };
      document.addEventListener('keydown', onKey);
      $('confirmOk').onclick = () => close(true);
      $('confirmCancel').onclick = () => close(false);
    });
  }

  function toast(message) {
    clearTimeout(state.toastTimer);
    $('toast').textContent = message;
    $('toast').hidden = false;
    state.toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
  }

  function showError(target, error) {
    if (!(error instanceof DatosError)) console.error(error);
    target.textContent = error instanceof DatosError ? error.message : 'Algo falló. Probá de nuevo.';
    target.hidden = false;
  }

  function plain(text) {
    return String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  function newId(name) {
    const slug = plain(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bar';
    return `manual-${slug}-${Date.now().toString(36)}`;
  }

  function normalizeWeb(value) {
    try {
      const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
      return url.hostname.includes('.') ? url.href : null;
    } catch (error) {
      return null;
    }
  }

  function today() {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
  }
})();
