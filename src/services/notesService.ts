import { CustomParkingSpot, DriverNote } from '../types/map';

const STORAGE_KEY = 'ub_delivery_driver_notes_v1';
const CUSTOM_PARKING_KEY = 'ub_delivery_custom_parking_v1';

export function makeNoteKey(lat: number, lng: number): string {
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function loadAllNotes(): Record<string, DriverNote> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, DriverNote>;
  } catch {
    return {};
  }
}

export function saveDriverNote(note: DriverNote): Record<string, DriverNote> {
  const all = loadAllNotes();
  all[note.key] = note;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  return all;
}

export function deleteDriverNote(key: string): Record<string, DriverNote> {
  const all = loadAllNotes();
  delete all[key];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  return all;
}

export function exportNotesJson(): string {
  const all = loadAllNotes();
  return JSON.stringify(Object.values(all), null, 2);
}

export function importNotesJson(jsonStr: string): Record<string, DriverNote> {
  const parsed = JSON.parse(jsonStr);
  if (!Array.isArray(parsed)) {
    throw new Error('Буруу форматтай файл байна');
  }
  const all = loadAllNotes();
  for (const item of parsed) {
    if (item && typeof item.key === 'string' && typeof item.lat === 'number' && typeof item.lng === 'number') {
      all[item.key] = item as DriverNote;
    }
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  return all;
}

export function loadCustomParkingSpots(): CustomParkingSpot[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PARKING_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as CustomParkingSpot[];
  } catch {
    return [];
  }
}

export function saveCustomParkingSpot(spot: CustomParkingSpot): CustomParkingSpot[] {
  const list = loadCustomParkingSpots();
  const next = [spot, ...list];
  localStorage.setItem(CUSTOM_PARKING_KEY, JSON.stringify(next));
  return next;
}

export function deleteCustomParkingSpot(id: string): CustomParkingSpot[] {
  const list = loadCustomParkingSpots().filter((s) => s.id !== id);
  localStorage.setItem(CUSTOM_PARKING_KEY, JSON.stringify(list));
  return list;
}
