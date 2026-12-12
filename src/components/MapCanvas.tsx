import React, { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreglWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { AreaData, BuildingItem, CustomParkingSpot, DriverNote, MapLayerMode, PoiItem } from '../types/map';
import { makeNoteKey } from '../services/notesService';

maplibregl.setWorkerUrl(maplibreglWorkerUrl);

export interface MapBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

interface MapCanvasProps {
  center: [number, number]; // [lat, lng]
  zoom: number;
  layerMode: MapLayerMode;
  areaData: AreaData;
  selectedBuilding: BuildingItem | null;
  highlightedParking: { id: string; lat: number; lng: number; label: string } | null;
  customParkingSpots: CustomParkingSpot[];
  isAddingParkingMode: boolean;
  notes: Record<string, DriverNote>;
  showGates: boolean;
  showParking: boolean;
  showEntrances: boolean;
  userLocation: { lat: number; lng: number; accuracy: number } | null;
  onSelectBuilding: (b: BuildingItem) => void;
  onSelectPoi: (p: PoiItem) => void;
  onMapClickForParking: (lat: number, lng: number) => void;
  onViewportChange: (bounds: MapBounds, zoom: number) => void;
}

const SATELLITE_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    esri: {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      attribution: '&copy; Esri, Maxar, Earthstar Geographics',
    },
  },
  layers: [
    {
      id: 'esri-satellite',
      type: 'raster',
      source: 'esri',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

function getStyleForMode(mode: MapLayerMode): string | maplibregl.StyleSpecification {
  if (mode === 'dark') return 'https://tiles.openfreemap.org/styles/dark';
  if (mode === 'osm') return 'https://tiles.openfreemap.org/styles/liberty';
  return SATELLITE_STYLE;
}

export const MapCanvas: React.FC<MapCanvasProps> = ({
  center,
  zoom,
  layerMode,
  areaData,
  selectedBuilding,
  highlightedParking,
  customParkingSpots,
  isAddingParkingMode,
  notes,
  showGates,
  showParking,
  showEntrances,
  userLocation,
  onSelectBuilding,
  onSelectPoi,
  onMapClickForParking,
  onViewportChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const bldgMarkersRef = useRef<maplibregl.Marker[]>([]);
  const poiMarkersRef = useRef<maplibregl.Marker[]>([]);
  const customParkMarkersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const debounceRef = useRef<number | null>(null);
  const lastStyleModeRef = useRef<MapLayerMode>(layerMode);
  const isStyleLoadedRef = useRef<boolean>(false);

  const areaDataRef = useRef(areaData);
  areaDataRef.current = areaData;
  const selectedBuildingRef = useRef(selectedBuilding);
  selectedBuildingRef.current = selectedBuilding;
  const highlightedParkingRef = useRef(highlightedParking);
  highlightedParkingRef.current = highlightedParking;
  const isAddingParkingRef = useRef(isAddingParkingMode);
  isAddingParkingRef.current = isAddingParkingMode;
  const onMapClickForParkingRef = useRef(onMapClickForParking);
  onMapClickForParkingRef.current = onMapClickForParking;
  const notesRef = useRef(notes);
  notesRef.current = notes;

  const syncGeoJsonLayers = (map: maplibregl.Map) => {
    if (!map.isStyleLoaded()) return;

    const data = areaDataRef.current;
    const sel = selectedBuildingRef.current;
    const noteMap = notesRef.current;
    const showOverlays = map.getZoom() >= 14.5;

    const buildingFeatures = showOverlays
      ? data.buildings
          .filter((b) => b.polygon && b.polygon.length > 2)
          .map((b) => ({
            type: 'Feature' as const,
            properties: {
              id: b.id,
              selected: sel?.id === b.id,
              hasNote: Boolean(noteMap[makeNoteKey(b.lat, b.lng)]),
            },
            geometry: {
              type: 'Polygon' as const,
              coordinates: [b.polygon!.map(([lat, lng]) => [lng, lat])],
            },
          }))
      : [];

    const complexFeatures = showOverlays
      ? data.complexOutlines.map((c) => ({
          type: 'Feature' as const,
          properties: { id: c.id, name: c.name },
          geometry: {
            type: 'Polygon' as const,
            coordinates: [c.polygon.map(([lat, lng]) => [lng, lat])],
          },
        }))
      : [];

    const bldgSource = map.getSource('ub-buildings') as maplibregl.GeoJSONSource | undefined;
    if (bldgSource) {
      bldgSource.setData({ type: 'FeatureCollection', features: buildingFeatures });
    } else {
      map.addSource('ub-buildings', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: buildingFeatures },
      });
      map.addLayer({
        id: 'ub-buildings-fill',
        type: 'fill',
        source: 'ub-buildings',
        paint: {
          'fill-color': [
            'case',
            ['get', 'selected'],
            '#f59e0b',
            ['get', 'hasNote'],
            '#0284c7',
            '#334155',
          ],
          'fill-opacity': ['case', ['get', 'selected'], 0.42, 0.35],
        },
      });
      map.addLayer({
        id: 'ub-buildings-line',
        type: 'line',
        source: 'ub-buildings',
        paint: {
          'line-color': [
            'case',
            ['get', 'selected'],
            '#f59e0b',
            ['get', 'hasNote'],
            '#38bdf8',
            '#64748b',
          ],
          'line-width': ['case', ['get', 'selected'], 2.5, 1.2],
        },
      });
    }

    const complexSource = map.getSource('ub-complexes') as maplibregl.GeoJSONSource | undefined;
    if (complexSource) {
      complexSource.setData({ type: 'FeatureCollection', features: complexFeatures });
    } else {
      map.addSource('ub-complexes', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: complexFeatures },
      });
      map.addLayer({
        id: 'ub-complexes-line',
        type: 'line',
        source: 'ub-complexes',
        paint: {
          'line-color': '#f59e0b',
          'line-width': 1.5,
          'line-dasharray': [4, 4],
          'line-opacity': 0.6,
        },
      });
    }

    // Walking line between highlighted parking and selected building
    const hp = highlightedParkingRef.current;
    const walkFeatures =
      sel && hp
        ? [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: {
                type: 'LineString' as const,
                coordinates: [
                  [hp.lng, hp.lat],
                  [sel.lng, sel.lat],
                ],
              },
            },
          ]
        : [];
    const walkSource = map.getSource('ub-walk-line') as maplibregl.GeoJSONSource | undefined;
    if (walkSource) {
      walkSource.setData({ type: 'FeatureCollection', features: walkFeatures });
    } else {
      map.addSource('ub-walk-line', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: walkFeatures },
      });
      map.addLayer({
        id: 'ub-walk-line-layer',
        type: 'line',
        source: 'ub-walk-line',
        paint: {
          'line-color': '#10b981',
          'line-width': 3.5,
          'line-dasharray': [2, 2],
        },
      });
    }
  };

  // Initialize MapLibre GL map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: getStyleForMode(layerMode),
      center: [center[1], center[0]],
      zoom,
      maxZoom: 20,
      minZoom: 10,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');

    const emitViewport = () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        if (!mapRef.current) return;
        const b = map.getBounds();
        onViewportChange(
          {
            south: b.getSouth(),
            west: b.getWest(),
            north: b.getNorth(),
            east: b.getEast(),
          },
          map.getZoom()
        );
      }, 300);
    };

    map.on('load', () => {
      isStyleLoadedRef.current = true;
      syncGeoJsonLayers(map);
      emitViewport();
    });

    map.on('style.load', () => {
      isStyleLoadedRef.current = true;
      syncGeoJsonLayers(map);
    });

    map.on('moveend', emitViewport);
    map.on('zoomend', emitViewport);
    map.on('click', (e) => {
      if (isAddingParkingRef.current) {
        onMapClickForParkingRef.current(e.lngLat.lat, e.lngLat.lng);
      }
    });

    mapRef.current = map;

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      bldgMarkersRef.current.forEach((m) => m.remove());
      poiMarkersRef.current.forEach((m) => m.remove());
      customParkMarkersRef.current.forEach((m) => m.remove());
      userMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Smooth flyTo when center/zoom changes externally
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const c = map.getCenter();
    const dist = Math.hypot(c.lat - center[0], c.lng - center[1]);
    if (dist > 0.0002 || Math.abs(map.getZoom() - zoom) > 0.3) {
      map.flyTo({
        center: [center[1], center[0]],
        zoom,
        duration: 650,
        essential: true,
      });
    }
  }, [center[0], center[1], zoom]);

  // Switch map style
  useEffect(() => {
    const map = mapRef.current;
    if (!map || lastStyleModeRef.current === layerMode) return;
    lastStyleModeRef.current = layerMode;
    isStyleLoadedRef.current = false;
    map.setStyle(getStyleForMode(layerMode));
  }, [layerMode]);

  // Update GeoJSON polygons & building number pills
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (isStyleLoadedRef.current) {
      syncGeoJsonLayers(map);
    }

    // Rebuild building number markers
    bldgMarkersRef.current.forEach((m) => m.remove());
    bldgMarkersRef.current = [];

    if (map.getZoom() < 14.5) return;

    for (const b of areaData.buildings) {
      const isSelected = selectedBuilding?.id === b.id;
      const hasNote = Boolean(notes[makeNoteKey(b.lat, b.lng)]);

      const el = document.createElement('div');
      el.className = `ub-bldg-pill ${isSelected ? 'selected' : ''} ${hasNote ? 'has-note' : ''}`;
      el.textContent = b.houseNumber;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectBuilding(b);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([b.lng, b.lat])
        .addTo(map);
      bldgMarkersRef.current.push(marker);
    }
  }, [areaData, selectedBuilding, highlightedParking, notes, zoom]);

  // Render driver's custom night parking spots
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    customParkMarkersRef.current.forEach((m) => m.remove());
    customParkMarkersRef.current = [];

    if (!showParking) return;

    for (const spot of customParkingSpots) {
      const el = document.createElement('div');
      el.className = 'ub-poi-dot ub-poi-parking';
      el.style.width = '28px';
      el.style.height = '28px';
      el.style.border = '2px solid #38bdf8';
      el.style.boxShadow = '0 0 12px rgba(16, 185, 129, 0.8)';
      el.style.cursor = 'pointer';
      el.title = spot.label;
      el.textContent = 'P★';
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectPoi({
          id: spot.id,
          type: 'parking',
          label: spot.label,
          lat: spot.lat,
          lng: spot.lng,
          details: spot.note || (spot.freeAtNight ? 'Шөнө чөлөөтэй (миний тэмдэглэсэн)' : 'Миний зогсоол'),
          isCustom: true,
        });
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([spot.lng, spot.lat])
        .addTo(map);
      customParkMarkersRef.current.push(marker);
    }
  }, [customParkingSpots, showParking]);

  // Change cursor in add-parking mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = isAddingParkingMode ? 'crosshair' : '';
  }, [isAddingParkingMode]);

  // Update POI markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    poiMarkersRef.current.forEach((m) => m.remove());
    poiMarkersRef.current = [];

    if (map.getZoom() < 14.5) return;

    for (const p of areaData.pois) {
      if (p.type === 'gate' && !showGates) continue;
      if (p.type === 'parking' && !showParking) continue;
      if (p.type === 'entrance' && !showEntrances) continue;

      const cls =
        p.type === 'gate'
          ? 'ub-poi-gate'
          : p.type === 'parking'
          ? 'ub-poi-parking'
          : 'ub-poi-entrance';
      const symbol = p.type === 'gate' ? 'Х' : p.type === 'parking' ? 'P' : 'О';

      const el = document.createElement('div');
      el.className = `ub-poi-dot ${cls}`;
      el.title = p.label;
      el.textContent = symbol;
      el.style.cursor = 'pointer';
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectPoi(p);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([p.lng, p.lat])
        .addTo(map);
      poiMarkersRef.current.push(marker);
    }
  }, [areaData.pois, showGates, showParking, showEntrances, zoom]);

  // Update user GPS marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    userMarkerRef.current?.remove();
    userMarkerRef.current = null;
    if (!userLocation) return;

    const el = document.createElement('div');
    el.style.width = '16px';
    el.style.height = '16px';
    el.style.borderRadius = '9999px';
    el.style.background = '#0284c7';
    el.style.border = '3px solid #ffffff';
    el.style.boxShadow = '0 0 0 6px rgba(56, 189, 248, 0.35)';

    userMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat([userLocation.lng, userLocation.lat])
      .addTo(map);
  }, [userLocation]);

  return <div ref={containerRef} className="h-full w-full" />;
};
