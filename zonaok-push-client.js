/* ZonaOK · Web Push client. Preferences are server-backed per device. */
const SW = './zonaok-push-sw.js';
const KEY = 'ZONAOK_PUSH_DEVICE_V1';
let recoveredDevice = null;
// A saved token can outlive browser permissions or the Push subscription.
let registered = false;
let revision = 0;
let recoveryController;
let pushRegistration;
let preparation;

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
export function preparePush() {
  ensureSupport();
  if (pushRegistration) return Promise.resolve(pushRegistration);
  if (!preparation) {
    preparation = bounded((async () => {
      await navigator.serviceWorker.register(SW, {scope: './'});
      return navigator.serviceWorker.ready;
    })(), 'El servei de notificacions encara no està preparat.').then(registration => {
      pushRegistration = registration;
      return registration;
    }).finally(() => { preparation = null; });
  }
  return preparation;
}

export function pushStatus() {
  return {
    supported: window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    permission: 'Notification' in window ? Notification.permission : 'unsupported',
    ready: Boolean(pushRegistration),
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
  const registration = pushRegistration || await bounded(navigator.serviceWorker.getRegistration(SW),
    'No s’ha pogut comprovar la subscripció del dispositiu.');
  const subscription = registration ? await bounded(registration.pushManager.getSubscription(),
    'No s’ha pogut comprovar la subscripció del dispositiu.') : null;
  if (attempt !== revision) return null;
  const current = device();
  if (current?.api === api && current.token) {
    try {
      const result = await request(api, '/preferences', {method: 'GET', token: current.token, recovery:true});
      if (attempt !== revision) return null;
      registered = Boolean(subscription);
      return result?.preferences ?? null;
    } catch (error) {
      if (attempt !== revision) return null;
      if (error.status !== 401) throw error;
      registered = false;
    }
  }
  if (!subscription) {
    registered = false;
    return null;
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
export async function enablePush(config, onRetry = () => {}) {
  ensureSupport();
  const {api, publicKey} = getConfig(config);
  if (!pushRegistration) throw new Error('El servei de notificacions s’està preparant. Torna a prémer el botó quan estigui disponible.');
  revision++;
  recoveryController?.abort();
  // WebKit requires subscribe() itself to run inside the tap, before any await.
  const subscription = await bounded(pushRegistration.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: keyBytes(publicKey)
  }), 'L’iPhone no ha confirmat la subscripció. Torna-ho a provar.');
  const previous = device();
  const token = previous?.api === api ? previous.token : null;
  // Restore before publishing preferences. A cached empty selection must never
  // be sent as part of activation or a retry.
  const payload = {subscription: subscription.toJSON()};
  let result;
  try {
    result = await post(api, '/subscriptions', payload, token);
  } catch (error) {
    if (!error.uncertain && !(error instanceof TypeError) && ![408,502,503,504].includes(error.status)) throw error;
    onRetry();
    result = await request(api, '/subscriptions', {body:payload, token, timeoutMs:25000});
  }
  if (!result || typeof result.token !== 'string' || !result.token) throw new Error('Resposta de subscripció invàlida.');
  rememberDevice(api, result.token);
  return result.preferences ?? null;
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
