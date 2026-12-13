/* ZonaOK · Web Push client. Preferences are server-backed per device. */
const SW = './zonaok-push-sw.js';
const KEY = 'ZONAOK_PUSH_DEVICE_V1';
let recoveredDevice = null;
// A saved token can outlive browser permissions or the Push subscription.
let registered = false;
let revision = 0;
let recoveryController;

function bounded(promise, message, ms = 15000) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  })]).finally(() => clearTimeout(timer));
}

function ensureSupport() {
  if (!window.isSecureContext || !('serviceWorker' in navigator) ||
      !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('Web Push no està disponible. A l’iPhone, obre ZonaOK des de la pantalla d’inici.');
  }
}
function getConfig(config) {
  const api = new URL(config?.api || 'about:blank');
  if (api.protocol !== 'https:' || !config?.publicKey) throw new Error('El servidor push encara no està configurat.');
  return { api: api.href.replace(/\/$/, ''), publicKey: config.publicKey };
}
function keyBytes(key) {
  const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.length / 4) * 4, '='));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function device() {
  if (recoveredDevice) return recoveredDevice;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved?.token) return saved;
  } catch (_) {}
  return recoveredDevice;
}
function rememberDevice(api, token) {
  revision++;
  registered = true;
  recoveredDevice = { api, token };
  try { localStorage.setItem(KEY, JSON.stringify(recoveredDevice)); } catch (_) {}
}
async function request(api, path, {method = 'POST', body, token, recovery = false, timeoutMs = 15000} = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const controller = new AbortController();
  if (recovery) recoveryController = controller;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try { response = await fetch(api + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store', credentials: 'omit', signal: controller.signal
  });
    if (!response.ok) {
      const error = new Error('Servidor push: ' + response.status);
      error.status = response.status;
      throw error;
    }
    return response.status === 204 ? null : await response.json();
  } catch (error) {
    if (error.name === 'AbortError') { const timeout = new Error('El servidor Push no respon (' + path + '). Torna-ho a provar.'); timeout.uncertain = true; throw timeout; }
    throw error;
  } finally {
    clearTimeout(timer);
    if (recoveryController === controller) recoveryController = null;
  }
}
async function post(api, path, body, token) {
  return request(api, path, {method: 'POST', body, token});
}
export function pushStatus() {
  return {
    supported: window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    permission: 'Notification' in window ? Notification.permission : 'unsupported',
    configuredDevice: registered && window.Notification?.permission === 'granted' && Boolean(device()?.token)
  };
}

/* Recover this browser's server record from its existing Push subscription.
   This also handles iOS Safari/PWA storage separation and cleared localStorage. */
export async function restorePushPreferences(config) {
  const attempt = ++revision;
  if (!pushStatus().supported || Notification.permission !== 'granted') {
    registered = false;
    return null;
  }
  const {api} = getConfig(config);
  const registration = await navigator.serviceWorker.getRegistration(SW);
  const subscription = await registration?.pushManager.getSubscription();
  if (attempt !== revision) return null;
  if (!subscription) {
    registered = false;
    return null;
  }

  const current = device();
  if (current?.api === api && current.token) {
    try {
      const result = await request(api, '/preferences', {method: 'GET', token: current.token, recovery:true});
      if (attempt !== revision) return null;
      registered = true;
      return result?.preferences && typeof result.preferences === 'object' ? result.preferences : {};
    } catch (error) {
      if (attempt !== revision) return null;
      if (error.status !== 401) throw error;
      registered = false;
    }
  }

  // No local token (or an expired one): exact Push keys let the server safely
  // recover the device and return its saved preferences without overwriting them.
  const result = await request(api, '/subscriptions', {body:{subscription: subscription.toJSON()}, recovery:true});
  if (attempt !== revision) return null;
  if (!result || typeof result.token !== 'string' || !result.token) throw new Error('No s’ha pogut recuperar el registre d’aquest dispositiu.');
  rememberDevice(api, result.token);
  return result.preferences && typeof result.preferences === 'object' ? result.preferences : {};
}

/* Call directly from an explicit button click. Never requests permission at page load. */
export async function enablePush(config, preferences, explicitEdit = false, onRetry = () => {}) {
  ensureSupport();
  const {api, publicKey} = getConfig(config);
  revision++;
  recoveryController?.abort();
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Permís de notificacions no concedit.');
  await bounded(navigator.serviceWorker.register(SW, {scope: './'}), 'No s’ha pogut registrar el servei de notificacions.');
  const registration = await bounded(navigator.serviceWorker.ready, 'El servei de notificacions encara no està preparat. Torna-ho a provar.');
  let subscription = await registration.pushManager.getSubscription();
  const created = !subscription;
  if (!subscription) subscription = await bounded(registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(publicKey)}), 'No s’ha pogut completar la subscripció Push. Torna-ho a provar.');
  try {
    const previous = device();
    const token = previous?.api === api ? previous.token : null;
    // An existing subscription must not receive cached or default preferences
    // unless the user explicitly changed them. The server retains its record.
    const payload = {subscription: subscription.toJSON()};
    if (preferences && (created || explicitEdit)) payload.preferences = preferences;
    let result;
    try {
      result = await post(api, '/subscriptions', payload, token);
    } catch (error) {
      if (!error.uncertain && !(error instanceof TypeError) && ![408,502,503,504].includes(error.status)) throw error;
      // The first request may have committed. Reuse the same browser keys.
      onRetry();
      try {
        result = await request(api, '/subscriptions', {body:payload, token, timeoutMs:30000});
      } catch (retryError) {
        retryError.uncertain = true;
        if (!retryError.status) throw new Error('No s’ha pogut confirmar l’alta després de dos intents. Prova una altra xarxa (Wi-Fi o dades mòbils) i torna a activar les notificacions.');
        throw retryError;
      }
    }
    if (!result || typeof result.token !== 'string' || !result.token) throw new Error('Resposta de subscripció invàlida.');
    rememberDevice(api, result.token);
    return pushStatus();
  } catch (error) {
    // A timeout may occur after the server has already saved the device.
    // Preserve its browser subscription so the next attempt uses the same keys.
    if (created && !error.uncertain && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}
export async function syncPushPreferences(config, preferences) {
  const {api} = getConfig(config);
  const current = device();
  if (!current?.token || current.api !== api) throw new Error('Dispositiu no registrat.');
  return post(api, '/preferences', {preferences}, current.token);
}
export async function disablePush(config) {
  const {api} = getConfig(config);
  const current = device();
  const registration = await navigator.serviceWorker.getRegistration(SW);
  const subscription = await registration?.pushManager.getSubscription();
  if (current?.api === api && current.token) await post(api, '/unsubscribe', {}, current.token);
  if (subscription) await subscription.unsubscribe();
  try { localStorage.removeItem(KEY); } catch (_) {}
  revision++;
  registered = false;
  recoveredDevice = null;
  return pushStatus();
}
export async function testPush(config) {
  const {api} = getConfig(config);
  const current = device();
  if (!current?.token || current.api !== api) throw new Error('Dispositiu no registrat.');
  return post(api, '/test', {}, current.token);
}

// No device keys, cookies or token. An empty subscription must be rejected.
export async function checkPushConnection(config) {
  const {api} = getConfig(config);
  async function probe(url, options, expected, code) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, {
        credentials:'omit', cache:'no-store', signal:controller.signal, ...options
      });
      if (response.status !== expected) return 'HTTP ' + response.status;
      if (code && (await response.json()).error !== code) return 'resposta inesperada';
      return 'OK';
    } catch (error) {
      return error.name === 'AbortError' ? 'temps esgotat' : 'error de connexió';
    } finally { clearTimeout(timer); }
  }
  const [web, server, post] = await Promise.all([
    probe(SW, {}, 200),
    probe(api + '/preferences', {}, 401, 'unauthorized'),
    probe(api + '/subscriptions', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'}, 400, 'invalid_subscription')
  ]);
  return {web, server, post};
}
