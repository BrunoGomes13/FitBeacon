import assert from 'node:assert/strict';
import console from 'node:console';
import { test } from 'node:test';
import { setImmediate, setTimeout } from 'node:timers';
import { BleScanHub } from '../src/beacon/BleScanHub.ts';

const flush = async () => {
  for (let index = 0; index < 6; index += 1) await new Promise((resolve) => setImmediate(resolve));
};

function createFakeBle(initialState = 'PoweredOn') {
  const fake = {
    managers: 0,
    starts: 0,
    stops: 0,
    adapterState: initialState,
    scanListener: null,
    stateListener: null,
    lastOptions: null,
  };

  class BleManager {
    constructor() {
      fake.managers += 1;
    }
    onStateChange(listener, emitCurrentState) {
      fake.stateListener = listener;
      if (emitCurrentState) setImmediate(() => listener(fake.adapterState));
      return { remove() {} };
    }
    async state() {
      return fake.adapterState;
    }
    async startDeviceScan(_uuids, options, listener) {
      fake.starts += 1;
      fake.lastOptions = options;
      fake.scanListener = listener;
    }
    async stopDeviceScan() {
      fake.stops += 1;
    }
  }

  fake.module = {
    BleManager,
    BleErrorCode: { LocationServicesDisabled: 601 },
    ScanMode: { LowLatency: 2 },
  };
  return fake;
}

function listener() {
  const events = { ads: [], states: [] };
  return {
    events,
    onAdvertisement: (ad) => events.ads.push(ad),
    onState: (state) => events.states.push(state),
  };
}

function createHub(fake, options = {}) {
  return new BleScanHub({
    loadModule: async () => fake.module,
    idleStopDelayMs: 20,
    maxScanStartsPer30s: 100,
    ...options,
  });
}

test('vários ouvintes compartilham um único BleManager e um único scan', async () => {
  const fake = createFakeBle();
  const hub = createHub(fake);
  const a = listener();
  const b = listener();

  hub.subscribe(a);
  hub.subscribe(b);
  await flush();

  assert.equal(fake.managers, 1);
  assert.equal(fake.starts, 1);
  assert.equal(fake.lastOptions.allowDuplicates, true);
  assert.equal(fake.lastOptions.scanMode, 2, 'usa o modo de baixa latência');

  fake.scanListener(null, { manufacturerData: 'AAA=', rssi: -60 });
  assert.equal(a.events.ads.length, 1);
  assert.equal(b.events.ads.length, 1);
  assert.equal(a.events.states.at(-1).status, 'scanning');

  await hub.dispose();
});

test('o scan só para depois que o último ouvinte sai e passa o tempo de ociosidade', async () => {
  const fake = createFakeBle();
  const hub = createHub(fake);
  const unsubscribeA = hub.subscribe(listener());
  const unsubscribeB = hub.subscribe(listener());
  await flush();

  unsubscribeA();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(fake.stops, 0, 'ainda há um ouvinte');

  unsubscribeB();
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(fake.stops, 1);

  await hub.dispose();
});

test('trocar de tela (sair e entrar rápido) não reinicia o scan', async () => {
  const fake = createFakeBle();
  const hub = createHub(fake, { idleStopDelayMs: 50 });

  const unsubscribe = hub.subscribe(listener());
  await flush();
  unsubscribe();
  hub.subscribe(listener());
  await new Promise((resolve) => setTimeout(resolve, 90));

  assert.equal(fake.starts, 1);
  assert.equal(fake.stops, 0);

  await hub.dispose();
});

test('Bluetooth desligado gera erro para todos e o scan começa quando ele liga', async () => {
  const fake = createFakeBle('PoweredOff');
  const hub = createHub(fake);
  const a = listener();
  const b = listener();

  hub.subscribe(a);
  hub.subscribe(b);
  await flush();

  assert.equal(fake.starts, 0);
  assert.deepEqual(a.events.states.at(-1), {
    status: 'error',
    message: 'Ative o Bluetooth para procurar beacons.',
    code: 'bluetooth-off',
  });
  assert.equal(b.events.states.at(-1).status, 'error');

  fake.adapterState = 'PoweredOn';
  fake.stateListener('PoweredOn');
  await flush();

  assert.equal(fake.starts, 1);
  assert.equal(a.events.states.at(-1).status, 'scanning');

  await hub.dispose();
});

test('localização do Android desligada vira uma mensagem clara', async () => {
  const fake = createFakeBle();
  const hub = createHub(fake);
  const a = listener();

  hub.subscribe(a);
  await flush();
  fake.scanListener({ errorCode: 601, message: 'Location services are disabled' }, null);

  const last = a.events.states.at(-1);
  assert.equal(last.status, 'error');
  assert.match(last.message, /Ative a localização do Android/);
  assert.doesNotMatch(last.message, /Location services/);

  await hub.dispose();
});

test('tentar de novo depois de um erro reinicia a busca', async () => {
  const fake = createFakeBle();
  const hub = createHub(fake, { idleStopDelayMs: 0 });
  const first = listener();
  const unsubscribe = hub.subscribe(first);
  await flush();
  fake.scanListener({ errorCode: 601, message: 'x' }, null);

  unsubscribe();
  await flush();
  const retry = listener();
  hub.subscribe(retry);
  await flush();

  assert.equal(fake.starts, 2);
  assert.equal(retry.events.states.at(-1).status, 'scanning');

  await hub.dispose();
});

test('um ouvinte que lança erro não derruba os outros', async () => {
  const fake = createFakeBle();
  const hub = createHub(fake);
  const good = listener();
  hub.subscribe({ onAdvertisement: () => { throw new Error('falha'); }, onState: () => undefined });
  hub.subscribe(good);
  await flush();

  const originalWarn = console.warn;
  console.warn = () => undefined;
  fake.scanListener(null, { manufacturerData: 'AAA=', rssi: -60 });
  console.warn = originalWarn;

  assert.equal(good.events.ads.length, 1);
  await hub.dispose();
});
