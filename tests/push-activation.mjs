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
