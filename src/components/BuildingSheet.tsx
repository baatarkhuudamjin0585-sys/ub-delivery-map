import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Navigation,
  ParkingCircle,
  Save,
  Trash2,
  X,
  ArrowUpDown,
  ShieldAlert,
  Footprints,
  Moon,
  MapPin,
  Plus,
} from 'lucide-react';
import {
  BuildingItem,
  CustomParkingSpot,
  DriverNote,
  ParkingSide,
  PoiItem,
} from '../types/map';
import { UB_COMPLEXES } from '../data/ubComplexes';
import { distanceMeters, makeNoteKey } from '../services/notesService';

interface BuildingSheetProps {
  building: BuildingItem;
  pois: PoiItem[];
  customParkingSpots: CustomParkingSpot[];
  highlightedParkingId: string | null;
  existingNote?: DriverNote;
  onFocusParking: (spot: { id: string; lat: number; lng: number; label: string }) => void;
  onStartAddParking: () => void;
  onSaveNote: (note: DriverNote) => void;
  onDeleteNote: (key: string) => void;
  onClose: () => void;
}

const PARKING_SIDES: { value: ParkingSide; label: string }[] = [
  { value: 'north', label: 'Хойд талд' },
  { value: 'south', label: 'Урд талд' },
  { value: 'east', label: 'Зүүн талд' },
  { value: 'west', label: 'Баруун талд' },
  { value: 'underground', label: 'Доорх зогсоол' },
];

export const BuildingSheet: React.FC<BuildingSheetProps> = ({
  building,
  pois,
  customParkingSpots,
  highlightedParkingId,
  existingNote,
  onFocusParking,
  onStartAddParking,
  onSaveNote,
  onDeleteNote,
  onClose,
}) => {
  const [noteText, setNoteText] = useState(existingNote?.note || '');
  const [parkingSide, setParkingSide] = useState<ParkingSide>(existingNote?.parkingSide || '');
  const [hasFreightLift, setHasFreightLift] = useState(existingNote?.hasFreightLift || false);
  const [copied, setCopied] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [activeTab, setActiveTab] = useState<'parking' | 'note'>('parking');

  const noteKey = makeNoteKey(building.lat, building.lng);

  useEffect(() => {
    setNoteText(existingNote?.note || '');
    setParkingSide(existingNote?.parkingSide || '');
    setHasFreightLift(existingNote?.hasFreightLift || false);
    setSavedFlash(false);
  }, [building.id, existingNote]);

  // Find nearest known complex with nightParking tips (within 500m)
  const matchedComplex = useMemo(() => {
    let best: { complex: (typeof UB_COMPLEXES)[number]; dist: number } | null = null;
    for (const c of UB_COMPLEXES) {
      if (!c.nightParking) continue;
      const d = distanceMeters(building.lat, building.lng, c.lat, c.lng);
      if (d <= 550 && (!best || d < best.dist)) {
        best = { complex: c, dist: d };
      }
    }
    return best?.complex || null;
  }, [building.lat, building.lng]);

  // Compute nearest parking spots (OSM + user custom night parking spots) within 400m
  const nearbyParking = useMemo(() => {
    const osmParkings = pois
      .filter((p) => p.type === 'parking')
      .map((p) => ({
        id: p.id,
        label: p.label,
        details: p.details || 'Зогсоол',
        lat: p.lat,
        lng: p.lng,
        dist: distanceMeters(building.lat, building.lng, p.lat, p.lng),
        isNightFriendly: p.isNightFriendly !== false,
        isCustom: false,
      }));

    const customOnes = customParkingSpots.map((s) => ({
      id: s.id,
      label: s.label,
      details: s.note || (s.freeAtNight ? 'Шөнө чөлөөтэй (миний тэмдэглэсэн)' : 'Миний тэмдэглэсэн зогсоол'),
      lat: s.lat,
      lng: s.lng,
      dist: distanceMeters(building.lat, building.lng, s.lat, s.lng),
      isNightFriendly: s.freeAtNight,
      isCustom: true,
    }));

    return [...customOnes, ...osmParkings]
      .filter((p) => p.dist <= 400)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 5);
  }, [building.lat, building.lng, pois, customParkingSpots]);

  // Nearby gates/barriers within 200m
  const nearbyGates = useMemo(() => {
    return pois
      .filter((p) => p.type === 'gate')
      .map((p) => ({
        ...p,
        dist: distanceMeters(building.lat, building.lng, p.lat, p.lng),
      }))
      .filter((p) => p.dist <= 200)
      .sort((a, b) => a.dist - b.dist);
  }, [building.lat, building.lng, pois]);

  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${building.lat},${building.lng}&travelmode=driving`;

  const handleCopyCoords = async () => {
    try {
      await navigator.clipboard.writeText(`${building.lat.toFixed(6)}, ${building.lng.toFixed(6)}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleSave = () => {
    onSaveNote({
      key: noteKey,
      title: `${building.houseNumber}-р байр${building.street ? ` (${building.street})` : ''}`,
      lat: building.lat,
      lng: building.lng,
      note: noteText.trim(),
      parkingSide,
      hasFreightLift,
      updatedAt: Date.now(),
    });
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1800);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[1050] p-3 sm:left-auto sm:right-3 sm:bottom-3 sm:w-[410px]">
      <div className="dark-scroll max-h-[78vh] overflow-y-auto rounded-2xl border border-slate-700/90 bg-[#111827]/95 p-4 shadow-2xl backdrop-blur-lg">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-amber-500 px-2.5 py-1 text-base font-extrabold text-slate-950">
                {building.houseNumber}
              </span>
              <h2 className="text-base font-bold text-slate-100">
                {building.name && building.name !== building.houseNumber
                  ? building.name
                  : `${building.houseNumber}-р байр`}
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {[
                matchedComplex?.name.split(' (')[0] || building.complexName,
                building.street,
                building.levels ? `${building.levels} давхар` : null,
              ]
                .filter(Boolean)
                .join(' • ') || 'Улаанбаатар хот'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Хаах"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Primary Navigation Actions */}
        <div className="mt-3 flex gap-2">
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 active:scale-[0.99]"
          >
            <Navigation className="h-4 w-4" />
            Google Maps-ээр чиглүүлэх
          </a>
          <button
            onClick={handleCopyCoords}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700"
            title="Координат хуулах"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Хуулсан' : 'GPS'}
          </button>
        </div>

        {/* Tab Switcher: Night Parking vs Driver Notes */}
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-[#0B0F17] p-1">
          <button
            onClick={() => setActiveTab('parking')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
              activeTab === 'parking'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ParkingCircle className="h-3.5 w-3.5" />
            Ойрхон зогсоол ({nearbyParking.length})
          </button>
          <button
            onClick={() => setActiveTab('note')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
              activeTab === 'note'
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            Миний тэмдэглэл {existingNote ? '•' : ''}
          </button>
        </div>

        {activeTab === 'parking' ? (
          <div className="mt-3 space-y-2.5">
            {/* Complex Night Parking Advice */}
            {matchedComplex?.nightParking && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                    <Moon className="h-3.5 w-3.5" />
                    Шөнө зогсох зөвлөмж
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                      matchedComplex.nightParking.gateRule === 'guarded'
                        ? 'bg-red-500/20 text-red-300'
                        : matchedComplex.nightParking.gateRule === 'barrier'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {matchedComplex.nightParking.gateLabel}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] font-semibold text-slate-200">
                  Тохиромжтой хэсэг: <span className="text-emerald-300">{matchedComplex.nightParking.bestDropoff}</span>
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                  {matchedComplex.nightParking.nightTip}
                </p>
              </div>
            )}

            {/* Nearby Gates Warning */}
            {nearbyGates.length > 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-950/30 px-3 py-2 text-[11px] text-red-200">
                <ShieldAlert className="h-4 w-4 shrink-0 text-red-400" />
                <span>
                  Энэ байрны ойролцоо <strong>{nearbyGates.length} шлагбаум / хаалт</strong> байна
                  (хамгийн ойр нь ~{nearbyGates[0].dist}м).
                </span>
              </div>
            )}

            {/* Nearest Parking List */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-400">
                  Хамгийн ойр зогсоолууд (400м дотор)
                </span>
                <button
                  onClick={onStartAddParking}
                  className="flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                >
                  <Plus className="h-3 w-3" />
                  Шөнийн зогсоол нэмэх
                </button>
              </div>

              {nearbyParking.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3 text-center">
                  <p className="text-xs text-slate-400">
                    OpenStreetMap дээр энэ байрнаас 400м дотор зогсоол тэмдэглэгдээгүй байна.
                  </p>
                  <button
                    onClick={onStartAddParking}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/30"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Өөрөө шөнийн зогсоол тэмдэглэх
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {nearbyParking.map((spot) => {
                    const walkMin = Math.max(1, Math.round(spot.dist / 70));
                    const isHighlighted = highlightedParkingId === spot.id;
                    const parkNavUrl = `https://www.google.com/maps/dir/?api=1&destination=${spot.lat},${spot.lng}&travelmode=driving`;
                    return (
                      <div
                        key={spot.id}
                        className={`rounded-xl border p-2.5 transition ${
                          isHighlighted
                            ? 'border-emerald-400 bg-emerald-950/40'
                            : 'border-slate-800 bg-[#0B0F17]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-bold text-slate-100">
                                {spot.label}
                              </span>
                              {spot.isCustom && (
                                <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                                  Минийх
                                </span>
                              )}
                              {spot.isNightFriendly && !spot.isCustom && (
                                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                  Шөнө OK
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-400">{spot.details}</p>
                            <div className="mt-1 flex items-center gap-2 text-[11px] font-semibold text-emerald-300">
                              <span className="flex items-center gap-1">
                                <Footprints className="h-3 w-3" />
                                ~{spot.dist}м ({walkMin} мин алхана)
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-col gap-1">
                            <button
                              onClick={() =>
                                onFocusParking({
                                  id: spot.id,
                                  lat: spot.lat,
                                  lng: spot.lng,
                                  label: spot.label,
                                })
                              }
                              className="flex items-center justify-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                            >
                              <MapPin className="h-3 w-3 text-emerald-400" />
                              Харах
                            </button>
                            <a
                              href={parkNavUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                            >
                              <Navigation className="h-3 w-3" />
                              Очих
                            </a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Driver Night Notes Section */
          <div className="mt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-sky-400">
                <ParkingCircle className="h-3.5 w-3.5" />
                Энэ байрны хувийн тэмдэглэл
              </span>
              {existingNote && (
                <button
                  onClick={() => onDeleteNote(noteKey)}
                  className="flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300"
                >
                  <Trash2 className="h-3 w-3" />
                  Устгах
                </button>
              )}
            </div>

            {/* Parking side chips */}
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {PARKING_SIDES.map((side) => {
                const active = parkingSide === side.value;
                return (
                  <button
                    key={side.value}
                    type="button"
                    onClick={() => setParkingSide(active ? '' : side.value)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-emerald-500 text-slate-950'
                        : 'border border-slate-700 bg-slate-800/60 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {side.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setHasFreightLift(!hasFreightLift)}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  hasFreightLift
                    ? 'bg-sky-400 text-slate-950'
                    : 'border border-slate-700 bg-slate-800/60 text-slate-300 hover:border-slate-600'
                }`}
              >
                <ArrowUpDown className="h-3 w-3" />
                Ачааны лифт
              </button>
            </div>

            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={2}
              placeholder="Ж: Шлагбаум код 1234*, 2-р орц баруун талд, хаалттай хашаа..."
              className="w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-400"
            />

            <button
              onClick={handleSave}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500/20 px-3 py-2 text-xs font-bold text-sky-300 ring-1 ring-sky-500/40 transition hover:bg-sky-500/30"
            >
              {savedFlash ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Тэмдэглэл хадгалагдлаа
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" />
                  Тэмдэглэл хадгалах
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
