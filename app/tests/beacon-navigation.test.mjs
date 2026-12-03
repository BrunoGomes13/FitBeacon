import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shouldNavigateToDetectedEquipment } from '../src/student/beaconNavigation.ts';

const beaconKey = 'gym-uuid:1:3';

test('beacon encontrado no catálogo ainda abre o equipamento quando veio do cache', () => {
  assert.equal(
    shouldNavigateToDetectedEquipment({
      pathname: '/home',
      currentEquipmentId: undefined,
      nextEquipmentId: 'equipment-a',
      lastOpenedBeaconKey: null,
      beaconKey,
    }),
    true,
  );
});

test('um beacon diferente troca o equipamento mesmo quando a tela de equipamento já está aberta', () => {
  assert.equal(
    shouldNavigateToDetectedEquipment({
      pathname: '/equipment',
      currentEquipmentId: 'equipment-a',
      nextEquipmentId: 'equipment-b',
      lastOpenedBeaconKey: 'gym-uuid:1:2',
      beaconKey,
    }),
    true,
  );
});

test('não redireciona repetidamente para o beacon já aberto', () => {
  assert.equal(
    shouldNavigateToDetectedEquipment({
      pathname: '/equipment',
      currentEquipmentId: 'equipment-a',
      nextEquipmentId: 'equipment-a',
      lastOpenedBeaconKey: beaconKey,
      beaconKey,
    }),
    false,
  );
});
