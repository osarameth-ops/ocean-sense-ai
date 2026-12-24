import { useMemo } from 'react';
import { ArrowRight, ExternalLink, RefreshCw } from 'lucide-react';
import {
  BatchMarineItem,
  DataProviderStatus,
  MarineForecastResponse,
  NavModuleId,
  OceanLocation,
  UnitSystem,
} from '../types/marine';
import { TranslationDictionary } from '../i18n/types';
import {
  FISHING_ZONES,
  HARBOR_WAYPOINTS,
  SURF_SPOTS,
  SWIM_BEACHES,
} from '../data/sriLankaCatalog';
import {
  degToCompass,
  evaluateSurfSuitability,
  evaluateSwimStatus,
  formatSpeed,
  formatTemp,
  formatTimestamp,
  formatWaveHeight,
  wmoWeatherLabel,
} from '../utils/marineMath';
import { DataLabelText, ErrorState, LoadingSkeletonRows, SourceFooterLine } from '../components/DataMeta';
import { OceanMap, OceanMapMarker } from '../components/OceanMap';

interface DashboardViewProps {
  t: TranslationDictionary;
  units: UnitSystem;
  selectedLocation: OceanLocation;
  onSelectLocation: (loc: OceanLocation) => void;
  forecast: MarineForecastResponse | null;
  forecastLoading: boolean;
  forecastError: string | null;
  onRetryForecast: () => void;
  batchItems: BatchMarineItem[];
  providers: DataProviderStatus[];
  onNavigate: (moduleId: NavModuleId) => void;
}

export function DashboardView({
  t,
  units,
  selectedLocation,
  onSelectLocation,
  forecast,
  forecastLoading,
  forecastError,
  onRetryForecast,
  batchItems,
  providers,
  onNavigate,
}: DashboardViewProps) {
  const batchById = useMemo(() => {
    const map = new Map<string, BatchMarineItem>();
    batchItems.forEach((b) => map.set(b.id, b));
    return map;
  }, [batchItems]);

  const mapMarkers: OceanMapMarker[] = useMemo(() => {
    const all: OceanMapMarker[] = [];
    FISHING_ZONES.forEach((z) => {
      const b = batchById.get(z.id);
      const hasData = Boolean(b && (b.sstC !== null || b.waveHeightM !== null || b.windSpeedKmh !== null));
      const sstText = b?.sstC !== null && b?.sstC !== undefined ? formatTemp(b.sstC) : 'Data unavailable';
      const waveText = b?.waveHeightM !== null && b?.waveHeightM !== undefined ? formatWaveHeight(b.waveHeightM, units) : 'Data unavailable';
      const windText = b?.windSpeedKmh !== null && b?.windSpeedKmh !== undefined
        ? `${formatSpeed(b.windSpeedKmh, units)}${b.windDirectionDeg !== null && b.windDirectionDeg !== undefined ? ` ${degToCompass(b.windDirectionDeg)}` : ''}`
        : 'Data unavailable';

      all.push({
        id: z.id,
        lat: z.lat,
        lon: z.lon,
        label: z.name,
        subtitle: `Fishing zone · ${z.region}`,
        metricLine: hasData ? `SST ${sstText} · Wave ${waveText}` : 'Data unavailable',
        color: '#0F4C81',
        selected: selectedLocation.id === z.id,
        popupDetails: {
          zoneName: z.name,
          province: z.region,
          targetSpecies: 'Select species in AI Fish Finder',
          suitabilityLabel: hasData ? 'Environmental preview' : 'Data unavailable',
          suitabilityTone: hasData ? 'teal' : 'slate',
          suitabilityReason: hasData
            ? 'Open AI Fish Finder to evaluate species-specific suitability factors.'
            : 'No marine model readings received for this zone yet.',
          sst: sstText,
          waveHeight: waveText,
          chlorophyll: 'Data unavailable',
          wind: windText,
          factors: [
            { label: 'Sea Surface Temp', value: sstText, tone: b?.sstC !== null && b?.sstC !== undefined ? 'teal' : 'slate' },
            { label: 'Wave Height', value: waveText, tone: b?.waveHeightM !== null && b?.waveHeightM !== undefined ? 'teal' : 'slate' },
            { label: 'Chlorophyll-a', value: 'Data unavailable', tone: 'slate' },
          ],
          sourceName: 'Open-Meteo Marine & Weather API',
          timestamp: b?.modelTime ? formatTimestamp(b.modelTime) : 'Data unavailable',
          dataStatus: hasData ? 'Forecast' : 'Unavailable',
          disclaimer: 'Potential fishing zone estimate only. Models cannot directly detect individual fish.',
        },
        onSelect: () => onSelectLocation(z),
      });
    });
    SURF_SPOTS.slice(0, 5).forEach((s) => {
      all.push({
        id: s.id,
        lat: s.lat,
        lon: s.lon,
        label: s.name,
        subtitle: `Surf break · ${s.region}`,
        color: '#0E9AA7',
        radius: 7,
        selected: selectedLocation.id === s.id,
        onSelect: () => onSelectLocation(s),
      });
    });
    SWIM_BEACHES.slice(0, 4).forEach((b) => {
      all.push({
        id: b.id,
        lat: b.lat,
        lon: b.lon,
        label: b.name,
        subtitle: `Beach · ${b.region}`,
        color: '#D97706',
        radius: 6.5,
        selected: selectedLocation.id === b.id,
        onSelect: () => onSelectLocation(b),
      });
    });
    HARBOR_WAYPOINTS.slice(0, 2).forEach((h) => {
      all.push({
        id: h.id,
        lat: h.lat,
        lon: h.lon,
        label: h.name,
        subtitle: `Harbor approach · ${h.region}`,
        color: '#0B1F3A',
        radius: 6,
        selected: selectedLocation.id === h.id,
        onSelect: () => onSelectLocation(h),
      });
    });
    return all;
  }, [batchById, onSelectLocation, selectedLocation.id, units]);

  const forecastMatchesLocation = Boolean(
    forecast &&
      Math.abs(forecast.coordinates.lat - selectedLocation.lat) < 0.02 &&
      Math.abs(forecast.coordinates.lon - selectedLocation.lon) < 0.02
  );
  const activeForecast = forecastMatchesLocation ? forecast : null;
  const current = activeForecast?.current;
  const surfEval = evaluateSurfSuitability(
    current?.waveHeightM ?? null,
    current?.wavePeriodS ?? null,
    current?.windSpeedKmh ?? null
  );
  const swimEval = evaluateSwimStatus(
    current?.waveHeightM ?? null,
    current?.windSpeedKmh ?? null,
    current?.currentVelocityKmh ?? null,
    current?.weatherCode ?? null
  );

  const liveProviders = providers.filter((p) => p.status === 'live').length;
  const unconfiguredProviders = providers.filter((p) => p.status === 'not_configured').length;

  return (
    <div className="space-y-6">
      {/* Compact Editorial Ocean Hero Banner */}
      <section className="relative rounded-xl overflow-hidden border border-[#DCE4EC] bg-[#0B1F3A] min-h-[190px] flex items-end">
        <img
          src="/src/assets/images/srilanka_ocean_horizon_1797937892161.jpg"
          alt="Aerial view of the southern Sri Lanka Indian Ocean coastline"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#071527]/95 via-[#0B1F3A]/72 to-[#0B1F3A]/25"
          aria-hidden="true"
        />
        <div className="relative z-10 w-full p-5 sm:p-7 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#7DD3DC] tracking-wide">
              {selectedLocation.name} · {selectedLocation.region}
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight mt-1">
              {t.dashboard.title}
            </h1>
            <p className="text-sm text-slate-200/95 mt-1.5 leading-relaxed">
              {t.dashboard.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              aria-label="Select coastal reference point"
              value={selectedLocation.id}
              onChange={(e) => {
                const match = [
                  ...FISHING_ZONES,
                  ...SURF_SPOTS,
                  ...SWIM_BEACHES,
                  ...HARBOR_WAYPOINTS,
                ].find((loc) => loc.id === e.target.value);
                if (match) onSelectLocation(match);
              }}
              className="px-3 py-2 text-xs font-medium bg-white/95 text-[#0B1F3A] border border-white/40 rounded-md max-w-[220px]"
            >
              <optgroup label="Fishing Zones">
                {FISHING_ZONES.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Surf Breaks">
                {SURF_SPOTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Beaches">
                {SWIM_BEACHES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Harbors">
                {HARBOR_WAYPOINTS.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </optgroup>
            </select>
            <button
              type="button"
              onClick={onRetryForecast}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0E9AA7] text-white hover:bg-[#0B7883] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t.common.refresh}
            </button>
          </div>
        </div>
      </section>

      {/* Error State */}
      {forecastError && (
        <ErrorState
          title={t.common.errorTitle}
          message={forecastError}
          retryLabel={t.common.retry}
          onRetry={onRetryForecast}
        />
      )}

      {/* Primary Ocean Telemetry Strip (flat hairline grid, single elevation) */}
      <section aria-label="Current ocean conditions">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-semibold text-[#0B1F3A]">
            {selectedLocation.name} — Ocean Conditions
          </h2>
          <DataLabelText
            classification={activeForecast ? 'forecast' : forecastError ? 'unavailable' : 'latest'}
            t={t}
          />
        </div>

        {forecastLoading && !activeForecast ? (
          <div className="bg-white border border-[#DCE4EC] rounded-lg p-5">
            <LoadingSkeletonRows rows={2} />
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 bg-white border border-[#DCE4EC] rounded-lg overflow-hidden divide-y md:divide-y-0 md:divide-x divide-[#DCE4EC]">
            <div className="p-4">
              <p className="text-xs text-[#526478]">{t.metrics.sst}</p>
              <p className="metric-value text-xl font-semibold text-[#0B1F3A] mt-1">
                {formatTemp(current?.sstC)}
              </p>
              <p className="text-[11px] text-[#526478] mt-1">Open-Meteo model</p>
            </div>
            <div className="p-4">
              <p className="text-xs text-[#526478]">{t.metrics.waveHeight}</p>
              <p className="metric-value text-xl font-semibold text-[#0B1F3A] mt-1">
                {formatWaveHeight(current?.waveHeightM, units)}
              </p>
              <p className="text-[11px] text-[#526478] mt-1">
                {current?.wavePeriodS !== null && current?.wavePeriodS !== undefined
                  ? `${current.wavePeriodS.toFixed(1)} s · ${degToCompass(current.waveDirectionDeg)}`
                  : 'Period unavailable'}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-[#526478]">{t.metrics.wind}</p>
              <p className="metric-value text-xl font-semibold text-[#0B1F3A] mt-1">
                {formatSpeed(current?.windSpeedKmh, units)}
              </p>
              <p className="text-[11px] text-[#526478] mt-1">
                {degToCompass(current?.windDirectionDeg)} · Gust {formatSpeed(current?.windGustsKmh, units)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-[#526478]">{t.metrics.current}</p>
              <p className="metric-value text-xl font-semibold text-[#0B1F3A] mt-1">
                {formatSpeed(current?.currentVelocityKmh, units)}
              </p>
              <p className="text-[11px] text-[#526478] mt-1">
                Bearing {degToCompass(current?.currentDirectionDeg)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-[#526478]">{t.metrics.weather}</p>
              <p className="text-base font-semibold text-[#0B1F3A] mt-1.5 leading-tight">
                {wmoWeatherLabel(current?.weatherCode)}
              </p>
              <p className="text-[11px] text-[#526478] mt-1 metric-value">
                {formatTemp(current?.airTempC)} · {current?.pressureHpa ? `${Math.round(current.pressureHpa)} hPa` : '—'}
              </p>
            </div>
            <div className="p-4 bg-slate-50/70">
              <p className="text-xs text-[#526478]">{t.metrics.chlorophyll}</p>
              <p className="text-base font-semibold text-[#526478] mt-1.5 leading-tight">
                {t.common.unavailable}
              </p>
              <p className="text-[11px] text-[#526478] mt-1">Integration not configured</p>
            </div>
          </div>
        )}

        {activeForecast && (
          <div className="mt-2.5">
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

      {/* Main Content Split: Interactive Ocean Map + Intelligence Summaries */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#0B1F3A]">{t.dashboard.mapTitle}</h2>
            <span className="text-xs text-[#526478]">Select any marker to update forecast</span>
          </div>
          <OceanMap
            center={[selectedLocation.lat, selectedLocation.lon]}
            zoom={7}
            heightClass="h-[380px] sm:h-[430px]"
            markers={mapMarkers}
            legendItems={[
              { label: 'Fishing zones', color: '#0F4C81' },
              { label: 'Surf breaks', color: '#0E9AA7' },
              { label: 'Beaches', color: '#D97706' },
              { label: 'Harbor approaches', color: '#0B1F3A' },
            ]}
          />
        </div>

        <div className="xl:col-span-4 flex flex-col gap-4">
          {/* Fishing Summary */}
          <article className="bg-white border border-[#DCE4EC] rounded-lg p-5 flex-1 flex flex-col justify-between">
            <div>
              <p className="text-xs text-[#0F4C81] font-medium">Module 01 · Environmental Estimate</p>
              <h3 className="text-base font-semibold text-[#0B1F3A] mt-1">
                {t.dashboard.fishingSummary}
              </h3>
              <p className="text-xs text-[#526478] mt-2 leading-relaxed">
                {t.dashboard.chlorophyllNote} SST and ocean current data from Open-Meteo are active across{' '}
                <span className="metric-value font-medium text-[#0F1E30]">{FISHING_ZONES.length}</span>{' '}
                Sri Lankan offshore zones.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('fish-finder')}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F4C81] hover:text-[#0B3A63] cursor-pointer"
            >
              {t.dashboard.openModule}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </article>

          {/* Surf Summary */}
          <article className="bg-white border border-[#DCE4EC] rounded-lg p-5 flex-1 flex flex-col justify-between">
            <div>
              <p className="text-xs text-[#0B7883] font-medium">Module 03 · Swell Model</p>
              <h3 className="text-base font-semibold text-[#0B1F3A] mt-1">
                {t.dashboard.surfSummary}
              </h3>
              <p className="text-sm font-semibold text-[#0F1E30] mt-2">{surfEval.label}</p>
              <p className="text-xs text-[#526478] mt-1 leading-relaxed">{surfEval.detail}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('surf')}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B7883] hover:text-[#0B1F3A] cursor-pointer"
            >
              {t.dashboard.openModule}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </article>

          {/* Marine Safety Alerts */}
          <article className="bg-white border border-[#DCE4EC] rounded-lg p-5 flex-1 flex flex-col justify-between">
            <div>
              <p className="text-xs text-amber-800 font-medium">Module 04 · Coastal Safety</p>
              <h3 className="text-base font-semibold text-[#0B1F3A] mt-1">
                {t.dashboard.safetyAlerts}
              </h3>
              <p className="text-sm font-semibold text-[#0F1E30] mt-2">
                {swimEval.status === 'official_warning'
                  ? t.swimSafety.officialWarning
                  : swimEval.status === 'caution'
                    ? t.swimSafety.caution
                    : swimEval.status === 'unavailable'
                      ? t.swimSafety.infoUnavailable
                      : t.swimSafety.noWarningFound}
              </p>
              <p className="text-xs text-[#526478] mt-1 leading-relaxed">
                {t.dashboard.noOfficialAlert}
              </p>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('swim-safety')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3A] hover:text-[#0F4C81] cursor-pointer"
              >
                {t.dashboard.openModule}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <a
                href="https://meteo.gov.lk/marine"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#526478] hover:text-[#0B1F3A]"
              >
                meteo.gov.lk/marine
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </article>
        </div>
      </div>

      {/* Connected Data Providers Overview */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#DCE4EC]">
          <div>
            <h2 className="text-base font-semibold text-[#0B1F3A]">{t.dashboard.providersTitle}</h2>
            <p className="text-xs text-[#526478] mt-0.5">
              <span className="metric-value font-medium text-[#0B7883]">{liveProviders}</span> active open services ·{' '}
              <span className="metric-value font-medium text-[#526478]">{unconfiguredProviders}</span> optional not configured
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('integrations')}
            className="text-xs font-semibold text-[#0F4C81] hover:text-[#0B3A63] inline-flex items-center gap-1 cursor-pointer"
          >
            View integration status
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="divide-y divide-[#DCE4EC]">
          {providers.slice(0, 6).map((p) => (
            <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#0F1E30] truncate">{p.name}</p>
                <p className="text-xs text-[#526478] truncate">{p.category}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <DataLabelText classification={p.dataLabel} t={t} />
                <a
                  href={p.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-[#0F4C81] hover:underline inline-flex items-center gap-1"
                >
                  Source
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
