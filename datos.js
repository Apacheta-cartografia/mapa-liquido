(() => {
  'use strict';

  // Capa de datos: los bares base salen del repo y los cambios de Flavia, de Supabase.
  // La URL y la clave "publishable" son públicas por diseño: los permisos los pone supabase/esquema.sql.
  // Nunca poner acá una clave "secret" ni "service_role".
  const SUPABASE_URL = 'https://bsjczztjdziohfmtkyda.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_OA131qThb76xKG-TN8XMnQ_0g5BGFvB';
  const EDITOR_EMAIL = 'flavia@mapaliquido.example'; // usuario interno; Flavia solo escribe su clave
  const SESSION_KEY = 'mapa-liquido-sesion';
  const TIMEOUT = 10000;

  class DatosError extends Error {
    constructor(message, status) {
      super(message);
      this.status = status;
    }
  }

  /* ---------- Supabase ---------- */

  function createSupabase() {
    let session = readJson(localStorage, SESSION_KEY);
    let refreshing = null;

    async function request(path, { method = 'GET', body, prefer, token } = {}) {
      let response;
      try {
        response = await fetch(`${SUPABASE_URL}${path}`, {
          method,
          cache: 'no-store',
          signal: AbortSignal.timeout(TIMEOUT),
          headers: {
            apikey: SUPABASE_KEY,
            ...(token && { Authorization: `Bearer ${token}` }),
            ...(body && { 'Content-Type': 'application/json' }),
            ...(prefer && { Prefer: prefer })
          },
          body: body && JSON.stringify(body)
        });
      } catch (error) {
        throw new DatosError('No hay conexión. Revisá internet y probá de nuevo.');
      }
      const text = await response.text();
      if (!response.ok) throw new DatosError(`No se pudo completar (error ${response.status}). Probá en un rato.`, response.status);
      return text ? JSON.parse(text) : null;
    }

    function setSession(data) {
      session = data && {
        access: data.access_token,
        refresh: data.refresh_token,
        expires: Date.now() + data.expires_in * 1000
      };
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    }

    async function refresh() {
      try {
        setSession(await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh } }));
      } catch (error) {
        if (error.status >= 400 && error.status < 500 && error.status !== 429) {
          setSession(null);
          throw new DatosError('Tu sesión venció. Entrá de nuevo con tu clave.', 401);
        }
        throw error;
      }
    }

    // Pedidos como editora: renueva la sesión si está por vencer.
    async function asEditor(path, options) {
      if (!session) throw new DatosError('Entrá con tu clave para editar.', 401);
      if (session.expires < Date.now() + 60000) {
        refreshing = refreshing || refresh().finally(() => { refreshing = null; });
        await refreshing;
      }
      return request(path, { ...options, token: session.access });
    }

    const upsert = (table, rows) => asEditor(`/rest/v1/${table}?on_conflict=id`, {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: rows.map((row) => ({ ...row, actualizado: new Date().toISOString() }))
    });

    return {
      cambios: () => request('/rest/v1/bares?select=id,feature,quitado'),
      guardarBares: (features) => upsert('bares', features.map((feature) => ({ id: feature.properties.id, feature, quitado: false }))),
      quitarBar: (feature) => upsert('bares', [{ id: feature.properties.id, feature, quitado: true }]),
      cambiosZonas: () => request('/rest/v1/zonas?select=id,zona,quitada&order=creada.asc'),
      guardarZona: (zona) => upsert('zonas', [{ id: zona.id, zona, quitada: false }]),
      quitarZona: (zona) => upsert('zonas', [{ id: zona.id, zona, quitada: true }]),
      resenasDe: (barId) => request(`/rest/v1/resenas?select=id,nombre,texto,creada&aprobada=is.true&bar_id=eq.${encodeURIComponent(barId)}&order=creada.desc&limit=50`),
      enviarResena: (resena) => request('/rest/v1/resenas', { method: 'POST', prefer: 'return=minimal', body: resena }),
      pendientes: () => asEditor('/rest/v1/resenas?select=id,bar_id,nombre,texto,creada&aprobada=is.false&order=creada.asc'),
      aprobarResena: (id) => asEditor(`/rest/v1/resenas?id=eq.${id}`, { method: 'PATCH', prefer: 'return=minimal', body: { aprobada: true } }),
      borrarResena: (id) => asEditor(`/rest/v1/resenas?id=eq.${id}`, { method: 'DELETE', prefer: 'return=minimal' }),
      async enviarSugerencia(sugerencia) {
        try {
          await request('/rest/v1/sugerencias', { method: 'POST', prefer: 'return=minimal', body: sugerencia });
        } catch (error) {
          if (error.status !== 409) throw error; // 409: ya había llegado en un intento anterior
        }
      },
      estadosSugerencias: (ids) => request('/rest/v1/rpc/estado_sugerencias', { method: 'POST', body: { ids } }),
      sugerencias: () => asEditor('/rest/v1/sugerencias?select=id,nombre,direccion,instagram,comentario,lon,lat,creada&estado=eq.pendiente&order=creada.asc'),
      resolverSugerencia: (id, estado) => asEditor(`/rest/v1/sugerencias?id=eq.${id}`, { method: 'PATCH', prefer: 'return=minimal', body: { estado } }),
      esEditora: () => Boolean(session),
      async entrar(clave) {
        try {
          setSession(await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: EDITOR_EMAIL, password: clave } }));
        } catch (error) {
          if (error.status === 429) throw new DatosError('Demasiados intentos. Esperá unos minutos y probá de nuevo.', 429);
          if (error.status === 400) throw new DatosError('Esa clave no es correcta.', 400);
          throw error;
        }
      },
      async activar(codigo, clave) {
        try {
          await request('/rest/v1/rpc/activar_editora', { method: 'POST', body: { codigo, clave } });
        } catch (error) {
          if (error.status === 400) throw new DatosError('Este enlace venció o ya se usó. Pedí uno nuevo.', 400);
          throw error;
        }
        await this.entrar(clave);
      },
      async salir() {
        const token = session && session.access;
        setSession(null);
        if (token) await request('/auth/v1/logout?scope=local', { method: 'POST', token }).catch(() => {});
      }
    };
  }

  /* ---------- Modo de prueba: todo queda en este navegador ---------- */

  function createDemo() {
    const KEY = 'mapa-liquido-prueba';
    const read = () => ({ cambios: [], zonas: [], resenas: [], sugerencias: [], editora: false, ...readJson(localStorage, KEY) });
    const write = (change) => {
      const db = read();
      change(db);
      localStorage.setItem(KEY, JSON.stringify(db));
    };
    const putBar = (feature, quitado) => write((db) => {
      const id = feature.properties.id;
      db.cambios = [...db.cambios.filter((row) => row.id !== id), { id, feature, quitado }];
    });
    const putZone = (zona, quitada) => write((db) => {
      const row = { id: zona.id, zona, quitada };
      const index = db.zonas.findIndex(({ id }) => id === zona.id);
      if (index < 0) db.zonas.push(row);
      else db.zonas[index] = row;
    });

    return {
      prueba: true,
      cambios: async () => read().cambios,
      guardarBares: async (features) => features.forEach((feature) => putBar(feature, false)),
      quitarBar: async (feature) => putBar(feature, true),
      cambiosZonas: async () => read().zonas,
      guardarZona: async (zona) => putZone(zona, false),
      quitarZona: async (zona) => putZone(zona, true),
      resenasDe: async (barId) => read().resenas.filter((item) => item.aprobada && item.bar_id === barId).reverse(),
      enviarResena: async (resena) => write((db) => {
        db.resenas.push({ ...resena, id: String(Date.now()), aprobada: false, creada: new Date().toISOString() });
      }),
      pendientes: async () => read().resenas.filter((item) => !item.aprobada),
      aprobarResena: async (id) => write((db) => { db.resenas.find((item) => item.id === id).aprobada = true; }),
      borrarResena: async (id) => write((db) => { db.resenas = db.resenas.filter((item) => item.id !== id); }),
      enviarSugerencia: async (sugerencia) => write((db) => {
        db.sugerencias.push({ ...sugerencia, estado: 'pendiente', creada: new Date().toISOString() });
      }),
      estadosSugerencias: async (ids) => read().sugerencias.filter((item) => ids.includes(item.id)),
      sugerencias: async () => read().sugerencias.filter((item) => item.estado === 'pendiente'),
      resolverSugerencia: async (id, estado) => write((db) => { db.sugerencias.find((item) => item.id === id).estado = estado; }),
      esEditora: () => read().editora,
      entrar: async () => write((db) => { db.editora = true; }),
      activar: async () => write((db) => { db.editora = true; }),
      salir: async () => write((db) => { db.editora = false; })
    };
  }

  function readJson(storage, key) {
    try {
      return JSON.parse(storage.getItem(key));
    } catch (error) {
      return null;
    }
  }

  // Los cambios de Flavia mandan sobre los datos del repo.
  function combinar(base, cambios) {
    const byId = new Map(base.map((feature) => [feature.properties.id, feature]));
    cambios.forEach(({ id, feature, quitado }) => {
      if (quitado) byId.delete(id);
      else byId.set(id, feature);
    });
    return [...byId.values()];
  }

  // Los bares de una zona quitada no se tocan: siguen en el mapa, sin zona.
  function combinarZonas(base, cambios) {
    const byId = new Map(base.map((zona) => [zona.id, zona]));
    cambios.forEach(({ id, zona, quitada }) => {
      if (quitada) byId.delete(id);
      else byId.set(id, zona);
    });
    return [...byId.values()];
  }

  const demo = new URLSearchParams(window.location.search).has('prueba');
  const servicio = demo ? createDemo() : (SUPABASE_URL && SUPABASE_KEY ? createSupabase() : null);

  window.MapaLiquidoDatos = { servicio, combinar, combinarZonas, DatosError };
})();
