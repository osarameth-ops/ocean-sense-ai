import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Bookmark, BookmarkCheck, Search } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MarineForecastResponse, OceanLocation, SavedPlace, UnitSystem } from '../types/marine';
import { TranslationDictionary } from '../i18n/types';
import { SURF_SPOTS } from '../data/sriLankaCatalog';
import { fetchMarineForecast, searchCoastalLocations } from '../services/oceanApi';
import {
  degToCompass,
  evaluateSurfSuitability,
  formatSpeed,
  formatTemp,
  formatWaveHeight,
  wmoWeatherLabel,
} from '../utils/marineMath';
import { ErrorState, LoadingSkeletonRows, NoticeCallout, SourceFooterLine } from '../components/DataMeta';
import { SurfAiAnalysisPanel } from '../components/SurfAiAnalysisPanel';

interface SurfForecastViewProps {
  t: TranslationDictionary;
  units: UnitSystem;
  languageName: string;
  onToggleSave: (place: Omit<SavedPlace, 'savedAt'>) => void;
  isPlaceSaved: (id: string) => boolean;
}

export function SurfForecastView({
  t,
  units,
  languageName,
  onToggleSave,
  isPlaceSaved,
}: SurfForecastViewProps) {
  const [selectedSpot, setSelectedSpot] = useState<OceanLocation>(SURF_SPOTS[0]);
  const [forecast, setForecast] = useState<MarineForecastResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<OceanLocation[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const loadForecast = (loc: OceanLocation, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    fetchMarineForecast(loc.lat, loc.lon, 7, signal)
      .then((data) => {
        setForecast(data);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to load surf forecast.');
        setLoading(false);
      });
  };

  useEffect(() => {
    const controller = new AbortController();
    loadForecast(selectedSpot, controller.signal);
    return () => controller.abort();
  }, [selectedSpot]);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const results = await searchCoastalLocations(q);
      setSearchResults(results);
      if (results.length === 0) setSearchError(t.common.noResults);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const forecastMatchesSpot = Boolean(
    forecast &&
      Math.abs(forecast.coordinates.lat - selectedSpot.lat) < 0.02 &&
      Math.abs(forecast.coordinates.lon - selectedSpot.lon) < 0.02
  );
  const activeForecast = forecastMatchesSpot ? forecast : null;

  const chartData = useMemo(() => {
    if (!activeForecast?.hourly?.time) return [];
    const points: Array<{
      time: string;
      waveM: number | null;
      swellM: number | null;
      windKmh: number | null;
    }> = [];
    for (let i = 0; i < Math.min(48, activeForecast.hourly.time.length); i += 2) {
      const raw = activeForecast.hourly.time[i];
      const dt = new Date(raw);
      const label = Number.isNaN(dt.getTime())
        ? raw.slice(5, 16)
        : dt.toLocaleString(undefined, { weekday: 'short', hour: '2-digit' });
      const w = activeForecast.hourly.waveHeightM[i];
      const s = activeForecast.hourly.swellHeightM[i];
      const wind = activeForecast.hourly.windSpeedKmh[i];
      points.push({
        time: label,
        waveM: w !== null && w !== undefined ? Number((units === 'nautical' ? w * 3.28084 : w).toFixed(2)) : null,
        swellM: s !== null && s !== undefined ? Number((units === 'nautical' ? s * 3.28084 : s).toFixed(2)) : null,
        windKmh: wind !== null && wind !== undefined ? Number((units === 'nautical' ? wind * 0.539957 : wind).toFixed(1)) : null,
      });
    }
    return points;
  }, [activeForecast, units]);

  const dailyTimeline = useMemo(() => {
    if (!activeForecast?.hourly?.time) return [];
    const grouped = new Map<string, { waves: number[]; periods: number[]; winds: number[]; temps: number[] }>();
    activeForecast.hourly.time.forEach((timeStr, idx) => {
      const dayKey = timeStr.slice(0, 10);
      if (!grouped.has(dayKey)) {
        grouped.set(dayKey, { waves: [], periods: [], winds: [], temps: [] });
      }
      const bucket = grouped.get(dayKey)!;
      const wv = activeForecast.hourly.waveHeightM[idx];
      const pr = activeForecast.hourly.wavePeriodS[idx];
      const wd = activeForecast.hourly.windSpeedKmh[idx];
      const tp = activeForecast.hourly.airTempC[idx];
      if (wv !== null && wv !== undefined) bucket.waves.push(wv);
      if (pr !== null && pr !== undefined) bucket.periods.push(pr);
      if (wd !== null && wd !== undefined) bucket.winds.push(wd);
      if (tp !== null && tp !== undefined) bucket.temps.push(tp);
    });

    return Array.from(grouped.entries()).slice(0, 7).map(([date, b]) => {
      const maxWave = b.waves.length ? Math.max(...b.waves) : null;
      const minWave = b.waves.length ? Math.min(...b.waves) : null;
      const avgPeriod = b.periods.length ? b.periods.reduce((a, c) => a + c, 0) / b.periods.length : null;
      const maxWind = b.winds.length ? Math.max(...b.winds) : null;
      const avgTemp = b.temps.length ? b.temps.reduce((a, c) => a + c, 0) / b.temps.length : null;
      return { date, minWave, maxWave, avgPeriod, maxWind, avgTemp };
    });
  }, [activeForecast]);

  const cur = activeForecast?.current;
  const suitability = evaluateSurfSuitability(
    cur?.waveHeightM ?? null,
    cur?.wavePeriodS ?? null,
    cur?.windSpeedKmh ?? null
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#0B7883]">Module 03 · Coastal Swell & Wind</p>
          <h1 className="text-2xl font-semibold text-[#0B1F3A] tracking-tight mt-1">
            {t.surf.title}
          </h1>
          <p className="text-sm text-[#526478] mt-1">{t.surf.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() =>
            onToggleSave({
              id: selectedSpot.id,
              name: selectedSpot.name,
              region: selectedSpot.region,
              lat: selectedSpot.lat,
              lon: selectedSpot.lon,
              category: 'beach',
              note: 'Saved surf break',
            })
          }
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border transition-colors self-start lg:self-auto cursor-pointer ${
            isPlaceSaved(selectedSpot.id)
              ? 'bg-[#E8F4F6] border-[#0E9AA7] text-[#0B7883]'
              : 'bg-white border-[#DCE4EC] text-[#0B1F3A] hover:bg-slate-50'
          }`}
        >
          {isPlaceSaved(selectedSpot.id) ? (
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

      <NoticeCallout title="Model Forecast Notice" body={t.surf.disclaimer} tone="info" />

      {/* Break Selector + Global Search */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5 space-y-4">
        <div className="flex flex-col md:flex-row gap-4 md:items-end justify-between">
          <form onSubmit={handleSearch} className="flex-1 max-w-md">
            <label htmlFor="surf-search" className="block text-xs font-medium text-[#0B1F3A] mb-1.5">
              {t.surf.globalSearch}
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#526478] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="surf-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="e.g. Bali, Pipeline, Byron Bay, Arugam Bay…"
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#DCE4EC] rounded-md text-[#0F1E30]"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="px-4 py-2 text-xs font-medium bg-[#0F4C81] text-white rounded-md hover:bg-[#0B3A63] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {searching ? '…' : t.common.searchButton}
              </button>
            </div>
            {searchError && <p className="text-xs text-rose-700 mt-1.5">{searchError}</p>}
          </form>

          <p className="text-xs text-[#526478]">{t.surf.tideNote}</p>
        </div>

        {searchResults.length > 0 && (
          <div className="pt-3 border-t border-[#DCE4EC]">
            <p className="text-[11px] font-medium text-[#526478] mb-2">Search results (Open-Meteo Geocoding)</p>
            <div className="flex flex-wrap gap-2">
              {searchResults.map((res) => (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => {
                    setSelectedSpot(res);
                    setSearchResults([]);
                  }}
                  className="px-3 py-1.5 text-xs border border-[#DCE4EC] rounded-md bg-slate-50 hover:bg-[#E8F4F6] text-[#0B1F3A] cursor-pointer"
                >
                  {res.name}, {res.country}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-[#DCE4EC]">
          <p className="text-[11px] font-medium text-[#526478] mb-2">{t.surf.selectSpot}</p>
          <div className="flex flex-wrap gap-1.5">
            {SURF_SPOTS.map((spot) => (
              <button
                key={spot.id}
                type="button"
                onClick={() => setSelectedSpot(spot)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  selectedSpot.id === spot.id
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-[#0F1E30] border-[#DCE4EC] hover:bg-slate-50'
                }`}
              >
                {spot.name}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && (
        <ErrorState
          title={t.common.errorTitle}
          message={error}
          retryLabel={t.common.retry}
          onRetry={() => loadForecast(selectedSpot)}
        />
      )}

      {/* Current Surf Snapshot */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#DCE4EC]">
          <div>
            <h2 className="text-lg font-semibold text-[#0B1F3A]">{selectedSpot.name}</h2>
            <p className="text-xs text-[#526478] mt-0.5">
              {selectedSpot.region}
              {selectedSpot.breakType ? ` · ${selectedSpot.breakType}` : ''}
              {selectedSpot.skillRange ? ` · ${selectedSpot.skillRange}` : ''}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-[#526478]">{t.surf.suitability}</p>
            <p className="text-sm font-semibold text-[#0B7883] mt-0.5">{suitability.label}</p>
          </div>
        </div>

        {loading && !activeForecast ? (
          <div className="mt-4">
            <LoadingSkeletonRows rows={3} />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mt-4">
              <div>
                <p className="text-xs text-[#526478]">{t.metrics.waveHeight}</p>
                <p className="metric-value text-xl font-semibold text-[#0B1F3A] mt-0.5">
                  {formatWaveHeight(cur?.waveHeightM, units)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#526478]">{t.metrics.swell}</p>
                <p className="metric-value text-xl font-semibold text-[#0B1F3A] mt-0.5">
                  {formatWaveHeight(cur?.swellHeightM, units)}
                </p>
                <p className="text-[11px] text-[#526478]">
                  {degToCompass(cur?.swellDirectionDeg)} · {cur?.swellPeriodS ? `${cur.swellPeriodS.toFixed(1)} s` : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#526478]">{t.metrics.wavePeriod}</p>
                <p className="metric-value text-xl font-semibold text-[#0B1F3A] mt-0.5">
                  {cur?.wavePeriodS ? `${cur.wavePeriodS.toFixed(1)} s` : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#526478]">{t.metrics.wind}</p>
                <p className="metric-value text-xl font-semibold text-[#0B1F3A] mt-0.5">
                  {formatSpeed(cur?.windSpeedKmh, units)}
                </p>
                <p className="text-[11px] text-[#526478]">
                  From {degToCompass(cur?.windDirectionDeg)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#526478]">{t.metrics.sst}</p>
                <p className="metric-value text-xl font-semibold text-[#0B1F3A] mt-0.5">
                  {formatTemp(cur?.sstC)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#526478]">{t.metrics.weather}</p>
                <p className="text-sm font-semibold text-[#0B1F3A] mt-1.5">
                  {wmoWeatherLabel(cur?.weatherCode)}
                </p>
                <p className="text-[11px] text-[#526478] metric-value">{formatTemp(cur?.airTempC)}</p>
              </div>
            </div>
            <p className="text-xs text-[#526478] mt-4 pt-3 border-t border-[#DCE4EC]">
              {suitability.detail}
            </p>
            {activeForecast && (
              <div className="mt-2">
                <SourceFooterLine
                  source="Open-Meteo Marine & Weather API"
                  updatedAt={activeForecast.fetchedAt}
                  modelTime={activeForecast.current.modelTime}
                  classification="forecast"
                  t={t}
                />
              </div>
            )}
          </>
        )}
      </section>

      {/* 48-Hour Swell & Wave Chart */}
      {chartData.length > 0 && (
        <section className="bg-white border border-[#DCE4EC] rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-[#0B1F3A]">{t.surf.forecastChart}</h2>
            <span className="text-xs text-[#526478]">
              Units: {units === 'nautical' ? 'feet (ft)' : 'meters (m)'}
            </span>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5ECF2" />
                <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#526478' }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 11, fill: '#526478' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 8,
                    border: '1px solid #DCE4EC',
                    fontSize: 12,
                    backgroundColor: '#FFFFFF',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="waveM"
                  name={units === 'nautical' ? 'Wave (ft)' : 'Wave (m)'}
                  stroke="#0F4C81"
                  fill="#0F4C81"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="swellM"
                  name={units === 'nautical' ? 'Swell (ft)' : 'Swell (m)'}
                  stroke="#0E9AA7"
                  fill="#0E9AA7"
                  fillOpacity={0.1}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* 7-Day Timeline Table */}
      {dailyTimeline.length > 0 && (
        <section className="bg-white border border-[#DCE4EC] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE4EC]">
            <h2 className="text-base font-semibold text-[#0B1F3A]">{t.surf.timeline}</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[540px]">
              <thead>
                <tr className="bg-slate-50 border-b border-[#DCE4EC] text-[11px] font-semibold text-[#526478]">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-3 text-right">Wave Range</th>
                  <th className="py-2.5 px-3 text-right">Avg Period</th>
                  <th className="py-2.5 px-3 text-right">Peak Wind</th>
                  <th className="py-2.5 px-4 text-right">Avg Air Temp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE4EC] text-xs">
                {dailyTimeline.map((row) => (
                  <tr key={row.date} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-medium text-[#0B1F3A] metric-value">{row.date}</td>
                    <td className="py-2.5 px-3 text-right metric-value">
                      {formatWaveHeight(row.minWave, units)} – {formatWaveHeight(row.maxWave, units)}
                    </td>
                    <td className="py-2.5 px-3 text-right metric-value">
                      {row.avgPeriod !== null ? `${row.avgPeriod.toFixed(1)} s` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right metric-value">{formatSpeed(row.maxWind, units)}</td>
                    <td className="py-2.5 px-4 text-right metric-value">{formatTemp(row.avgTemp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <SurfAiAnalysisPanel
        spot={selectedSpot}
        forecast={forecast}
        loading={loading}
        units={units}
        languageName={languageName}
        t={t}
      />
    </div>
  );
}
