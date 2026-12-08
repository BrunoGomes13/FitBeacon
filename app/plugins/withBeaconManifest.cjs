/* global module, require */
/**
 * Config plugin do FitBeacon: garante, em TODO prebuild, que o Android 12+ entregue iBeacons.
 *
 * O manifest da biblioteca react-native-ble-plx declara BLUETOOTH_SCAN com
 * usesPermissionFlags="neverForLocation" e o Android reintroduz essa marca no build,
 * a menos que o manifest do app a remova com tools:remove. Este plugin faz isso e
 * garante a localização precisa sem limite de versão. É idempotente e independe da
 * ordem em que o plugin do ble-plx roda.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { withAndroidManifest } = require('expo/config-plugins');

const SCAN = 'android.permission.BLUETOOTH_SCAN';
const LOCATION = ['android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_COARSE_LOCATION'];
const REMOVE_FLAGS = 'android:usesPermissionFlags';

function applyBeaconManifest(androidManifest) {
  const manifest = androidManifest.manifest;
  manifest.$ = manifest.$ ?? {};
  manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';

  for (const key of ['uses-permission', 'uses-permission-sdk-23']) {
    if (!Array.isArray(manifest[key])) manifest[key] = [];
  }

  const named = (name) =>
    ['uses-permission', 'uses-permission-sdk-23']
      .flatMap((key) => manifest[key])
      .filter((item) => item.$ && item.$['android:name'] === name);

  if (named(SCAN).length === 0) {
    manifest['uses-permission'].push({ $: { 'android:name': SCAN, 'tools:targetApi': '31' } });
  }

  for (const item of named(SCAN)) {
    delete item.$['android:usesPermissionFlags'];
    const tokens = (item.$['tools:remove'] ?? '')
      .split(',')
      .map((token) => token.trim())
      .filter(Boolean);
    if (!tokens.includes(REMOVE_FLAGS)) tokens.push(REMOVE_FLAGS);
    item.$['tools:remove'] = tokens.join(',');
  }

  for (const name of LOCATION) {
    if (named(name).length === 0) {
      manifest['uses-permission-sdk-23'].push({ $: { 'android:name': name } });
    }

    for (const item of named(name)) {
      delete item.$['android:maxSdkVersion'];
    }
  }

  return androidManifest;
}

function withBeaconManifest(config) {
  return withAndroidManifest(config, (modConfig) => {
    modConfig.modResults = applyBeaconManifest(modConfig.modResults);
    return modConfig;
  });
}

module.exports = withBeaconManifest;
module.exports.applyBeaconManifest = applyBeaconManifest;
