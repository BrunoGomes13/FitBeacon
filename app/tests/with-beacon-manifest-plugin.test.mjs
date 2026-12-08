import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const { applyBeaconManifest } = require('../plugins/withBeaconManifest.cjs');

const ANDROID = 'xmlns:android';

function manifestWith(overrides = {}) {
  return {
    manifest: {
      $: { [ANDROID]: 'http://schemas.android.com/apk/res/android' },
      'uses-permission': [],
      'uses-permission-sdk-23': [],
      ...overrides,
    },
  };
}

const scanEntries = (xml) =>
  [...xml.manifest['uses-permission'], ...xml.manifest['uses-permission-sdk-23']].filter(
    (item) => item.$['android:name'] === 'android.permission.BLUETOOTH_SCAN',
  );

test('cria BLUETOOTH_SCAN com tools:remove e declara o namespace tools', () => {
  const result = applyBeaconManifest(manifestWith());

  assert.equal(result.manifest.$['xmlns:tools'], 'http://schemas.android.com/tools');
  assert.equal(scanEntries(result).length, 1);
  assert.equal(scanEntries(result)[0].$['tools:remove'], 'android:usesPermissionFlags');
  assert.equal(scanEntries(result)[0].$['android:usesPermissionFlags'], undefined);
});

test('remove a marca neverForLocation de uma entrada já criada pelo plugin do ble-plx', () => {
  const input = manifestWith({
    'uses-permission': [
      {
        $: {
          'android:name': 'android.permission.BLUETOOTH_SCAN',
          'android:usesPermissionFlags': 'neverForLocation',
          'tools:targetApi': '31',
        },
      },
    ],
  });
  const [entry] = scanEntries(applyBeaconManifest(input));

  assert.equal(entry.$['android:usesPermissionFlags'], undefined);
  assert.equal(entry.$['tools:remove'], 'android:usesPermissionFlags');
  assert.equal(entry.$['tools:targetApi'], '31');
});

test('garante a localização precisa e aproximada sem maxSdkVersion', () => {
  const input = manifestWith({
    'uses-permission-sdk-23': [
      { $: { 'android:name': 'android.permission.ACCESS_FINE_LOCATION', 'android:maxSdkVersion': '30' } },
    ],
  });
  const result = applyBeaconManifest(input);
  const location = result.manifest['uses-permission-sdk-23'];

  assert.ok(location.every((item) => item.$['android:maxSdkVersion'] === undefined));
  assert.deepEqual(
    location.map((item) => item.$['android:name']).sort(),
    ['android.permission.ACCESS_COARSE_LOCATION', 'android.permission.ACCESS_FINE_LOCATION'],
  );
});

test('é idempotente e preserva outros tokens de tools:remove', () => {
  const input = manifestWith({
    'uses-permission': [
      { $: { 'android:name': 'android.permission.BLUETOOTH_SCAN', 'tools:remove': 'android:maxSdkVersion' } },
    ],
  });
  const once = applyBeaconManifest(input);
  const snapshot = JSON.stringify(once);
  const twice = applyBeaconManifest(once);

  assert.equal(JSON.stringify(twice), snapshot);
  assert.equal(scanEntries(twice)[0].$['tools:remove'], 'android:maxSdkVersion,android:usesPermissionFlags');
});
