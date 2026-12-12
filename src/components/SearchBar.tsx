import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Search, X, Building2, Sparkles, Phone, KeyRound } from 'lucide-react';
import { UB_COMPLEXES } from '../data/ubComplexes';
import { searchUlaanbaatar } from '../services/osmService';
import { parseMessyAddress } from '../services/addressParser';
import { BuildingItem, SearchResult } from '../types/map';

interface SearchBarProps {
  visibleBuildings: BuildingItem[];
  selectedBuilding: BuildingItem | null;
  onSelectSearchResult: (result: SearchResult) => void;
  onSelectBuilding: (b: BuildingItem) => void;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  visibleBuildings,
  selectedBuilding,
  onSelectSearchResult,
  onSelectBuilding,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const parsed = useMemo(() => (query.trim() ? parseMessyAddress(query) : null), [query]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      if (abortRef.current) abortRef.current.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setIsSearching(true);
      try {
        const res = await searchUlaanbaatar(trimmed, ctrl.signal);
        setResults(res);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setResults([]);
        }
      } finally {
        setIsSearching(false);
      }
    }, 280);

    return () => window.clearTimeout(timer);
  }, [query]);

  const sortedBuildings = [...visibleBuildings]
    .sort((a, b) => a.houseNumber.localeCompare(b.houseNumber, undefined, { numeric: true }))
    .slice(0, 40);

  return (
    <div ref={wrapperRef} className="pointer-events-none fixed inset-x-0 top-0 z-[1000] flex flex-col gap-2 p-3 sm:max-w-md">
      {/* Search Input Card */}
      <div className="pointer-events-auto relative rounded-2xl border border-slate-700/80 bg-[#111827]/95 shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-2.5 px-3.5 py-2.5">
          <Search className="h-5 w-5 shrink-0 text-amber-400" />
          <input
            type="text"
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            placeholder="Хотхон эсвэл биллийн хаяг шууд хуулж тавих..."
            className="w-full bg-transparent text-sm font-medium text-slate-100 placeholder-slate-400 outline-none"
          />
          {query && (
            <button
              onClick={() => {
                setQuery('');
                setResults([]);
              }}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              aria-label="Цэвэрлэх"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Smart Parsed Messy Address Banner */}
        {isOpen && parsed && parsed.isMessyInput && (
          <div className="border-t border-slate-800 bg-sky-950/30 px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-sky-300">
                <Sparkles className="h-3.5 w-3.5" />
                Хаяг задлагч (Автомат танилт)
              </span>
              {parsed.complex && (
                <button
                  onClick={() => {
                    onSelectSearchResult({
                      id: `preset-${parsed.complex!.id}`,
                      title: parsed.complex!.name,
                      subtitle: `${parsed.complex!.district} дүүрэг`,
                      lat: parsed.complex!.lat,
                      lng: parsed.complex!.lng,
                      zoom: parsed.complex!.zoom || 17,
                      source: 'preset',
                      targetBuildingQuery: parsed.buildingNumber,
                    });
                    setIsOpen(false);
                  }}
                  className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400"
                >
                  Очих →
                </button>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
              {parsed.complex && (
                <span className="rounded-md bg-amber-500/20 px-2 py-0.5 font-bold text-amber-200">
                  {parsed.complex.name.split(' (')[0]}
                </span>
              )}
              {parsed.buildingNumber && (
                <span className="rounded-md bg-slate-800 px-2 py-0.5 font-bold text-amber-300">
                  Байр: {parsed.buildingNumber}
                </span>
              )}
              {parsed.entrance && (
                <span className="rounded-md bg-slate-800 px-2 py-0.5 font-semibold text-slate-200">
                  Орц: {parsed.entrance}
                </span>
              )}
              {parsed.floor && (
                <span className="rounded-md bg-slate-800 px-2 py-0.5 font-semibold text-slate-200">
                  {parsed.floor} давхар
                </span>
              )}
              {parsed.apartment && (
                <span className="rounded-md bg-slate-800 px-2 py-0.5 font-semibold text-slate-200">
                  Тоот: {parsed.apartment}
                </span>
              )}
              {parsed.doorCode && (
                <span className="flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-0.5 font-bold text-emerald-300">
                  <KeyRound className="h-3 w-3" />
                  Код: {parsed.doorCode}
                </span>
              )}
              {parsed.phones.map((ph) => (
                <a
                  key={ph}
                  href={`tel:${ph}`}
                  className="flex items-center gap-1 rounded-md bg-sky-500/20 px-2 py-0.5 font-bold text-sky-300 hover:bg-sky-500/30"
                >
                  <Phone className="h-3 w-3" />
                  {ph}
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Search Dropdown */}
        {isOpen && (query.trim().length > 0 || results.length > 0) && (
          <div className="dark-scroll max-h-64 overflow-y-auto border-t border-slate-800 px-2 py-2">
            {isSearching && (
              <div className="px-3 py-2 text-xs text-slate-400">Хайж байна...</div>
            )}
            {!isSearching && results.length === 0 && !parsed?.complex && (
              <div className="px-3 py-2 text-xs text-slate-400">
                Илэрц олдсонгүй. Хотхоны нэрээ шалгаад дахин оролдоно уу.
              </div>
            )}
            {results.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  onSelectSearchResult(item);
                  setIsOpen(false);
                }}
                className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-800/80"
              >
                <MapPin
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    item.source === 'preset' ? 'text-amber-400' : 'text-sky-400'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-slate-100">
                      {item.title}
                    </span>
                    {item.targetBuildingQuery && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-bold text-amber-300">
                        {item.targetBuildingQuery}-р байр
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-slate-400">{item.subtitle}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Quick Popular Complexes Strip (when search is closed) */}
      {!isOpen && (
        <div className="pointer-events-auto dark-scroll flex items-center gap-1.5 overflow-x-auto pb-1">
          {UB_COMPLEXES.slice(0, 10).map((c) => (
            <button
              key={c.id}
              onClick={() =>
                onSelectSearchResult({
                  id: `preset-${c.id}`,
                  title: c.name,
                  subtitle: `${c.district} дүүрэг`,
                  lat: c.lat,
                  lng: c.lng,
                  zoom: c.zoom || 17,
                  source: 'preset',
                })
              }
              className="shrink-0 rounded-full border border-slate-700/80 bg-[#111827]/90 px-3 py-1.5 text-xs font-medium text-slate-200 shadow backdrop-blur transition hover:border-amber-500/60 hover:text-amber-300"
            >
              {c.name.split(' (')[0]}
            </button>
          ))}
        </div>
      )}

      {/* Visible Building Numbers Quick-Tap Strip */}
      {!isOpen && sortedBuildings.length > 0 && (
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-slate-800/90 bg-[#0B0F17]/85 px-2.5 py-1.5 backdrop-blur">
          <Building2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span className="shrink-0 text-[11px] font-semibold text-slate-400">Байр:</span>
          <div className="dark-scroll flex items-center gap-1 overflow-x-auto">
            {sortedBuildings.map((b) => {
              const active = selectedBuilding?.id === b.id;
              return (
                <button
                  key={b.id}
                  onClick={() => onSelectBuilding(b)}
                  className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-bold transition ${
                    active
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800/90 text-amber-200 hover:bg-slate-700'
                  }`}
                >
                  {b.houseNumber}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
