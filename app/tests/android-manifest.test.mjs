import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeManifest, fixManifest } from '../scripts/androidManifest.mjs';

// Como o plugin do ble-plx gera o manifest com neverForLocation: true.
const OLD_MANIFEST = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30"/>
  <uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30"/>
  <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" android:maxSdkVersion="30"/>
  <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="30"/>
  <uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation"/>
  <uses-permission android:name="android.permission.BLUETOOTH_CONNECT"/>
  <application android:label="FitBeacon"/>
</manifest>`;

test('detecta neverForLocation, a falta do tools:remove e a localização limitada ao Android 11', () => {
  const codes = analyzeManifest(OLD_MANIFEST).map((problem) => problem.code);

  assert.deepEqual(codes.sort(), ['fine-location-max-sdk', 'missing-tools-remove', 'never-for-location']);
});

test('tirar só a marca não basta: sem tools:remove a biblioteca do ble-plx a reintroduz no build', () => {
  const onlyFlagRemoved = OLD_MANIFEST.replace(' android:usesPermissionFlags="neverForLocation"', '');
  const codes = analyzeManifest(onlyFlagRemoved).map((problem) => problem.code);

  assert.ok(codes.includes('missing-tools-remove'));
});

test('a correção remove só o que atrapalha o iBeacon', () => {
  const fixed = fixManifest(OLD_MANIFEST);

  assert.deepEqual(analyzeManifest(fixed), []);
  assert.doesNotMatch(fixed, /neverForLocation/);
  assert.match(
    fixed,
    /<uses-permission android:name="android.permission.BLUETOOTH_SCAN" tools:remove="android:usesPermissionFlags"\/>/,
  );
  assert.match(fixed, /<manifest [^>]*xmlns:tools="http:\/\/schemas.android.com\/tools"/);
  assert.match(fixed, /<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"\/>/);
  assert.match(fixed, /<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"\/>/);
  assert.match(fixed, /BLUETOOTH" android:maxSdkVersion="30"/, 'não mexe nas permissões legadas');
  assert.match(fixed, /BLUETOOTH_CONNECT"\/>/);
});

test('a correção é idempotente', () => {
  const once = fixManifest(OLD_MANIFEST);

  assert.equal(fixManifest(once), once);
});

test('mantém outras flags quando neverForLocation vem junto com elas', () => {
  const xml =
    '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation|outraFlag"/>';

  assert.equal(
    fixManifest(xml),
    '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="outraFlag" tools:remove="android:usesPermissionFlags"/>',
  );
});

test('manifest mesclado sem localização precisa é apontado; o de origem não exige', () => {
  const xml = '<uses-permission android:name="android.permission.BLUETOOTH_SCAN"/>';

  assert.deepEqual(
    analyzeManifest(xml).map((problem) => problem.code),
    ['missing-tools-remove'],
  );
  assert.deepEqual(
    analyzeManifest(xml, { merged: true }).map((problem) => problem.code),
    ['fine-location-missing'],
  );
});

test('uma declaração sem limite de versão basta (a do expo-location vence a do ble-plx)', () => {
  const xml = `
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" android:maxSdkVersion="30"/>
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"/>`;

  assert.deepEqual(analyzeManifest(xml, { merged: true }), []);
});

test('adiciona BLUETOOTH_SCAN com tools:remove quando ela não existe no manifest de origem', () => {
  const xml = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET"/>
  <application android:label="FitBeacon"/>
</manifest>`;
  const fixed = fixManifest(xml);

  assert.deepEqual(analyzeManifest(fixed), []);
  assert.match(fixed, /BLUETOOTH_SCAN" tools:remove="android:usesPermissionFlags" tools:targetApi="31"\/>/);
  assert.ok(fixed.indexOf('BLUETOOTH_SCAN') < fixed.indexOf('<application'));
});

test('manifest já certo (tools:remove e namespace) não tem problemas', () => {
  const xml = `<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">
  <uses-permission android:name="android.permission.BLUETOOTH_SCAN" tools:remove="android:usesPermissionFlags" tools:targetApi="31"/>
  <uses-permission-sdk-23 android:name="android.permission.ACCESS_FINE_LOCATION"/>
</manifest>`;

  assert.deepEqual(analyzeManifest(xml), []);
  assert.equal(fixManifest(xml), xml);
});
