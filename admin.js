(() => {
  'use strict';

  // Herramientas de Flavia sobre el mismo visor: aparecen al entrar con su clave.
  const { servicio, combinar, combinarZonas, DatosError } = window.MapaLiquidoDatos;
  const app = window.MapaLiquido;
  if (!servicio) return;

  const EDITOR = 'Flavia';
  const BOUNDS = [[-69.15, -33.2], [-68.55, -32.7]];
  const MIN_PLACE_ZOOM = 14;
  const MIN_AREA = 0.0008; // lado mínimo de una zona, en grados (unos 80 m)
  const VIEWS = ['place', 'form', 'pending', 'zones', 'area', 'zone', 'suggest'];
  const STYLES = ['Coctelería elegante', 'Coctelería de autor', 'Cervecería'];
  const TEXT_FIELDS = ['nombre', 'precio', 'zona', 'localidad', 'direccion', 'resena', 'horarios', 'instagram', 'telefono', 'web', 'facebook', 'descripcion'];
  const ZONE_FIELDS = ['nombre', 'localidad', 'detalle'];

  const $ = (id) => document.getElementById(id);
  const form = $('barForm');
  const zoneForm = $('zoneForm');
  const reduceMotion = app.state.reduceMotion;

  const state = {
    view: null,    // una de VIEWS; null es el visor común
    editing: null, // { id: string|null, coords: [lon, lat], original: valores del formulario, suggestion }
    zone: null,    // { id: string|null, bbox, moved, original: valores del formulario }
    suggest: null, // { coords } mientras alguien del público sugiere un bar
    area: null,    // bbox que se está estirando en la vista area
    handles: [],
    pin: null,
    busy: false,
    activation: '', // código del enlace para elegir la clave
    toastTimer: 0
  };

  // Lo que usa sugerencias.js, que ubica el pin con estas mismas herramientas.
  app.panel = {
    startSuggesting() {
      state.suggest = { coords: null };
      startPlacing(null);
    },
    moveSuggestion: () => startPlacing(state.suggest.coords),
    suggestionCoords: () => state.suggest.coords,
    setBusy(busy) {
      state.busy = busy;
      if (state.pin) state.pin.setDraggable(!busy);
    },
    close: finishEditing,
    zoneAt,
    toast,
    showError,
    plain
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
    $('openZones').addEventListener('click', openZones);
    $('zonesBack').addEventListener('click', finishEditing);
    $('addZone').addEventListener('click', () => startArea(null));
    $('areaOk').addEventListener('click', confirmArea);
    $('areaCancel').addEventListener('click', () => (state.zone ? showZone() : openZones()));
    $('moveArea').addEventListener('click', () => startArea(state.zone.bbox));
    $('zoneBack').addEventListener('click', cancelZone);
    $('removeZone').addEventListener('click', removeZone);
    zoneForm.addEventListener('submit', saveZone);
    $('onlyPending').addEventListener('change', syncFilter);
    $('placeOk').addEventListener('click', confirmPlace);
    $('placeHere').addEventListener('click', goToMyLocation);
    $('placeCancel').addEventListener('click', () => {
      if (state.suggest && state.suggest.coords) showView('suggest');
      else if (state.editing) showView('form');
      else finishEditing();
    });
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
      if (state.busy || hasChanges() || zoneHasChanges()) event.preventDefault();
    });

    app.onDetail.push(({ feature, top }) => {
      if (!servicio.esEditora() || feature.properties.estado === 'sugerido') return;
      const edit = app.element('button', 'button button--primary edit-button', 'Editar este bar');
      edit.type = 'button';
      edit.addEventListener('click', () => editBar(feature));
      top.append(edit);
    });
    app.onReady.push(() => {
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
    $('suggestBar').hidden = editor;
    $('demoNotice').hidden = !servicio.prueba;
    $('adminAccess').hidden = false;
    $('adminAccess').textContent = editor ? 'Salir de la edición' : 'Soy Flavia';
    if (!editor) $('onlyPending').checked = false;
    syncFilter();
    if (app.state.selectedId) app.setBars(app.state.bars);
    if (editor) loadPending().catch((error) => console.warn('No se pudo leer lo que falta aprobar.', error));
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
    app.setPanel('half');
    app.dom.sheet.classList.remove('is-empty');
    const onMap = view === 'place' || view === 'area';
    app.dom.sheet.classList.toggle('is-place', onMap);
    app.dom.sheet.classList.toggle('is-detail', view ? !onMap : Boolean(app.state.selectedId));
    $('sheetToggle').hidden = onMap;
    $('saveBar').hidden = view !== 'form';
    $('saveZone').hidden = view !== 'zone';
    $('crosshair').hidden = view !== 'place';
    app.dom.sheetScroll.scrollTop = 0;
    syncPin();
    syncFrame();
  }

  function finishEditing() {
    state.editing = null;
    state.zone = null;
    state.suggest = null;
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
    if (!app.state.zoneById.has(bar.zona)) values.zona = ''; // sin zona, o de una zona quitada
    openForm(bar.id, feature.geometry.coordinates.slice(0, 2), values);
  }

  function openForm(id, coords, values, suggestion = null) {
    renderZoneOptions();
    state.editing = { id, coords, suggestion, original: { ...values, coords: coords.join() } };
    TEXT_FIELDS.forEach((field) => { form.elements[field].value = values[field] || ''; });
    form.querySelectorAll('[name="precio"]').forEach((radio) => { radio.checked = radio.value === (values.precio || ''); });
    form.elements.verificado.checked = Boolean(values.verificado);
    renderStyles(values.estilos ? values.estilos.split('|') : []);
    $('formTitle').textContent = id ? values.nombre : (suggestion ? 'Bar sugerido' : 'Bar nuevo');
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
    const { id, coords, suggestion } = state.editing;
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
        feature = suggestion ? suggestedFeature(suggestion, coords) : newFeature(newId(values.nombre), coords);
      }
      applyValues(feature, values, coords, id ? changed : [...TEXT_FIELDS, 'estilos', 'verificado']);
      await servicio.guardarBares([feature]);
      if (suggestion) {
        await servicio.resolverSugerencia(suggestion.id, 'aprobada');
        loadPending().catch(() => {});
      }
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

  // El id sale de la sugerencia: si algo falla y se reintenta, no se duplica el bar.
  function suggestedFeature({ id }, coords) {
    const feature = newFeature(`sugerido-${id}`, coords);
    feature.properties.fuente = 'una sugerencia del público';
    feature.properties.notas = 'Sugerido por el público y aprobado por Flavia.';
    return feature;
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

  /* ---------- Zonas ---------- */

  function openZones() {
    state.zone = null;
    $('zoneList').replaceChildren(...app.state.zones.map((zone) => {
      const count = zoneBarIds(zone.id).length;
      const item = app.element('li', 'bar-list__item');
      const button = app.element('button', 'bar-card');
      const text = app.element('span', 'bar-card__text');
      button.type = 'button';
      button.addEventListener('click', () => openZone(zone));
      text.append(
        app.element('span', 'bar-card__name', zone.nombre),
        app.element('span', 'bar-card__meta', `${count} ${count === 1 ? 'bar' : 'bares'}`)
      );
      button.append(text, app.element('span', 'bar-card__meta', 'Editar'));
      item.append(button);
      return item;
    }));
    showView('zones');
  }

  function openZone(zone) {
    const original = {};
    ZONE_FIELDS.forEach((field) => { original[field] = zone[field] || ''; });
    fillZone(zone.id, zone.bbox, original, zoneBarIds(zone.id));
  }

  function fillZone(id, bbox, values, barIds) {
    state.zone = { id, bbox, moved: !id, original: { ...values, bars: [...barIds].sort().join() } };
    ZONE_FIELDS.forEach((field) => { zoneForm.elements[field].value = values[field] || ''; });
    renderZoneBars(barIds);
    $('zoneTitle').textContent = id ? values.nombre : 'Zona nueva';
    $('removeZoneBox').hidden = !id;
    $('zoneError').hidden = true;
    showZone();
  }

  function showZone() {
    showView('zone');
    fitArea(state.zone.bbox);
  }

  function zoneBarIds(zoneId) {
    return app.state.bars.filter(({ properties }) => properties.zona === zoneId).map(({ properties }) => properties.id);
  }

  // Se ofrecen los bares marcados y los que caen dentro del área.
  function renderZoneBars(selected) {
    const { id, bbox } = state.zone;
    const bars = app.state.bars.filter(({ geometry, properties }) => (
      selected.includes(properties.id) || (id && properties.zona === id) || inside(bbox, geometry.coordinates)
    ));
    $('zoneBars').replaceChildren(...bars.map(({ geometry, properties }) => {
      const label = app.element('label', 'check');
      const input = app.element('input');
      const text = app.element('span', '', properties.nombre || 'Bar sin nombre');
      const other = properties.zona !== id && app.state.zoneById.get(properties.zona);
      input.type = 'checkbox';
      input.value = properties.id;
      input.checked = selected.includes(properties.id);
      if (other) text.append(app.element('small', '', `Ahora está en ${other.nombre}`));
      else if (!inside(bbox, geometry.coordinates)) text.append(app.element('small', '', 'Queda fuera del área'));
      label.append(input, text);
      return label;
    }));
    if (!bars.length) $('zoneBars').append(app.element('p', 'field__hint', 'Todavía no hay bares en esta área.'));
  }

  function checkedZoneBars() {
    return [...$('zoneBars').querySelectorAll('input:checked')].map((input) => input.value);
  }

  function readZone() {
    const values = { bars: checkedZoneBars().sort().join() };
    ZONE_FIELDS.forEach((field) => { values[field] = zoneForm.elements[field].value.replace(/\s+/g, ' ').trim(); });
    return values;
  }

  function zoneHasChanges() {
    if (!state.zone) return false;
    const values = readZone();
    return state.zone.moved || Object.keys(values).some((field) => values[field] !== state.zone.original[field]);
  }

  async function cancelZone() {
    if (state.busy) return;
    if (zoneHasChanges() && !(await confirmDialog('¿Salir sin guardar?', 'Lo que cambiaste en esta zona se va a perder.', 'Salir sin guardar', 'Seguir editando'))) return;
    openZones();
  }

  function startArea(bbox) {
    if (!app.state.map) {
      toast('El mapa no cargó. Recargá la página para poder marcar la zona.');
      return;
    }
    $('toast').hidden = true;
    state.area = bbox ? [...bbox] : null;
    showView('area');
    if (bbox) {
      fitArea(bbox);
      return;
    }
    // Arranca con un recuadro en el medio de lo que se está viendo.
    const { top, bottom, left, right } = freeBox();
    const inset = Math.min(right - left, bottom - top) * 0.12;
    const [west, south] = roundCoords(app.state.map.unproject([left + inset, bottom - inset]));
    const [east, north] = roundCoords(app.state.map.unproject([right - inset, top + inset]));
    state.area = [west, south, east, north];
    syncFrame();
  }

  // Parte del mapa que queda libre entre el encabezado, los controles y el panel.
  function freeBox() {
    const map = $('map').getBoundingClientRect();
    if (app.sideLayout.matches) {
      const { top, bottom, left, right } = app.getMapPadding();
      return { top, bottom: map.height - bottom, left, right: map.width - right, width: map.width, height: map.height };
    }
    const top = app.dom.topbar.querySelector('.topbar__row').getBoundingClientRect().bottom - map.top + 40;
    const bottom = app.dom.sheet.getBoundingClientRect().top - map.top - 28;
    return { top, bottom: Math.max(bottom, top + 60), left: 30, right: map.width - 76, width: map.width, height: map.height };
  }

  function fitArea([west, south, east, north]) {
    if (!app.state.map) return;
    // Espera a que el panel termine de cambiar de alto.
    window.setTimeout(() => {
      if (state.view !== 'area' && state.view !== 'zone') return;
      const { top, bottom, left, right, width, height } = freeBox();
      app.state.map.fitBounds([[west, south], [east, north]], {
        padding: { top, bottom: height - bottom, left, right: width - right },
        maxZoom: 17,
        duration: reduceMotion ? 0 : 450
      });
    }, reduceMotion ? 120 : 400);
  }

  // El recuadro sigue al mapa. Las puntas lo estiran y el centro lo mueve entero.
  function syncFrame() {
    state.handles.forEach((handle) => handle.marker.remove());
    state.handles = [];
    if (!app.state.map) return;
    if (!syncFrame.ready) {
      syncFrame.ready = true;
      app.state.map.getCanvasContainer().append($('zoneFrame')); // debajo de los agarres
      app.state.map.on('move', drawFrame);
      app.state.map.on('resize', drawFrame);
    }
    if (state.view === 'area' && state.area) {
      state.handles = [[0, 1], [0, 3], [2, 1], [2, 3], null].map(createHandle);
    }
    drawFrame();
  }

  function drawFrame() {
    const bbox = state.view === 'area' ? state.area : (state.view === 'zone' && state.zone.bbox);
    $('zoneFrame').hidden = !bbox;
    if (!bbox) return;
    const start = app.state.map.project([bbox[0], bbox[3]]);
    const end = app.state.map.project([bbox[2], bbox[1]]);
    Object.assign($('zoneFrame').style, {
      left: `${start.x}px`, top: `${start.y}px`, width: `${end.x - start.x}px`, height: `${end.y - start.y}px`
    });
  }

  // corner son las posiciones de longitud y latitud dentro del bbox; null es el centro.
  function createHandle(corner) {
    const node = app.element('div', corner ? 'handle' : 'handle handle--move');
    if (!corner) node.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/></svg>';
    const marker = new maplibregl.Marker({ element: node, draggable: true }).setLngLat(handlePosition(corner)).addTo(app.state.map);
    node.setAttribute('aria-label', corner ? 'Punta de la zona. Arrastrala para agrandar o achicar.' : 'Centro de la zona. Arrastralo para moverla.');
    marker.on('drag', () => {
      const { lng, lat } = marker.getLngLat();
      if (corner) stretchArea(corner, [lng, lat]);
      else moveArea([lng, lat]);
      state.handles.forEach((handle) => handle.marker.setLngLat(handlePosition(handle.corner)));
      drawFrame();
    });
    return { marker, corner };
  }

  function handlePosition(corner) {
    const [west, south, east, north] = state.area;
    return corner ? [state.area[corner[0]], state.area[corner[1]]] : [(west + east) / 2, (south + north) / 2];
  }

  function stretchArea([x, y], [lon, lat]) {
    const [west, south, east, north] = state.area;
    state.area[x] = x === 0 ? Math.min(lon, east - MIN_AREA) : Math.max(lon, west + MIN_AREA);
    state.area[y] = y === 1 ? Math.min(lat, north - MIN_AREA) : Math.max(lat, south + MIN_AREA);
  }

  function moveArea([lon, lat]) {
    const [centerLon, centerLat] = handlePosition(null);
    state.area = state.area.map((value, index) => value + (index % 2 ? lat - centerLat : lon - centerLon));
  }

  function confirmArea() {
    const bbox = state.area.map((value) => Number(value.toFixed(7)));
    if (state.zone) {
      const previous = state.zone.bbox;
      const selected = checkedZoneBars();
      if (bbox.join() === previous.join()) {
        showZone();
        return;
      }
      state.zone.bbox = bbox;
      state.zone.moved = true;
      // Al agrandar, los bares sin zona que entran quedan marcados.
      const added = freeBarIds(bbox).filter((id) => !inside(previous, app.state.barById.get(id).geometry.coordinates));
      renderZoneBars([...new Set([...selected, ...added])]);
      showZone();
      return;
    }
    fillZone(null, bbox, {}, freeBarIds(bbox));
    $('z-nombre').focus({ preventScroll: true });
  }

  function freeBarIds(bbox) {
    return app.state.bars
      .filter(({ geometry, properties }) => inside(bbox, geometry.coordinates) && !app.state.zoneById.has(properties.zona))
      .map(({ properties }) => properties.id);
  }

  async function saveZone(event) {
    event.preventDefault();
    if (state.busy || !state.zone) return;
    $('zoneError').hidden = true;
    const values = readZone();
    const { id, bbox, moved, original } = state.zone;
    const repeated = app.state.zones.some((zone) => zone.id !== id && plain(zone.nombre) === plain(values.nombre));

    if (!values.nombre) return failZone('nombre', 'Falta el nombre de la zona.');
    if (repeated || plain(values.nombre) === 'todos') return failZone('nombre', 'Ya hay una zona con ese nombre.');
    if (!values.localidad) return failZone('localidad', 'Escribí la localidad de la zona.');
    if (!zoneHasChanges()) {
      openZones();
      return;
    }

    setZoneSaving(true);
    try {
      // Parte de lo último guardado, por si hubo cambios desde otro dispositivo.
      const [barChanges, zoneChanges] = await Promise.all([servicio.cambios(), servicio.cambiosZonas()]);
      const zones = combinarZonas(app.state.zones, zoneChanges);
      const bars = combinar(app.state.bars, barChanges);
      const current = id && zones.find((zone) => zone.id === id);
      if (id && !current) throw new DatosError('Esta zona ya no está en el mapa.');

      const zone = { ...(current || { id: newId(values.nombre, 'zona') }) };
      ZONE_FIELDS.forEach((field) => { if (!id || values[field] !== original[field]) zone[field] = values[field]; });
      if (moved) Object.assign(zone, { bbox, area_manual: true });

      const before = original.bars.split(',');
      const after = values.bars.split(',');
      const moves = bars.filter(({ properties: bar }) => {
        if (!after.includes(bar.id)) return before.includes(bar.id);
        return bar.zona !== zone.id || (values.localidad !== original.localidad && bar.localidad === original.localidad);
      }).map((feature) => {
        const copy = structuredClone(feature);
        const belongs = after.includes(copy.properties.id);
        copy.properties.zona = belongs ? zone.id : null;
        if (belongs) copy.properties.localidad = zone.localidad;
        copy.properties.actualizado = today();
        return copy;
      });

      await servicio.guardarZona(zone);
      state.zone.id = zone.id; // si fallan los bares, reintentar no crea otra zona
      if (moves.length) await servicio.guardarBares(moves);

      finishEditing();
      app.setZones(combinarZonas(zones, [{ id: zone.id, zona: zone }]));
      app.setBars(combinar(bars, moves.map((feature) => ({ id: feature.properties.id, feature }))));
      app.setActiveZone(zone.id);
      toast('Guardado. La zona ya está en el mapa.');
    } catch (error) {
      showError($('zoneError'), error);
      handleExpired(error);
    } finally {
      setZoneSaving(false);
    }
  }

  async function removeZone() {
    if (state.busy || !state.zone) return;
    const zone = app.state.zoneById.get(state.zone.id);
    if (!(await confirmDialog(`¿Quitar la zona ${zone.nombre}?`, 'Sus bares no se borran: siguen en el mapa, sin zona.', 'Quitar la zona', 'Cancelar'))) return;

    setZoneSaving(true);
    try {
      await servicio.quitarZona(zone);
      finishEditing();
      app.setZones(app.state.zones.filter(({ id }) => id !== zone.id));
      app.setBars(app.state.bars);
      app.setActiveZone(app.state.activeZone);
      toast(`La zona ${zone.nombre} ya no está. Sus bares siguen en el mapa.`);
    } catch (error) {
      showError($('zoneError'), error);
      handleExpired(error);
    } finally {
      setZoneSaving(false);
    }
  }

  function setZoneSaving(busy) {
    state.busy = busy;
    ['saveZoneButton', 'zoneBack'].forEach((id) => { $(id).disabled = busy; });
    zoneForm.querySelectorAll('input, button').forEach((field) => { field.disabled = busy; });
    $('saveZoneButton').textContent = busy ? 'Guardando…' : 'Guardar';
  }

  function failZone(field, message) {
    showError($('zoneError'), new DatosError(message));
    zoneForm.elements[field].focus();
  }

  /* ---------- Bares y reseñas por aprobar ---------- */

  async function loadPending() {
    try {
      const [suggestions, reviews] = await Promise.all([servicio.sugerencias(), servicio.pendientes()]);
      const total = suggestions.length + reviews.length;
      $('openPending').textContent = total ? `Aprobar (${total})` : 'Aprobar';
      return { suggestions, reviews };
    } catch (error) {
      if (error.status === 401) syncRole();
      throw error;
    }
  }

  async function openPending() {
    showView('pending');
    $('pendingList').replaceChildren(app.element('p', 'reviews__empty', 'Cargando…'));
    try {
      const pending = await loadPending();
      $('pendingList').replaceChildren(...pending.suggestions.map(createSuggestion), ...pending.reviews.map(createPending));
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
      $('pendingList').append(app.element('p', 'reviews__empty', 'No hay nada esperando. Los bares y las reseñas que mande la gente aparecen acá.'));
    }
  }

  function createPending(review) {
    const bar = app.state.barById.get(review.bar_id);
    const { card, act, addButton } = createPendingCard(
      app.element('p', 'pending__bar', bar ? `Reseña de ${bar.properties.nombre}` : 'Reseña de un bar que ya no está en el mapa'),
      app.createReview(review.texto, review.nombre, review.creada)
    );
    addButton('Aprobar', 'primary', () => act(() => servicio.aprobarResena(review.id), 'Reseña publicada.'));
    addButton('Borrar', 'ghost', async () => {
      if (await confirmDialog('¿Borrar esta reseña?', 'No se puede recuperar.', 'Borrar', 'Cancelar')) {
        act(() => servicio.borrarResena(review.id), 'Reseña borrada.');
      }
    });
    return card;
  }

  function createSuggestion(suggestion) {
    const coords = [suggestion.lon, suggestion.lat];
    const zone = zoneAt(coords);
    const { card, act, addButton } = createPendingCard(
      app.element('p', 'pending__bar', 'Bar sugerido'),
      app.element('h3', 'pending__name', suggestion.nombre),
      app.element('p', 'pending__text', [zone ? zone.nombre : 'Fuera de las zonas', suggestion.direccion, suggestion.instagram].filter(Boolean).join(' · ')),
      ...(suggestion.comentario ? [app.element('p', 'pending__text', `“${suggestion.comentario}”`)] : [])
    );
    const review = () => openForm(null, coords, {
      nombre: suggestion.nombre, direccion: suggestion.direccion || '', instagram: suggestion.instagram || '',
      zona: zone ? zone.id : '', estilos: '', verificado: false
    }, suggestion);

    // Sin zona falta la localidad, así que se completa en el formulario.
    addButton('Aprobar', 'primary', () => (zone ? act(async () => {
      const feature = suggestedFeature(suggestion, coords);
      Object.assign(feature.properties, {
        nombre: suggestion.nombre, direccion: suggestion.direccion, instagram: suggestion.instagram,
        zona: zone.id, localidad: zone.localidad
      });
      await servicio.guardarBares([feature]);
      await servicio.resolverSugerencia(suggestion.id, 'aprobada');
      app.setBars(combinar(app.state.bars, [{ id: feature.properties.id, feature }]));
    }, `${suggestion.nombre} ya está en el mapa.`) : review()));
    addButton('Rechazar', 'ghost', async () => {
      if (await confirmDialog(`¿Rechazar ${suggestion.nombre}?`, 'No va a aparecer en el mapa.', 'Rechazar', 'Cancelar')) {
        act(() => servicio.resolverSugerencia(suggestion.id, 'rechazada'), 'Sugerencia rechazada.');
      }
    });
    addButton('Ver en el mapa y completar', 'ghost button--wide', review);
    return card;
  }

  function createPendingCard(...content) {
    const card = app.element('article', 'pending');
    const actions = app.element('div', 'pending__actions');
    const error = app.element('p', 'form-error');
    error.hidden = true;
    card.append(...content, error, actions);

    const addButton = (label, kind, onClick) => {
      const button = app.element('button', `button button--${kind}`, label);
      button.type = 'button';
      button.addEventListener('click', onClick);
      actions.append(button);
    };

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

    return { card, act, addButton };
  }

  /* ---------- Ubicar el pin ---------- */

  function syncPin() {
    if (state.pin) state.pin.remove();
    state.pin = null;
    const placed = { form: state.editing, suggest: state.suggest }[state.view];
    if (!placed || !app.state.map) return;

    const element = app.element('div', 'pin');
    state.pin = new maplibregl.Marker({ element, draggable: true }).setLngLat(placed.coords).addTo(app.state.map);
    element.setAttribute('aria-label', 'Pin del bar. Arrastralo para moverlo.');
    state.pin.on('dragend', () => { placed.coords = roundCoords(state.pin.getLngLat()); });
    window.setTimeout(() => {
      if (state.view !== 'form' && state.view !== 'suggest') return;
      app.state.map.easeTo({
        center: placed.coords,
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
    if (state.suggest) {
      state.suggest.coords = coords;
      showView('suggest');
      return;
    }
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
    // Si dos zonas se superponen, gana la más chica.
    const size = ({ bbox: [west, south, east, north] }) => (east - west) * (north - south);
    return app.state.zones.filter(({ bbox }) => inside(bbox, [lon, lat])).sort((a, b) => size(a) - size(b))[0];
  }

  function inside([west, south, east, north], [lon, lat]) {
    return lon >= west && lon <= east && lat >= south && lat <= north;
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

  function newId(name, prefix = 'manual') {
    const slug = plain(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'nuevo';
    return `${prefix}-${slug}-${Date.now().toString(36)}`;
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
