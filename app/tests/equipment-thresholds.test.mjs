import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBeaconMachine } from '../src/beacon/createBeaconMachine.ts';
import { EquipmentThresholdRegistry, equipmentThresholds } from '../src/beacon/equipmentThresholds.ts';

const uuid = 'fda50693-a4e2-4fb1-afcf-c6eb07647825';
const key = `${uuid}:10011:19641`;

function equipment(overrides = {}) {
  return { beacon: { uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 10011, minor: 19641, rssiEnter: -80, rssiExit: -90, ...overrides } };
}

function reading(rssi, observedAt) {
  return { key, uuid, major: 10011, minor: 19641, txPower: -55, rssi, observedAt };
}

test('o registro normaliza o UUID e ignora limiares inválidos', () => {
  const registry = new EquipmentThresholdRegistry();
  registry.setFromEquipments([
    equipment(),
    equipment({ minor: 2, rssiEnter: -80, rssiExit: -70 }),
    equipment({ minor: 3, rssiEnter: Number.NaN }),
    equipment({ uuid: 'não é uuid', minor: 4 }),
  ]);

  assert.equal(registry.size, 1);
  assert.deepEqual(registry.get(key), { rssiEnter: -80, rssiExit: -90 });
});

test('a máquina usa os limiares cadastrados no painel para o equipamento', () => {
  equipmentThresholds.setFromEquipments([equipment({ rssiEnter: -80, rssiExit: -90 })]);
  const machine = createBeaconMachine();
  let entered = false;

  for (let index = 0; index < 8; index += 1) {
    entered ||= machine.update(reading(-75, 1_000 + index * 500)).some((event) => event.type === 'zone-enter');
  }
  assert.equal(entered, true, '-75 dBm entra porque o limiar do equipamento é -80');

  equipmentThresholds.setFromEquipments([]);
  const defaultMachine = createBeaconMachine();
  let enteredByDefault = false;

  for (let index = 0; index < 8; index += 1) {
    enteredByDefault ||= defaultMachine.update(reading(-75, 1_000 + index * 500)).some((event) => event.type === 'zone-enter');
  }
  assert.equal(enteredByDefault, false, 'sem cadastro vale o padrão de -70 dBm');
});
