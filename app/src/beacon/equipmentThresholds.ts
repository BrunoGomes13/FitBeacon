import type { BeaconThresholdOverrides } from './config.ts';
import { normalizeBeaconUuid } from './ibeacon.ts';

type EquipmentBeaconSource = {
  beacon: {
    uuid: string;
    major: number;
    minor: number;
    rssiEnter: number;
    rssiExit: number;
  };
};

/**
 * Limiares de RSSI por equipamento, cadastrados no painel (Equipamentos > editar).
 * A máquina de estados consulta este registro a cada leitura; se o equipamento não tiver
 * valores válidos, ela usa os padrões de config.ts.
 */
export class EquipmentThresholdRegistry {
  private readonly byKey = new Map<string, BeaconThresholdOverrides>();

  get size(): number {
    return this.byKey.size;
  }

  setFromEquipments(equipments: readonly EquipmentBeaconSource[]): void {
    this.byKey.clear();

    for (const equipment of equipments) {
      const uuid = normalizeBeaconUuid(equipment.beacon.uuid);
      const { rssiEnter, rssiExit, major, minor } = equipment.beacon;

      if (
        !uuid ||
        !Number.isFinite(rssiEnter) ||
        !Number.isFinite(rssiExit) ||
        rssiExit >= rssiEnter
      ) {
        continue;
      }

      this.byKey.set(`${uuid}:${major}:${minor}`, { rssiEnter, rssiExit });
    }
  }

  get(beaconKey: string): BeaconThresholdOverrides | undefined {
    return this.byKey.get(beaconKey);
  }
}

export const equipmentThresholds = new EquipmentThresholdRegistry();
