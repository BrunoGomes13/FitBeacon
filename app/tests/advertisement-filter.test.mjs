import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import { createAdvertisementFilter } from '../src/beacon/advertisementFilter.ts';

const toBase64 = (hex) => Buffer.from(hex, 'hex').toString('base64');
const frame = (uuidHex, major, minor) =>
  toBase64(`4C000215${uuidHex}${major.toString(16).padStart(4, '0')}${minor.toString(16).padStart(4, '0')}C9`);

const mine = 'FDA50693A4E24FB1AFCFC6EB07647825';
const other = 'E2C56DB5DFFB48D2B060D0F5A71096E0';
const mineUuid = 'fda50693-a4e2-4fb1-afcf-c6eb07647825';

test('sem catálogo vale o UUID da academia (a API fora do ar não derruba o Bluetooth)', () => {
  const filter = createAdvertisementFilter({ fallbackUuid: mineUuid, ignoreCatalog: false });

  assert.equal(filter(frame(mine, 10011, 19641))?.major, 10011);
  assert.equal(filter(frame(other, 1, 1)), null);
});

test('catálogo vazio também cai no UUID da academia', () => {
  const filter = createAdvertisementFilter({
    fallbackUuid: mineUuid,
    ignoreCatalog: false,
    knownBeacons: () => [],
  });

  assert.equal(filter(frame(mine, 10011, 19641))?.minor, 19641);
});

test('com catálogo aceita só beacons cadastrados, de qualquer UUID', () => {
  const filter = createAdvertisementFilter({
    fallbackUuid: mineUuid,
    ignoreCatalog: false,
    knownBeacons: () => [
      { uuid: 'E2C56DB5-DFFB-48D2-B060-D0F5A71096E0', major: 1, minor: 1 },
      { uuid: mineUuid, major: 10011, minor: 19641 },
    ],
  });

  assert.equal(filter(frame(other, 1, 1))?.major, 1, 'outro UUID, mas cadastrado');
  assert.equal(filter(frame(mine, 10011, 19641))?.major, 10011);
  assert.equal(filter(frame(mine, 10011, 1)), null, 'mesmo UUID, minor não cadastrado');
});

test('o catálogo que chega depois passa a valer na leitura seguinte', () => {
  let catalog;
  const filter = createAdvertisementFilter({
    fallbackUuid: mineUuid,
    ignoreCatalog: false,
    knownBeacons: () => catalog,
  });

  assert.notEqual(filter(frame(mine, 5, 5)), null, 'sem catálogo, o UUID basta');
  catalog = [{ uuid: mineUuid, major: 10011, minor: 19641 }];
  assert.equal(filter(frame(mine, 5, 5)), null, 'com catálogo, 5/5 não está cadastrado');
  assert.notEqual(filter(frame(mine, 10011, 19641)), null);
});

test('modo "qualquer UUID" ignora o catálogo e o UUID', () => {
  const filter = createAdvertisementFilter({
    fallbackUuid: undefined,
    ignoreCatalog: true,
    knownBeacons: () => [{ uuid: mineUuid, major: 10011, minor: 19641 }],
  });

  assert.equal(filter(frame(other, 7, 7))?.major, 7);
});

test('dados que não são iBeacon são ignorados', () => {
  const filter = createAdvertisementFilter({ fallbackUuid: undefined, ignoreCatalog: true });

  assert.equal(filter(toBase64('0102030405')), null);
  assert.equal(filter(null), null);
});
