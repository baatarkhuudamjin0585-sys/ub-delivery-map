export type MapLayerMode = 'dark' | 'satellite' | 'osm';

export type GateRule = 'open' | 'barrier' | 'guarded';

export interface NightParkingInfo {
  gateRule: GateRule;
  gateLabel: string;
  bestDropoff: string;
  nightTip: string;
}

export interface ComplexPreset {
  id: string;
  name: string;
  aliases: string[];
  district: string;
  lat: number;
  lng: number;
  zoom?: number;
  note?: string;
  nightParking?: NightParkingInfo;
}

export interface SearchResult {
  id: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
  zoom: number;
  source: 'preset' | 'nominatim';
  targetBuildingQuery?: string;
}

export interface BuildingItem {
  id: string;
  houseNumber: string;
  name?: string;
  street?: string;
  complexName?: string;
  levels?: string;
  lat: number;
  lng: number;
  polygon?: [number, number][];
}

export interface PoiItem {
  id: string;
  type: 'gate' | 'parking' | 'entrance';
  label: string;
  lat: number;
  lng: number;
  details?: string;
  access?: string;
  isNightFriendly?: boolean;
  isCustom?: boolean;
}

export interface CustomParkingSpot {
  id: string;
  label: string;
  note: string;
  lat: number;
  lng: number;
  freeAtNight: boolean;
  createdAt: number;
}

export interface AreaData {
  buildings: BuildingItem[];
  pois: PoiItem[];
  complexOutlines: {
    id: string;
    name: string;
    polygon: [number, number][];
  }[];
}

export type ParkingSide = '' | 'north' | 'south' | 'east' | 'west' | 'underground';

export interface DriverNote {
  key: string;
  title: string;
  lat: number;
  lng: number;
  note: string;
  parkingSide: ParkingSide;
  hasFreightLift: boolean;
  updatedAt: number;
}
