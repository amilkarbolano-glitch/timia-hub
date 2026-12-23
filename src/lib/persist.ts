// ─── persist — capa de persistencia del front ────────────────────────────────
// localStorage sigue siendo la caché de lectura síncrona (todo el app lee de ahí).
// Si hay API (FastAPI + Mongo), al arrancar se carga TODO el estado desde
// GET /api/state y cada escritura se replica con PUT /api/state/{key}.
// Si no hay API (GitHub Pages, sin red), se usa public/db.json como hasta ahora.
//
// Base de la API:
//   · VITE_API_URL en build (ej. https://api.midominio.com). Vacío/undefined ⇒ mismo
//     origen ("/api"), que es lo que usa el contenedor web (nginx hace proxy).
//   · window.TIMIA_API_URL inyectado en runtime (public/config.js) tiene prioridad.
//   · 'none' desactiva la API explícitamente.

import { conservarEstructurasLocales, esEstructuraLocal, esObjeto, leerConfiguraciones,
  PLAN_CONFIGS_KEY } from './planStructure';

export type PersistMode = 'api' | 'local';

// Las estructuras T&M también viajan. Mientras se quedaron en el navegador, el
// frente no era compartido: lo que montaba una persona no existía para nadie
// más, y el tablero del resto fallaba con "no tienen su estructura local".
function valorRemoto(key: string, value: unknown): unknown {
  return value;
}

function cacheRemota(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(key === PLAN_CONFIGS_KEY ? conservarEstructurasLocales(value) : value));
}

declare global { interface Window { TIMIA_API_URL?: string; TIMIA_API_KEY?: string } }

function resolveBase(): string | null {
  const runtime = typeof window !== 'undefined' ? window.TIMIA_API_URL : undefined;
  const env = (import.meta as any).env?.VITE_API_URL as string | undefined;
  const raw = runtime ?? env ?? '';
  if (raw === 'none') return null;
  return raw.replace(/\/+$/, '');
}

const state = {
  mode: 'local' as PersistMode,
  base: resolveBase(),
  apiKey: (typeof window !== 'undefined' ? window.TIMIA_API_KEY : undefined) ?? ((import.meta as any).env?.VITE_API_KEY as string | undefined) ?? '',
  pending: new Map<string, ReturnType<typeof setTimeout>>(),
  queue: new Map<string, unknown>(),
  failures: 0,
  listeners: new Set<() => void>(),
  //  Canal aparte para los cambios que vienen del servidor. Las pantallas
  //  grandes se suscriben aquí y no a `listeners`: ese se dispara también en
  //  cada escritura propia, así que repintarían entero el plan en cada tecla.
  oyentesRemotos: new Set<() => void>(),
  authConfig: null as ApiAuthConfig | null,
  probeFallido: false,
  //  Último `updatedAt` conocido de cada colección. Es lo que permite al
  //  sondeo traerse solo lo que cambió, y no volver a traerse lo que uno
  //  mismo acaba de escribir.
  vistos: new Map<string, string>(),
  sessionLost: false,
  lastError: null as { key: string; detail: string; at: number } | null,
};

export const persist = {
  get mode(): PersistMode { return state.mode; },
  get apiBase(): string | null { return state.base; },
  get pendingWrites(): number { return state.queue.size; },
  get failures(): number { return state.failures; },
  get sessionLost(): boolean { return state.sessionLost; },
  /** Hay una API declarada (config.js o VITE_API_URL distinto de 'none'). */
  get apiConfigurada(): boolean { return state.base !== null; },
  /** La API estaba declarada pero no contestó al arrancar. */
  get probeFallido(): boolean { return state.probeFallido; },
  get lastError() { return state.lastError; },
  clearError() { state.lastError = null; state.failures = 0; notify(); },
  resetSession() { state.sessionLost = false; state.vistos.clear(); notify(); },
  /** Cuántos segundos hay entre pasadas del sondeo. Para el badge y las pruebas. */
  get msSondeo(): number { return MS_SONDEO; },
  onChange(fn: () => void) { state.listeners.add(fn); return () => { state.listeners.delete(fn); }; },
  /** Avisa solo cuando el cambio lo trajo el sondeo desde el servidor.
   *  Es a lo que se suscribe una pantalla que quiere enterarse de lo que
   *  editó otra persona, sin repintarse por lo que escribe uno mismo. */
  onRemoteChange(fn: () => void) { state.oyentesRemotos.add(fn); return () => { state.oyentesRemotos.delete(fn); }; },
};
function notify() { state.listeners.forEach(fn => { try { fn(); } catch {} }); }
function notifyRemoto() {
  state.oyentesRemotos.forEach(fn => { try { fn(); } catch {} });
  notify();                                        // el badge y demás también se enteran
}

/** La base de la API ('' si comparte dominio, null si no hay API configurada).
 *  La necesitan las subidas que no pasan por el almacén de estado. */
export function apiBase(): string | null { return state.base; }

function headers(): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (state.apiKey) h['X-API-Key'] = state.apiKey;
  return h;
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { credentials: 'include', ...init, signal: ctl.signal }); }
  finally { clearTimeout(t); }
}

// ─── Autenticación contra la API ─────────────────────────────────────────────
export interface ApiAuthConfig { otp?: boolean; firebase?: { apiKey: string; authDomain: string; projectId: string; appId?: string } | null; google: boolean; googleClientId: string | null; demo: boolean; allowedDomains: string[] }
export interface ApiUser { id: string; name: string; email: string; role: string; projectIds: string[]; initials: string; avatarColor: string; areaLabel?: string }

/** Pide un código de acceso al correo. Lanza con el motivo si el servidor lo niega. */
export async function apiOtpPedir(email: string): Promise<{ expiresInMinutes: number }> {
  const res = await fetchWithTimeout(`${state.base}/api/auth/otp/request`,
    { method: 'POST', headers: headers(), body: JSON.stringify({ email }) }, 20000);
  if (!res.ok) throw new Error(await mensajeDeError(res));
  return await res.json();
}

/** Canjea el código por una sesión. El servidor devuelve el usuario, como el resto de logins. */
export async function apiOtpVerificar(email: string, code: string): Promise<ApiUser | null> {
  const res = await fetchWithTimeout(`${state.base}/api/auth/otp/verify`,
    { method: 'POST', headers: headers(), body: JSON.stringify({ email, code }) }, 20000);
  if (!res.ok) throw new Error(await mensajeDeError(res));
  const data = await res.json();
  return (data?.user ?? null) as ApiUser | null;
}

/** El `detail` que manda la API, que es el que hay que enseñar. */
async function mensajeDeError(res: Response): Promise<string> {
  try { return detailMessage((await res.json())?.detail) || `Error ${res.status}`; }
  catch { return `Error ${res.status}`; }
}

/** Detecta la API (público). Si responde, entra en modo API aunque no haya sesión todavía. */
export async function probeApi(): Promise<ApiAuthConfig | null> {
  if (state.base === null) return null;
  // Dos intentos y 12 s de tope por intento. Con 5 s y un solo intento, una
  // tarea ECS fría o un CloudFront lento bastaban para que el arranque se
  // rindiera y la app se quedara en modo local — el modo sin servidor, con su
  // selector de cuentas de ejemplo. Un arranque lento no es "no hay API".
  for (let intento = 0; intento < 2; intento++) {
    try {
      const res = await fetchWithTimeout(`${state.base}/api/auth/config`, { cache: 'no-store' }, 12000);
      if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) continue;
      const cfg = await res.json() as ApiAuthConfig;
      if (typeof cfg?.demo !== 'boolean') continue;
      state.mode = 'api'; state.authConfig = cfg; state.probeFallido = false; notify();
      return cfg;
    } catch { /* se reintenta una vez */ }
  }
  state.probeFallido = true; notify();
  return null;
}
export function apiAuthConfig(): ApiAuthConfig | null { return state.authConfig; }

function detailMessage(d: any): string {
  if (!d) return '';
  if (typeof d === 'string') return d;
  if (typeof d === 'object' && d.message) return d.message;
  return JSON.stringify(d);
}
async function authCall(path: string, body?: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetchWithTimeout(`${state.base}${path}`, body === undefined ? { method: 'POST', headers: headers() } : { method: 'POST', headers: headers(), body: JSON.stringify(body) }, 10000);
  let data: any = null; try { data = await res.json(); } catch {}
  return { ok: res.ok, status: res.status, data };
}
export async function apiMe(): Promise<ApiUser | null> {
  if (state.mode !== 'api') return null;
  try { const res = await fetchWithTimeout(`${state.base}/api/auth/me`, { headers: headers(), cache: 'no-store' }, 6000); if (!res.ok) return null; return (await res.json()).user ?? null; }
  catch { return null; }
}
export async function apiLoginGoogle(credential: string): Promise<{ user?: ApiUser; error?: string }> {
  const r = await authCall('/api/auth/google', { credential });
  return r.ok ? { user: r.data.user } : { error: detailMessage(r.data?.detail) || `Error ${r.status}` };
}
export async function apiLoginFirebase(idToken: string): Promise<{ user?: ApiUser; error?: string; pending?: boolean }> {
  const r = await authCall('/api/auth/firebase', { idToken });
  if (r.ok) return { user: r.data.user };
  return { error: detailMessage(r.data?.detail) || `Error ${r.status}`, pending: r.data?.detail?.code === 'pending_approval' };
}
export async function apiLoginDemo(userId: string): Promise<{ user?: ApiUser; error?: string }> {
  const r = await authCall('/api/auth/demo', { userId });
  return r.ok ? { user: r.data.user } : { error: detailMessage(r.data?.detail) || `Error ${r.status}` };
}
export async function apiDemoAccounts(): Promise<ApiUser[]> {
  try { const res = await fetchWithTimeout(`${state.base}/api/auth/demo-accounts`, { cache: 'no-store' }, 6000); return res.ok ? await res.json() : []; }
  catch { return []; }
}
export async function apiLogout(): Promise<void> { try { await authCall('/api/auth/logout'); } catch {} }

/** Keys de sesión/navegación que nunca se sobrescriben desde la API */
export const SEED_SKIP_KEYS = new Set(['timia_hub_user', 'timia_current_view']);

/** Preferencias del navegador que sobreviven al cierre de sesión. */
const CLAVES_PREFERENCIA = new Set(['timia_densidad']);

/**
 * Borra del navegador la caché de lectura del estado compartido.
 *
 * `loadStateFromApi()` deja todas las claves `timia_` en localStorage para que
 * el app pueda leer de forma síncrona. Al cerrar sesión eso se quedaba escrito
 * en el disco: quien abriera después ese navegador seguía teniendo encima la
 * base completa, sin sesión y sin que el servidor tuviera nada que decir.
 * Se limpia al salir y solo se conservan las preferencias de interfaz.
 */
export function limpiarCacheLocal(): void {
  try {
    const claves: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('timia_') && !CLAVES_PREFERENCIA.has(k)) claves.push(k);
    }
    claves.forEach(k => { try { localStorage.removeItem(k); } catch {} });
  } catch { /* navegador sin localStorage disponible */ }
}

/** Vuelca el estado de la API a localStorage (tras iniciar sesión). Devuelve true si cargó. */
export async function loadStateFromApi(): Promise<boolean> {
  const fromApi = await loadFromApi();
  if (!fromApi) return false;
  Object.entries(fromApi).forEach(([key, val]) => {
    if (SEED_SKIP_KEYS.has(key) || !key.startsWith('timia_')) return;
    try { cacheRemota(key, val); }
    catch (error) { console.error(`No se pudo actualizar la caché de ${key}.`, error); }
  });
  subirEstructurasPendientes(fromApi[PLAN_CONFIGS_KEY]);
  // Se anota el estado de partida —qué sello tenía cada colección al cargar—
  // para que la primera pasada del sondeo no se traiga la base entera otra vez,
  // y después se enciende. Si falla, se queda sin reactividad pero con todo lo
  // demás: no es motivo para dejar al usuario sin entrar.
  try { await sembrarSellos(); } catch { /* el sondeo lo reintenta solo */ }
  iniciarSondeo();
  return true;
}

/** Deja anotado el sello actual de cada colección, sin traerse ningún valor. */
async function sembrarSellos(): Promise<void> {
  if (state.mode !== 'api' || state.base === null) return;
  const res = await fetchWithTimeout(`${state.base}/api/keys`, { headers: headers(), cache: 'no-store' }, 10000);
  if (!res.ok) return;
  const meta = await res.json() as { _id: string; updatedAt?: string }[];
  meta.forEach(m => { if (m?._id && m.updatedAt) state.vistos.set(String(m._id), String(m.updatedAt)); });
}

/**
 * Sube de una vez las estructuras T&M que todavía solo existen aquí.
 *
 * Durante un tiempo las estructuras T&M no viajaban al servidor: el frente que
 * montaba una persona no existía para el resto de su equipo. Ya viajan, pero lo
 * creado antes seguiría encerrado en el navegador donde nació hasta que alguien
 * volviese a tocarlo. Esto lo empuja al conectar, sin esperar a nadie.
 *
 * Solo sube cuando hay algo que el servidor no tiene: si no, no escribe nada.
 */
function subirEstructurasPendientes(remoto: unknown): void {
  try {
    const enServidor = esObjeto(remoto) ? remoto : {};
    const local = leerConfiguraciones();            // ya mezclado con lo remoto
    const pendientes = Object.keys(local)
      .filter(id => esEstructuraLocal(local[id]) && !(id in enServidor));
    if (pendientes.length) persistSet(PLAN_CONFIGS_KEY, local);
  } catch (error) {
    console.error('No se pudieron subir las estructuras T&M pendientes.', error);
  }
}

/** Carga todo el estado desde la API (requiere sesión). Devuelve null si no hay API o no hay sesión. */
export async function loadFromApi(): Promise<Record<string, unknown> | null> {
  if (state.base === null) return null;
  try {
    const res = await fetchWithTimeout(`${state.base}/api/state`, { headers: headers(), cache: 'no-store' }, 8000);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) return null;   // p.ej. GitHub Pages devolviendo index.html
    const data = await res.json();
    if (!data || typeof data !== 'object') return null;
    state.mode = 'api';
    notify();
    return data as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function flush(key: string, reintento = 0) {
  const value = valorRemoto(key, state.queue.get(key));
  state.queue.delete(key);
  state.pending.delete(key);
  if (state.mode !== 'api' || state.base === null) return;
  try {
    const res = await fetchWithTimeout(`${state.base}/api/state/${encodeURIComponent(key)}`, { method: 'PUT', headers: headers(), body: JSON.stringify({ value }) }, 10000);
    if (res.status === 401) {
      // Un 401 en una escritura no siempre es la sesión caducada: el servidor
      // también responde así si no encuentra al usuario en ese instante. Antes se
      // asumía lo peor, se deslogueaba y la escritura se perdía. Ahora se
      // pregunta a /api/auth/me: si la sesión está viva, se reintenta una vez.
      const viva = await apiMe().catch(() => null);
      if (viva && reintento === 0) {
        state.queue.set(key, value);
        state.pending.set(key, setTimeout(() => flush(key, 1), 600));
        notify(); return;
      }
      if (viva) {                                   // sigue fallando: avisar sin desloguear
        state.failures++;
        state.lastError = { key, detail: 'El servidor rechazó la escritura (401) pero la sesión sigue activa', at: Date.now() };
        notify(); return;
      }
      state.sessionLost = true; notify(); return;    // la sesión sí caducó
    }
    if (res.status === 403) {
      // Permiso denegado por el servidor: no reintentar, avisar y resincronizar esa colección
      let detail = 'Permiso denegado'; try { detail = (await res.json()).detail ?? detail; } catch {}
      state.failures++; state.lastError = { key, detail, at: Date.now() };
      try { const r = await fetchWithTimeout(`${state.base}/api/state/${encodeURIComponent(key)}`, { headers: headers(), cache: 'no-store' }, 8000); if (r.ok) cacheRemota(key, await r.json()); }
      catch (error) { console.error(`No se pudo recuperar la caché de ${key}.`, error); }
      notify(); return;
    }
    if (!res.ok) throw new Error(String(res.status));
    // El servidor devuelve el sello de la escritura: anotarlo evita que el
    // sondeo se traiga de vuelta lo que acabamos de mandar nosotros.
    try { const eco = await res.json(); if (eco?.updatedAt) state.vistos.set(key, String(eco.updatedAt)); } catch { /* sin cuerpo */ }
    state.failures = 0; state.lastError = null;
  } catch {
    state.failures++;
    // reintento único con backoff; si vuelve a fallar queda en localStorage (se reintenta al volver a escribir)
    if (!state.queue.has(key)) { state.queue.set(key, value); state.pending.set(key, setTimeout(() => flush(key), 4000)); }
  }
  notify();
}

/** Escribe una key: siempre en localStorage; si hay API, la replica (debounce 300 ms por key). */
export function persistSet(fullKey: string, value: unknown): void {
  if (fullKey === PLAN_CONFIGS_KEY) {
    // Sin conservarEstructurasLocales: lo que se acaba de escribir ya trae las
    // estructuras de este navegador, y volver a superponer la copia de disco
    // resucitaría un entregable recién borrado.
    try { localStorage.setItem(fullKey, JSON.stringify(value)); } catch {}
  } else {
    try { localStorage.setItem(fullKey, JSON.stringify(value)); } catch {}
  }
  if (state.mode !== 'api') return;
  state.queue.set(fullKey, valorRemoto(fullKey, value));
  const prev = state.pending.get(fullKey);
  if (prev) clearTimeout(prev);
  state.pending.set(fullKey, setTimeout(() => flush(fullKey), 300));
  notify();
}

/**
 * Vuelve a pedirle una key al servidor.
 *
 * `loadStateFromApi` trae todo al arrancar, pero hay colecciones que el
 * servidor escribe solo —las capturas del TR, que entran por la vista
 * pública— y esas cambian mientras la sesión ya está abierta. Quien las mire
 * pide la suya al abrir la vista en vez de recargar la página entera.
 */
export async function persistRefresh(fullKey: string): Promise<boolean> {
  if (state.mode !== 'api' || state.base === null) return false;
  try {
    const r = await fetchWithTimeout(`${state.base}/api/state/${encodeURIComponent(fullKey)}`,
                                     { headers: headers(), cache: 'no-store' }, 8000);
    if (!r.ok) return false;
    cacheRemota(fullKey, await r.json());
    notify();
    return true;
  } catch { return false; }
}

/** Lee una key (JSON) de localStorage con default. */
export function persistGet<T>(fullKey: string, def: T): T {
  try { const v = localStorage.getItem(fullKey); return v ? (JSON.parse(v) as T) : def; } catch { return def; }
}

/** Vacía la cola antes de cerrar la pestaña. */
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    if (state.mode !== 'api' || state.base === null || !state.queue.size) return;
    state.queue.forEach((value, key) => {
      try { navigator.sendBeacon?.(`${state.base}/api/state/${encodeURIComponent(key)}?beacon=1`, new Blob([JSON.stringify({ value: valorRemoto(key, value) })], { type: 'application/json' })); } catch {}
    });
  });
}

/** Una entrada de la bitácora de accesos del servidor. */
export interface EntradaAuditoria {
  at: string;
  accion: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  key: string | null;
  resultado: string;
  motivo: string;
  ip: string;
}

/**
 * La bitácora de accesos. Vive en el servidor y solo ahí: no es una key del
 * estado, porque una auditoría que el propio usuario pudiera reescribir con
 * un PUT no sería una auditoría.
 *
 * Devuelve null si no hay API —en modo local no hay nada que auditar— y lanza
 * con el motivo si el servidor la niega, para que la pantalla lo pueda decir.
 */
export async function apiAuditoria(params: { limite?: number; actor?: string; accion?: string;
  desde?: string; hasta?: string } = {}): Promise<EntradaAuditoria[] | null> {
  if (state.mode !== 'api' || state.base === null) return null;
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v) q.set(k, String(v)); });
  const res = await fetchWithTimeout(`${state.base}/api/audit?${q}`, { headers: headers(), cache: 'no-store' }, 12000);
  if (!res.ok) {
    let detalle = `Error ${res.status}`;
    try { detalle = detailMessage((await res.json())?.detail) || detalle; } catch { /* sin cuerpo */ }
    throw new Error(detalle);
  }
  return await res.json() as EntradaAuditoria[];
}

// ─── Reactividad: enterarse de lo que cambió en el servidor ──────────────────
//
// `loadStateFromApi()` corre una sola vez al arrancar, así que hasta ahora lo
// que editaba una persona no existía para las demás hasta que recargaran. En
// una videollamada repasando el plan eso significa dictar los cambios en voz
// alta y pedir F5.
//
// El sondeo pregunta a `/api/keys` —metadatos, no datos: qué colección cambió
// y quién la tocó— y solo se trae las que cambiaron. Son unas decenas de
// documentos diminutos frente a la base entera, y funciona igual con las dos
// tareas de ECS que hay en producción, cosa que un push por SSE no haría sin
// vigilar la colección desde cada contenedor.

const MS_SONDEO = 7000;
//  Con la pestaña oculta no hay nadie mirando: se para y se retoma al volver.
//  Es lo que evita que diez pestañas olvidadas sondeen toda la noche.
let temporizadorSondeo: ReturnType<typeof setTimeout> | null = null;
let sondeando = false;
let avisoPendiente = false;
let tiempoLimiteAviso: ReturnType<typeof setTimeout> | null = null;

/** Si el foco está en algo que se está escribiendo. */
function escribiendo(): boolean {
  const el = typeof document !== 'undefined' ? document.activeElement : null;
  if (!el) return false;
  const etiqueta = el.tagName;
  return etiqueta === 'INPUT' || etiqueta === 'TEXTAREA' || etiqueta === 'SELECT'
    || (el as HTMLElement).isContentEditable === true;
}

/**
 * Avisa del cambio remoto, pero no mientras alguien teclea.
 *
 * Los datos ya están guardados cuando esto corre: lo que se aplaza es el
 * repintado, no el dato. Repintar con el foco dentro de un campo le arranca
 * de las manos lo que estaba escribiendo, que es la forma más rápida de que
 * la reactividad se sienta como un estorbo. Se suelta al salir del campo, y
 * de todos modos a los 20 s: un campo enfocado y olvidado no puede congelar
 * la pantalla indefinidamente.
 */
function avisarRemoto(): void {
  if (!escribiendo()) { notifyRemoto(); return; }
  if (avisoPendiente) return;
  avisoPendiente = true;
  const soltar = () => {
    if (!avisoPendiente) return;
    avisoPendiente = false;
    if (tiempoLimiteAviso) { clearTimeout(tiempoLimiteAviso); tiempoLimiteAviso = null; }
    document.removeEventListener('focusout', soltar);
    notifyRemoto();
  };
  document.addEventListener('focusout', soltar);
  tiempoLimiteAviso = setTimeout(soltar, 20000);
}

/** Una pasada: qué cambió y traerse solo eso. Devuelve cuántas colecciones trajo. */
export async function sincronizarCambios(): Promise<number> {
  if (state.mode !== 'api' || state.base === null || state.sessionLost) return 0;
  let traidas = 0;
  try {
    const res = await fetchWithTimeout(`${state.base}/api/keys`, { headers: headers(), cache: 'no-store' }, 10000);
    if (!res.ok) return 0;
    const meta = await res.json() as { _id: string; updatedAt?: string; updatedBy?: string }[];
    for (const m of meta) {
      const key = m?._id;
      if (!key || typeof key !== 'string') continue;
      const sello = String(m.updatedAt ?? '');
      if (!sello || state.vistos.get(key) === sello) continue;
      // Lo que uno mismo tiene sin mandar todavía no se pisa: su escritura va
      // en camino y traer la versión del servidor le borraría la edición.
      if (state.queue.has(key) || state.pending.has(key)) continue;
      try {
        const r = await fetchWithTimeout(`${state.base}/api/state/${encodeURIComponent(key)}`,
          { headers: headers(), cache: 'no-store' }, 10000);
        if (!r.ok) continue;
        cacheRemota(key, await r.json());
        state.vistos.set(key, sello);
        traidas++;
      } catch { /* esta colección se reintenta en la siguiente pasada */ }
    }
  } catch { return 0; }                              // sin red: se reintenta sola
  if (traidas > 0) avisarRemoto();
  return traidas;
}

function programarSondeo(): void {
  if (temporizadorSondeo) clearTimeout(temporizadorSondeo);
  temporizadorSondeo = setTimeout(async () => {
    if (sondeando) { programarSondeo(); return; }
    const oculta = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (!oculta) {
      sondeando = true;
      try { await sincronizarCambios(); } finally { sondeando = false; }
    }
    if (state.mode === 'api' && !state.sessionLost) programarSondeo();
  }, MS_SONDEO);
  // En el navegador no cambia nada. En Node —los scripts de verificación— un
  // temporizador pendiente mantiene vivo el bucle de eventos y el proceso no
  // termina nunca: el primer script que cargara el estado se colgaba sin
  // decir por qué. `unref` deja que Node salga con el sondeo programado.
  (temporizadorSondeo as unknown as { unref?: () => void }).unref?.();
}

/** Arranca el sondeo. Idempotente: llamarlo dos veces no duplica temporizadores. */
export function iniciarSondeo(): void {
  if (state.mode !== 'api' || temporizadorSondeo) return;
  programarSondeo();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      // Al volver a la pestaña se mira ya, sin esperar el siguiente turno: es
      // justo cuando más probable es haberse perdido algo.
      if (document.visibilityState === 'visible' && state.mode === 'api' && !state.sessionLost) {
        void sincronizarCambios();
      }
    });
  }
}

export function detenerSondeo(): void {
  if (temporizadorSondeo) { clearTimeout(temporizadorSondeo); temporizadorSondeo = null; }
}
