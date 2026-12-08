import type { BeaconAdvertisement, BeaconIdentity } from './types';
import {
  getBeaconIdentityKey,
  isRegisteredBeacon,
  parseIBeaconManufacturerData,
} from './ibeacon.ts';

type KnownBeacon = Pick<BeaconIdentity, 'uuid' | 'major' | 'minor'>;

export type AdvertisementFilterOptions = {
  /** UUID aceito quando não há catálogo. undefined aceita qualquer UUID. */
  fallbackUuid: string | undefined;
  /** Diagnóstico "qualquer UUID": ignora o catálogo. */
  ignoreCatalog: boolean;
  /** Beacons cadastrados; undefined ou vazio enquanto o catálogo não carregou. */
  knownBeacons?: () => readonly KnownBeacon[] | undefined;
};

/**
 * Decide se um anúncio Bluetooth é um iBeacon que interessa ao app. Com catálogo carregado,
 * aceita só os beacons cadastrados (qualquer UUID); sem catálogo, usa o UUID da academia.
 */
export function createAdvertisementFilter(
  options: AdvertisementFilterOptions,
): (manufacturerData: string | null | undefined) => BeaconAdvertisement | null {
  let source: readonly KnownBeacon[] | undefined;
  let keys: ReadonlySet<string> | undefined;

  const currentKeys = (): ReadonlySet<string> | undefined => {
    if (options.ignoreCatalog) return undefined;

    const list = options.knownBeacons?.();
    if (!list || list.length === 0) return undefined;

    if (list !== source) {
      source = list;
      keys = new Set(list.map(getBeaconIdentityKey).filter((key): key is string => key !== null));
    }

    return keys;
  };

  return (manufacturerData) => {
    const known = currentKeys();
    const beacon = parseIBeaconManufacturerData(manufacturerData, known ? undefined : options.fallbackUuid);

    if (!beacon || (known !== undefined && !isRegisteredBeacon(beacon, known))) {
      return null;
    }

    return beacon;
  };
}
