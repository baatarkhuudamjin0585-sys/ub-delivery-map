import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  DoorOpen,
  Layers,
  Loader2,
  ParkingCircle,
  ShieldAlert,
  Bookmark,
  Download,
  PlusCircle,
  Navigation,
  Trash2,
} from 'lucide-react';
import { UB_CENTER } from './data/ubComplexes';
import { MapBounds, MapCanvas } from './components/MapCanvas';
import { SearchBar } from './components/SearchBar';
import { BuildingSheet } from './components/BuildingSheet';
import { fetchAreaDetails } from './services/osmService';
import {
  deleteCustomParkingSpot,
  deleteDriverNote,
  exportNotesJson,
  loadAllNotes,
  loadCustomParkingSpots,
  saveCustomParkingSpot,
  saveDriverNote,
} from './services/notesService';
import {
  AreaData,
  BuildingItem,
  CustomParkingSpot,
  DriverNote,
  MapLayerMode,
  PoiItem,
  SearchResult,
} from './types/map';

const EMPTY_AREA: AreaData = { buildings: [], pois: [], complexOutlines: [] };

export function App() {
  const [center, setCenter] = useState<[number, number]>(UB_CENTER);
  const [zoom, setZoom] = useState<number>(13);
  const [currentZoom, setCurrentZoom] = useState<number>(13);
  const [layerMode, setLayerMode] = useState<MapLayerMode>('dark');
  const [areaData, setAreaData] = useState<AreaData>(EMPTY_AREA);
  const [isLoadingArea, setIsLoadingArea] = useState(false);
  const [areaError, setAreaError] = useState<string | null>(null);

  const [selectedBuilding, setSelectedBuilding] = useState<BuildingItem | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<PoiItem | null>(null);
  const [highlightedParking, setHighlightedParking] = useState<{
    id: string;
    lat: number;
    lng: number;
    label: string;
  } | null>(null);
  const [pendingBuildingHint, setPendingBuildingHint] = useState<string | null>(null);

  const [showGates, setShowGates] = useState(true);
  const [showParking, setShowParking] = useState(true);
  const [showEntrances, setShowEntrances] = useState(true);

  const [notes, setNotes] = useState<Record<string, DriverNote>>(() => loadAllNotes());
  const [customParkingSpots, setCustomParkingSpots] = useState<CustomParkingSpot[]>(() =>
    loadCustomParkingSpots()
  );
  const [showSavedNotesModal, setShowSavedNotesModal] = useState(false);

  // Add custom night parking mode
  const [isAddingParkingMode, setIsAddingParkingMode] = useState(false);
  const [pendingParkingCoords, setPendingParkingCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [newParkingLabel, setNewParkingLabel] = useState('');
  const [newParkingNote, setNewParkingNote] = useState('');
  const [newParkingFreeAtNight, setNewParkingFreeAtNight] = useState(true);

  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
  } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!pendingBuildingHint || areaData.buildings.length === 0) return;
    const target = pendingBuildingHint.toLowerCase();
    const match = areaData.buildings.find(
      (b) =>
        b.houseNumber.toLowerCase() === target ||
        b.houseNumber.toLowerCase().startsWith(target)
    );
    if (match) {
      setSelectedBuilding(match);
      setHighlightedParking(null);
      setCenter([match.lat, match.lng]);
      setZoom(18);
      setPendingBuildingHint(null);
    }
  }, [areaData.buildings, pendingBuildingHint]);

  const handleViewportChange = useCallback(async (bounds: MapBounds, mapZoom: number) => {
    setCurrentZoom(mapZoom);
    if (mapZoom < 14.5) {
      setAreaError(null);
      setAreaData(EMPTY_AREA);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setIsLoadingArea(true);
    setAreaError(null);
    try {
      const data = await fetchAreaDetails(
        bounds.south,
        bounds.west,
        bounds.north,
        bounds.east,
        ctrl.signal
      );
      setAreaData(data);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setAreaError('Газрын зургийн өгөгдөл татахад алдаа гарлаа. Түр хүлээгээд дахин оролдоно уу.');
      }
    } finally {
      setIsLoadingArea(false);
    }
  }, []);

  const handleSelectSearchResult = (res: SearchResult) => {
    setSelectedBuilding(null);
    setSelectedPoi(null);
    setHighlightedParking(null);
    setPendingBuildingHint(res.targetBuildingQuery || null);
    setCenter([res.lat, res.lng]);
    setZoom(res.zoom);
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setGpsError('Таны төхөөрөмж GPS дэмжихгүй байна.');
      return;
    }
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        setUserLocation(loc);
        setCenter([loc.lat, loc.lng]);
        setZoom(17);
      },
      () => {
        setGpsError('Байршил тодорхойлох зөвшөөрөл олгогдоогүй байна.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const cycleLayer = () => {
    setLayerMode((prev) =>
      prev === 'dark' ? 'satellite' : prev === 'satellite' ? 'osm' : 'dark'
    );
  };

  const handleExportNotes = () => {
    const json = exportNotesJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ub-delivery-notes-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveNewParking = () => {
    if (!pendingParkingCoords) return;
    const spot: CustomParkingSpot = {
      id: `custom-park-${Date.now()}`,
      label: newParkingLabel.trim() || 'Шөнийн зогсоол',
      note: newParkingNote.trim(),
      lat: pendingParkingCoords.lat,
      lng: pendingParkingCoords.lng,
      freeAtNight: newParkingFreeAtNight,
      createdAt: Date.now(),
    };
    setCustomParkingSpots(saveCustomParkingSpot(spot));
    setPendingParkingCoords(null);
    setIsAddingParkingMode(false);
    setNewParkingLabel('');
    setNewParkingNote('');
    setNewParkingFreeAtNight(true);
  };

  const savedNotesList = Object.values(notes).sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0B0F17]">
      {/* Map */}
      <MapCanvas
        center={center}
        zoom={zoom}
        layerMode={layerMode}
        areaData={areaData}
        selectedBuilding={selectedBuilding}
        highlightedParking={highlightedParking}
        customParkingSpots={customParkingSpots}
        isAddingParkingMode={isAddingParkingMode}
        notes={notes}
        showGates={showGates}
        showParking={showParking}
        showEntrances={showEntrances}
        userLocation={userLocation}
        onSelectBuilding={(b) => {
          setSelectedPoi(null);
          setHighlightedParking(null);
          setSelectedBuilding(b);
        }}
        onSelectPoi={(p) => {
          setSelectedBuilding(null);
          setHighlightedParking(null);
          setSelectedPoi(p);
        }}
        onMapClickForParking={(lat, lng) => {
          setPendingParkingCoords({ lat, lng });
        }}
        onViewportChange={handleViewportChange}
      />

      {/* Top Search & Quick Complex/Building Bar */}
      <SearchBar
        visibleBuildings={areaData.buildings}
        selectedBuilding={selectedBuilding}
        onSelectSearchResult={handleSelectSearchResult}
        onSelectBuilding={(b) => {
          setSelectedPoi(null);
          setHighlightedParking(null);
          setSelectedBuilding(b);
          setCenter([b.lat, b.lng]);
          setZoom(18);
        }}
      />

      {/* Add-Parking Mode Banner */}
      {isAddingParkingMode && !pendingParkingCoords && (
        <div className="fixed left-1/2 top-24 z-[1060] flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-emerald-400/60 bg-emerald-950/95 px-4 py-2.5 text-xs font-semibold text-emerald-100 shadow-2xl backdrop-blur">
          <span>Газрын зураг дээр шөнө машин тавих боломжтой цэгээ дарна уу</span>
          <button
            onClick={() => setIsAddingParkingMode(false)}
            className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            Цуцлах
          </button>
        </div>
      )}

      {/* Right Floating Controls */}
      <div className="fixed right-3 top-28 z-[1000] flex flex-col gap-2 sm:top-3">
        <button
          onClick={cycleLayer}
          className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#111827]/95 px-3 py-2 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur hover:border-amber-500/60"
          title="Газрын зургийн горим солих"
        >
          <Layers className="h-4 w-4 text-amber-400" />
          <span className="hidden sm:inline">
            {layerMode === 'dark' ? 'Шөнийн' : layerMode === 'satellite' ? 'Сансрын' : 'Энгийн'}
          </span>
        </button>

        <button
          onClick={handleLocateMe}
          className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#111827]/95 px-3 py-2 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur hover:border-sky-400"
          title="Миний байршил"
        >
          <Crosshair className="h-4 w-4 text-sky-400" />
          <span className="hidden sm:inline">Миний байршил</span>
        </button>

        <button
          onClick={() => {
            setSelectedBuilding(null);
            setSelectedPoi(null);
            setIsAddingParkingMode((v) => !v);
          }}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold shadow-lg backdrop-blur transition ${
            isAddingParkingMode
              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
              : 'border-slate-700/80 bg-[#111827]/95 text-slate-200 hover:border-emerald-400'
          }`}
          title="Шөнийн зогсоол тэмдэглэх"
        >
          <PlusCircle className="h-4 w-4 text-emerald-400" />
          <span className="hidden sm:inline">+ Зогсоол</span>
        </button>

        <button
          onClick={() => setShowSavedNotesModal(true)}
          className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#111827]/95 px-3 py-2 text-xs font-semibold text-slate-200 shadow-lg backdrop-blur hover:border-sky-400"
          title="Хадгалсан тэмдэглэлүүд"
        >
          <Bookmark className="h-4 w-4 text-sky-400" />
          <span className="rounded-full bg-sky-500/20 px-1.5 text-[11px] font-bold text-sky-300">
            {savedNotesList.length}
          </span>
        </button>

        {/* POI Filter Toggles */}
        <div className="mt-1 flex flex-col gap-1.5 rounded-xl border border-slate-800 bg-[#111827]/90 p-1.5 backdrop-blur">
          <button
            onClick={() => setShowParking(!showParking)}
            className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
              showParking ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-500'
            }`}
            title="Зогсоол харуулах"
          >
            <ParkingCircle className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Зогсоол</span>
          </button>
          <button
            onClick={() => setShowGates(!showGates)}
            className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
              showGates ? 'bg-red-500/20 text-red-300' : 'text-slate-500'
            }`}
            title="Шлагбаум / Хаалт"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Хаалт</span>
          </button>
          <button
            onClick={() => setShowEntrances(!showEntrances)}
            className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
              showEntrances ? 'bg-sky-500/20 text-sky-300' : 'text-slate-500'
            }`}
            title="Орц харуулах"
          >
            <DoorOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Орц</span>
          </button>
        </div>
      </div>

      {/* Status Pill (Zoom prompt or Loading) */}
      <div className="pointer-events-none fixed bottom-4 left-3 z-[999] flex flex-col gap-1.5">
        {currentZoom < 14.5 && (
          <div className="rounded-xl border border-amber-500/40 bg-[#111827]/90 px-3 py-2 text-xs font-medium text-amber-200 shadow-lg backdrop-blur">
            Байрны дугаар, зогсоол харахын тулд ойртуулна уу (Zoom +) эсвэл дээрээс хотхон сонгоно уу.
          </div>
        )}
        {isLoadingArea && (
          <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-[#111827]/90 px-3 py-2 text-xs text-slate-300 shadow-lg backdrop-blur">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
            Байрны дугаар, орц, зогсоол татаж байна...
          </div>
        )}
        {(areaError || gpsError) && (
          <div className="rounded-xl border border-red-500/50 bg-red-950/90 px-3 py-2 text-xs text-red-200 shadow-lg">
            {areaError || gpsError}
          </div>
        )}
      </div>

      {/* Selected POI Toast */}
      {selectedPoi && !selectedBuilding && (
        <div className="fixed bottom-4 left-1/2 z-[1050] -translate-x-1/2 rounded-2xl border border-slate-700 bg-[#111827]/95 px-4 py-3 shadow-2xl backdrop-blur">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`rounded-lg px-2 py-1 text-xs font-bold ${
                selectedPoi.type === 'gate'
                  ? 'bg-red-500 text-white'
                  : selectedPoi.type === 'parking'
                  ? 'bg-emerald-500 text-white'
                  : 'bg-sky-400 text-slate-950'
              }`}
            >
              {selectedPoi.label}
            </span>
            {selectedPoi.details && (
              <span className="text-xs text-slate-300">{selectedPoi.details}</span>
            )}
            {selectedPoi.type === 'parking' && (
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${selectedPoi.lat},${selectedPoi.lng}&travelmode=driving`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-500/30"
              >
                <Navigation className="h-3 w-3" />
                Очих
              </a>
            )}
            {selectedPoi.isCustom && (
              <button
                onClick={() => {
                  setCustomParkingSpots(deleteCustomParkingSpot(selectedPoi.id));
                  setSelectedPoi(null);
                }}
                className="flex items-center gap-1 rounded-lg bg-red-500/20 px-2 py-1 text-xs font-bold text-red-300 hover:bg-red-500/30"
              >
                <Trash2 className="h-3 w-3" />
                Устгах
              </button>
            )}
            <button
              onClick={() => setSelectedPoi(null)}
              className="ml-1 text-xs text-slate-400 hover:text-white"
            >
              Хаах
            </button>
          </div>
        </div>
      )}

      {/* Selected Building Sheet */}
      {selectedBuilding && (
        <BuildingSheet
          building={selectedBuilding}
          pois={areaData.pois}
          customParkingSpots={customParkingSpots}
          highlightedParkingId={highlightedParking?.id || null}
          existingNote={notes[`${selectedBuilding.lat.toFixed(5)},${selectedBuilding.lng.toFixed(5)}`]}
          onFocusParking={(spot) => {
            setHighlightedParking(spot);
            const midLat = (selectedBuilding.lat + spot.lat) / 2;
            const midLng = (selectedBuilding.lng + spot.lng) / 2;
            setCenter([midLat, midLng]);
            setZoom(17.5);
          }}
          onStartAddParking={() => {
            setSelectedBuilding(null);
            setHighlightedParking(null);
            setIsAddingParkingMode(true);
          }}
          onSaveNote={(note) => setNotes(saveDriverNote(note))}
          onDeleteNote={(key) => setNotes(deleteDriverNote(key))}
          onClose={() => {
            setSelectedBuilding(null);
            setHighlightedParking(null);
          }}
        />
      )}

      {/* Add Custom Night Parking Modal */}
      {pendingParkingCoords && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-emerald-500/40 bg-[#111827] p-4 shadow-2xl">
            <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-300">
              <ParkingCircle className="h-4 w-4" />
              Шөнийн зогсоол тэмдэглэх
            </h3>
            <p className="mt-1 text-[11px] text-slate-400">
              Координат: {pendingParkingCoords.lat.toFixed(5)}, {pendingParkingCoords.lng.toFixed(5)}
            </p>

            <div className="mt-3 space-y-2.5">
              <input
                type="text"
                value={newParkingLabel}
                onChange={(e) => setNewParkingLabel(e.target.value)}
                placeholder="Нэр (ж: Хойд дэлгүүрийн урд зогсоол)"
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-emerald-400"
              />
              <textarea
                rows={2}
                value={newParkingNote}
                onChange={(e) => setNewParkingNote(e.target.value)}
                placeholder="Тэмдэглэл (ж: 22:00-аас хойш сул, 50м алхаад орно)"
                className="w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-emerald-400"
              />
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={newParkingFreeAtNight}
                  onChange={(e) => setNewParkingFreeAtNight(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-500"
                />
                Шөнийн цагаар үнэгүй / чөлөөтэй зогсох боломжтой
              </label>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => {
                  setPendingParkingCoords(null);
                  setIsAddingParkingMode(false);
                }}
                className="rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-700"
              >
                Цуцлах
              </button>
              <button
                onClick={handleSaveNewParking}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Хадгалах
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Saved Notes Modal */}
      {showSavedNotesModal && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl border border-slate-700 bg-[#111827] p-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-100">
                Хадгалсан тэмдэглэлүүд ({savedNotesList.length})
              </h3>
              <div className="flex items-center gap-2">
                {savedNotesList.length > 0 && (
                  <button
                    onClick={handleExportNotes}
                    className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-sky-300 hover:bg-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Татах
                  </button>
                )}
                <button
                  onClick={() => setShowSavedNotesModal(false)}
                  className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700"
                >
                  Хаах
                </button>
              </div>
            </div>

            <div className="dark-scroll mt-3 flex-1 space-y-2 overflow-y-auto">
              {savedNotesList.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  Одоогоор хадгалсан тэмдэглэл алга. Газрын зураг дээрх аль ч байрыг дарж зогсоол, шлагбаум код зэргээ хадгалаарай.
                </p>
              ) : (
                savedNotesList.map((n) => (
                  <button
                    key={n.key}
                    onClick={() => {
                      setCenter([n.lat, n.lng]);
                      setZoom(18);
                      setShowSavedNotesModal(false);
                    }}
                    className="w-full rounded-xl border border-slate-800 bg-[#0B0F17] p-3 text-left transition hover:border-sky-500/50"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-300">{n.title}</span>
                      {n.hasFreightLift && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                          Ачааны лифт
                        </span>
                      )}
                    </div>
                    {n.note && <p className="mt-1 text-xs text-slate-300">{n.note}</p>}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
