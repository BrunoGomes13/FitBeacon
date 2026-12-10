import type { Equipment } from '../api/schemas';

export function shouldShowNearbyEquipmentBanner(
  equipment: Equipment | null,
  bluetoothIsOn = true,
): equipment is Equipment {
  return equipment !== null && bluetoothIsOn;
}

export function shouldShowNearbyEquipmentPrompt(
  pathname: string,
  equipmentOpenedAutomatically = false,
): boolean {
  if (pathname === '/equipment' && equipmentOpenedAutomatically) return false;

  return [
    '/equipment-list',
    '/equipment',
    '/history',
    '/history-detail',
    '/profile',
    '/profile-info',
  ].includes(pathname);
}

export function getEquipmentRoute(equipment: Equipment): string {
  const { uuid, major, minor } = equipment.beacon;
  return `/equipment?equipmentId=${encodeURIComponent(equipment._id)}&uuid=${encodeURIComponent(uuid)}&major=${major}&minor=${minor}`;
}

export function getDetectedEquipmentRoute(equipment: Equipment): string {
  const route = getEquipmentRoute(equipment);
  const firstExercise = equipment.exerciseIds[0];
  if (!firstExercise) return route;

  return `${route}&exerciseId=${encodeURIComponent(firstExercise._id)}&tab=execution`;
}
