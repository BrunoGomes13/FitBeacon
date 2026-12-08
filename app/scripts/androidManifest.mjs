/**
 * Verificação (e correção) do AndroidManifest para iBeacon.
 *
 * Duas armadilhas fazem o Android 12+ esconder iBeacons do app:
 *  1) o manifest da PRÓPRIA biblioteca react-native-ble-plx declara BLUETOOTH_SCAN com
 *     usesPermissionFlags="neverForLocation", e o Android reintroduz essa marca no build a
 *     menos que o manifest do app a remova com tools:remove="android:usesPermissionFlags";
 *  2) a pasta app/android é GERADA e o `expo run:android` não a regera quando ela já existe,
 *     então mudanças no app.json não chegam ao manifest nativo.
 */

const PERMISSION_TAG = /<uses-permission(?:-sdk-23)?\b[^>]*>/g;
const MANIFEST_OPEN = /<manifest\b[^>]*>/;
const TOOLS_NAMESPACE = 'xmlns:tools="http://schemas.android.com/tools"';
const REMOVE_FLAGS = 'android:usesPermissionFlags';

function attribute(tag, name) {
  return tag.match(new RegExp(`${name}="([^"]*)"`))?.[1];
}

function removesFlags(tag) {
  return (attribute(tag, 'tools:remove') ?? '')
    .split(',')
    .map((token) => token.trim())
    .includes(REMOVE_FLAGS);
}

function withAttribute(tag, name, value) {
  const existing = attribute(tag, name);

  if (existing !== undefined) {
    const tokens = existing
      .split(',')
      .map((token) => token.trim())
      .filter(Boolean);
    if (!tokens.includes(value)) tokens.push(value);
    return tag.replace(new RegExp(`${name}="[^"]*"`), `${name}="${tokens.join(',')}"`);
  }

  return tag.replace(/\s*(\/?)>$/, (_whole, slash) => ` ${name}="${value}"${slash ? '/' : ''}>`);
}

function ensureToolsNamespace(xml) {
  const open = xml.match(MANIFEST_OPEN)?.[0];

  if (!open || open.includes('xmlns:tools=')) return xml;

  return xml.replace(MANIFEST_OPEN, open.replace(/\s*>$/, ` ${TOOLS_NAMESPACE}>`));
}

export function analyzeManifest(xml, { merged = false } = {}) {
  const problems = [];
  const tags = [...xml.matchAll(PERMISSION_TAG)].map((match) => match[0]);
  const named = (permission) => tags.filter((tag) => attribute(tag, 'android:name') === permission);
  const scan = named('android.permission.BLUETOOTH_SCAN');

  if (scan.some((tag) => (attribute(tag, 'android:usesPermissionFlags') ?? '').includes('neverForLocation'))) {
    problems.push({
      code: 'never-for-location',
      message:
        'BLUETOOTH_SCAN está com neverForLocation: no Android 12+ o sistema esconde os iBeacons do app.',
    });
  }

  if (!merged) {
    if (scan.length === 0) {
      problems.push({
        code: 'scan-missing',
        message: 'BLUETOOTH_SCAN não está declarada no manifest de origem.',
      });
    } else if (!scan.every(removesFlags)) {
      problems.push({
        code: 'missing-tools-remove',
        message:
          'BLUETOOTH_SCAN precisa de tools:remove="android:usesPermissionFlags": o manifest da biblioteca de Bluetooth traz neverForLocation e o build o reintroduz.',
      });
    }

    const open = xml.match(MANIFEST_OPEN)?.[0] ?? '';

    if (/\stools:/.test(xml) && !open.includes('xmlns:tools=')) {
      problems.push({
        code: 'missing-tools-namespace',
        message: 'O manifest usa tools: sem declarar xmlns:tools.',
      });
    }
  }

  const fine = named('android.permission.ACCESS_FINE_LOCATION');

  if (merged && fine.length === 0) {
    problems.push({
      code: 'fine-location-missing',
      message: 'ACCESS_FINE_LOCATION não está declarada no app.',
    });
  }

  if (fine.length > 0 && fine.every((tag) => attribute(tag, 'android:maxSdkVersion') !== undefined)) {
    problems.push({
      code: 'fine-location-max-sdk',
      message:
        'ACCESS_FINE_LOCATION tem maxSdkVersion: no Android 12+ a localização precisa não é declarada.',
    });
  }

  return problems;
}

export function fixManifest(xml) {
  let fixed = xml.replace(PERMISSION_TAG, (tag) => {
    const name = attribute(tag, 'android:name');

    if (name === 'android.permission.BLUETOOTH_SCAN') {
      const withoutFlag = tag.replace(
        /(\s+)android:usesPermissionFlags="([^"]*)"/,
        (_whole, space, value) => {
          const rest = value
            .split('|')
            .filter((flag) => flag.trim() !== 'neverForLocation')
            .join('|');
          return rest ? `${space}android:usesPermissionFlags="${rest}"` : '';
        },
      );

      return withAttribute(withoutFlag, 'tools:remove', REMOVE_FLAGS);
    }

    if (
      name === 'android.permission.ACCESS_FINE_LOCATION' ||
      name === 'android.permission.ACCESS_COARSE_LOCATION'
    ) {
      return tag.replace(/\s+android:maxSdkVersion="[^"]*"/, '');
    }

    return tag;
  });

  const hasScan = [...fixed.matchAll(PERMISSION_TAG)].some(
    (match) => attribute(match[0], 'android:name') === 'android.permission.BLUETOOTH_SCAN',
  );

  if (!hasScan) {
    const line = `  <uses-permission android:name="android.permission.BLUETOOTH_SCAN" tools:remove="${REMOVE_FLAGS}" tools:targetApi="31"/>\n`;

    fixed = /<application\b/.test(fixed)
      ? fixed.replace(/(\s*)<application\b/, `\n${line}$1<application`)
      : fixed.replace(/<\/manifest>/, `${line}</manifest>`);
  }

  return /\stools:/.test(fixed) ? ensureToolsNamespace(fixed) : fixed;
}
