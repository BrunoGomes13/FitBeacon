export function shouldNavigateToDetectedEquipment(input: {
  pathname: string;
  currentEquipmentId: string | null | undefined;
  nextEquipmentId: string;
  lastOpenedBeaconKey: string | null;
  beaconKey: string;
}): boolean {
  if (input.lastOpenedBeaconKey === input.beaconKey) {
    return false;
  }

  return (
    !input.pathname.startsWith('/equipment') ||
    input.currentEquipmentId !== input.nextEquipmentId
  );
}
