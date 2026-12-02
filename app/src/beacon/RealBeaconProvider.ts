import { Platform } from 'react-native';
import { getGymBeaconUuid } from './config';
import { getBleScanHub, type BleScanHub } from './BleScanHub';
import {
  getBeaconIdentityKey,
  isRegisteredBeacon,
  parseIBeaconManufacturerData,
} from './ibeacon';
import type { BeaconProvider, BeaconProviderState, BeaconReading } from './types';
import type { BeaconIdentity } from './types';

export type RealBeaconProviderOptions = {
  /**
   * undefined: usa o UUID da academia (EXPO_PUBLIC_BEACON_GYM_UUID).
   * null: aceita iBeacons de qualquer UUID (modo de diagnóstico).
   * texto: usa esse UUID.
   */
  expectedUuid?: string | null;
   /** Quando fornecido, aceita somente os iBeacons cadastrados no catálogo da academia. */
   knownBeacons?: readonly Pick<BeaconIdentity, 'uuid' | 'major' | 'minor'>[];
  hub?: BleScanHub;
};

/**
 * Provider do Bluetooth real. Usa o hub único de scan do app (um BleManager e um scan
 * compartilhados); cada provider é só um filtro de iBeacon sobre os anúncios recebidos.
 */
export class RealBeaconProvider implements BeaconProvider {
  readonly kind = 'real' as const;
  private readonly options: RealBeaconProviderOptions;
  private readonly knownBeaconKeys: ReadonlySet<string> | undefined;
  private unsubscribe: (() => void) | null = null;

  constructor(options: RealBeaconProviderOptions = {}) {
    this.options = options;
    this.knownBeaconKeys =
      options.knownBeacons === undefined
        ? undefined
        : new Set(
            options.knownBeacons
              .map(getBeaconIdentityKey)
              .filter((key): key is string => key !== null),
          );
  }

  async start(
    onReading: (reading: BeaconReading) => void,
    onState: (state: BeaconProviderState) => void,
  ): Promise<void> {
    if (this.unsubscribe) {
      onState({ status: 'error', message: 'Encerre a busca atual antes de iniciar outra.' });
      return;
    }

    if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
      onState({
        status: 'error',
        message: 'A busca por Bluetooth está disponível apenas no app móvel.',
      });
      return;
    }

    let expectedUuid: string | undefined;

    try {
      expectedUuid = this.knownBeaconKeys
        ? undefined
        : this.options.expectedUuid === null
          ? undefined
          : (this.options.expectedUuid ?? getGymBeaconUuid());
    } catch (error) {
      onState({
        status: 'error',
        message:
          error instanceof Error ? error.message : 'Configuração de UUID inválida.',
      });
      return;
    }

    const hub = this.options.hub ?? getBleScanHub();

    this.unsubscribe = hub.subscribe({
      onAdvertisement: (advertisement) => {
        const beacon = parseIBeaconManufacturerData(
          advertisement.manufacturerData,
          expectedUuid,
        );

        if (
          !beacon ||
          advertisement.rssi === null ||
          (this.knownBeaconKeys !== undefined &&
            !isRegisteredBeacon(beacon, this.knownBeaconKeys))
        ) {
          return;
        }

        onReading({
          ...beacon,
          rssi: advertisement.rssi,
          observedAt: Date.now(),
        });
      },
      onState,
    });
  }

  async stop(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }
}
