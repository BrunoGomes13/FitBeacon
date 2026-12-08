import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import {
  getBeaconIdentityKey,
  isRegisteredBeacon,
  parseIBeaconManufacturerData,
  manufacturerHexPrefix,
} from '../src/beacon/ibeacon.ts';

const sampleHex = '4C000215B9407F30F5F8466EAFF925556B57FE6D00010003C5';
const expectedUuid = 'b9407f30-f5f8-466e-aff9-25556b57fe6d';

function toBase64(hex) {
  return Buffer.from(hex, 'hex').toString('base64');
}

test('parses the Apple iBeacon manufacturer payload and signed TX power', () => {
  assert.deepEqual(parseIBeaconManufacturerData(toBase64(sampleHex)), {
    key: `${expectedUuid}:1:3`,
    uuid: expectedUuid,
    major: 1,
    minor: 3,
    txPower: -59,
  });
});

test('returns null for truncated payloads and malformed base64', () => {
  assert.equal(parseIBeaconManufacturerData(toBase64(sampleHex.slice(0, -2))), null);
  assert.equal(parseIBeaconManufacturerData('!not-base64!'), null);
  assert.equal(parseIBeaconManufacturerData(null), null);
});

test('rejects payloads from other manufacturers', () => {
  const otherManufacturer = `5000${sampleHex.slice(4)}`;
  assert.equal(parseIBeaconManufacturerData(toBase64(otherManufacturer)), null);
});

test('filters a valid iBeacon UUID that does not match the requested gym', () => {
  assert.equal(
    parseIBeaconManufacturerData(
      toBase64(sampleHex),
      '00000000-0000-0000-0000-000000000001',
    ),
    null,
  );
});

test('identifica o iBeacon cadastrado pelo UUID, Major e Minor', () => {
  const registered = {
    uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825',
    major: 10011,
    minor: 19641,
  };

  const registeredKey = getBeaconIdentityKey(registered);
  assert.equal(registeredKey, 'fda50693-a4e2-4fb1-afcf-c6eb07647825:10011:19641');
  assert.equal(isRegisteredBeacon(registered, new Set([registeredKey])), true);
  assert.equal(
    isRegisteredBeacon({ ...registered, minor: 19642 }, new Set([registeredKey])),
    false,
  );
  assert.notEqual(
    getBeaconIdentityKey({ ...registered, minor: 19642 }),
    getBeaconIdentityKey(registered),
  );
  assert.equal(getBeaconIdentityKey({ ...registered, major: 65_536 }), null);
});

test('lê o quadro do beacon real do projeto (UUID FDA50693..., Major 10011, Minor 19641, 1 m = -55)', () => {
  // 4C00 (Apple) + 0215 + UUID + Major 0x271B + Minor 0x4CB9 + TX 0xC9 (-55)
  const hex = '4C000215FDA50693A4E24FB1AFCFC6EB07647825271B4CB9C9';
  const uuid = 'fda50693-a4e2-4fb1-afcf-c6eb07647825';

  assert.deepEqual(parseIBeaconManufacturerData(toBase64(hex), 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825'), {
    key: `${uuid}:10011:19641`,
    uuid,
    major: 10011,
    minor: 19641,
    txPower: -55,
  });
  assert.equal(parseIBeaconManufacturerData(toBase64(hex), 'FDA50693A4E24FB1AFCFC6EB07647825')?.major, 10011);
});

test('manufacturerHexPrefix mostra os primeiros bytes em hexadecimal', () => {
  const hex = '4C000215FDA50693A4E24FB1AFCFC6EB07647825271B4CB9C9';
  assert.equal(manufacturerHexPrefix(toBase64(hex), 6), '4C000215FDA5');
  assert.equal(manufacturerHexPrefix(null), null);
  assert.equal(manufacturerHexPrefix('***'), null);
});
