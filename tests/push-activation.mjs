import test from 'node:test';
import assert from 'node:assert/strict';
import {pushStatus, restorePushPreferences, enablePush} from '../zonaok-push-client.js';

test('Recover activation when a token outlives the subscription', async () => {
  const config = {api:'https://push.example', publicKey:'AQ'};
  let saved = JSON.stringify({api:config.api, token:'old'});
  globalThis.localStorage = {getItem:()=>saved, setItem:(_, value)=>{saved=value}};
  globalThis.window = globalThis;
  globalThis.isSecureContext = true;
  globalThis.PushManager = class {};
  globalThis.Notification = {permission:'granted'};
  let subscription = null;
  const registration = {pushManager:{
    getSubscription:async()=>subscription,
    subscribe:async()=>subscription={toJSON:()=>({endpoint:'https://example.test'})}
  }};
  navigator.serviceWorker = {getRegistration:async()=>registration, register:async()=>registration, ready:Promise.resolve(registration)};
  const preferences = {events:['goal'], targets:['team']};
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/preferences')) {
      assert.equal(options.headers.Authorization, 'Bearer new');
      return Response.json({preferences});
    }
    assert.deepEqual(JSON.parse(options.body).preferences, preferences);
    return Response.json({token:'new'});
  };
  assert.equal(await restorePushPreferences(config), null);
  assert.equal(pushStatus().configuredDevice, false);
  assert.equal((await enablePush(config, preferences)).configuredDevice, true);
  assert.deepEqual(await restorePushPreferences(config), preferences);
  Notification.permission = 'denied';
  assert.equal(pushStatus().configuredDevice, false);
  Notification.permission = 'granted';
  subscription = null;
  await restorePushPreferences(config);
  assert.equal(pushStatus().configuredDevice, false);
});

test('Manual activation cancels recovery and retries a timeout with identical keys', async () => {
  const config = {api:'https://retry.example', publicKey:'AQ'};
  const subscription = {toJSON:()=>({endpoint:'https://example.test/ios'})};
  const registration = {pushManager:{getSubscription:async()=>subscription}};
  globalThis.window = globalThis;
  globalThis.isSecureContext = true;
  globalThis.PushManager = class {};
  globalThis.Notification = {permission:'granted'};
  navigator.serviceWorker = {getRegistration:async()=>registration, register:async()=>registration, ready:Promise.resolve(registration)};
  const started = Promise.withResolvers();
  let attempts = 0, retries = 0, body;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, config.api + '/subscriptions');
    if (++attempts === 1) {
      started.resolve();
      return new Promise((_, reject) => options.signal.addEventListener('abort',()=>reject(options.signal.reason)));
    }
    if (attempts === 2) {
      body = options.body;
      throw new DOMException('timeout','AbortError');
    }
    assert.equal(options.body, body);
    return Response.json({token:'retry'});
  };
  const recovery = assert.rejects(restorePushPreferences(config), /no respon/);
  await started.promise;
  const state = await enablePush(config, {events:['goal'],targets:['team']}, true, ()=>retries++);
  await recovery;
  assert.equal(state.configuredDevice, true);
  assert.equal(attempts, 3);
  assert.equal(retries, 1);
  globalThis.fetch = async () => new Response(null,{status:400});
  await assert.rejects(enablePush(config, undefined, false, ()=>retries++), /400/);
  assert.equal(retries, 1);
});

test('Connection check uses no credentials and isolates a blocked POST', async () => {
  const {checkPushConnection} = await import('../zonaok-push-client.js');
  const config = {api:'https://push.example',publicKey:'AQ'};
  let blocked = false;
  globalThis.fetch = async (url, options) => {
    assert.equal(options.credentials,'omit');
    assert.equal(options.headers?.Authorization, undefined);
    if (url.endsWith('.js')) return new Response('');
    if (url.endsWith('/preferences')) return Response.json({error:'unauthorized'},{status:401});
    assert.equal(options.body,'{}');
    if (blocked) throw new DOMException('timeout','AbortError');
    return Response.json({error:'invalid_subscription'},{status:400});
  };
  assert.deepEqual(await checkPushConnection(config), {web:'OK',server:'OK',post:'OK'});
  blocked = true;
  assert.deepEqual(await checkPushConnection(config), {web:'OK',server:'OK',post:'temps esgotat'});
});
