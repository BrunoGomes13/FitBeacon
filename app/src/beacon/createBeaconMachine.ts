import { BeaconStateMachine } from './BeaconStateMachine.ts';
import { equipmentThresholds } from './equipmentThresholds.ts';

/** Máquina de estados com os limiares de RSSI de cada equipamento (painel) aplicados. */
export function createBeaconMachine(): BeaconStateMachine {
  return new BeaconStateMachine({
    thresholdsForEquipment: (beacon) => equipmentThresholds.get(beacon.key),
  });
}
