import { Linking, PermissionsAndroid, Platform } from 'react-native';
import * as Location from 'expo-location';
import type { BeaconPermissionSnapshot } from './types';

type AndroidPermission = (typeof PermissionsAndroid.PERMISSIONS)[keyof typeof PermissionsAndroid.PERMISSIONS];

/**
 * O Android só entrega anúncios de iBeacon ao app quando ele tem a permissão de
 * localização precisa e o serviço de localização está ligado, em TODAS as versões.
 * No Android 12 ou superior também são necessárias BLUETOOTH_SCAN e BLUETOOTH_CONNECT.
 * A marca "neverForLocation" foi removida do app.json porque ela faz o sistema
 * filtrar beacons. O FitBeacon não coleta nem envia a localização do aluno.
 */
export function androidBeaconPermissions(androidVersion: number): {
  required: AndroidPermission[];
  requested: AndroidPermission[];
} {
  const required: AndroidPermission[] = [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];

  if (androidVersion >= 31) {
    required.push(
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    );
  }

  // No Android 12+ a localização precisa deve ser pedida junto com a aproximada,
  // na mesma solicitação; senão o sistema ignora o pedido.
  const requested = [...required, PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION];

  return { required, requested };
}

let inFlight: Promise<BeaconPermissionSnapshot> | null = null;

/**
 * Pedidos simultâneos (por exemplo, o runtime global e a tela de diagnóstico) compartilham
 * a mesma solicitação: o Android não aceita duas janelas de permissão ao mesmo tempo.
 */
export function requestBeaconPermissions(): Promise<BeaconPermissionSnapshot> {
  if (!inFlight) {
    inFlight = requestBeaconPermissionsOnce().finally(() => {
      inFlight = null;
    });
  }

  return inFlight;
}

async function requestBeaconPermissionsOnce(): Promise<BeaconPermissionSnapshot> {
  if (Platform.OS !== 'android') {
    return {
      status: 'granted',
      locationServicesEnabled: null,
      message: null,
    };
  }

  const androidVersion = Number(Platform.Version);
  const locationServicesEnabled = await Location.hasServicesEnabledAsync();
  const { required, requested } = androidBeaconPermissions(androidVersion);
  const results = await PermissionsAndroid.requestMultiple(requested);
  const statuses = required.map((permission) => results[permission]);

  if (statuses.every((status) => status === PermissionsAndroid.RESULTS.GRANTED)) {
    return {
      status: 'granted',
      locationServicesEnabled,
      message: locationServicesEnabled
        ? null
        : 'Ative a localização do Android (nas configurações rápidas) para o app encontrar beacons. O FitBeacon não coleta nem envia a sua localização.',
    };
  }

  const permanentlyDenied = statuses.some(
    (status) => status === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
  );
  const fineLocationDenied =
    results[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] !==
    PermissionsAndroid.RESULTS.GRANTED;

  return {
    status: permanentlyDenied ? 'denied-permanently' : 'denied',
    locationServicesEnabled,
    message: permanentlyDenied
      ? 'A permissão foi negada permanentemente. Abra as configurações do app e autorize "Dispositivos próximos" e "Localização".'
      : fineLocationDenied
        ? 'Autorize a localização PRECISA e os dispositivos próximos para encontrar beacons. O FitBeacon não coleta nem envia a sua localização.'
        : 'Autorize os dispositivos próximos e a localização para procurar beacons.',
  };
}

export async function openAppSettings(): Promise<void> {
  await Linking.openSettings();
}

export async function openLocationSettings(): Promise<void> {
  if (Platform.OS === 'android') {
    await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
    return;
  }

  await Linking.openSettings();
}
