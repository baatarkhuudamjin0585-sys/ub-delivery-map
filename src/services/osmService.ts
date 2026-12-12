import { UB_COMPLEXES } from '../data/ubComplexes';
import buildingIndexRaw from '../data/buildingIndex.json';
import { AreaData, BuildingItem, PoiItem, SearchResult } from '../types/map';
import { normalizeMnLat, parseMessyAddress } from './addressParser';
import { distanceMeters } from './notesService';

interface BuildingIndexEntry {
  n: string;
  d: string;
  k: string;
  c: number;
  id?: string;
  lat?: number;
  lng?: number;
}

const buildingIndex = buildingIndexRaw as Record<string, BuildingIndexEntry[]>;

const areaCache = new Map<string, { data: AreaData; timestamp: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function roundCoord(val: number): string {
  return val.toFixed(3);
}

function computePolygonCenter(coords: [number, number][]): [number, number] {
  if (coords.length === 0) return [0, 0];
  let sumLat = 0;
  let sumLng = 0;
  for (const [lat, lng] of coords) {
    sumLat += lat;
    sumLng += lng;
  }
  return [sumLat / coords.length, sumLng / coords.length];
}

function extractBuildingLabel(tags: Record<string, string> | undefined): string | null {
  if (!tags) return null;
  if (tags['addr:housenumber']) {
    return tags['addr:housenumber'].trim();
  }
  const name = tags['name'] || tags['name:mn'] || tags['alt_name'];
  if (!name) return null;

  const bldgMatch = name.match(/(?:байр\s*)?(\d+[А-Яа-яA-Za-z]?)(?:-р\s*байр)?/i);
  if (bldgMatch && (name.toLowerCase().includes('байр') || /^\d+[А-Яа-яA-Za-z]?$/.test(name.trim()))) {
    return bldgMatch[1];
  }
  if (tags['building'] === 'apartments' || tags['building'] === 'residential') {
    return name.length > 14 ? name.slice(0, 14) + '…' : name;
  }
  return null;
}

/**
 * Clamp bounding box to max ~0.010 deg (~1km) around center so OSM 0.6 map.json stays fast.
 */
function clampBbox(south: number, west: number, north: number, east: number) {
  const maxSpan = 0.010;
  const cLat = (south + north) / 2;
  const cLng = (west + east) / 2;
  const halfLat = Math.min((north - south) / 2, maxSpan / 2);
  const halfLng = Math.min((east - west) / 2, maxSpan / 2);
  return {
    s: cLat - halfLat,
    w: cLng - halfLng,
    n: cLat + halfLat,
    e: cLng + halfLng,
  };
}

export async function fetchAreaDetails(
  south: number,
  west: number,
  north: number,
  east: number,
  signal?: AbortSignal
): Promise<AreaData> {
  const { s, w, n, e } = clampBbox(south, west, north, east);
  const key = `${roundCoord(s)},${roundCoord(w)},${roundCoord(n)},${roundCoord(e)}`;
  const cached = areaCache.get(key);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
  }

  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${w.toFixed(5)},${s.toFixed(5)},${e.toFixed(5)},${n.toFixed(5)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`OSM API HTTP ${res.status}`);
  }
  const json: { elements?: any[] } = await res.json();
  const elements = json.elements || [];

  // Index all nodes by ID so we can reconstruct way polygons & centers
  const nodeMap = new Map<number, [number, number]>();
  for (const el of elements) {
    if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      nodeMap.set(el.id, [el.lat, el.lon]);
    }
  }

  const buildings: BuildingItem[] = [];
  const pois: PoiItem[] = [];
  const complexOutlines: AreaData['complexOutlines'] = [];
  const seenBuildingCoords = new Set<string>();

  for (const el of elements) {
    const tags: Record<string, string> = el.tags || {};
    if (Object.keys(tags).length === 0) continue;

    // Complex residential area outlines
    if (el.type === 'way' && tags['landuse'] === 'residential' && tags['name'] && Array.isArray(el.nodes)) {
      const polygon: [number, number][] = [];
      for (const nid of el.nodes) {
        const pt = nodeMap.get(nid);
        if (pt) polygon.push(pt);
      }
      if (polygon.length > 2) {
        complexOutlines.push({
          id: `complex-${el.id}`,
          name: tags['name'],
          polygon,
        });
      }
      continue;
    }

    // Buildings (way)
    if (el.type === 'way' && tags['building'] && Array.isArray(el.nodes)) {
      const label = extractBuildingLabel(tags);
      if (!label) continue;

      const polygon: [number, number][] = [];
      for (const nid of el.nodes) {
        const pt = nodeMap.get(nid);
        if (pt) polygon.push(pt);
      }
      if (polygon.length === 0) continue;

      const [lat, lng] = computePolygonCenter(polygon);
      const coordKey = `${lat.toFixed(5)},${lng.toFixed(5)}`;
      seenBuildingCoords.add(coordKey);
      buildings.push({
        id: `way-${el.id}`,
        houseNumber: label,
        name: tags['name'] || tags['name:mn'],
        street: tags['addr:street'],
        complexName: tags['addr:place'] || tags['addr:suburb'],
        levels: tags['building:levels'],
        lat,
        lng,
        polygon,
      });
      continue;
    }

    // Standalone address nodes
    if (el.type === 'node' && tags['addr:housenumber']) {
      const coordKey = `${el.lat.toFixed(5)},${el.lon.toFixed(5)}`;
      if (!seenBuildingCoords.has(coordKey)) {
        buildings.push({
          id: `node-${el.id}`,
          houseNumber: tags['addr:housenumber'].trim(),
          name: tags['name'],
          street: tags['addr:street'],
          complexName: tags['addr:place'],
          lat: el.lat,
          lng: el.lon,
        });
      }
      continue;
    }

    // Gates / barriers
    if (
      el.type === 'node' &&
      tags['barrier'] &&
      ['gate', 'lift_gate', 'swing_gate', 'bollard'].includes(tags['barrier'])
    ) {
      pois.push({
        id: `gate-${el.id}`,
        type: 'gate',
        label: tags['barrier'] === 'lift_gate' ? 'Шлагбаум' : 'Хаалт / Хаалга',
        lat: el.lat,
        lng: el.lon,
        details: tags['access'] ? `Хандалт: ${tags['access']}` : undefined,
      });
      continue;
    }

    // Entrances
    if (el.type === 'node' && tags['entrance']) {
      const ref = tags['ref'] || tags['addr:flats'] || '';
      pois.push({
        id: `ent-${el.id}`,
        type: 'entrance',
        label: ref ? `Орц ${ref}` : 'Орц',
        lat: el.lat,
        lng: el.lon,
        details: tags['addr:flats'] ? `Тоот: ${tags['addr:flats']}` : undefined,
      });
      continue;
    }

    // Parking
    if (tags['amenity'] === 'parking') {
      let lat = el.lat;
      let lng = el.lon;
      if (el.type === 'way' && Array.isArray(el.nodes)) {
        const polygon: [number, number][] = [];
        for (const nid of el.nodes) {
          const pt = nodeMap.get(nid);
          if (pt) polygon.push(pt);
        }
        if (polygon.length > 0) {
          [lat, lng] = computePolygonCenter(polygon);
        }
      }
      if (lat && lng) {
        const isUnderground = tags['parking'] === 'underground';
        const isPrivate = tags['access'] === 'private' || tags['access'] === 'residents';
        const isPaid = tags['fee'] === 'yes';
        const detailParts: string[] = [];
        detailParts.push(isUnderground ? 'Газар доорх зогсоол' : 'Ил зогсоол');
        if (isPrivate) detailParts.push('Оршин суугчдын');
        else if (isPaid) detailParts.push('Төлбөртэй');
        else detailParts.push('Шөнө тавих боломжтой');
        if (tags['capacity']) detailParts.push(`${tags['capacity']} машин`);

        pois.push({
          id: `park-${el.id}`,
          type: 'parking',
          label: tags['name'] || (isUnderground ? 'Доорх зогсоол' : 'Ил зогсоол'),
          lat,
          lng,
          access: tags['access'],
          isNightFriendly: !isUnderground && !isPrivate,
          details: detailParts.join(' • '),
        });
      }
    }
  }

  const data: AreaData = { buildings, pois, complexOutlines };
  areaCache.set(key, { data, timestamp: Date.now() });
  return data;
}

const DISTRICT_COORDS: Record<string, [number, number]> = {
  'Хан-Уул': [47.898, 106.905],
  'Баянзүрх': [47.915, 106.942],
  'Баянгол': [47.916, 106.875],
  'Сүхбаатар': [47.926, 106.918],
  'Сонгинохайрхан': [47.918, 106.820],
  'Чингэлтэй': [47.926, 106.905],
};

function findNearestComplexLabel(lat: number, lng: number): string | null {
  let bestName: string | null = null;
  let bestDist = 900; // within 900m
  for (const c of UB_COMPLEXES) {
    const d = distanceMeters(lat, lng, c.lat, c.lng);
    if (d < bestDist) {
      bestDist = d;
      bestName = c.name.split(' (')[0];
    }
  }
  return bestName;
}

function isBareBuildingQuery(q: string): string | null {
  const m = q.trim().match(/^(\d+[А-Яа-яA-Za-z]?(?:-\d+)?)\s*(?:[-]?р\s*байр|байр)?$/i);
  return m ? m[1].toUpperCase() : null;
}

async function fetchPhotonBuildings(query: string, signal?: AbortSignal): Promise<{ title: string; subtitle: string; lat: number; lng: number }[]> {
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=47.9184&lon=106.9176&limit=25`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];
    const data = await res.json();
    const out: { title: string; subtitle: string; lat: number; lng: number }[] = [];
    for (const f of data.features || []) {
      const props = f.properties || {};
      if (props.countrycode !== 'MN') continue;
      const coords = f.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;
      const [lng, lat] = coords;
      // Keep within Ulaanbaatar bounds
      if (lat < 47.70 || lat > 48.10 || lng < 106.45 || lng > 107.35) continue;

      const nearestComplex = findNearestComplexLabel(lat, lng);
      const area = props.district || props.street || props.city || 'Улаанбаатар';
      const numLabel = props.housenumber || props.name || query;
      const title = nearestComplex
        ? `${nearestComplex} — ${numLabel}-р байр`
        : `${area} — ${numLabel}-р байр`;
      const subtitle = [props.street, props.district, 'Улаанбаатар'].filter(Boolean).join(', ');
      out.push({ title, subtitle, lat, lng });
    }
    return out;
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    return [];
  }
}

async function fetchNominatim(q: string, limit: number, signal?: AbortSignal): Promise<any[]> {
  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'json');
    url.searchParams.set('q', `${q}, Ulaanbaatar`);
    url.searchParams.set('viewbox', '106.45,48.10,107.35,47.70');
    url.searchParams.set('bounded', '1');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('accept-language', 'mn,en');
    const res = await fetch(url.toString(), { signal });
    if (!res.ok) return [];
    return await res.json();
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    return [];
  }
}

export async function searchUlaanbaatar(rawQuery: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const q = rawQuery.trim();
  if (!q) return [];

  const bareBldg = isBareBuildingQuery(q);
  const reverseMatches: SearchResult[] = [];

  // 0. Reverse lookup: Building number -> Apartment Complexes (from 2026 UB delivery data)
  if (bareBldg) {
    const entries = buildingIndex[bareBldg] || [];
    const seenNames = new Set<string>();
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (/^\d+[А-Яа-яA-Za-z]?байр$/i.test(e.n.replace(/\s+/g, ''))) continue;
      const dedupKey = `${e.n}-${e.d}`;
      if (seenNames.has(dedupKey)) continue;
      seenNames.add(dedupKey);

      const fallbackCoords = DISTRICT_COORDS[e.d] || [47.9184, 106.9176];
      const hasExact = typeof e.lat === 'number' && typeof e.lng === 'number';
      reverseMatches.push({
        id: `rev-${bareBldg}-${i}`,
        title: `${e.n} — ${bareBldg}-р байр`,
        subtitle: `${e.d}${e.k ? `, ${e.k}` : ''} • ${e.c} хүргэлт бүртгэгдсэн`,
        lat: hasExact ? e.lat! : fallbackCoords[0],
        lng: hasExact ? e.lng! : fallbackCoords[1],
        zoom: hasExact ? 17 : 15,
        source: 'preset',
        targetBuildingQuery: bareBldg,
      });
    }
  }

  const parsed = parseMessyAddress(q);
  const normQuery = normalizeMnLat(parsed.complexQuery);

  // 1. Instant fuzzy match against curated Ulaanbaatar complexes (60+ complexes)
  const matchedComplexes = UB_COMPLEXES.filter((c) => {
    if (parsed.complex?.id === c.id) return true;
    const allNames = [c.name, c.district, ...c.aliases].map(normalizeMnLat);
    return allNames.some((n) => n.includes(normQuery) || (normQuery.length >= 4 && normQuery.includes(n)));
  });

  if (parsed.complex) {
    matchedComplexes.sort((a, b) => (a.id === parsed.complex!.id ? -1 : b.id === parsed.complex!.id ? 1 : 0));
  }

  const presetMatches: SearchResult[] = matchedComplexes.slice(0, 8).map((c) => ({
    id: `preset-${c.id}`,
    title: c.name,
    subtitle: `${c.district} дүүрэг${c.nightParking ? ` • ${c.nightParking.gateLabel}` : c.note ? ` • ${c.note}` : ''}`,
    lat: c.lat,
    lng: c.lng,
    zoom: c.zoom || 17,
    source: 'preset',
    targetBuildingQuery: parsed.buildingNumber,
  }));

  // 2. Live Photon + Nominatim search in parallel
  let liveMatches: SearchResult[] = [];
  if (bareBldg) {
    const [photonHits, nomPlain, nomBair] = await Promise.all([
      fetchPhotonBuildings(bareBldg, signal),
      fetchNominatim(bareBldg, 10, signal),
      fetchNominatim(`${bareBldg} байр`, 8, signal),
    ]);

    for (let i = 0; i < photonHits.length; i++) {
      const p = photonHits[i];
      liveMatches.push({
        id: `photon-${bareBldg}-${i}`,
        title: p.title,
        subtitle: p.subtitle,
        lat: p.lat,
        lng: p.lng,
        zoom: 18,
        source: 'nominatim',
        targetBuildingQuery: bareBldg,
      });
    }

    for (const item of [...nomBair, ...nomPlain]) {
      const lat = parseFloat(item.lat);
      const lng = parseFloat(item.lon);
      // Skip duplicates within 120m
      const isDup = [...reverseMatches, ...liveMatches].some(
        (m) => distanceMeters(m.lat, m.lng, lat, lng) < 120
      );
      if (isDup) continue;

      const addr = item.address || {};
      const nearestComplex = findNearestComplexLabel(lat, lng);
      const area = addr.suburb || addr.neighbourhood || addr.road || item.display_name.split(',')[0];
      const title = nearestComplex
        ? `${nearestComplex} — ${bareBldg}-р байр`
        : `${area} — ${bareBldg}-р байр`;
      const sub = item.display_name
        .split(',')
        .slice(1, 4)
        .map((s: string) => s.trim())
        .join(', ');

      liveMatches.push({
        id: `nom-${item.place_id}`,
        title,
        subtitle: sub || 'Улаанбаатар',
        lat,
        lng,
        zoom: 18,
        source: 'nominatim',
        targetBuildingQuery: bareBldg,
      });
    }
  } else {
    const nomQuery = parsed.complex
      ? `${parsed.complex.name.split(' (')[0]} ${parsed.buildingNumber || ''}`.trim()
      : parsed.complexQuery;
    const items = await fetchNominatim(nomQuery, 6, signal);
    liveMatches = items.map((item) => {
      const addr = item.address || {};
      const mainTitle =
        addr.house_number && addr.road
          ? `${addr.road}, ${addr.house_number}`
          : item.display_name.split(',')[0];
      const sub = item.display_name
        .split(',')
        .slice(1, 4)
        .map((s: string) => s.trim())
        .join(', ');
      return {
        id: `nom-${item.place_id}`,
        title: mainTitle,
        subtitle: sub || 'Улаанбаатар',
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
        zoom: addr.house_number ? 18 : 17,
        source: 'nominatim',
        targetBuildingQuery: parsed.buildingNumber,
      };
    });
  }

  return [...reverseMatches, ...presetMatches, ...liveMatches];
}
