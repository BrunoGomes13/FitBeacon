import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildBluetoothReport,
  buildBluetoothVerdict,
  buildOpeningReports,
} from '../src/beacon/bluetoothTestVerdict.ts';

const uuid = 'fda50693-a4e2-4fb1-afcf-c6eb07647825';
const granted = [
  { label: 'Localização precisa', granted: true },
  { label: 'Dispositivos próximos (buscar)', granted: true },
];

function input(overrides = {}) {
  return {
    running: true,
    checks: { androidVersion: 33, permissions: granted, locationServices: true },
    permissionMessage: null,
    hubState: { status: 'scanning' },
    advertisements: 0,
    ibeacons: 0,
    devices: [],
    elapsedMs: 10_000,
    expectedUuid: uuid,
    ...overrides,
  };
}

test('antes de iniciar, orienta a tocar em Iniciar teste', () => {
  const verdict = buildBluetoothVerdict(input({ running: false, checks: null }));
  assert.equal(verdict.level, 'idle');
  assert.match(verdict.title, /não iniciado/);
});

test('permissão faltando é o primeiro problema e pede localização PRECISA', () => {
  const verdict = buildBluetoothVerdict(
    input({
      checks: {
        androidVersion: 33,
        permissions: [{ label: 'Localização precisa', granted: false }, granted[1]],
        locationServices: false,
      },
    }),
  );
  assert.equal(verdict.level, 'error');
  assert.equal(verdict.title, 'Falta permissão');
  assert.match(verdict.detail, /Localização precisa/);
  assert.match(verdict.detail, /PRECISA/);
});

test('localização do Android desligada', () => {
  const verdict = buildBluetoothVerdict(
    input({ checks: { androidVersion: 33, permissions: granted, locationServices: false } }),
  );
  assert.equal(verdict.level, 'error');
  assert.match(verdict.title, /localização do Android está desligada/);
});

test('erro do scan mostra a mensagem original', () => {
  const verdict = buildBluetoothVerdict(
    input({ hubState: { status: 'error', message: 'Ative o Bluetooth para procurar beacons.' } }),
  );
  assert.equal(verdict.level, 'error');
  assert.equal(verdict.detail, 'Ative o Bluetooth para procurar beacons.');
});

test('scan ligado sem nenhum sinal depois de 8 s é um alerta; antes disso só aguarda', () => {
  assert.equal(buildBluetoothVerdict(input({ elapsedMs: 3_000 })).level, 'idle');
  const late = buildBluetoothVerdict(input({ elapsedMs: 8_000 }));
  assert.equal(late.level, 'warn');
  assert.match(late.detail, /Sem restrições/);
});

test('há Bluetooth, mas nenhum iBeacon: orienta fechar os apps conectados ao beacon', () => {
  const verdict = buildBluetoothVerdict(input({ advertisements: 40 }));
  assert.equal(verdict.level, 'warn');
  assert.match(verdict.title, /nenhum iBeacon/);
  assert.match(verdict.detail, /Holy-IOT/);
});

test('iBeacon com UUID diferente do .env é identificado', () => {
  const verdict = buildBluetoothVerdict(
    input({
      advertisements: 40,
      ibeacons: 5,
      devices: [
        { rssi: -50, name: 'x', ibeacon: { uuid: 'e2c56db5-dffb-48d2-b060-d0f5a71096e0', major: 1, minor: 2 } },
      ],
    }),
  );
  assert.equal(verdict.level, 'warn');
  assert.match(verdict.title, /UUID diferente/);
  assert.match(verdict.detail, /e2c56db5/);
});

test('beacon da academia detectado', () => {
  const verdict = buildBluetoothVerdict(
    input({
      advertisements: 40,
      ibeacons: 12,
      devices: [{ rssi: -46, name: 'ibeacon-brun', ibeacon: { uuid, major: 10011, minor: 19641 } }],
    }),
  );
  assert.equal(verdict.level, 'ok');
  assert.match(verdict.detail, /Major 10011, Minor 19641, sinal -46 dBm/);
});

test('o relatório não vaza nomes de aparelhos de terceiros', () => {
  const report = buildBluetoothReport(
    input({
      advertisements: 40,
      ibeacons: 12,
      devices: [
        { rssi: -46, name: 'ibeacon-brun', ibeacon: { uuid, major: 10011, minor: 19641 } },
        { rssi: -60, name: 'Fone do Fulano', ibeacon: null },
      ],
    }),
  );
  assert.match(report, /iBeacon fda50693-a4e2-4fb1-afcf-c6eb07647825 Major 10011 Minor 19641 RSSI -46/);
  assert.match(report, /Outros aparelhos Bluetooth vistos: 1/);
  assert.doesNotMatch(report, /Fulano/);
});

test('beacon visto pelo nome, mas sem formato iBeacon: mostra os bytes recebidos', () => {
  const verdict = buildBluetoothVerdict(
    input({
      advertisements: 40,
      ibeacons: 0,
      devices: [{ rssi: -46, name: 'ibeacon-brun', ibeacon: null, manufacturerHex: '4C0002' }],
    }),
  );
  assert.equal(verdict.level, 'warn');
  assert.match(verdict.title, /foi visto, mas não foi lido como iBeacon/);
  assert.match(verdict.detail, /4C0002/);
});

test('sem o beacon na lista, orienta desligar e ligar o Bluetooth (conexão fantasma)', () => {
  const verdict = buildBluetoothVerdict(
    input({ advertisements: 40, devices: [{ rssi: -80, name: null, ibeacon: null, manufacturerHex: null }] }),
  );
  assert.match(verdict.detail, /DESLIGUE E LIGUE O BLUETOOTH/);
});

test('o relatório traz só o início dos dados Apple, nunca nomes de terceiros', () => {
  const report = buildBluetoothReport(
    input({
      advertisements: 40,
      devices: [
        { rssi: -60, name: 'Fone do Fulano', ibeacon: null, manufacturerHex: '4C00100512345678AABB' },
      ],
    }),
  );
  assert.match(report, /Dados do fabricante Apple \(primeiros 6 bytes\): 4C0010051234/);
  assert.doesNotMatch(report, /Fulano/);
  assert.match(report, /com "beacon" no nome visto: não/);
});

test('no Android 12+ sem iBeacon, aponta o neverForLocation do manifest instalado', () => {
  const verdict = buildBluetoothVerdict(input({ advertisements: 40 }));
  assert.match(verdict.detail, /neverForLocation/);
  assert.match(verdict.detail, /npm run check:manifest/);

  const old = buildBluetoothVerdict(
    input({ advertisements: 40, checks: { androidVersion: 30, permissions: granted, locationServices: true } }),
  );
  assert.doesNotMatch(old.detail, /neverForLocation/);
});

const seen = [{ rssi: -46, name: 'ibeacon-brun', ibeacon: { uuid, major: 10011, minor: 19641 } }];
const registered = {
  status: 'ok',
  items: [{ key: `${uuid}:10011:19641`, name: 'Leg press 45°', rssiEnter: -70, rssiExit: -80 }],
};

test('"O treino abriria?": tudo certo quando cadastrado, com sinal forte e consentimento', () => {
  const [report] = buildOpeningReports({ devices: seen, catalog: registered, trackingConsent: true, defaultRssiEnter: -70 });

  assert.equal(report.title, 'Beacon Major 10011 / Minor 19641');
  assert.match(report.checks[0].text, /Cadastrado no painel como "Leg press 45°"/);
  assert.deepEqual(report.checks.slice(0, 3).map((check) => check.level), ['ok', 'ok', 'ok']);
});

test('"O treino abriria?": beacon sem cadastro é o problema, e a mensagem diz como corrigir', () => {
  const [report] = buildOpeningReports({
    devices: seen,
    catalog: { status: 'ok', items: [] },
    trackingConsent: true,
    defaultRssiEnter: -70,
  });

  assert.equal(report.checks[0].level, 'bad');
  assert.match(report.checks[0].text, /NÃO está cadastrado/);
  assert.match(report.checks[0].text, /Major 10011 e Minor 19641/);
});

test('"O treino abriria?": sinal abaixo do limiar do equipamento é apontado', () => {
  const [report] = buildOpeningReports({
    devices: [{ ...seen[0], rssi: -82 }],
    catalog: registered,
    trackingConsent: true,
    defaultRssiEnter: -70,
  });

  assert.equal(report.checks[1].level, 'bad');
  assert.match(report.checks[1].text, /-82 dBm está abaixo do limiar de entrada \(-70 dBm\)/);
});

test('"O treino abriria?": limiar inválido do painel cai no padrão; sem consentimento só avisa que não salva', () => {
  const [report] = buildOpeningReports({
    devices: seen,
    catalog: { status: 'ok', items: [{ key: `${uuid}:10011:19641`, name: 'X', rssiEnter: -80, rssiExit: -70 }] },
    trackingConsent: false,
    defaultRssiEnter: -70,
  });

  assert.match(report.checks[1].text, /\(-70 dBm\)/, 'par inválido (saída maior que a entrada) usa o padrão');
  assert.equal(report.checks[2].level, 'info');
  assert.match(report.checks[2].text, /abre, mas NÃO será salvo/);
});

test('"O treino abriria?": catálogo com erro ou carregando não vira acusação', () => {
  const error = buildOpeningReports({
    devices: seen,
    catalog: { status: 'error', message: 'Network request failed' },
    trackingConsent: true,
    defaultRssiEnter: -70,
  })[0];
  const loading = buildOpeningReports({
    devices: seen,
    catalog: { status: 'loading' },
    trackingConsent: true,
    defaultRssiEnter: -70,
  })[0];

  assert.equal(error.checks[0].level, 'info');
  assert.match(error.checks[0].text, /Network request failed/);
  assert.equal(loading.checks[0].level, 'info');
});

test('"O treino abriria?": só considera aparelhos que são iBeacon', () => {
  assert.deepEqual(
    buildOpeningReports({
      devices: [{ rssi: -50, name: 'fone', ibeacon: null }],
      catalog: registered,
      trackingConsent: true,
      defaultRssiEnter: -70,
    }),
    [],
  );
});
