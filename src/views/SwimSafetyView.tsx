import { FormEvent, useEffect, useState } from 'react';
import { AlertTriangle, Bookmark, BookmarkCheck, Phone, Search, ShieldAlert } from 'lucide-react';
import { MarineForecastResponse, OceanLocation, SavedPlace, UnitSystem } from '../types/marine';
import { TranslationDictionary } from '../i18n/types';
import { EMERGENCY_CONTACTS, SWIM_BEACHES } from '../data/sriLankaCatalog';
import { fetchMarineForecast, searchCoastalLocations } from '../services/oceanApi';
import {
  degToCompass,
  evaluateSwimStatus,
  formatSpeed,
  formatTemp,
  formatWaveHeight,
  wmoWeatherLabel,
} from '../utils/marineMath';
import { ErrorState, LoadingSkeletonRows, NoticeCallout, SourceFooterLine } from '../components/DataMeta';
import { AiBriefPanel } from '../components/AiBriefPanel';

interface SwimSafetyViewProps {
  t: TranslationDictionary;
  units: UnitSystem;
  languageName: string;
  onToggleSave: (place: Omit<SavedPlace, 'savedAt'>) => void;
  isPlaceSaved: (id: string) => boolean;
}

export function SwimSafetyView({
  t,
  units,
  languageName,
  onToggleSave,
  isPlaceSaved,
}: SwimSafetyViewProps) {
  const [selectedBeach, setSelectedBeach] = useState<OceanLocation>(SWIM_BEACHES[0]);
  const [forecast, setForecast] = useState<MarineForecastResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<OceanLocation[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const loadBeach = (loc: OceanLocation, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    fetchMarineForecast(loc.lat, loc.lon, 2, signal)
      .then((data) => {
        setForecast(data);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to load beach conditions.');
        setLoading(false);
      });
  };

  useEffect(() => {
    const controller = new AbortController();
    loadBeach(selectedBeach, controller.signal);
    return () => controller.abort();
  }, [selectedBeach]);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await searchCoastalLocations(q);
      setSearchResults(res);
      if (res.length === 0) setSearchError(t.common.noResults);
    } catch (err) {
      setSearchResults([]);
      setSearchError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const forecastMatchesBeach = Boolean(
    forecast &&
      Math.abs(forecast.coordinates.lat - selectedBeach.lat) < 0.02 &&
      Math.abs(forecast.coordinates.lon - selectedBeach.lon) < 0.02
  );
  const activeForecast = forecastMatchesBeach ? forecast : null;
  const cur = activeForecast?.current;
  const swimEval = evaluateSwimStatus(
    cur?.waveHeightM ?? null,
    cur?.windSpeedKmh ?? null,
    cur?.currentVelocityKmh ?? null,
    cur?.weatherCode ?? null
  );

  const statusPresentation = {
    official_warning: {
      label: t.swimSafety.officialWarning,
      classes: 'bg-rose-50 border-rose-300 text-rose-950',
      iconColor: 'text-rose-700',
    },
    caution: {
      label: t.swimSafety.caution,
      classes: 'bg-amber-50 border-amber-300 text-amber-950',
      iconColor: 'text-amber-700',
    },
    unavailable: {
      label: t.swimSafety.infoUnavailable,
      classes: 'bg-slate-100 border-slate-300 text-slate-900',
      iconColor: 'text-slate-600',
    },
    no_current_warning: {
      label: t.swimSafety.noWarningFound,
      classes: 'bg-[#E8F4F6] border-[#A7D5DC] text-[#0B3A4A]',
      iconColor: 'text-[#0B7883]',
    },
  }[swimEval.status];

  return (
    <div className="space-y-6">
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-amber-800">Module 04 · Beach Conditions & Warnings</p>
          <h1 className="text-2xl font-semibold text-[#0B1F3A] tracking-tight mt-1">
            {t.swimSafety.title}
          </h1>
          <p className="text-sm text-[#526478] mt-1">{t.swimSafety.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() =>
            onToggleSave({
              id: selectedBeach.id,
              name: selectedBeach.name,
              region: selectedBeach.region,
              lat: selectedBeach.lat,
              lon: selectedBeach.lon,
              category: 'beach',
              note: 'Saved swimming beach',
            })
          }
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border self-start lg:self-auto cursor-pointer ${
            isPlaceSaved(selectedBeach.id)
              ? 'bg-[#E8F4F6] border-[#0E9AA7] text-[#0B7883]'
              : 'bg-white border-[#DCE4EC] text-[#0B1F3A] hover:bg-slate-50'
          }`}
        >
          {isPlaceSaved(selectedBeach.id) ? (
            <>
              <BookmarkCheck className="w-3.5 h-3.5" />
              {t.common.saved}
            </>
          ) : (
            <>
              <Bookmark className="w-3.5 h-3.5" />
              {t.common.save}
            </>
          )}
        </button>
      </header>

      <NoticeCallout
        title="Important Water Safety Notice"
        body={t.swimSafety.disclaimer}
        tone="danger"
      />

      {/* Beach Selection & Search */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5 space-y-4">
        <form onSubmit={handleSearch} className="max-w-md flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#526478] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.common.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-xs border border-[#DCE4EC] rounded-md bg-white text-[#0F1E30]"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="px-4 py-2 text-xs font-medium rounded-md bg-[#0F4C81] text-white hover:bg-[#0B3A63] disabled:opacity-60 cursor-pointer"
          >
            {searching ? '…' : t.common.searchButton}
          </button>
        </form>
        {searchError && <p className="text-xs text-rose-700">{searchError}</p>}

        {searchResults.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {searchResults.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setSelectedBeach(r);
                  setSearchResults([]);
                }}
                className="px-3 py-1.5 text-xs bg-slate-50 border border-[#DCE4EC] rounded-md hover:bg-[#E8F4F6] cursor-pointer"
              >
                {r.name}, {r.country}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#DCE4EC]">
          {SWIM_BEACHES.map((beach) => (
            <button
              key={beach.id}
              type="button"
              onClick={() => setSelectedBeach(beach)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                selectedBeach.id === beach.id
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-[#0F1E30] border-[#DCE4EC] hover:bg-slate-50'
              }`}
            >
              {beach.name}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <ErrorState
          title={t.common.errorTitle}
          message={error}
          retryLabel={t.common.retry}
          onRetry={() => loadBeach(selectedBeach)}
        />
      )}

      {/* Primary Safety Status Banner */}
      <section className={`border rounded-lg p-5 ${statusPresentation.classes}`}>
        <div className="flex items-start gap-3">
          {swimEval.status === 'caution' || swimEval.status === 'official_warning' ? (
            <AlertTriangle className={`w-5 h-5 mt-0.5 shrink-0 ${statusPresentation.iconColor}`} />
          ) : (
            <ShieldAlert className={`w-5 h-5 mt-0.5 shrink-0 ${statusPresentation.iconColor}`} />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium opacity-80">{selectedBeach.name} · {selectedBeach.region}</p>
            <h2 className="text-lg font-semibold mt-0.5">{statusPresentation.label}</h2>
            <p className="text-xs leading-relaxed mt-1.5 opacity-90">{swimEval.reason}</p>
            {selectedBeach.seasonNote && (
              <p className="text-xs mt-2 opacity-85">Coastal profile: {selectedBeach.seasonNote}</p>
            )}
          </div>
        </div>
      </section>

      {/* Forecast Conditions + Unmonitored Hazard Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-6 bg-white border border-[#DCE4EC] rounded-lg p-5">
          <h3 className="text-base font-semibold text-[#0B1F3A]">Connected Forecast Readings</h3>
          {loading && !activeForecast ? (
            <div className="mt-4">
              <LoadingSkeletonRows rows={4} />
            </div>
          ) : (
            <dl className="mt-4 divide-y divide-[#DCE4EC] text-xs">
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#526478]">{t.metrics.waveHeight}</dt>
                <dd className="metric-value font-semibold text-[#0B1F3A]">
                  {formatWaveHeight(cur?.waveHeightM, units)} ({degToCompass(cur?.waveDirectionDeg)})
                </dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#526478]">{t.metrics.current}</dt>
                <dd className="metric-value font-semibold text-[#0B1F3A]">
                  {formatSpeed(cur?.currentVelocityKmh, units)} ({degToCompass(cur?.currentDirectionDeg)})
                </dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#526478]">{t.metrics.wind}</dt>
                <dd className="metric-value font-semibold text-[#0B1F3A]">
                  {formatSpeed(cur?.windSpeedKmh, units)} · Gust {formatSpeed(cur?.windGustsKmh, units)}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#526478]">{t.metrics.weather}</dt>
                <dd className="font-semibold text-[#0B1F3A]">
                  {wmoWeatherLabel(cur?.weatherCode)} · <span className="metric-value">{formatTemp(cur?.airTempC)}</span>
                </dd>
              </div>
            </dl>
          )}
          {activeForecast && (
            <div className="mt-4 pt-3 border-t border-[#DCE4EC]">
              <SourceFooterLine
                source="Open-Meteo Marine & Weather API"
                updatedAt={activeForecast.fetchedAt}
                modelTime={activeForecast.current.modelTime}
                classification="forecast"
                t={t}
              />
            </div>
          )}
        </section>

        <section className="lg:col-span-6 bg-white border border-[#DCE4EC] rounded-lg p-5">
          <h3 className="text-base font-semibold text-[#0B1F3A]">Local Hazard & Patrol Feeds</h3>
          <p className="text-xs text-[#526478] mt-1">
            Absence of connected alerts never guarantees water safety.
          </p>
          <dl className="mt-4 divide-y divide-[#DCE4EC] text-xs">
            <div className="py-3">
              <dt className="text-[#526478]">{t.swimSafety.ripCurrent}</dt>
              <dd className="font-semibold text-slate-700 mt-0.5">{t.swimSafety.unknownUnavailable}</dd>
            </div>
            <div className="py-3">
              <dt className="text-[#526478]">{t.swimSafety.marineAnimals}</dt>
              <dd className="font-semibold text-slate-700 mt-0.5">{t.swimSafety.unknownUnavailable}</dd>
            </div>
            <div className="py-3">
              <dt className="text-[#526478]">{t.swimSafety.lifeguards}</dt>
              <dd className="font-semibold text-slate-700 mt-0.5">{t.swimSafety.unknownUnavailable}</dd>
            </div>
            <div className="py-3">
              <dt className="text-[#526478]">Official national bulletin</dt>
              <dd className="mt-0.5">
                <a
                  href="https://meteo.gov.lk/marine"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#0F4C81] hover:underline"
                >
                  Sri Lanka Dept. of Meteorology (meteo.gov.lk/marine)
                </a>
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Emergency Contacts */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5">
        <h3 className="text-base font-semibold text-[#0B1F3A]">{t.swimSafety.emergencyContacts}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
          {EMERGENCY_CONTACTS.map((c) => (
            <a
              key={c.id}
              href={`tel:${c.number.replace(/[^+\d]/g, '')}`}
              className="block border border-[#DCE4EC] rounded-md p-3.5 bg-slate-50/60 hover:bg-[#E8F4F6]/60 hover:border-[#0E9AA7] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81]"
            >
              <p className="text-xs font-semibold text-[#0B1F3A]">{c.name}</p>
              <span className="mt-1 inline-flex items-center gap-1.5 metric-value text-sm font-semibold text-[#0F4C81]">
                <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                {c.number}
              </span>
              <p className="text-[11px] text-[#526478] mt-1">{c.note}</p>
            </a>
          ))}
        </div>
      </section>

      <AiBriefPanel
        mode="safety"
        locationName={selectedBeach.name}
        languageName={languageName}
        disabled={loading || !activeForecast}
        metrics={{
          waveHeightM: cur?.waveHeightM,
          wavePeriodS: cur?.wavePeriodS,
          swellHeightM: cur?.swellHeightM,
          sstC: cur?.sstC,
          currentVelocityKmh: cur?.currentVelocityKmh,
          windSpeedKmh: cur?.windSpeedKmh,
          windGustsKmh: cur?.windGustsKmh,
          pressureHpa: cur?.pressureHpa,
        }}
        t={t}
      />
    </div>
  );
}
