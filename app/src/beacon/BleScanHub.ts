import type { BeaconAdapterState, BeaconProviderState } from './types';

/**
 * Um único BleManager e um único scan para o app inteiro.
 *
 * Por que isso existe: o runtime global do aluno e a tela de Diagnóstico criavam, cada um,
 * o seu BleManager e o seu scan. O react-native-ble-plx usa um cliente nativo compartilhado:
 * parar ou destruir o scan de um derrubava o do outro ("Busca interrompida"). Além disso o
 * Android ignora em silêncio mais de 5 inícios de scan em 30 s.
 */

export type BleAdvertisement = {
  manufacturerData: string | null;
  rssi: number | null;
  id: string | null;
  name: string | null;
};

export type BleScanListener = {
  onAdvertisement: (advertisement: BleAdvertisement) => void;
  onState: (state: BeaconProviderState) => void;
};

type BleErrorLike = { errorCode: number; message: string };
type BleDeviceLike = {
  id?: string | null;
  name?: string | null;
  localName?: string | null;
  manufacturerData?: string | null;
  rssi?: number | null;
};

export interface BleManagerLike {
  onStateChange(
    listener: (state: string) => void,
    emitCurrentState?: boolean,
  ): { remove: () => void };
  state(): Promise<string>;
  startDeviceScan(
    uuids: string[] | null,
    options: { allowDuplicates?: boolean; scanMode?: number } | null,
    listener: (error: BleErrorLike | null, device: BleDeviceLike | null) => void,
  ): Promise<void> | void;
  stopDeviceScan(): Promise<void> | void;
  destroy?(): Promise<void> | void;
}

export type BleModuleLike = {
  BleManager: new () => BleManagerLike;
  BleErrorCode: { LocationServicesDisabled: number };
  ScanMode: { LowLatency: number };
};

export type BleScanHubOptions = {
  loadModule?: () => Promise<BleModuleLike>;
  /** Tempo de espera antes de parar o scan quando ninguém mais está escutando. */
  idleStopDelayMs?: number;
  /** Máximo de inícios de scan na janela de 30 s (o Android bloqueia a partir de 5). */
  maxScanStartsPer30s?: number;
};

const SCAN_START_WINDOW_MS = 30_000;

export const LOCATION_SERVICES_DISABLED_MESSAGE =
  'Ative a localização do Android (nas configurações rápidas) para o app encontrar beacons. O FitBeacon não coleta nem envia a sua localização.';

function mapAdapterState(state: string): BeaconAdapterState {
  switch (state) {
    case 'PoweredOn':
      return 'poweredOn';
    case 'PoweredOff':
      return 'poweredOff';
    case 'Unauthorized':
      return 'unauthorized';
    case 'Unsupported':
      return 'unsupported';
    default:
      return 'unknown';
  }
}

function messageForAdapterState(state: BeaconAdapterState): string | null {
  switch (state) {
    case 'poweredOff':
      return 'Ative o Bluetooth para procurar beacons.';
    case 'unauthorized':
      return 'A permissão para usar o Bluetooth foi negada.';
    case 'unsupported':
      return 'Este dispositivo não oferece suporte a Bluetooth LE.';
    case 'error':
      return 'Não foi possível consultar o estado do Bluetooth.';
    case 'unknown':
    case 'poweredOn':
      return null;
  }
}

function describeError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

async function loadBleModule(): Promise<BleModuleLike> {
  return (await import('react-native-ble-plx')) as unknown as BleModuleLike;
}

export class BleScanHub {
  private readonly listeners = new Set<BleScanListener>();
  private readonly loadModule: () => Promise<BleModuleLike>;
  private readonly idleStopDelayMs: number;
  private readonly maxScanStarts: number;
  private module: BleModuleLike | null = null;
  private manager: BleManagerLike | null = null;
  private stateSubscription: { remove: () => void } | null = null;
  private scanning = false;
  private initializing = false;
  private generation = 0;
  private lastState: BeaconProviderState = { status: 'idle' };
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private scanStartTimes: number[] = [];
  private stopping: Promise<void> | null = null;

  constructor(options: BleScanHubOptions = {}) {
    this.loadModule = options.loadModule ?? loadBleModule;
    this.idleStopDelayMs = options.idleStopDelayMs ?? 3_000;
    this.maxScanStarts = options.maxScanStartsPer30s ?? 4;
  }

  get listenerCount(): number {
    return this.listeners.size;
  }

  get isScanning(): boolean {
    return this.scanning;
  }

  /** Começa a escutar. O scan inicia sozinho e é compartilhado entre todos os ouvintes. */
  subscribe(listener: BleScanListener): () => void {
    this.listeners.add(listener);
    this.cancelIdleStop();
    listener.onState(this.lastState);
    void this.ensureRunning();

    return () => {
      if (!this.listeners.delete(listener)) {
        return;
      }

      if (this.listeners.size === 0) {
        this.scheduleIdleStop();
      }
    };
  }

  /** Libera tudo (usado em testes e no encerramento total). */
  async dispose(): Promise<void> {
    this.cancelIdleStop();
    this.listeners.clear();
    await this.stopScan();
    this.stateSubscription?.remove();
    this.stateSubscription = null;

    const manager = this.manager;
    this.manager = null;

    if (manager?.destroy) {
      await manager.destroy();
    }
  }

  private emit(state: BeaconProviderState): void {
    this.lastState = state;

    for (const listener of [...this.listeners]) {
      try {
        listener.onState(state);
      } catch (error) {
        console.warn('Falha em um ouvinte do scan BLE.', {
          name: error instanceof Error ? error.name : 'UnknownError',
        });
      }
    }
  }

  private async ensureRunning(): Promise<void> {
    if (this.initializing || this.scanning) {
      return;
    }

    this.initializing = true;

    try {
      const module = this.module ?? (await this.loadModule());
      this.module = module;

      if (this.listeners.size === 0) {
        return;
      }

      if (!this.manager) {
        const manager = new module.BleManager();
        this.manager = manager;
        this.stateSubscription = manager.onStateChange((state) => {
          void this.handleAdapterState(state);
        }, true);
      } else {
        await this.handleAdapterState(await this.manager.state());
      }
    } catch (error) {
      this.emit({
        status: 'error',
        message: describeError(error, 'Não foi possível iniciar a busca por beacons.'),
      });
    } finally {
      this.initializing = false;
    }
  }

  private async handleAdapterState(rawState: string): Promise<void> {
    if (this.listeners.size === 0) {
      return;
    }

    const adapterState = mapAdapterState(rawState);

    if (adapterState === 'poweredOn') {
      await this.startScan();
      return;
    }

    const message = messageForAdapterState(adapterState);

    if (message) {
      await this.stopScan();
      this.emit(
        adapterState === 'poweredOff'
          ? { status: 'error', message, code: 'bluetooth-off' }
          : { status: 'error', message },
      );
    } else {
      this.emit({ status: 'idle' });
    }
  }

  private async startScan(): Promise<void> {
    const manager = this.manager;
    const module = this.module;

    if (this.scanning || !manager || !module || this.listeners.size === 0) {
      return;
    }

    this.scanning = true;
    const generation = ++this.generation;

    try {
      // Um stop em andamento precisa terminar antes do novo start, senão ele pararia o scan novo.
      await this.stopping;
      await this.waitForScanSlot();

      if (generation !== this.generation || this.listeners.size === 0) {
        this.scanning = false;
        return;
      }

      this.scanStartTimes.push(Date.now());
      this.emit({ status: 'scanning' });

      await manager.startDeviceScan(
        null,
        { allowDuplicates: true, scanMode: module.ScanMode.LowLatency },
        (error, device) => {
          if (generation !== this.generation) {
            return;
          }

          if (error) {
            this.scanning = false;
            this.emit({
              status: 'error',
              message:
                error.errorCode === module.BleErrorCode.LocationServicesDisabled
                  ? LOCATION_SERVICES_DISABLED_MESSAGE
                  : error.message,
            });
            return;
          }

          if (!device) {
            return;
          }

          const advertisement: BleAdvertisement = {
            manufacturerData: device.manufacturerData ?? null,
            rssi: device.rssi ?? null,
            id: device.id ?? null,
            name: device.name ?? device.localName ?? null,
          };

          for (const listener of [...this.listeners]) {
            try {
              listener.onAdvertisement(advertisement);
            } catch (listenerError) {
              console.warn('Falha ao processar uma leitura de beacon.', {
                name: listenerError instanceof Error ? listenerError.name : 'UnknownError',
              });
            }
          }
        },
      );
    } catch (error) {
      if (generation === this.generation) {
        this.scanning = false;
        this.emit({
          status: 'error',
          message: describeError(error, 'A busca por beacons foi interrompida.'),
        });
      }
    }
  }

  private stopScan(): Promise<void> {
    this.generation += 1;
    const wasScanning = this.scanning;
    this.scanning = false;
    const manager = this.manager;

    if (!manager || !wasScanning) {
      return this.stopping ?? Promise.resolve();
    }

    const run = async (): Promise<void> => {
      try {
        await manager.stopDeviceScan();
      } catch (error) {
        console.warn('Não foi possível interromper o scan BLE.', {
          name: error instanceof Error ? error.name : 'UnknownError',
        });
      }
    };
    const stopping: Promise<void> = run().finally(() => {
      if (this.stopping === stopping) {
        this.stopping = null;
      }
    });
    this.stopping = stopping;

    return stopping;
  }

  private async waitForScanSlot(): Promise<void> {
    const now = Date.now();
    this.scanStartTimes = this.scanStartTimes.filter(
      (startedAt) => now - startedAt < SCAN_START_WINDOW_MS,
    );

    if (this.scanStartTimes.length < this.maxScanStarts) {
      return;
    }

    const waitMs = SCAN_START_WINDOW_MS - (now - this.scanStartTimes[0]) + 50;
    await new Promise<void>((resolve) => {
      setTimeout(resolve, waitMs);
    });
  }

  private scheduleIdleStop(): void {
    this.cancelIdleStop();
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;

      if (this.listeners.size === 0) {
        void this.stopScan().then(() => {
          this.lastState = { status: 'idle' };
        });
      }
    }, this.idleStopDelayMs);
  }

  private cancelIdleStop(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }
}

let sharedHub: BleScanHub | null = null;

export function getBleScanHub(): BleScanHub {
  sharedHub ??= new BleScanHub();
  return sharedHub;
}
