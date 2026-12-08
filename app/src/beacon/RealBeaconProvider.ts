import { Platform } from 'react-native';
import { getGymBeaconUuid } from './config';
import { getBleScanHub, type BleScanHub } from './BleScanHub';
import { createAdvertisementFilter } from './advertisementFilter';
import type {
  BeaconIdentity,
  BeaconProvider,
  BeaconProviderState,
  BeaconReading,
} from './types';

type KnownBeacon = Pick<BeaconIdentity, 'uuid' | 'major' | 'minor'>;

export type RealBeaconProviderOptions = {
  /**
   * undefined: usa o UUID da academia (EXPO_PUBLIC_BEACON_GYM_UUID).
   * null: aceita iBeacons de qualquer UUID (modo de diagnóstico; ignora o catálogo).
   * texto: usa esse UUID.
   */
  expectedUuid?: string | null;
  /**
   * Beacons cadastrados no catálogo da academia. É consultado a cada leitura: enquanto o
   * catálogo não carregou (API fora do ar, por exemplo) devolve undefined e vale o filtro
   * de UUID, de modo que o Bluetooth nunca depende da API para funcionar.
   */
  knownBeacons?: () => readonly KnownBeacon[] | undefined;
  hub?: BleScanHub;
};

/**
 * Provider do Bluetooth real. Usa o hub único de scan do app (um BleManager e um scan
 * compartilhados); cada provider é só um filtro de iBeacon sobre os anúncios recebidos.
 */
export class RealBeaconProvider implements BeaconProvider {
  readonly kind = 'real' as const;
  private readonly options: RealBeaconProviderOptions;
  private unsubscribe: (() => void) | null = null;

  constructor(options: RealBeaconProviderOptions = {}) {
    this.options = options;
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

    let fallbackUuid: string | undefined;

    try {
      fallbackUuid =
        this.options.expectedUuid === null
          ? undefined
          : (this.options.expectedUuid ?? getGymBeaconUuid());
    } catch (error) {
      onState({
        status: 'error',
        message: error instanceof Error ? error.message : 'Configuração de UUID inválida.',
      });
      return;
    }

    const hub = this.options.hub ?? getBleScanHub();

    const filter = createAdvertisementFilter({
      fallbackUuid,
      ignoreCatalog: this.options.expectedUuid === null,
      knownBeacons: this.options.knownBeacons,
    });

    this.unsubscribe = hub.subscribe({
      onAdvertisement: (advertisement) => {
        const beacon = filter(advertisement.manufacturerData);

        if (!beacon || advertisement.rssi === null) {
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
