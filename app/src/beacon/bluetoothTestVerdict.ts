/**
 * Lógica pura da tela "Teste de Bluetooth": decide, em português, o que está impedindo o
 * app de enxergar o beacon. Fica fora da tela para poder ser testada sem celular.
 */

export type BluetoothTestPermissionRow = { label: string; granted: boolean };

export type BluetoothTestChecks = {
  androidVersion: number | null;
  permissions: BluetoothTestPermissionRow[];
  locationServices: boolean | null;
};

export type BluetoothTestHubState =
  | { status: 'idle' }
  | { status: 'scanning' }
  | { status: 'error'; message: string };

export type BluetoothTestDevice = {
  rssi: number;
  name: string | null;
  ibeacon: { uuid: string; major: number; minor: number } | null;
  /** Primeiros bytes dos dados do fabricante, em hexadecimal (diagnóstico). */
  manufacturerHex?: string | null;
};

export type BluetoothTestInput = {
  running: boolean;
  checks: BluetoothTestChecks | null;
  permissionMessage: string | null;
  hubState: BluetoothTestHubState;
  advertisements: number;
  ibeacons: number;
  devices: readonly BluetoothTestDevice[];
  elapsedMs: number;
  /** UUID configurado em EXPO_PUBLIC_BEACON_GYM_UUID (normalizado), se houver. */
  expectedUuid: string | null;
};

export type BluetoothTestVerdict = {
  level: 'idle' | 'ok' | 'warn' | 'error';
  title: string;
  detail: string;
};

const NO_SIGNAL_AFTER_MS = 8_000;
const START_TIMEOUT_MS = 6_000;

export function buildBluetoothVerdict(input: BluetoothTestInput): BluetoothTestVerdict {
  const { checks } = input;

  if (!input.running && !checks) {
    return {
      level: 'idle',
      title: 'Teste não iniciado',
      detail: 'Toque em "Iniciar teste". O Android vai pedir as permissões na primeira vez.',
    };
  }

  const missing = checks?.permissions.filter((row) => !row.granted) ?? [];

  if (missing.length > 0) {
    return {
      level: 'error',
      title: 'Falta permissão',
      detail: `${input.permissionMessage ?? 'Autorize as permissões abaixo.'} Faltando: ${missing
        .map((row) => row.label)
        .join(', ')}. Em "Localização", escolha a opção PRECISA.`,
    };
  }

  if (checks?.locationServices === false) {
    return {
      level: 'error',
      title: 'A localização do Android está desligada',
      detail:
        'O Android só entrega sinais de beacon com a Localização ligada. Ligue-a nas configurações rápidas. O FitBeacon não coleta nem envia a sua localização.',
    };
  }

  if (input.hubState.status === 'error') {
    return {
      level: 'error',
      title: 'A busca de Bluetooth falhou',
      detail: input.hubState.message,
    };
  }

  if (input.hubState.status !== 'scanning') {
    return input.elapsedMs >= START_TIMEOUT_MS
      ? {
          level: 'warn',
          title: 'A busca não começou',
          detail:
            'Passaram alguns segundos e o scan não iniciou. Desligue e ligue o Bluetooth, feche e abra o app e tente de novo.',
        }
      : { level: 'idle', title: 'Iniciando a busca...', detail: 'Aguarde alguns segundos.' };
  }

  if (input.advertisements === 0) {
    return input.elapsedMs >= NO_SIGNAL_AFTER_MS
      ? {
          level: 'warn',
          title: 'O scan está ligado, mas nenhum sinal chegou',
          detail:
            'Em 8 segundos o app não recebeu nenhum anúncio Bluetooth, nem de outros aparelhos. Tente: desligar e ligar o Bluetooth; Ajustes > Apps > FitBeacon > Bateria > Sem restrições; desativar o modo de economia de energia; reiniciar o celular.',
        }
      : { level: 'idle', title: 'Escutando...', detail: 'Aguarde alguns segundos.' };
  }

  if (input.ibeacons === 0) {
    const named = input.devices.find((device) => /beacon/i.test(device.name ?? ''));

    if (named) {
      return {
        level: 'warn',
        title: 'O beacon foi visto, mas não foi lido como iBeacon',
        detail: `O app recebe o sinal do beacon (${named.rssi} dBm), mas os dados do fabricante chegaram como ${named.manufacturerHex ?? 'vazios'} e não no formato iBeacon (4C000215...). Toque em "Copiar relatório" e me envie.`,
      };
    }

    const androidHint =
      (input.checks?.androidVersion ?? 0) >= 31
        ? ' Se o nRF Connect VÊ o beacon e o app não, o app instalado provavelmente ainda tem a marca neverForLocation no manifest (o Android 12+ esconde iBeacons nesse caso): rode "npm run check:manifest --workspace @fitbeacon/app -- --fix" e gere o app de novo com "npm run android --workspace @fitbeacon/app".'
        : '';

    return {
      level: 'warn',
      title: `Há ${input.advertisements} sinais Bluetooth, mas nenhum iBeacon`,
      detail:
        'O app recebe Bluetooth, mas o seu beacon não apareceu na lista. Um beacon conectado a algum app para de transmitir, e o Android mantém a conexão ativa mesmo depois de você fechar o app (veja a notificação do nRF Connect ou do Holy-IOT). Feche o app Holy-IOT e o nRF Connect, DESLIGUE E LIGUE O BLUETOOTH do celular, tire a bateria do beacon por 10 segundos, espere 15 segundos e chegue mais perto.' + androidHint,
    };
  }

  const beacons = input.devices.filter((device) => device.ibeacon !== null);
  const expected = input.expectedUuid;
  const match = expected ? beacons.find((device) => device.ibeacon?.uuid === expected) : undefined;

  if (expected && !match) {
    const seen = [...new Set(beacons.map((device) => device.ibeacon?.uuid.slice(0, 8)))].join(', ');
    return {
      level: 'warn',
      title: 'iBeacon encontrado, mas com UUID diferente do configurado',
      detail: `O UUID do .env (EXPO_PUBLIC_BEACON_GYM_UUID) começa com ${expected.slice(0, 8)}, e os iBeacons vistos começam com: ${seen}. Acerte o UUID no .env (e reinicie o Metro com --clear) ou no beacon.`,
    };
  }

  if (match?.ibeacon) {
    return {
      level: 'ok',
      title: 'Beacon da academia detectado',
      detail: `Major ${match.ibeacon.major}, Minor ${match.ibeacon.minor}, sinal ${match.rssi} dBm. O Bluetooth do app está funcionando. Se a tela do treino não abrir, confira se esse Major e Minor estão cadastrados no painel e se o sinal passa do limiar de entrada do equipamento.`,
    };
  }

  return {
    level: 'ok',
    title: 'iBeacon detectado',
    detail: `${beacons.length} iBeacon(s) recebido(s). Nenhum UUID foi configurado no .env para comparar.`,
  };
}

/** Relatório para copiar: sem nomes nem endereços de aparelhos de terceiros. */
export function buildBluetoothReport(input: BluetoothTestInput): string {
  const verdict = buildBluetoothVerdict(input);
  const beacons = input.devices.filter((device) => device.ibeacon !== null);
  const others = input.devices.length - beacons.length;
  const lines = [
    'FitBeacon - Teste de Bluetooth',
    `Resultado: ${verdict.title}`,
    `Detalhe: ${verdict.detail}`,
    `Android: ${input.checks?.androidVersion ?? 'desconhecido'}`,
    `Localização do Android ligada: ${
      input.checks?.locationServices === null || input.checks?.locationServices === undefined
        ? 'desconhecido'
        : input.checks.locationServices
          ? 'sim'
          : 'não'
    }`,
    ...(input.checks?.permissions ?? []).map(
      (row) => `Permissão ${row.label}: ${row.granted ? 'concedida' : 'NEGADA'}`,
    ),
    `Estado da busca: ${input.hubState.status}${
      input.hubState.status === 'error' ? ` (${input.hubState.message})` : ''
    }`,
    `Anúncios recebidos: ${input.advertisements}`,
    `iBeacons recebidos: ${input.ibeacons}`,
    `UUID esperado (.env): ${input.expectedUuid ?? 'não configurado'}`,
    ...beacons.map(
      (device) =>
        `iBeacon ${device.ibeacon?.uuid} Major ${device.ibeacon?.major} Minor ${device.ibeacon?.minor} RSSI ${device.rssi}`,
    ),
    `Outros aparelhos Bluetooth vistos: ${others}`,
    `Algum aparelho com "beacon" no nome visto: ${
      input.devices.some((device) => /beacon/i.test(device.name ?? '')) ? 'sim' : 'não'
    }`,
    ...appleFrames(input.devices),
  ];

  return lines.join('\n');
}

function appleFrames(devices: readonly BluetoothTestDevice[]): string[] {
  const prefixes = [
    ...new Set(
      devices
        .map((device) => device.manufacturerHex)
        .filter((hex): hex is string => typeof hex === 'string' && hex.startsWith('4C00'))
        .map((hex) => hex.slice(0, 12)),
    ),
  ].slice(0, 6);

  return prefixes.length > 0
    ? [`Dados do fabricante Apple (primeiros 6 bytes): ${prefixes.join(' ')}`]
    : ['Dados do fabricante Apple: nenhum visto'];
}

export type OpeningCatalogItem = {
  key: string;
  name: string;
  rssiEnter: number;
  rssiExit: number;
};

export type OpeningCatalog =
  | { status: 'idle' | 'loading' }
  | { status: 'ok'; items: readonly OpeningCatalogItem[] }
  | { status: 'error'; message: string };

export type OpeningCheck = { level: 'ok' | 'bad' | 'info'; text: string };

export type OpeningReport = { title: string; checks: OpeningCheck[] };

/**
 * Para cada iBeacon visto, responde: o app abriria o treino? Mostra o cadastro no painel,
 * o sinal contra o limiar de entrada e o consentimento (que só vale para registrar).
 */
export function buildOpeningReports(input: {
  devices: readonly (BluetoothTestDevice & { key?: string | null })[];
  catalog: OpeningCatalog;
  trackingConsent: boolean;
  defaultRssiEnter: number;
}): OpeningReport[] {
  return input.devices
    .filter((device) => device.ibeacon !== null)
    .slice(0, 3)
    .map((device) => {
      const beacon = device.ibeacon as { uuid: string; major: number; minor: number };
      const key = `${beacon.uuid}:${beacon.major}:${beacon.minor}`;
      const checks: OpeningCheck[] = [];
      let enter = input.defaultRssiEnter;

      if (input.catalog.status === 'ok') {
        const item = input.catalog.items.find((candidate) => candidate.key === key);

        if (item) {
          checks.push({ level: 'ok', text: `Cadastrado no painel como "${item.name}".` });

          if (Number.isFinite(item.rssiEnter) && item.rssiExit < item.rssiEnter) {
            enter = item.rssiEnter;
          }
        } else {
          checks.push({
            level: 'bad',
            text: `NÃO está cadastrado no painel: nenhum equipamento tem este UUID com Major ${beacon.major} e Minor ${beacon.minor}. O app ignora beacons sem cadastro. Cadastre em Equipamentos > editar (UUID, Major e Minor idênticos aos do beacon).`,
          });
        }
      } else if (input.catalog.status === 'error') {
        checks.push({
          level: 'info',
          text: `Não consegui carregar o catálogo da API (${input.catalog.message}). Sem catálogo vale só o UUID do .env, mas a tela do equipamento também precisa da API.`,
        });
      } else {
        checks.push({ level: 'info', text: 'Conferindo o cadastro no painel...' });
      }

      checks.push(
        device.rssi >= enter
          ? { level: 'ok', text: `Sinal atual ${device.rssi} dBm está acima do limiar de entrada (${enter} dBm).` }
          : {
              level: 'bad',
              text: `Sinal atual ${device.rssi} dBm está abaixo do limiar de entrada (${enter} dBm): chegue mais perto ou reduza o limiar no painel (Equipamentos > editar).`,
            },
      );

      checks.push(
        input.trackingConsent
          ? { level: 'ok', text: 'Consentimento ligado: o treino será registrado.' }
          : {
              level: 'info',
              text: 'Consentimento desligado: o treino abre, mas NÃO será salvo. Ligue em Perfil > Privacidade.',
            },
      );

      checks.push({
        level: 'info',
        text: 'Esta tela só mede o Bluetooth. O treino abre sozinho na tela Início (ou Equipamento/Treino): volte ao Início e aproxime-se.',
      });

      return {
        title: `Beacon Major ${beacon.major} / Minor ${beacon.minor}`,
        checks,
      };
    });
}
