import console from 'node:console';
import { copyFileSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { analyzeManifest, fixManifest } from './androidManifest.mjs';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const androidRoot = join(appRoot, 'android');
const shouldFix = process.argv.includes('--fix');

function findMergedManifests(directory, found = []) {
  if (!existsSync(directory)) return found;

  for (const name of readdirSync(directory)) {
    const path = join(directory, name);

    if (statSync(path).isDirectory()) {
      findMergedManifests(path, found);
    } else if (name === 'AndroidManifest.xml' && /merged_manifest|packaged_manifest/.test(path)) {
      found.push(path);
    }
  }

  return found;
}

if (!existsSync(androidRoot)) {
  console.log('Sem pasta app/android: o próximo build vai gerar o manifest a partir do app.json.');
  process.exit(0);
}

let exitCode = 0;
const source = join(androidRoot, 'app', 'src', 'main', 'AndroidManifest.xml');

if (existsSync(source)) {
  let xml = readFileSync(source, 'utf8');
  let problems = analyzeManifest(xml);

  if (problems.length > 0 && shouldFix) {
    copyFileSync(source, `${source}.bak`);
    xml = fixManifest(xml);
    writeFileSync(source, xml);
    console.log('Manifest corrigido (cópia da versão antiga em AndroidManifest.xml.bak).');
    problems = analyzeManifest(xml);
  }

  if (problems.length === 0) {
    console.log('OK  manifest de origem: sem neverForLocation e sem limite de versão na localização.');
  } else {
    exitCode = 1;
    for (const problem of problems) console.log(`ERRO  manifest de origem: ${problem.message}`);
    console.log('      Corrija com: npm run check:manifest --workspace @fitbeacon/app -- --fix');
  }
} else {
  console.log('Aviso: manifest de origem não encontrado em app/android/app/src/main.');
}

for (const manifest of findMergedManifests(join(androidRoot, 'app', 'build'))) {
  const problems = analyzeManifest(readFileSync(manifest, 'utf8'), { merged: true });
  const shortName = manifest.replace(appRoot, '');

  if (problems.length === 0) {
    console.log(`OK  build anterior: ${shortName}`);
  } else {
    if (!shouldFix) exitCode = 1;
    for (const problem of problems) {
      console.log(`AVISO  build anterior (${shortName}): ${problem.message}`);
    }
    console.log('       O app instalado foi gerado com esse manifest: gere o app de novo (npm run android).');
  }
}

process.exit(exitCode);
