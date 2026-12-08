import { useCallback, useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, Share, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { fetchGymEquipment } from '../src/api/services';
import { Button, Card } from '../src/components';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { getBleScanHub } from '../src/beacon/BleScanHub';
import {
  buildBluetoothReport,
  buildBluetoothVerdict,
  buildOpeningReports,
  type BluetoothTestChecks,
  type BluetoothTestHubState,
  type OpeningCatalog,
} from '../src/beacon/bluetoothTestVerdict';
import { DEFAULT_BEACON_THRESHOLDS, getGymBeaconUuid } from '../src/beacon/config';
import {
  getBeaconIdentityKey,
  manufacturerHexPrefix,
  parseIBeaconManufacturerData,
} from '../src/beacon/ibeacon';
import {
  androidBeaconPermissions,
  openAppSettings,
  openLocationSettings,
  requestBeaconPermissions,
} from '../src/beacon/permissions';
import { useAppStore } from '../src/state/store';
import { useTheme } from '../src/theme/ThemeProvider';

type SeenDevice = {
  id: string;
  name: string | null;
  rssi: number;
  seenAt: number;
  ibeacon: { uuid: string; major: number; minor: number } | null;
  manufacturerHex: string | null;
};

function permissionLabel(permission: string): string {
  switch (permission) {
    case PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION:
      return 'Localização precisa';
    case PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION:
      return 'Localização aproximada';
    case PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN:
      return 'Dispositivos próximos (buscar)';
    case PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT:
      return 'Dispositivos próximos (conectar)';
    default:
      return permission;
  }
}

async function readChecks(): Promise<BluetoothTestChecks> {
  if (Platform.OS !== 'android') {
    return { androidVersion: null, permissions: [], locationServices: null };
  }

  const androidVersion = Number(Platform.Version);
  const { required } = androidBeaconPermissions(androidVersion);
  const permissions = await Promise.all(
    required.map(async (permission) => ({
      label: permissionLabel(permission),
      granted: await PermissionsAndroid.check(permission),
    })),
  );

  return {
    androidVersion,
    permissions,
    locationServices: await Location.hasServicesEnabledAsync(),
  };
}

function readExpectedUuid(): string | null {
  try {
    return getGymBeaconUuid();
  } catch {
    return null;
  }
}

function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Erro desconhecido.';
}

export default function BluetoothTestScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [checks, setChecks] = useState<BluetoothTestChecks | null>(null);
  const [permissionMessage, setPermissionMessage] = useState<string | null>(null);
  const [hubState, setHubState] = useState<BluetoothTestHubState>({ status: 'idle' });
  const [devices, setDevices] = useState<SeenDevice[]>([]);
  const [totals, setTotals] = useState({ advertisements: 0, ibeacons: 0 });
  const [clock, setClock] = useState({ startedAt: 0, now: 0 });
  const [catalog, setCatalog] = useState<OpeningCatalog>({ status: 'idle' });
  const trackingConsent = useAppStore((state) => state.trackingConsent);
  const foundRef = useRef(new Map<string, SeenDevice>());
  const totalsRef = useRef({ advertisements: 0, ibeacons: 0 });
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = useCallback(() => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    setRunning(false);
  }, []);

  const start = useCallback(async () => {
    stop();
    foundRef.current.clear();
    totalsRef.current = { advertisements: 0, ibeacons: 0 };
    setDevices([]);
    setTotals({ advertisements: 0, ibeacons: 0 });
    setHubState({ status: 'idle' });
    const startedAt = Date.now();
    setClock({ startedAt, now: startedAt });
    setRunning(true);

    try {
      const permission = await requestBeaconPermissions();
      setPermissionMessage(permission.message);
      const current = await readChecks();
      setChecks(current);

      if (current.permissions.some((row) => !row.granted)) {
        setRunning(false);
        return;
      }
    } catch (error) {
      setPermissionMessage(errorText(error));
      setRunning(false);
      return;
    }

    setCatalog({ status: 'loading' });
    void fetchGymEquipment()
      .then((equipments) => {
        setCatalog({
          status: 'ok',
          items: equipments.flatMap((equipment) => {
            const key = getBeaconIdentityKey(equipment.beacon);
            return key
              ? [
                  {
                    key,
                    name: equipment.name,
                    rssiEnter: equipment.beacon.rssiEnter,
                    rssiExit: equipment.beacon.rssiExit,
                  },
                ]
              : [];
          }),
        });
      })
      .catch((error: unknown) => setCatalog({ status: 'error', message: errorText(error) }));

    unsubscribeRef.current = getBleScanHub().subscribe({
      onAdvertisement: (advertisement) => {
        if (advertisement.rssi === null) return;

        const beacon = parseIBeaconManufacturerData(advertisement.manufacturerData);
        const id = advertisement.id ?? advertisement.name ?? 'sem-id';
        const previous = foundRef.current.get(id);
        totalsRef.current.advertisements += 1;
        if (beacon) totalsRef.current.ibeacons += 1;

        foundRef.current.set(id, {
          id,
          name: advertisement.name ?? previous?.name ?? null,
          rssi: advertisement.rssi,
          seenAt: Date.now(),
          ibeacon: beacon
            ? { uuid: beacon.uuid, major: beacon.major, minor: beacon.minor }
            : (previous?.ibeacon ?? null),
          manufacturerHex:
            manufacturerHexPrefix(advertisement.manufacturerData) ?? previous?.manufacturerHex ?? null,
        });
      },
      onState: setHubState,
    });

    timerRef.current = setInterval(() => {
      const now = Date.now();
      setClock((current) => ({ ...current, now }));
      setTotals({ ...totalsRef.current });
      setDevices(
        [...foundRef.current.values()]
          .filter((device) => now - device.seenAt < 10_000)
          .sort((a, b) => (b.ibeacon ? 1 : 0) - (a.ibeacon ? 1 : 0) || b.rssi - a.rssi)
          .slice(0, 15),
      );
    }, 700);
  }, [stop]);

  useEffect(() => stop, [stop]);

  const input = {
    running,
    checks,
    permissionMessage,
    hubState,
    advertisements: totals.advertisements,
    ibeacons: totals.ibeacons,
    devices,
    elapsedMs: clock.now - clock.startedAt,
    expectedUuid: readExpectedUuid(),
  };
  const verdict = buildBluetoothVerdict(input);
  const openingReports = buildOpeningReports({
    devices,
    catalog,
    trackingConsent,
    defaultRssiEnter: DEFAULT_BEACON_THRESHOLDS.rssiEnter,
  });
  const verdictColor =
    verdict.level === 'ok'
      ? theme.colors.success
      : verdict.level === 'error'
        ? theme.colors.error
        : verdict.level === 'warn'
          ? theme.colors.warning
          : theme.colors.text;
  const body = {
    color: theme.colors.secondary,
    fontFamily: theme.typography.fontFamily.regular,
    fontSize: theme.typography.fontSize.sm,
    lineHeight: theme.typography.lineHeight.md,
  } as const;

  const copyReport = async (): Promise<void> => {
    await Share.share({
      message: buildBluetoothReport(input),
      title: 'Teste de Bluetooth do FitBeacon',
    });
  };

  return (
    <ScreenContainer>
      <Button
        accessibilityLabel="Voltar"
        label="Voltar"
        onPress={() => router.back()}
        variant="ghost"
      />
      <Text
        accessibilityRole="header"
        style={{
          color: theme.colors.text,
          fontFamily: theme.typography.fontFamily.bold,
          fontSize: theme.typography.fontSize['3xl'],
          lineHeight: theme.typography.lineHeight['3xl'],
        }}
      >
        Teste de Bluetooth
      </Text>
      <Text style={body}>
        Mostra, passo a passo, o que impede o app de ver o beacon. Feche o app do Holy-IOT e o
        nRF Connect antes de começar.
      </Text>

      <Card>
        <Text
          accessibilityLiveRegion="polite"
          style={{
            color: verdictColor,
            fontFamily: theme.typography.fontFamily.semiBold,
            fontSize: theme.typography.fontSize.lg,
            lineHeight: theme.typography.lineHeight.lg,
          }}
        >
          {verdict.title}
        </Text>
        <Text style={body}>{verdict.detail}</Text>
        <Button
          accessibilityLabel={running ? 'Parar o teste de Bluetooth' : 'Iniciar o teste de Bluetooth'}
          label={running ? 'Parar teste' : 'Iniciar teste'}
          onPress={() => {
            if (running) {
              stop();
            } else {
              void start();
            }
          }}
        />
        {checks?.permissions.some((row) => !row.granted) ? (
          <Button
            accessibilityLabel="Abrir as configurações do app para autorizar as permissões"
            label="Abrir configurações do app"
            onPress={() => void openAppSettings()}
            variant="secondary"
          />
        ) : null}
        {checks?.locationServices === false ? (
          <Button
            accessibilityLabel="Abrir as configurações de localização do Android"
            label="Ligar a localização do Android"
            onPress={() => void openLocationSettings()}
            variant="secondary"
          />
        ) : null}
      </Card>

      <Card>
        <Text
          style={{
            color: theme.colors.text,
            fontFamily: theme.typography.fontFamily.semiBold,
            fontSize: theme.typography.fontSize.lg,
          }}
        >
          Verificações
        </Text>
        {checks ? (
          <>
            <Text style={body}>Android: {checks.androidVersion ?? 'desconhecido'}</Text>
            {checks.permissions.map((row) => (
              <Text key={row.label} style={{ ...body, color: row.granted ? theme.colors.success : theme.colors.error }}>
                {row.granted ? '✅' : '❌'} {row.label}
              </Text>
            ))}
            <Text
              style={{
                ...body,
                color:
                  checks.locationServices === false ? theme.colors.error : theme.colors.success,
              }}
            >
              {checks.locationServices === false ? '❌' : '✅'} Localização do Android ligada
            </Text>
          </>
        ) : (
          <Text style={body}>Ainda não verificado.</Text>
        )}
      </Card>

      <Card>
        <Text
          style={{
            color: theme.colors.text,
            fontFamily: theme.typography.fontFamily.semiBold,
            fontSize: theme.typography.fontSize.lg,
          }}
        >
          Busca
        </Text>
        <Text style={body}>
          Estado:{' '}
          {hubState.status === 'scanning'
            ? 'procurando'
            : hubState.status === 'error'
              ? `erro: ${hubState.message}`
              : 'parado'}
        </Text>
        <Text style={body}>
          Anúncios recebidos: {totals.advertisements} · iBeacons: {totals.ibeacons}
        </Text>
        <Text style={body}>UUID esperado (.env): {readExpectedUuid() ?? 'inválido ou ausente'}</Text>
      </Card>

      {openingReports.length > 0 ? (
        <Card>
          <Text
            style={{
              color: theme.colors.text,
              fontFamily: theme.typography.fontFamily.semiBold,
              fontSize: theme.typography.fontSize.lg,
            }}
          >
            O treino abriria?
          </Text>
          {openingReports.map((report) => (
            <View key={report.title}>
              <Text style={{ ...body, color: theme.colors.text }}>{report.title}</Text>
              {report.checks.map((check) => (
                <Text
                  key={check.text}
                  style={{
                    ...body,
                    color:
                      check.level === 'ok'
                        ? theme.colors.success
                        : check.level === 'bad'
                          ? theme.colors.error
                          : theme.colors.secondary,
                  }}
                >
                  {check.level === 'ok' ? '✅ ' : check.level === 'bad' ? '❌ ' : 'ℹ️ '}
                  {check.text}
                </Text>
              ))}
            </View>
          ))}
        </Card>
      ) : null}

      <Card>
        <Text
          style={{
            color: theme.colors.text,
            fontFamily: theme.typography.fontFamily.semiBold,
            fontSize: theme.typography.fontSize.lg,
          }}
        >
          Dispositivos vistos agora
        </Text>
        {devices.length === 0 ? <Text style={body}>Nenhum ainda.</Text> : null}
        {devices.map((device) => (
          <View key={device.id}>
            <Text
              style={{
                ...body,
                color: device.ibeacon ? theme.colors.text : theme.colors.secondary,
              }}
            >
              {device.ibeacon
                ? `iBeacon ${device.name ?? ''} · ${device.rssi} dBm · ${device.ibeacon.uuid.slice(0, 8)}… Major ${device.ibeacon.major} Minor ${device.ibeacon.minor}`
                : `${device.name ?? 'sem nome'} · ${device.rssi} dBm · não é iBeacon${device.manufacturerHex ? ` · fab. ${device.manufacturerHex}` : ''}`}
            </Text>
          </View>
        ))}
        <Button
          accessibilityLabel="Compartilhar o relatório do teste de Bluetooth"
          label="Copiar relatório"
          onPress={() => void copyReport()}
          variant="secondary"
        />
      </Card>
    </ScreenContainer>
  );
}
