(() => {
  'use strict';

  const CONFIG = {
    paths: {
      zones: 'data/zonas.json',
      bars: 'data/bares.geojson',
      style: 'map-style.json'
    },
    sourceId: 'bares',
    layers: {
      clusterHalo: 'bares-clusters-halo',
      clusters: 'bares-clusters',
      clusterCount: 'bares-cluster-count',
      barHalo: 'bares-halo',
      barMarker: 'bares-marker',
      barHit: 'bares-hit',
      barName: 'bares-nombre'
    },
    allZone: 'todos'
  };

  const COLLAPSED_HEIGHT = 118; // igual que .sheet.is-collapsed en styles.css

  const FALLBACK_TITLE = 'Mapa Líquido · Bares del Gran Mendoza';
  const PRICES = { 1: 'Económico', 2: 'Intermedio', 3: 'Alto' };
  const DAYS_ES = { Mo: 'Lun', Tu: 'Mar', We: 'Mié', Th: 'Jue', Fr: 'Vie', Sa: 'Sáb', Su: 'Dom' };

  const ICONS = {
    sparkle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8c.55 5.8 4.4 9.65 10.2 10.2-5.8.55-9.65 4.4-10.2 10.2C11.45 16.4 7.6 12.55 1.8 12 7.6 11.45 11.45 7.6 12 1.8Z" fill="currentColor"/></svg>',
    arrowRight: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    arrowLeft: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
    external: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>'
  };

  // Pantallas anchas o apaisadas: el panel va al costado. La misma consulta está en styles.css.
  const sideLayout = window.matchMedia('(min-width: 900px), (min-width: 640px) and (max-height: 520px)');

  const dom = {
    app: document.getElementById('app'),
    map: document.getElementById('map'),
    mapFallback: document.getElementById('mapFallback'),
    mapControls: document.getElementById('mapControls'),
    topbar: document.querySelector('.topbar'),
    zoneChips: document.getElementById('zoneChips'),
    sheet: document.getElementById('sheet'),
    sheetToggle: document.getElementById('sheetToggle'),
    sheetScroll: document.getElementById('sheetContent'),
    listView: document.getElementById('listView'),
    detailView: document.getElementById('detailView'),
    sheetHead: document.getElementById('sheetHead'),
    listTitle: document.getElementById('listTitle'),
    listIntro: document.getElementById('listIntro'),
    filters: document.getElementById('filters'),
    resultsMeta: document.getElementById('resultsMeta'),
    barList: document.getElementById('barList'),
    zoomIn: document.getElementById('zoomIn'),
    zoomOut: document.getElementById('zoomOut'),
    aboutButton: document.getElementById('aboutButton'),
    aboutModal: document.getElementById('aboutModal'),
    closeAbout: document.getElementById('closeAbout')
  };

  const state = {
    zones: [],
    zoneById: new Map(),
    bars: [],
    suggested: [], // bares que sugirió esta persona y siguen sin aprobar; nadie más los ve
    barById: new Map(),
    activeZone: CONFIG.allZone,
    styles: new Set(),
    prices: new Set(),
    selectedId: null,
    hoverId: null,
    listScrollTop: 0,
    map: null,
    mapReady: false,
    mapStyle: null,
    reduceMotion: window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false,
    lastFocusedElement: null
  };

  // Puntos de contacto para resenas.js y admin.js, que trabajan sobre este mismo mapa.
  const app = window.MapaLiquido = {
    state,
    dom,
    onDetail: [],     // ({ feature, top, end }) al dibujar una ficha
    onReady: [],      // () cuando los bares ya están cargados
    barFilter: null,  // filtro extra de la lista y el mapa
    editing: false,   // con el panel de edición abierto, el mapa no cambia de vista
    setBars,
    setZones,
    setSuggested,
    setActiveZone,
    refreshList,
    clearFilters,
    selectBar,
    showList,
    getMapPadding,
    setPanel,
    getSheetOffset,
    sideLayout,
    element,
    createReview,
    formatDate
  };

  function init() {
    bindUi();
    updateLayoutVars();

    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener) {
      window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => {
        state.reduceMotion = event.matches;
      });
    }

    window.addEventListener('resize', handleResize, { passive: true });
    sideLayout.addEventListener('change', () => {
      if (!app.editing && !state.selectedId) requestAnimationFrame(() => fitToActiveZone(0));
    });
    window.addEventListener('orientationchange', handleResize, { passive: true });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        updateLayoutVars();
      });
    }

    start();
  }

  async function start() {
    let zonesDoc;
    let barsDoc;

    try {
      [zonesDoc, barsDoc] = await Promise.all([
        fetchJson(CONFIG.paths.zones),
        fetchJson(CONFIG.paths.bars)
      ]);
    } catch (error) {
      console.error('No se pudieron cargar los datos de bares.', error);
      renderDataError();
      return;
    }

    if (!zonesDoc || !Array.isArray(zonesDoc.zonas) || !barsDoc || !Array.isArray(barsDoc.features)) {
      console.error('Los datos de bares no tienen el formato esperado.');
      renderDataError();
      return;
    }

    setZones(zonesDoc.zonas);
    const base = barsDoc.features.filter((feature) => (
      feature &&
      feature.geometry &&
      feature.geometry.type === 'Point' &&
      Array.isArray(feature.geometry.coordinates) &&
      feature.properties &&
      feature.properties.id
    ));
    setBars(base);
    loadChanges(base);

    try {
      state.mapStyle = await fetchJson(CONFIG.paths.style);
    } catch (error) {
      console.warn('No se pudo cargar el estilo del mapa.', error);
      state.mapStyle = null;
    }

    initMap();
  }

  // Los bares del repo se ven enseguida; los cambios de Flavia se suman al llegar.
  // Si la base de datos no responde, el mapa sigue con los datos del repo.
  async function loadChanges(base) {
    const { servicio, combinar, combinarZonas } = window.MapaLiquidoDatos;
    if (servicio) {
      try {
        const [changes, zoneChanges] = await Promise.all([servicio.cambios(), servicio.cambiosZonas()]);
        if (zoneChanges.length) setZones(combinarZonas(state.zones, zoneChanges));
        if (changes.length || zoneChanges.length) setBars(combinar(base, changes));
      } catch (error) {
        console.warn('No se pudieron leer los cambios de Flavia.', error);
      }
    }
    app.onReady.forEach((callback) => callback());
  }

  // Después de cambiar las zonas hay que llamar a setBars, que redibuja todo.
  function setZones(zones) {
    state.zones = zones;
    state.zoneById = new Map(zones.map((zone) => [zone.id, zone]));
    if (!state.zoneById.has(state.activeZone)) state.activeZone = CONFIG.allZone;
  }

  function setBars(features) {
    state.bars = features;
    state.barById = new Map([...features, ...state.suggested].map((feature) => [feature.properties.id, feature]));
    renderZoneChips();
    renderFilters();
    updateLayoutVars();
    refreshList();

    if (!state.selectedId) return;
    const selected = state.barById.get(state.selectedId);
    if (selected) renderDetail(selected);
    else closeDetail();
  }

  function setSuggested(features) {
    state.suggested = features;
    setBars(state.bars);
  }

  function refreshList() {
    updateList();
    updateMapData();
  }

  async function fetchJson(path) {
    const response = await fetch(path, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`Respuesta ${response.status} para ${path}`);
    }
    return response.json();
  }

  /* ---------- UI ---------- */

  function bindUi() {
    dom.zoneChips.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target.closest('.chip') : null;
      if (!target) return;
      setActiveZone(target.dataset.zone);
    });

    dom.barList.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target.closest('.bar-card') : null;
      if (!target) return;
      selectBar(target.dataset.barId);
    });

    dom.filters.addEventListener('click', (event) => {
      const chip = event.target instanceof Element ? event.target.closest('.filter') : null;
      if (chip) toggleFilter(chip);
    });

    dom.sheetToggle.addEventListener('click', toggleSheet);
    [dom.sheetToggle, dom.sheetHead].forEach((node) => node.addEventListener('pointerdown', startSheetDrag));
    sideLayout.addEventListener('change', () => setPanel('half'));

    // Pasar por un bar de la lista lo resalta en el mapa.
    dom.barList.addEventListener('pointerover', (event) => {
      const card = event.target instanceof Element ? event.target.closest('.bar-card') : null;
      highlightBar(event.pointerType === 'mouse' && card ? card.dataset.barId : null);
    });
    dom.barList.addEventListener('pointerleave', () => highlightBar(null));
    dom.aboutButton.addEventListener('click', openAbout);

    dom.aboutModal.querySelectorAll('[data-close-modal]').forEach((element) => {
      element.addEventListener('click', closeAbout);
    });

    dom.zoomIn.addEventListener('click', () => {
      if (!state.map) return;
      state.map.easeTo({ zoom: state.map.getZoom() + 1, duration: state.reduceMotion ? 0 : 240 });
    });

    dom.zoomOut.addEventListener('click', () => {
      if (!state.map) return;
      state.map.easeTo({ zoom: state.map.getZoom() - 1, duration: state.reduceMotion ? 0 : 240 });
    });

    document.addEventListener('keydown', handleGlobalKeydown);
  }

  function updateLayoutVars() {
    if (!dom.topbar) return;
    const height = Math.ceil(dom.topbar.getBoundingClientRect().height);
    document.documentElement.style.setProperty('--topbar-space', `${height}px`);
  }

  function handleResize() {
    requestAnimationFrame(() => {
      updateLayoutVars();
      if (state.map) {
        state.map.resize();
      }
    });
  }

  function handleGlobalKeydown(event) {
    if (!dom.aboutModal.hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeAbout();
        return;
      }

      if (event.key === 'Tab') {
        const focusables = Array.from(dom.aboutModal.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'))
          .filter((element) => element.offsetParent !== null);
        if (!focusables.length) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (event.shiftKey && (active === first || !dom.aboutModal.contains(active))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || !dom.aboutModal.contains(active))) {
          event.preventDefault();
          first.focus();
        }
      }
      return;
    }

    if (event.key === 'Escape' && state.selectedId && !app.editing) {
      closeDetail();
    }
  }

  /* ---------- Zone chips ---------- */

  function renderZoneChips() {
    const fragment = document.createDocumentFragment();
    const allChip = createChip(CONFIG.allZone, 'Todos', state.bars.length);
    fragment.append(allChip);

    for (const zone of state.zones) {
      const count = state.bars.filter((feature) => feature.properties.zona === zone.id).length;
      fragment.append(createChip(zone.id, zone.nombre, count));
    }

    dom.zoneChips.replaceChildren(fragment);
    syncChips();
  }

  function createChip(zoneId, label, count) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.dataset.zone = zoneId;
    chip.textContent = label;
    chip.setAttribute('aria-pressed', 'false');
    chip.title = `${count} ${count === 1 ? 'bar' : 'bares'}`;
    return chip;
  }

  function syncChips() {
    dom.zoneChips.querySelectorAll('.chip').forEach((chip) => {
      const active = chip.dataset.zone === state.activeZone;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
      if (active) revealChip(chip);
    });
  }

  // Mueve solo la fila: scrollIntoView también puede mover la página.
  function revealChip(chip) {
    const row = dom.zoneChips;
    row.scrollTo({
      left: chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2,
      behavior: state.reduceMotion ? 'auto' : 'smooth'
    });
  }

  function setActiveZone(zoneId) {
    if (zoneId !== CONFIG.allZone && !state.zoneById.has(zoneId)) return;

    const sheetClassesBefore = dom.sheet.className;

    state.activeZone = zoneId;
    clearSelectedBar();
    dom.detailView.hidden = true;
    dom.detailView.replaceChildren();
    dom.listView.hidden = false;
    dom.sheet.classList.remove('is-detail');
    if (panelMode() === 'expanded') setPanel('half');
    dom.sheetScroll.scrollTop = 0;

    syncChips();
    updateList();
    syncDocumentTitle();
    updateMapData();

    const fit = () => {
      if (state.activeZone !== zoneId || state.selectedId) return;
      fitToActiveZone(650);
    };

    if (sheetClassesBefore !== dom.sheet.className && !state.reduceMotion) {
      window.setTimeout(fit, 380);
    } else {
      fit();
    }
  }

  function getFilteredBars() {
    return [...state.suggested, ...state.bars].filter((feature) => (
      (state.activeZone === CONFIG.allZone || feature.properties.zona === state.activeZone) &&
      (!app.barFilter || app.barFilter(feature.properties)) &&
      (!state.styles.size || (feature.properties.estilos || []).some((style) => state.styles.has(style))) &&
      (!state.prices.size || state.prices.has(feature.properties.precio))
    ));
  }

  /* ---------- Filtros por estilo y precio ---------- */

  // Solo se ofrecen los estilos y precios que Flavia ya usó. Sin ninguno, no hay filtros.
  function renderFilters() {
    const props = state.bars.map((feature) => feature.properties);
    const styles = [...new Set(props.flatMap((bar) => bar.estilos || []))].sort((a, b) => a.localeCompare(b, 'es'));
    const prices = [1, 2, 3].filter((price) => props.some((bar) => bar.precio === price));

    keepOnly(state.styles, styles);
    keepOnly(state.prices, prices);

    dom.filters.replaceChildren(
      ...styles.map((style) => createFilter('style', style, style)),
      ...prices.map((price) => createFilter('price', price, `${'$'.repeat(price)} ${PRICES[price]}`))
    );
    dom.filters.hidden = !dom.filters.children.length;
    syncFilters();
  }

  function keepOnly(selected, available) {
    selected.forEach((value) => {
      if (!available.includes(value)) selected.delete(value);
    });
  }

  function createFilter(kind, value, label) {
    const chip = element('button', 'filter', label);
    chip.type = 'button';
    chip.dataset.kind = kind;
    chip.dataset.value = value;
    return chip;
  }

  function toggleFilter(chip) {
    const selected = chip.dataset.kind === 'price' ? state.prices : state.styles;
    const value = chip.dataset.kind === 'price' ? Number(chip.dataset.value) : chip.dataset.value;
    if (!selected.delete(value)) selected.add(value);
    syncFilters();
    refreshList();
  }

  function clearFilters() {
    state.styles.clear();
    state.prices.clear();
    syncFilters();
    refreshList();
  }

  function hasFilters() {
    return state.styles.size > 0 || state.prices.size > 0;
  }

  function syncFilters() {
    dom.filters.querySelectorAll('.filter').forEach((chip) => {
      const active = chip.dataset.kind === 'price'
        ? state.prices.has(Number(chip.dataset.value))
        : state.styles.has(chip.dataset.value);
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
  }

  /* ---------- List ---------- */

  function updateList() {
    const filtered = getFilteredBars();
    const zone = state.zoneById.get(state.activeZone);
    const total = filtered.length;

    if (state.activeZone === CONFIG.allZone) {
      dom.listTitle.textContent = 'Elegí tu próxima parada';
      const verified = state.bars.filter((feature) => feature.properties.estado === 'verificado').length;
      dom.listIntro.textContent = verified
        ? `Flavia ya verificó ${verified}`
        : 'Datos pendientes de verificación';
    } else if (zone) {
      dom.listTitle.textContent = zone.nombre;
      dom.listIntro.textContent = zone.detalle || zone.localidad || '';
    }

    const count = `${total} ${total === 1 ? 'bar' : 'bares'}`;
    // Con filtros se avisa cuántos quedan afuera por no estar clasificados todavía.
    const unsorted = hasFilters() ? state.bars.filter(({ properties }) => (
      (state.activeZone === CONFIG.allZone || properties.zona === state.activeZone) &&
      ((state.styles.size && !(properties.estilos || []).length) || (state.prices.size && !properties.precio))
    )).length : 0;
    dom.resultsMeta.textContent = count + (unsorted ? ` · ${unsorted} sin clasificar` : '');
    dom.sheet.classList.toggle('is-empty', total === 0 && state.activeZone !== CONFIG.allZone);

    const fragment = document.createDocumentFragment();

    if (total === 0) {
      const item = document.createElement('li');
      item.append(hasFilters() ? createNoMatches() : createEmptyState(zone));
      fragment.append(item);
    } else {
      for (const feature of filtered) {
        fragment.append(createBarListItem(feature));
      }
    }

    dom.barList.replaceChildren(fragment);
  }

  function createBarListItem(feature) {
    const props = feature.properties;
    const zone = state.zoneById.get(props.zona);
    const item = document.createElement('li');
    item.className = 'bar-list__item';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'bar-card';
    button.dataset.barId = props.id;

    const text = document.createElement('span');
    text.className = 'bar-card__text';

    const name = document.createElement('span');
    name.className = 'bar-card__name';
    name.textContent = props.nombre || 'Bar sin nombre';

    const meta = document.createElement('span');
    meta.className = 'bar-card__meta';
    meta.textContent = [
      props.estado === 'sugerido' && 'Sujeto a aprobación',
      state.activeZone === CONFIG.allZone && zone && zone.nombre,
      (props.estilos || []).join(', '),
      priceSign(props),
      props.direccion
    ].filter(Boolean).join(' · ');

    text.append(name, meta);

    const arrow = document.createElement('span');
    arrow.className = 'bar-card__arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.innerHTML = ICONS.arrowRight;

    button.append(text, arrow);
    item.append(button);
    return item;
  }

  function createNoMatches() {
    const wrapper = element('div', 'empty');
    const button = element('button', 'button button--ghost', 'Quitar filtros');
    button.type = 'button';
    button.addEventListener('click', clearFilters);
    wrapper.append(
      element('h3', '', 'Ningún bar coincide'),
      element('p', '', 'Todavía no hay bares clasificados así en esta zona.'),
      button
    );
    return wrapper;
  }

  function createEmptyState(zone) {
    const wrapper = document.createElement('div');
    wrapper.className = 'empty';

    const sparkle = document.createElement('span');
    sparkle.className = 'empty__sparkle';
    sparkle.innerHTML = ICONS.sparkle;

    const title = document.createElement('h3');
    title.textContent = zone ? `Todavía no hay bares en ${zone.nombre}` : 'Todavía no hay bares cargados';

    const text = document.createElement('p');
    text.textContent = zone
      ? 'Pronto vamos a sumar los primeros.'
      : 'Los datos de OpenStreetMap todavía no tienen bares cargados con los criterios de esta versión.';

    wrapper.append(sparkle, title, text);

    if (zone) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button button--ghost';
      button.textContent = 'Ver todos los bares';
      button.addEventListener('click', () => setActiveZone(CONFIG.allZone));
      wrapper.append(button);
    }

    return wrapper;
  }

  function renderDataError() {
    dom.listTitle.textContent = 'No se pudieron cargar los bares';
    dom.listIntro.textContent = 'Revisá tu conexión y volvé a intentar.';
    dom.resultsMeta.hidden = true;

    const wrapper = document.createElement('div');
    wrapper.className = 'empty';

    const sparkle = document.createElement('span');
    sparkle.className = 'empty__sparkle';
    sparkle.innerHTML = ICONS.sparkle;

    const text = document.createElement('p');
    text.textContent = 'El mapa y la lista necesitan cargar los datos desde el repositorio.';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button button--ghost';
    button.textContent = 'Reintentar';
    button.addEventListener('click', () => window.location.reload());

    wrapper.append(sparkle, text, button);
    const item = document.createElement('li');
    item.append(wrapper);
    dom.barList.replaceChildren(item);
  }

  /* ---------- Sheet ---------- */

  // El panel tiene tres tamaños: collapsed (solo el título), half y expanded.
  // Al costado, en pantallas anchas, usa solo collapsed y half.
  function panelMode() {
    if (dom.sheet.classList.contains('is-collapsed')) return 'collapsed';
    return dom.sheet.classList.contains('is-expanded') ? 'expanded' : 'half';
  }

  function setPanel(mode) {
    dom.sheet.classList.toggle('is-collapsed', mode === 'collapsed');
    dom.sheet.classList.toggle('is-expanded', mode === 'expanded');
    dom.sheetToggle.setAttribute('aria-expanded', String(mode !== 'collapsed'));
    if (mode === 'collapsed') dom.sheetScroll.scrollTop = 0;
  }

  function toggleSheet() {
    if (toggleSheet.dragged) return; // el arrastre ya eligió el tamaño
    const mode = panelMode();
    if (sideLayout.matches) setPanel(mode === 'collapsed' ? 'half' : 'collapsed');
    else setPanel(mode === 'half' ? 'expanded' : 'half');
  }

  // En el teléfono el panel se arrastra desde la manija o el título.
  function startSheetDrag(event) {
    toggleSheet.dragged = false;
    if (sideLayout.matches || event.button > 0) return;
    const startY = event.clientY;
    const startHeight = dom.sheet.getBoundingClientRect().height;
    let moved = 0;

    const onMove = ({ clientY }) => {
      moved = startY - clientY;
      if (!toggleSheet.dragged && Math.abs(moved) < 8) return;
      toggleSheet.dragged = true;
      dom.sheet.classList.add('is-dragging');
      dom.sheet.style.height = `${Math.max(COLLAPSED_HEIGHT, startHeight + moved)}px`;
    };
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (!toggleSheet.dragged) return;
      const height = dom.sheet.getBoundingClientRect().height;
      dom.sheet.classList.remove('is-dragging');
      dom.sheet.style.height = '';
      setPanel(nextPanel(height, moved));
      window.setTimeout(() => { toggleSheet.dragged = false; }, 0);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  }

  // Un tirón corto pasa al tamaño siguiente; uno largo, al más cercano.
  function nextPanel(height, moved) {
    const half = window.innerHeight * 0.5;
    if (moved > 0) return height > half * 1.35 || panelMode() === 'half' ? 'expanded' : 'half';
    return height < half * 0.75 || panelMode() === 'half' ? 'collapsed' : 'half';
  }

  function highlightBar(id) {
    if (!state.mapReady || state.hoverId === id) return;
    const source = CONFIG.sourceId;
    if (state.hoverId) state.map.setFeatureState({ source, id: state.hoverId }, { hover: false });
    if (id) state.map.setFeatureState({ source, id }, { hover: true });
    state.hoverId = id;
  }

  function showList() {
    closeDetail();
    dom.listView.hidden = false;
  }

  function closeDetail() {
    if (!state.selectedId && dom.detailView.hidden) return;

    const previousId = state.selectedId;
    clearSelectedBar();
    dom.listView.hidden = false;
    dom.detailView.hidden = true;
    dom.detailView.replaceChildren();
    dom.sheet.classList.remove('is-detail');
    if (panelMode() === 'expanded') setPanel('half');
    dom.sheetScroll.scrollTop = state.listScrollTop;
    syncDocumentTitle();

    const previousCard = previousId
      ? dom.barList.querySelector(`.bar-card[data-bar-id="${escapeSelector(previousId)}"]`)
      : null;
    if (previousCard) {
      previousCard.focus({ preventScroll: true });
    }
  }

  /* ---------- Detail ---------- */

  function selectBar(id) {
    if (app.editing) return;
    const feature = state.barById.get(id);
    if (!feature) return;
    if (!getFilteredBars().includes(feature)) return;

    const wasDetail = !dom.detailView.hidden;
    const wasHalf = panelMode() === 'half';

    if (!wasDetail) {
      state.listScrollTop = dom.sheetScroll.scrollTop;
    }

    if (state.mapReady) {
      if (state.selectedId && state.selectedId !== id) {
        state.map.setFeatureState({ source: CONFIG.sourceId, id: state.selectedId }, { selected: false });
      }
      state.map.setFeatureState({ source: CONFIG.sourceId, id }, { selected: true });
    }
    state.selectedId = id;

    renderDetail(feature);
    dom.listView.hidden = true;
    dom.detailView.hidden = false;
    dom.sheet.classList.remove('is-empty');
    dom.sheet.classList.add('is-detail');
    setPanel('half');
    dom.sheetScroll.scrollTop = 0;
    syncDocumentTitle();

    const backButton = dom.detailView.querySelector('.back-link');
    if (backButton) backButton.focus({ preventScroll: true });

    const focus = () => {
      if (state.selectedId === id) {
        focusBarOnMap(feature);
      }
    };

    if (state.mapReady) {
      if ((!wasDetail || !wasHalf) && !state.reduceMotion) {
        window.setTimeout(focus, 400);
      } else {
        requestAnimationFrame(focus);
      }
    }
  }

  function renderDetail(feature) {
    const props = feature.properties;
    const zone = state.zoneById.get(props.zona);
    const [lon, lat] = feature.geometry.coordinates;

    const fragment = document.createDocumentFragment();

    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'back-link';
    back.innerHTML = `${ICONS.arrowLeft}<span>Volver</span>`;
    back.addEventListener('click', closeDetail);
    fragment.append(back);

    const top = document.createElement('div');
    fragment.append(top);

    const eyebrow = document.createElement('p');
    eyebrow.className = 'detail__eyebrow';
    eyebrow.textContent = [zone && zone.nombre, props.localidad].filter(Boolean).join(' · ');
    fragment.append(eyebrow);

    const head = document.createElement('div');
    head.className = 'detail__head';

    const name = document.createElement('h2');
    name.className = 'detail__name';
    name.id = 'detailName';
    name.textContent = props.nombre || 'Bar sin nombre';

    const tags = element('div', 'tags');
    tags.append(...styleNames(props).map((style) => element('span', 'pill', style)));
    if (priceSign(props)) {
      const price = element('span', 'pill pill--price', `${priceSign(props)} ${PRICES[props.precio]}`);
      tags.append(price);
    }

    head.append(name, tags);
    fragment.append(head);

    const address = document.createElement('p');
    address.className = 'detail__address';
    if (!props.direccion) address.classList.add('is-missing');
    address.textContent = props.direccion || 'Dirección sin cargar';
    fragment.append(address);

    if (props.resena) fragment.append(createReview(props.resena, 'Flavia', props.resena_en));

    fragment.append(createVerificationStatus(props));

    const facts = document.createElement('dl');
    facts.className = 'detail__facts';

    if (props.horarios) {
      const value = document.createElement('span');
      value.textContent = formatHours(props.horarios);
      value.title = props.horarios;
      facts.append(createFact('Horario', value));
    }

    if (props.web) {
      const url = httpUrl(props.web);
      if (url) {
        const link = createExternalLink(url, '', hostLabel(url));
        facts.append(createFact('Web', link));
      }
    }

    if (props.instagram) {
      const url = normalizeInstagram(props.instagram);
      if (url) facts.append(createFact('Instagram', createExternalLink(url, '', 'Abrir Instagram')));
    }

    if (props.facebook) {
      const url = normalizeFacebook(props.facebook);
      if (url) facts.append(createFact('Facebook', createExternalLink(url, '', 'Abrir Facebook')));
    }

    if (props.telefono) {
      const tel = telHref(props.telefono);
      if (tel) {
        const link = document.createElement('a');
        link.href = tel;
        link.textContent = props.telefono;
        facts.append(createFact('Teléfono', link));
      }
    }

    if (props.descripcion) {
      const description = document.createElement('span');
      description.textContent = props.descripcion;
      facts.append(createFact('Sobre el lugar', description));
    }

    if (facts.children.length) {
      fragment.append(facts);
    }

    const actions = document.createElement('div');
    actions.className = 'detail__actions';

    const destination = `${lat},${lon}`;
    actions.append(createExternalLink(
      `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`,
      'button button--primary',
      'Cómo llegar'
    ));

    const osmUrl = httpUrl(props.osm_url) || (props.osm_tipo && props.osm_id
      ? `https://www.openstreetmap.org/${encodeURIComponent(props.osm_tipo)}/${encodeURIComponent(props.osm_id)}`
      : null);
    if (osmUrl) {
      actions.append(createExternalLink(osmUrl, 'button button--ghost', 'Ver en OSM'));
    }

    fragment.append(actions);

    const end = document.createElement('div');
    fragment.append(end);

    const source = document.createElement('p');
    source.className = 'detail__source';
    source.hidden = props.estado === 'sugerido';
    source.textContent = props.actualizado
      ? `Datos de ${sourceName(props)} · actualizado el ${formatDate(props.actualizado)}.`
      : `Datos de ${sourceName(props)}.`;
    fragment.append(source);

    dom.detailView.replaceChildren(fragment);
    app.onDetail.forEach((callback) => callback({ feature, top, end }));
  }

  // Los estilos los elige Flavia; hasta entonces se muestra la categoría de OpenStreetMap.
  function styleNames(props) {
    return props.estilos && props.estilos.length ? props.estilos : [props.categoria_label || props.categoria || 'Bar'];
  }

  function priceSign(props) {
    return PRICES[props.precio] ? '$'.repeat(props.precio) : '';
  }

  function sourceName(props) {
    return props.fuente || 'OpenStreetMap';
  }

  function createReview(text, author, date) {
    const review = element('figure', 'review');
    review.append(
      element('blockquote', 'review__text', text),
      element('figcaption', 'review__by', date ? `${author} · ${formatDate(date)}` : author)
    );
    return review;
  }

  function createVerificationStatus(props) {
    const verified = props.estado === 'verificado';
    const suggested = props.estado === 'sugerido';
    const wrapper = document.createElement('div');
    wrapper.className = `status${verified ? ' status--verified' : ''}`;

    const dot = document.createElement('span');
    dot.className = 'status__dot';
    dot.setAttribute('aria-hidden', 'true');

    const body = document.createElement('div');

    const title = document.createElement('p');
    title.className = 'status__title';
    title.textContent = suggested ? 'Sujeto a aprobación' : (verified ? 'Verificado' : 'Pendiente de verificación');

    const text = document.createElement('p');
    text.className = 'status__text';
    if (suggested) {
      text.textContent = 'Por ahora lo ves solo vos, en este dispositivo. Cuando Flavia lo apruebe, lo ve todo el mundo.';
    } else if (verified) {
      const verifier = props.verificado_por || 'Flavia';
      const when = props.verificado_en ? ` el ${formatDate(props.verificado_en)}` : '';
      text.textContent = `Revisado por ${verifier}${when}.`;
    } else {
      text.textContent = `Datos de ${sourceName(props)}. Falta la verificación.`;
    }

    body.append(title, text);
    wrapper.append(dot, body);
    return wrapper;
  }

  function createFact(label, value) {
    const row = document.createElement('div');
    row.className = 'fact';
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    if (value instanceof Node) {
      detail.append(value);
    } else {
      detail.textContent = value;
    }
    row.append(term, detail);
    return row;
  }

  function createExternalLink(href, className, text) {
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    if (className) anchor.className = className;
    anchor.textContent = text;
    return anchor;
  }

  /* ---------- Map ---------- */

  function initMap() {
    if (!window.maplibregl) {
      showMapFallback();
      return;
    }
    if (!state.mapStyle) {
      showMapFallback();
      return;
    }

    try {
      state.map = new maplibregl.Map({
        container: 'map',
        style: state.mapStyle,
        center: [-68.86, -32.91],
        zoom: 11,
        minZoom: 9,
        maxZoom: 18,
        maxBounds: [[-69.35, -33.4], [-68.35, -32.5]],
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        renderWorldCopies: false
      });
    } catch (error) {
      console.error('No se pudo inicializar el mapa.', error);
      state.map = null;
      showMapFallback();
      return;
    }

    state.map.on('load', handleMapLoad);
    state.map.on('zoom', syncZoomButtons);
  }

  function handleMapLoad() {
    if (!state.map) return;

    state.map.addSource(CONFIG.sourceId, {
      type: 'geojson',
      data: featureCollection(getFilteredBars()),
      cluster: true,
      ...clusterOptions(),
      promoteId: 'id'
    });

    addBareLayers();
    addMapInteractions();

    state.mapReady = true;
    dom.mapControls.hidden = false;
    syncZoomButtons();

    if (state.selectedId) {
      const selected = state.barById.get(state.selectedId);
      if (selected) {
        state.map.setFeatureState({ source: CONFIG.sourceId, id: state.selectedId }, { selected: true });
        focusBarOnMap(selected, 0);
      }
    } else {
      fitToActiveZone(0);
    }
  }

  function addBareLayers() {
    const map = state.map;
    const source = CONFIG.sourceId;
    const clusterFilter = ['has', 'point_count'];
    const pointFilter = ['!', ['has', 'point_count']];
    const suggested = ['==', ['get', 'estado'], 'sugerido'];
    const selected = ['any', ['boolean', ['feature-state', 'selected'], false], ['boolean', ['feature-state', 'hover'], false]];

    map.addLayer({
      id: CONFIG.layers.clusterHalo,
      type: 'circle',
      source,
      filter: clusterFilter,
      paint: {
        'circle-color': '#f5ebfc',
        'circle-opacity': 0.12,
        'circle-radius': ['step', ['get', 'point_count'], 24, 2, 30, 5, 36],
        'circle-blur': 0.28
      }
    });

    map.addLayer({
      id: CONFIG.layers.clusters,
      type: 'circle',
      source,
      filter: clusterFilter,
      paint: {
        'circle-color': '#d8c3f0',
        'circle-radius': ['step', ['get', 'point_count'], 17, 2, 20, 5, 24],
        'circle-stroke-color': '#c94586',
        'circle-stroke-opacity': 0.9,
        'circle-stroke-width': 1.5
      }
    });

    map.addLayer({
      id: CONFIG.layers.clusterCount,
      type: 'symbol',
      source,
      filter: clusterFilter,
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 12
      },
      paint: {
        'text-color': '#251132'
      }
    });

    map.addLayer({
      id: CONFIG.layers.barHalo,
      type: 'circle',
      source,
      filter: pointFilter,
      paint: {
        'circle-color': '#c94586',
        'circle-opacity': ['case', selected, 0.28, 0.15],
        'circle-radius': ['case', selected, 18, 13],
        'circle-blur': 0.38
      }
    });

    map.addLayer({
      id: CONFIG.layers.barMarker,
      type: 'circle',
      source,
      filter: pointFilter,
      paint: {
        'circle-color': ['case', selected, '#f7ecf4', suggested, '#1d0e2a', '#c94586'],
        'circle-radius': ['case', selected, 9, 7],
        'circle-stroke-color': ['case', selected, '#c94586', suggested, '#e7a6c8', '#f7ecf4'],
        'circle-stroke-opacity': 1,
        'circle-stroke-width': 2
      }
    });

    map.addLayer({
      id: CONFIG.layers.barHit,
      type: 'circle',
      source,
      filter: pointFilter,
      paint: {
        'circle-color': '#000000',
        'circle-opacity': 0.005,
        'circle-radius': 19
      }
    });

    // Los nombres que no entran se ocultan solos y aparecen al acercar.
    map.addLayer({
      id: CONFIG.layers.barName,
      type: 'symbol',
      source,
      filter: pointFilter,
      layout: {
        'text-field': ['case', suggested, ['concat', ['get', 'nombre'], '\n(sujeto a aprobación)'], ['get', 'nombre']],
        'text-font': ['Noto Sans Regular'],
        'text-size': 12,
        'text-max-width': 9,
        'text-padding': 4,
        'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
        'text-radial-offset': 1,
        'text-justify': 'auto'
      },
      paint: {
        'text-color': ['case', selected, '#ffffff', '#ecdff8'],
        'text-halo-color': '#12071c',
        'text-halo-width': 1.6
      }
    });
  }

  function addMapInteractions() {
    const map = state.map;

    map.on('click', CONFIG.layers.clusters, (event) => {
      if (app.editing) return;
      const feature = event.features && event.features[0];
      if (!feature || !feature.properties) return;
      const source = map.getSource(CONFIG.sourceId);
      const clusterId = feature.properties.cluster_id;
      if (!source || clusterId == null) return;

      Promise.resolve(source.getClusterExpansionZoom(clusterId))
        .then((zoom) => {
          map.easeTo({
            center: feature.geometry.coordinates,
            zoom,
            duration: state.reduceMotion ? 0 : 500
          });
        })
        .catch(() => {});
    });

    map.on('click', CONFIG.layers.barHit, (event) => {
      const feature = event.features && event.features[0];
      if (!feature || !feature.properties) return;
      selectBar(feature.properties.id);
    });

    [CONFIG.layers.clusters, CONFIG.layers.barHit].forEach((layer) => {
      map.on('mouseenter', layer, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', layer, () => {
        map.getCanvas().style.cursor = '';
      });
    });
  }

  function updateMapData() {
    if (!state.mapReady || !state.map) return;
    const source = state.map.getSource(CONFIG.sourceId);
    if (!source) return;
    source.setClusterOptions({ cluster: true, ...clusterOptions() });
    source.setData(featureCollection(getFilteredBars()));
  }

  // Dentro de una zona se agrupan solo los pins que quedarían encimados.
  function clusterOptions() {
    return { clusterRadius: state.activeZone === CONFIG.allZone ? 42 : 13, clusterMaxZoom: 14 };
  }

  function featureCollection(features) {
    return { type: 'FeatureCollection', features };
  }

  function fitToActiveZone(duration) {
    if (!state.mapReady || !state.map) return;

    let bounds;
    let drawn = false;
    if (state.activeZone === CONFIG.allZone) {
      bounds = getBarsBounds(state.bars);
    } else {
      // Encuadra los bares, no toda la zona: así se ven los pins separados y no un solo globo.
      // Si Flavia marcó el área a mano, manda esa área.
      const zoneBars = state.bars.filter((feature) => feature.properties.zona === state.activeZone);
      drawn = Boolean(state.zoneById.get(state.activeZone).area_manual);
      bounds = zoneBars.length && !drawn ? getBarsBounds(zoneBars) : getZoneBounds(state.activeZone);
    }
    if (!bounds) return;

    state.map.fitBounds(bounds, {
      padding: getMapPadding(),
      maxZoom: state.activeZone === CONFIG.allZone ? 12 : (drawn ? 17 : 16.5),
      duration: state.reduceMotion ? 0 : duration,
      essential: true
    });
  }

  function focusBarOnMap(feature, duration = 650) {
    if (!state.mapReady || !state.map) return;
    const [lon, lat] = feature.geometry.coordinates;
    const zoom = Math.min(Math.max(state.map.getZoom(), 15.3), 17);
    state.map.easeTo({
      center: [lon, lat],
      zoom,
      offset: getSheetOffset(),
      duration: state.reduceMotion ? 0 : duration,
      essential: true
    });
  }

  function getMapPadding() {
    const height = dom.map.clientHeight || window.innerHeight;
    if (sideLayout.matches) {
      const header = Math.ceil(dom.topbar.getBoundingClientRect().height);
      return { top: Math.max(84, header + 20), bottom: 30, left: Math.ceil(dom.sheet.getBoundingClientRect().right) + 30, right: 76 };
    }
    const top = Math.min(Math.ceil(dom.topbar.getBoundingClientRect().height) + 18, Math.round(height * 0.3));
    const bottom = Math.min(Math.ceil(dom.sheet.getBoundingClientRect().height) + 26, Math.round(height * 0.64));
    const side = Math.min(26, Math.round((dom.map.clientWidth || window.innerWidth) * 0.07));
    return { top, bottom, left: side, right: side };
  }

  // Corre el centro a la parte visible del mapa. Se usa offset porque el padding de
  // easeTo queda guardado en el mapa y después impide encuadrar todas las zonas.
  function getSheetOffset() {
    const { top, bottom, left, right } = getMapPadding();
    return [(left - right) / 2, (top - bottom) / 2];
  }

  function getBarsBounds(features) {
    if (!features.length) return null;
    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;

    for (const feature of features) {
      const [lon, lat] = feature.geometry.coordinates;
      minLon = Math.min(minLon, lon);
      minLat = Math.min(minLat, lat);
      maxLon = Math.max(maxLon, lon);
      maxLat = Math.max(maxLat, lat);
    }

    return [[minLon, minLat], [maxLon, maxLat]];
  }

  function getZoneBounds(zoneId) {
    const zone = state.zoneById.get(zoneId);
    if (zone && Array.isArray(zone.bbox) && zone.bbox.length === 4) {
      const [west, south, east, north] = zone.bbox;
      return [[west, south], [east, north]];
    }
    return getBarsBounds(state.bars.filter((feature) => feature.properties.zona === zoneId));
  }

  function syncZoomButtons() {
    if (!state.map) return;
    dom.zoomIn.disabled = state.map.getZoom() >= state.map.getMaxZoom() - 0.01;
    dom.zoomOut.disabled = state.map.getZoom() <= state.map.getMinZoom() + 0.01;
  }

  function showMapFallback() {
    dom.mapFallback.hidden = false;
    dom.mapControls.hidden = true;
  }

  /* ---------- About modal ---------- */

  function openAbout() {
    state.lastFocusedElement = document.activeElement;
    dom.aboutModal.hidden = false;
    if ('inert' in HTMLElement.prototype) {
      dom.app.inert = true;
    }
    requestAnimationFrame(() => {
      if (dom.closeAbout) dom.closeAbout.focus();
    });
  }

  function closeAbout() {
    if (dom.aboutModal.hidden) return;
    dom.aboutModal.hidden = true;
    if ('inert' in HTMLElement.prototype) {
      dom.app.inert = false;
    }
    const previous = state.lastFocusedElement;
    if (previous && document.contains(previous) && typeof previous.focus === 'function') {
      previous.focus();
    }
  }

  /* ---------- Small helpers ---------- */

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function clearSelectedBar() {
    if (state.selectedId && state.mapReady && state.map) {
      state.map.setFeatureState({ source: CONFIG.sourceId, id: state.selectedId }, { selected: false });
    }
    state.selectedId = null;
  }

  function syncDocumentTitle() {
    if (state.selectedId) {
      const selected = state.barById.get(state.selectedId);
      document.title = selected ? `${selected.properties.nombre || 'Bar'} · Mapa Líquido` : FALLBACK_TITLE;
      return;
    }

    if (state.activeZone !== CONFIG.allZone) {
      const zone = state.zoneById.get(state.activeZone);
      document.title = zone ? `${zone.nombre} · Mapa Líquido` : FALLBACK_TITLE;
      return;
    }

    document.title = FALLBACK_TITLE;
  }

  function formatHours(raw) {
    return String(raw)
      .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, (day) => DAYS_ES[day] || day)
      .replace(/;\s*/g, ' · ');
  }

  function formatDate(value) {
    if (!value) return '';
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
    if (!match) return String(value);
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
  }

  function hostLabel(value) {
    try {
      return new URL(value).hostname.replace(/^www\./, '');
    } catch (error) {
      return 'Abrir sitio';
    }
  }

  function httpUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(String(value), window.location.href);
      if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
    } catch (error) {
      return null;
    }
    return null;
  }

  function normalizeInstagram(value) {
    const raw = String(value).trim();
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw)) return httpUrl(raw);
    if (/^(www\.|instagram\.com\/)/i.test(raw)) return httpUrl(`https://${raw}`);
    const handle = raw.replace(/^@/, '');
    return handle ? `https://www.instagram.com/${encodeURIComponent(handle)}` : null;
  }

  function normalizeFacebook(value) {
    const raw = String(value).trim();
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw)) return httpUrl(raw);
    if (/^(www\.|facebook\.com\/)/i.test(raw)) return httpUrl(`https://${raw}`);
    const handle = raw.replace(/^@/, '');
    return handle ? `https://www.facebook.com/${encodeURIComponent(handle)}` : null;
  }

  function telHref(value) {
    const cleaned = String(value).replace(/[^\d+]/g, '');
    return cleaned ? `tel:${cleaned}` : null;
  }

  function escapeSelector(value) {
    if (window.CSS && typeof window.CSS.escape === 'function') {
      return window.CSS.escape(String(value));
    }
    return String(value).replace(/["\\]/g, '\\$&');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
