import { useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Compass,
  Crosshair,
  Droplets,
  ExternalLink,
  Eye,
  MapPin,
  RefreshCw,
  Thermometer,
  Trash2,
  Wind,
} from 'lucide-react';
import {
  BatchMarineItem,
  DataClassification,
  DataProviderStatus,
  OceanLocation,
  SavedPlace,
  UnitSystem,
} from '../types/marine';
import { TranslationDictionary } from '../i18n/types';
import { FISH_SPECIES, FISHING_ZONES, HARBOR_WAYPOINTS } from '../data/sriLankaCatalog';
import {
  degToCompass,
  evaluateFishingEnvironment,
  FactorStatus,
  formatCoord,
  formatSpeed,
  formatTemp,
  formatTimestamp,
  formatWaveHeight,
} from '../utils/marineMath';
import {
  DataLabelText,
  ErrorState,
  LoadingSkeletonRows,
  NoticeCallout,
  SourceFooterLine,
} from '../components/DataMeta';
import { OceanMap, OceanMapMarker, OceanMapZone } from '../components/OceanMap';
import { AiBriefPanel } from '../components/AiBriefPanel';
import {
  ConfirmRemoveSavedModal,
  SavedLocationDetailsModal,
} from '../components/SavedLocationDetailsModal';

interface FishFinderViewProps {
  t: TranslationDictionary;
  units: UnitSystem;
  languageName: string;
  batchItems: BatchMarineItem[];
  batchFetchedAt: string | null;
  batchLoading: boolean;
  batchError: string | null;
  onRetryBatch: () => void;
  providers: DataProviderStatus[];
  savedPlaces: SavedPlace[];
  onToggleSave: (place: Omit<SavedPlace, 'savedAt'>) => void;
  onRemoveSave: (id: string) => void;
  isPlaceSaved: (id: string) => boolean;
}

const TONE_HEX: Record<'teal' | 'amber' | 'rose' | 'slate', string> = {
  teal: '#0E9AA7',
  amber: '#D97706',
  rose: '#DC2626',
  slate: '#64748B',
};

const FACTOR_TEXT_CLASS: Record<FactorStatus, string> = {
  favorable: 'text-[#0B7883]',
  moderate: 'text-amber-700',
  caution: 'text-rose-700',
  unavailable: 'text-[#526478]',
};

const FACTOR_GLYPH: Record<FactorStatus, string> = {
  favorable: '●',
  moderate: '◐',
  caution: '▲',
  unavailable: '○',
};

export function FishFinderView({
  t,
  units,
  languageName,
  batchItems,
  batchFetchedAt,
  batchLoading,
  batchError,
  onRetryBatch,
  providers,
  savedPlaces,
  onToggleSave,
  onRemoveSave,
  isPlaceSaved,
}: FishFinderViewProps) {
  const [selectedZoneId, setSelectedZoneId] = useState<string>(FISHING_ZONES[3].id); // Mirissa Continental Drop
  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string>(FISH_SPECIES[0].id);
  const [compareIds, setCompareIds] = useState<string[]>([
    FISHING_ZONES[0].id,
    FISHING_ZONES[3].id,
    FISHING_ZONES[6].id,
  ]);
  const [mapFocusNonce, setMapFocusNonce] = useState<number>(0);
  const [mapTargetOverride, setMapTargetOverride] = useState<{
    lat: number;
    lon: number;
    zoom: number;
    label: string;
  } | null>(null);
  const [activeSavedDetailsId, setActiveSavedDetailsId] = useState<string | null>(null);
  const [pendingRemovePlace, setPendingRemovePlace] = useState<SavedPlace | null>(null);
  const detailsPanelRef = useRef<HTMLElement | null>(null);
  const mapSectionRef = useRef<HTMLDivElement | null>(null);

  const selectedZone = FISHING_ZONES.find((z) => z.id === selectedZoneId) ?? FISHING_ZONES[0];
  const selectedSpecies = FISH_SPECIES.find((s) => s.id === selectedSpeciesId) ?? FISH_SPECIES[0];

  const copernicusProvider = useMemo(
    () => providers.find((p) => p.id === 'copernicus-marine'),
    [providers]
  );
  const chlorophyllConfigured =
    copernicusProvider?.status === 'configured' || copernicusProvider?.status === 'live';

  const batchById = useMemo(() => {
    const map = new Map<string, BatchMarineItem>();
    batchItems.forEach((b) => map.set(b.id, b));
    return map;
  }, [batchItems]);

  const evaluatedZones = useMemo(() => {
    return FISHING_ZONES.map((zone) => {
      const reading = batchById.get(zone.id);
      const evaluation = evaluateFishingEnvironment(
        reading ?? {
          sstC: null,
          waveHeightM: null,
          windSpeedKmh: null,
          windGustsKmh: null,
          currentVelocityKmh: null,
        },
        selectedSpecies
      );
      return { zone, reading, evaluation };
    });
  }, [batchById, selectedSpecies]);

  const activeEntry =
    evaluatedZones.find((e) => e.zone.id === selectedZone.id) ?? evaluatedZones[0];
  const activeReading = activeEntry.reading;

  const hasAnyActualBatchData = evaluatedZones.some((e) => e.evaluation.hasActualData);

  const handleSelectZoneFromMap = (zoneId: string) => {
    setMapTargetOverride(null);
    setSelectedZoneId(zoneId);
    // On narrow mobile screens, bring the details panel into comfortable view
    if (typeof window !== 'undefined' && window.innerWidth < 1280 && detailsPanelRef.current) {
      detailsPanelRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleSelectZoneAndFocus = (zoneId: string) => {
    setMapTargetOverride(null);
    setSelectedZoneId(zoneId);
    setMapFocusNonce((n) => n + 1);
  };

  const savedFishing = useMemo(
    () => savedPlaces.filter((p) => p.category === 'fishing'),
    [savedPlaces]
  );

  const handleViewSavedOnMap = (place: SavedPlace) => {
    setActiveSavedDetailsId(null);
    const matchingZone = FISHING_ZONES.find((z) => z.id === place.id);
    if (matchingZone) {
      setSelectedZoneId(matchingZone.id);
      setMapTargetOverride({
        lat: matchingZone.lat,
        lon: matchingZone.lon,
        zoom: 9,
        label: matchingZone.name,
      });
    } else {
      setMapTargetOverride({
        lat: place.lat,
        lon: place.lon,
        zoom: 9,
        label: place.name,
      });
    }
    setMapFocusNonce((n) => n + 1);
    if (mapSectionRef.current) {
      mapSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleConfirmRemove = () => {
    if (!pendingRemovePlace) return;
    const removedId = pendingRemovePlace.id;
    onRemoveSave(removedId);
    if (activeSavedDetailsId === removedId) {
      setActiveSavedDetailsId(null);
    }
    setPendingRemovePlace(null);
  };

  // Suitability zone halos: drawn strictly when backed by actual model data
  const mapZones: OceanMapZone[] = useMemo(() => {
    return evaluatedZones
      .filter((entry) => entry.evaluation.hasActualData)
      .map(({ zone, evaluation }) => ({
        id: zone.id,
        lat: zone.lat,
        lon: zone.lon,
        radiusMeters: 22000,
        color: TONE_HEX[evaluation.tone],
        fillOpacity: evaluation.tone === 'teal' ? 0.24 : evaluation.tone === 'rose' ? 0.22 : 0.18,
        dashed: evaluation.availableCount < 3,
        selected: zone.id === selectedZone.id,
        label: zone.name,
        onSelect: () => handleSelectZoneFromMap(zone.id),
      }));
  }, [evaluatedZones, selectedZone.id]);

  // Map markers: fishing zones + coastal reference harbors
  const mapMarkers: OceanMapMarker[] = useMemo(() => {
    const zoneMarkers: OceanMapMarker[] = evaluatedZones.map(({ zone, reading, evaluation }) => {
      const color = TONE_HEX[evaluation.tone];
      const saved = isPlaceSaved(zone.id);
      const hasWind = reading?.windSpeedKmh !== null && reading?.windSpeedKmh !== undefined;
      const windText = hasWind
        ? `${formatSpeed(reading?.windSpeedKmh, units)}${
            reading?.windDirectionDeg !== null && reading?.windDirectionDeg !== undefined
              ? ` ${degToCompass(reading.windDirectionDeg)} (${Math.round(reading.windDirectionDeg)}°)`
              : ''
          }`
        : 'Data unavailable';

      const sstText =
        reading?.sstC !== null && reading?.sstC !== undefined
          ? formatTemp(reading.sstC)
          : 'Data unavailable';
      const waveText =
        reading?.waveHeightM !== null && reading?.waveHeightM !== undefined
          ? formatWaveHeight(reading.waveHeightM, units)
          : 'Data unavailable';

      const factorToneMap: Record<FactorStatus, 'teal' | 'amber' | 'rose' | 'slate'> = {
        favorable: 'teal',
        moderate: 'amber',
        caution: 'rose',
        unavailable: 'slate',
      };

      const chlStatusText = chlorophyllConfigured
        ? 'Data unavailable (raster pipeline pending)'
        : 'Data unavailable';

      return {
        id: zone.id,
        lat: zone.lat,
        lon: zone.lon,
        label: zone.name,
        subtitle: `${evaluation.hasActualData ? evaluation.label : 'Data unavailable'} · ${selectedSpecies.commonName}`,
        metricLine: reading
          ? `SST ${sstText} · Wind ${windText} · Wave ${waveText}`
          : 'Data unavailable (model response pending)',
        color,
        radius: 10,
        selected: zone.id === selectedZone.id,
        saved,
        shape: 'circle',
        popupDetails: {
          zoneName: zone.name,
          province: zone.region,
          targetSpecies: selectedSpecies.commonName,
          targetSpeciesScientific: selectedSpecies.scientificName,
          suitabilityLabel: evaluation.label,
          suitabilityTone: evaluation.tone,
          suitabilityReason: evaluation.summaryReason,
          sst: sstText,
          waveHeight: waveText,
          chlorophyll: chlStatusText,
          wind: windText,
          factors: evaluation.factors.slice(0, 5).map((f) => ({
            label: f.label.replace(' Concentration', '').replace(' & Sea State', ''),
            value: f.statusText,
            tone: factorToneMap[f.status],
          })),
          sourceName: evaluation.hasActualData
            ? 'Open-Meteo Marine & Weather API (Chlorophyll-a: Integration not configured)'
            : 'Open-Meteo Marine & Weather API',
          timestamp: reading?.modelTime ? formatTimestamp(reading.modelTime) : 'Data unavailable',
          fetchedAt: batchFetchedAt ? formatTimestamp(batchFetchedAt) : undefined,
          dataStatus: evaluation.hasActualData ? 'Forecast' : 'Unavailable',
          saved,
          disclaimer:
            'Potential fishing zone estimate only. Satellite and forecast models cannot directly detect individual fish.',
        },
        onSelect: () => handleSelectZoneFromMap(zone.id),
      };
    });

    const harborMarkers: OceanMapMarker[] = HARBOR_WAYPOINTS.slice(0, 8).map((h) => ({
      id: h.id,
      lat: h.lat,
      lon: h.lon,
      label: h.name,
      subtitle: `Harbor reference · ${h.region}`,
      color: '#0B1F3A',
      shape: 'diamond',
    }));

    // Ensure custom saved coordinates not present in FISHING_ZONES still render on map
    const customSavedMarkers: OceanMapMarker[] = savedFishing
      .filter((place) => !FISHING_ZONES.some((z) => z.id === place.id))
      .map((place) => ({
        id: place.id,
        lat: place.lat,
        lon: place.lon,
        label: place.name,
        subtitle: `Saved location · ${place.region ?? 'Saved coordinate'}`,
        metricLine: place.note ?? 'Custom saved fishing location',
        color: '#0B7883',
        radius: 9,
        saved: true,
        selected: mapTargetOverride?.lat === place.lat && mapTargetOverride?.lon === place.lon,
        shape: 'circle',
        onSelect: () => setActiveSavedDetailsId(place.id),
      }));

    return [...harborMarkers, ...zoneMarkers, ...customSavedMarkers];
  }, [
    batchFetchedAt,
    chlorophyllConfigured,
    evaluatedZones,
    isPlaceSaved,
    mapTargetOverride,
    savedFishing,
    selectedSpecies.commonName,
    selectedSpecies.scientificName,
    selectedZone.id,
    units,
  ]);

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : prev.length >= 4
          ? [...prev.slice(1), id]
          : [...prev, id]
    );
  };

  const comparedEntries = useMemo(
    () =>
      compareIds
        .map((id) => evaluatedZones.find((e) => e.zone.id === id))
        .filter((e): e is (typeof evaluatedZones)[number] => Boolean(e)),
    [compareIds, evaluatedZones]
  );

  const handleSaveZone = (zone: OceanLocation) => {
    onToggleSave({
      id: zone.id,
      name: zone.name,
      region: zone.region,
      lat: zone.lat,
      lon: zone.lon,
      category: 'fishing',
      note: `${selectedSpecies.commonName} environmental watch`,
    });
  };

  const activeClassification: DataClassification = activeEntry.evaluation.hasActualData
    ? 'forecast'
    : 'unavailable';

  const sstClassification: DataClassification =
    activeReading?.sstC !== null && activeReading?.sstC !== undefined ? 'forecast' : 'unavailable';
  const currentClassification: DataClassification =
    activeReading?.currentVelocityKmh !== null && activeReading?.currentVelocityKmh !== undefined
      ? 'forecast'
      : 'unavailable';
  const windClassification: DataClassification =
    activeReading?.windSpeedKmh !== null && activeReading?.windSpeedKmh !== undefined
      ? 'forecast'
      : 'unavailable';

  const isSelectedCompared = compareIds.includes(selectedZone.id);

  return (
    <div className="space-y-6">
      {/* Page Header & Selectors */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#0F4C81]">Module 01 · Environmental Suitability</p>
          <h1 className="text-2xl font-semibold text-[#0B1F3A] tracking-tight mt-1">
            {t.fishFinder.title}
          </h1>
          <p className="text-sm text-[#526478] mt-1 max-w-2xl leading-relaxed">
            {t.fishFinder.subtitle}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3 shrink-0">
          <div className="flex-1 sm:flex-initial">
            <label
              htmlFor="ff-species"
              className="block text-[11px] font-medium text-[#526478] mb-1"
            >
              {t.fishFinder.selectSpecies}
            </label>
            <select
              id="ff-species"
              value={selectedSpeciesId}
              onChange={(e) => setSelectedSpeciesId(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 text-xs font-medium bg-white border border-[#DCE4EC] rounded-md text-[#0B1F3A] cursor-pointer"
            >
              {FISH_SPECIES.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.commonName}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1 sm:flex-initial">
            <label
              htmlFor="ff-region"
              className="block text-[11px] font-medium text-[#526478] mb-1"
            >
              {t.fishFinder.selectRegion}
            </label>
            <select
              id="ff-region"
              value={selectedZoneId}
              onChange={(e) => handleSelectZoneAndFocus(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 text-xs font-medium bg-white border border-[#DCE4EC] rounded-md text-[#0B1F3A] cursor-pointer"
            >
              {FISHING_ZONES.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={onRetryBatch}
            disabled={batchLoading}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-white border border-[#DCE4EC] text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${batchLoading ? 'animate-spin' : ''}`} />
            {t.common.refresh}
          </button>
        </div>
      </header>

      {/* Scientific Honesty Notice */}
      <NoticeCallout
        title={t.fishFinder.disclaimerTitle}
        body={t.fishFinder.disclaimerBody}
        tone="caution"
      />

      {batchError && (
        <ErrorState
          title={t.common.errorTitle}
          message={batchError}
          retryLabel={t.common.retry}
          onRetry={onRetryBatch}
        />
      )}

      {/* 4 Dedicated Ocean Condition Cards (SST, Chlorophyll, Ocean Currents, Wind) */}
      <section aria-label="Selected zone environmental indicators">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-[#0B1F3A]">
            Environmental Factors — {selectedZone.name}
          </h2>
          <span className="text-xs text-[#526478]">
            Target: <strong className="font-medium text-[#0F1E30]">{selectedSpecies.commonName}</strong>
            {batchFetchedAt && (
              <>
                {' '}
                · Updated <span className="metric-value">{formatTimestamp(batchFetchedAt)}</span>
              </>
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Card 1: Sea Surface Temperature */}
          <article className="bg-white border border-[#DCE4EC] rounded-lg p-4 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#526478]">{t.metrics.sst}</p>
                <p className="metric-value text-2xl font-semibold text-[#0B1F3A] mt-1">
                  {batchLoading && !activeReading ? '…' : formatTemp(activeReading?.sstC)}
                </p>
              </div>
              <Thermometer className="w-4 h-4 text-[#0F4C81] shrink-0 mt-0.5" aria-hidden="true" />
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-medium text-[#0F1E30]">
                {activeReading?.sstC !== null && activeReading?.sstC !== undefined
                  ? activeEntry.evaluation.sstMatch
                  : 'Data unavailable'}
              </p>
              <p className="text-[11px] text-[#526478]">
                {selectedSpecies.commonName} ref: {selectedSpecies.preferredSstMinC}–
                {selectedSpecies.preferredSstMaxC} °C
              </p>
            </div>
            <div className="pt-2.5 border-t border-[#DCE4EC] flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#526478]">
              <DataLabelText classification={sstClassification} t={t} />
              <span>Open-Meteo Marine</span>
            </div>
          </article>

          {/* Card 2: Chlorophyll-a */}
          <article className="bg-slate-50/75 border border-[#DCE4EC] rounded-lg p-4 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#526478]">{t.metrics.chlorophyll}</p>
                <p className="text-xl font-semibold text-[#526478] mt-1.5 leading-tight">
                  Data unavailable
                </p>
              </div>
              <Droplets className="w-4 h-4 text-[#526478] shrink-0 mt-0.5" aria-hidden="true" />
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-medium text-[#526478]">
                {chlorophyllConfigured
                  ? 'Connected — raster pipeline pending'
                  : 'Integration not configured'}
              </p>
              <p className="text-[11px] text-[#526478]">
                Optional satellite layer. Excluded from suitability estimate.
              </p>
            </div>
            <div className="pt-2.5 border-t border-[#DCE4EC] flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#526478]">
              <DataLabelText classification="unavailable" t={t} />
              <a
                href="https://marine.copernicus.eu/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 text-[#0F4C81] hover:underline"
              >
                Copernicus
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </article>

          {/* Card 3: Ocean Currents */}
          <article className="bg-white border border-[#DCE4EC] rounded-lg p-4 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#526478]">{t.metrics.current}</p>
                <p className="metric-value text-2xl font-semibold text-[#0B1F3A] mt-1">
                  {batchLoading && !activeReading
                    ? '…'
                    : formatSpeed(activeReading?.currentVelocityKmh, units)}
                </p>
              </div>
              <Compass className="w-4 h-4 text-[#0E9AA7] shrink-0 mt-0.5" aria-hidden="true" />
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-medium text-[#0F1E30]">
                {activeReading?.currentDirectionDeg !== null &&
                activeReading?.currentDirectionDeg !== undefined
                  ? `Bearing ${degToCompass(activeReading.currentDirectionDeg)} (${Math.round(activeReading.currentDirectionDeg)}°)`
                  : 'Direction unavailable'}
              </p>
              <p className="text-[11px] text-[#526478]">{activeEntry.evaluation.currentNote}</p>
            </div>
            <div className="pt-2.5 border-t border-[#DCE4EC] flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#526478]">
              <DataLabelText classification={currentClassification} t={t} />
              <span>Open-Meteo Marine</span>
            </div>
          </article>

          {/* Card 4: Wind Conditions */}
          <article className="bg-white border border-[#DCE4EC] rounded-lg p-4 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#526478]">{t.metrics.wind}</p>
                <p className="metric-value text-2xl font-semibold text-[#0B1F3A] mt-1">
                  {batchLoading && !activeReading
                    ? '…'
                    : formatSpeed(activeReading?.windSpeedKmh, units)}
                </p>
              </div>
              <Wind className="w-4 h-4 text-[#0F4C81] shrink-0 mt-0.5" aria-hidden="true" />
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-medium text-[#0F1E30]">
                {activeReading?.windDirectionDeg !== null &&
                activeReading?.windDirectionDeg !== undefined
                  ? `From ${degToCompass(activeReading.windDirectionDeg)} · Gust ${formatSpeed(activeReading.windGustsKmh, units)}`
                  : 'Direction unavailable'}
              </p>
              <p className="text-[11px] text-[#526478]">{activeEntry.evaluation.windNote}</p>
            </div>
            <div className="pt-2.5 border-t border-[#DCE4EC] flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#526478]">
              <DataLabelText classification={windClassification} t={t} />
              <span>Open-Meteo Weather</span>
            </div>
          </article>
        </div>
      </section>

      {/* Main Split: Interactive Map with Suitability Zones + Fishing Zone Details Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div ref={mapSectionRef} className="xl:col-span-7 flex flex-col gap-3 scroll-mt-20">
          <OceanMap
            center={
              mapTargetOverride
                ? [mapTargetOverride.lat, mapTargetOverride.lon]
                : [selectedZone.lat, selectedZone.lon]
            }
            zoom={mapTargetOverride ? mapTargetOverride.zoom : 7}
            focusKey={`ff-${mapTargetOverride ? `${mapTargetOverride.lat},${mapTargetOverride.lon}` : selectedZone.id}-${mapFocusNonce}`}
            heightClass="h-[400px] sm:h-[460px]"
            markers={mapMarkers}
            zones={mapZones}
            showZonesToggle={true}
            showZonesDefault={true}
            showSeamarksDefault={true}
            ariaLabel="Sri Lanka potential fishing suitability map"
            legendItems={[
              {
                label: 'Favorable zone (model)',
                color: '#0E9AA7',
                variant: 'zone',
                description: 'SST & sea-state envelope align',
              },
              {
                label: 'Moderate zone (model)',
                color: '#D97706',
                variant: 'zone',
                description: 'Mixed environmental signals',
              },
              {
                label: 'Challenging sea state',
                color: '#DC2626',
                variant: 'zone',
                description: 'Elevated waves or strong wind',
              },
              {
                label: 'Data unavailable',
                color: '#64748B',
                variant: 'dashed-zone',
                description: 'No halo drawn when data is missing',
              },
              {
                label: 'Selected zone',
                color: '#0B1F3A',
                variant: 'selected-ring',
                description: 'Active in Details Panel',
              },
              {
                label: 'Harbor reference',
                color: '#0B1F3A',
                variant: 'diamond',
                description: 'Nearest departure port marker',
              },
            ]}
            legendNote={
              hasAnyActualBatchData
                ? 'Zone circles indicate ~22 km regional model context around each Open-Meteo point (~8 km grid)—never exact fish locations or guaranteed catch areas. Saved locations appear with a dark outer border.'
                : 'No live model data is currently loaded, so suitability zone overlays are hidden. Click Refresh to retry fetching Open-Meteo data.'
            }
          />
          <SourceFooterLine
            source="Open-Meteo Marine & Weather API (gridded model)"
            updatedAt={batchFetchedAt}
            modelTime={activeReading?.modelTime}
            classification={activeClassification}
            t={t}
          />
        </div>

        {/* Selected Zone Details Panel */}
        <section
          ref={detailsPanelRef}
          aria-live="polite"
          className="xl:col-span-5 bg-white border border-[#DCE4EC] rounded-lg p-5 flex flex-col gap-5"
        >
          {/* Header & Actions */}
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#0F4C81]">
                  {t.fishFinder.estimateHeading}
                </p>
                <h2 className="text-lg font-semibold text-[#0B1F3A] mt-0.5 leading-snug">
                  {selectedZone.name}
                </h2>
                <p className="text-xs text-[#526478] mt-0.5">
                  {selectedZone.region}
                  {selectedZone.coastSide ? ` · ${selectedZone.coastSide} coast` : ''}
                </p>
                <p className="text-[11px] text-[#526478] metric-value mt-1">
                  {formatCoord(selectedZone.lat, 'lat')} · {formatCoord(selectedZone.lon, 'lon')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSaveZone(selectedZone)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isPlaceSaved(selectedZone.id)
                    ? 'bg-[#E8F4F6] border-[#0E9AA7] text-[#0B7883]'
                    : 'bg-white border-[#DCE4EC] text-[#0B1F3A] hover:bg-slate-50'
                }`}
              >
                {isPlaceSaved(selectedZone.id) ? (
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
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setMapFocusNonce((n) => n + 1)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#DCE4EC] bg-white text-[#0B1F3A] hover:bg-slate-50 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 text-[#0F4C81]" />
                Center on map
              </button>
              <button
                type="button"
                onClick={() => toggleCompare(selectedZone.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                  isSelectedCompared
                    ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                    : 'bg-white text-[#0B1F3A] border-[#DCE4EC] hover:bg-slate-50'
                }`}
              >
                {isSelectedCompared ? 'In comparison' : 'Add to comparison'}
              </button>
            </div>
          </div>

          {/* Target Species & Suitability Summary */}
          <div className="pt-4 border-t border-[#DCE4EC] space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-xs text-[#526478]">
                Target species:{' '}
                <strong className="font-semibold text-[#0F1E30]">
                  {selectedSpecies.commonName}
                </strong>{' '}
                <span className="italic">({selectedSpecies.scientificName})</span>
              </p>
              <DataLabelText classification={activeClassification} t={t} />
            </div>

            <div className="rounded-md bg-slate-50 border border-[#DCE4EC] p-3.5">
              <p
                className={`text-sm font-semibold flex items-center gap-1.5 ${
                  activeEntry.evaluation.tone === 'teal'
                    ? 'text-[#0B7883]'
                    : activeEntry.evaluation.tone === 'amber'
                      ? 'text-amber-800'
                      : activeEntry.evaluation.tone === 'rose'
                        ? 'text-rose-800'
                        : 'text-[#526478]'
                }`}
              >
                <span aria-hidden="true" className="text-xs">
                  {activeEntry.evaluation.tone === 'teal'
                    ? '●'
                    : activeEntry.evaluation.tone === 'amber'
                      ? '◐'
                      : activeEntry.evaluation.tone === 'rose'
                        ? '▲'
                        : '○'}
                </span>
                {activeEntry.evaluation.label}
              </p>
              <p className="text-xs text-[#0F1E30] mt-1 leading-relaxed">
                {activeEntry.evaluation.summaryReason}
              </p>
              <p className="text-[11px] text-[#526478] mt-1.5">
                {activeEntry.evaluation.dataCoverage}
              </p>
            </div>
          </div>

          {/* Transparent Factors Behind the Estimate */}
          <div className="pt-4 border-t border-[#DCE4EC]">
            <h3 className="text-xs font-semibold text-[#0B1F3A] mb-2">
              Factors behind this estimate
            </h3>

            {batchLoading && !activeReading ? (
              <LoadingSkeletonRows rows={4} />
            ) : (
              <dl className="divide-y divide-[#DCE4EC] text-xs">
                {activeEntry.evaluation.factors.map((factor) => (
                  <div key={factor.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <dt className="font-medium text-[#0F1E30]">{factor.label}</dt>
                      <dd className="text-[11px] text-[#526478] mt-0.5 leading-snug">
                        {factor.detail}
                      </dd>
                    </div>
                    <span
                      className={`text-[11px] font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${FACTOR_TEXT_CLASS[factor.status]}`}
                    >
                      <span aria-hidden="true" className="text-[9px]">
                        {FACTOR_GLYPH[factor.status]}
                      </span>
                      {factor.statusText}
                    </span>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {/* Species Habitat & Data Provenance Footer */}
          <div className="pt-4 border-t border-[#DCE4EC] space-y-2 text-[11px] text-[#526478] leading-relaxed">
            <p>
              <strong className="font-medium text-[#0F1E30]">Habitat note:</strong>{' '}
              {selectedSpecies.habitatNote} {selectedSpecies.sriLankaSeason}.
            </p>
            {selectedZone.seasonNote && (
              <p>
                <strong className="font-medium text-[#0F1E30]">Region note:</strong>{' '}
                {selectedZone.seasonNote}.
              </p>
            )}
            <p>
              <strong className="font-medium text-[#0F1E30]">Provenance:</strong> Open-Meteo
              Marine &amp; Weather gridded forecast model
              {activeReading?.modelTime
                ? ` · Model valid ${formatTimestamp(activeReading.modelTime)}`
                : ''}
              {batchFetchedAt ? ` · Fetched ${formatTimestamp(batchFetchedAt)}` : ''}. Not live
              in-water sensor telemetry.
            </p>
          </div>
        </section>
      </div>

      {/* Selected Zones Side-by-Side Comparison Panel */}
      {comparedEntries.length > 0 && (
        <section className="bg-white border border-[#DCE4EC] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0B1F3A]">
                Side-by-Side Zone Comparison ({comparedEntries.length}/4)
              </h2>
              <p className="text-xs text-[#526478] mt-0.5">
                Comparing environmental model conditions for {selectedSpecies.commonName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="text-xs font-medium text-[#526478] hover:text-[#0B1F3A] cursor-pointer"
            >
              {t.common.clear} selection
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {comparedEntries.map(({ zone, reading, evaluation }) => (
              <article
                key={zone.id}
                className={`border rounded-md p-4 flex flex-col justify-between gap-3 ${
                  zone.id === selectedZone.id
                    ? 'border-[#0B1F3A] bg-[#E8F4F6]/30'
                    : 'border-[#DCE4EC] bg-slate-50/40'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectZoneAndFocus(zone.id)}
                      className="text-sm font-semibold text-[#0B1F3A] hover:text-[#0F4C81] text-left cursor-pointer leading-snug"
                    >
                      {zone.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleCompare(zone.id)}
                      aria-label={`Remove ${zone.name} from comparison`}
                      className="text-[#526478] hover:text-rose-700 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs font-medium text-[#0F4C81] mt-1">{evaluation.label}</p>
                  <p className="text-[11px] text-[#526478] mt-0.5">
                    {evaluation.favorableCount}/{evaluation.availableCount} available factors match
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 pt-3 border-t border-[#DCE4EC] text-xs">
                  <div>
                    <dt className="text-[10px] text-[#526478]">SST</dt>
                    <dd className="metric-value font-semibold text-[#0B1F3A]">
                      {formatTemp(reading?.sstC)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-[#526478]">Wave</dt>
                    <dd className="metric-value font-semibold text-[#0B1F3A]">
                      {formatWaveHeight(reading?.waveHeightM, units)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-[#526478]">Current</dt>
                    <dd className="metric-value font-semibold text-[#0B1F3A]">
                      {formatSpeed(reading?.currentVelocityKmh, units)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-[#526478]">Wind</dt>
                    <dd className="metric-value font-semibold text-[#0B1F3A]">
                      {formatSpeed(reading?.windSpeedKmh, units)}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Regional Zone Comparison Table */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE4EC] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#0B1F3A]">{t.fishFinder.compareHeading}</h2>
          <span className="text-xs text-[#526478]">
            {selectedSpecies.commonName} environmental envelopes across Sri Lanka
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-[#DCE4EC] bg-slate-50 text-[11px] font-semibold text-[#526478]">
                <th className="py-2.5 px-4">Fishing Zone</th>
                <th className="py-2.5 px-3">Assessment</th>
                <th className="py-2.5 px-3 text-right">{t.metrics.sst}</th>
                <th className="py-2.5 px-3 text-right">{t.metrics.waveHeight}</th>
                <th className="py-2.5 px-3 text-right">{t.metrics.current}</th>
                <th className="py-2.5 px-3 text-right">{t.metrics.wind}</th>
                <th className="py-2.5 px-3">Data Status</th>
                <th className="py-2.5 px-4 text-right">{t.common.compare}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE4EC] text-xs">
              {evaluatedZones.map(({ zone, reading, evaluation }) => {
                const compared = compareIds.includes(zone.id);
                return (
                  <tr
                    key={zone.id}
                    className={`hover:bg-slate-50/80 transition-colors ${
                      zone.id === selectedZoneId ? 'bg-[#E8F4F6]/45' : ''
                    }`}
                  >
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleSelectZoneAndFocus(zone.id)}
                        className="font-semibold text-[#0B1F3A] hover:text-[#0F4C81] text-left cursor-pointer"
                      >
                        {zone.name}
                      </button>
                      <span className="block text-[11px] text-[#526478]">{zone.region}</span>
                    </td>
                    <td className="py-3 px-3 font-medium text-[#0F1E30]">{evaluation.label}</td>
                    <td className="py-3 px-3 text-right metric-value">
                      {formatTemp(reading?.sstC)}
                    </td>
                    <td className="py-3 px-3 text-right metric-value">
                      {formatWaveHeight(reading?.waveHeightM, units)}
                    </td>
                    <td className="py-3 px-3 text-right metric-value">
                      {formatSpeed(reading?.currentVelocityKmh, units)}
                    </td>
                    <td className="py-3 px-3 text-right metric-value">
                      {formatSpeed(reading?.windSpeedKmh, units)}
                    </td>
                    <td className="py-3 px-3">
                      <DataLabelText
                        classification={evaluation.hasActualData ? 'forecast' : 'unavailable'}
                        t={t}
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => toggleCompare(zone.id)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded border cursor-pointer whitespace-nowrap ${
                          compared
                            ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                            : 'bg-white text-[#526478] border-[#DCE4EC] hover:text-[#0B1F3A]'
                        }`}
                      >
                        {compared ? 'Comparing' : 'Add'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* AI Environmental Brief */}
      <AiBriefPanel
        mode="fishing"
        locationName={selectedZone.name}
        speciesName={selectedSpecies.commonName}
        languageName={languageName}
        disabled={batchLoading && !activeReading}
        metrics={{
          waveHeightM: activeReading?.waveHeightM,
          wavePeriodS: activeReading?.wavePeriodS,
          swellHeightM: activeReading?.swellHeightM,
          sstC: activeReading?.sstC,
          currentVelocityKmh: activeReading?.currentVelocityKmh,
          windSpeedKmh: activeReading?.windSpeedKmh,
          windGustsKmh: activeReading?.windGustsKmh,
          pressureHpa: activeReading?.pressureHpa,
        }}
        t={t}
      />

      {/* Saved Fishing Locations */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#0B1F3A]">{t.fishFinder.savedHeading}</h2>
            <p className="text-xs text-[#526478] mt-0.5">
              Tap any saved location card to view its complete details or jump to it on the map.
            </p>
          </div>
          {savedFishing.length > 0 && (
            <span className="text-xs text-[#526478] metric-value">
              {savedFishing.length} saved
            </span>
          )}
        </div>

        {savedFishing.length === 0 ? (
          <p className="text-xs text-[#526478] py-2">{t.fishFinder.emptySaved}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {savedFishing.map((item) => {
              const matchedZone = FISHING_ZONES.find((z) => z.id === item.id) ?? null;
              const regionText = matchedZone?.region ?? item.region ?? 'Saved coordinate';
              const isFocusedOnMap =
                selectedZoneId === item.id &&
                (!mapTargetOverride ||
                  (mapTargetOverride.lat === item.lat && mapTargetOverride.lon === item.lon));

              return (
                <article
                  key={item.id}
                  className={`rounded-lg border transition-colors flex flex-col justify-between overflow-hidden ${
                    isFocusedOnMap
                      ? 'border-[#0F4C81] bg-[#E8F4F6]/30'
                      : 'border-[#DCE4EC] bg-white hover:border-[#9FB6CC]'
                  }`}
                >
                  {/* Clickable Card Body */}
                  <button
                    type="button"
                    onClick={() => setActiveSavedDetailsId(item.id)}
                    className="w-full text-left p-4 space-y-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F4C81]"
                    aria-label={`Open complete saved details for ${item.name}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[#0B1F3A] leading-snug">
                          {item.name}
                        </h3>
                        <p className="text-xs text-[#526478] mt-0.5">{regionText}</p>
                      </div>
                      <BookmarkCheck
                        className="w-4 h-4 text-[#0B7883] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    </div>

                    <p className="text-xs text-[#0F1E30] metric-value">
                      {formatCoord(item.lat, 'lat')} · {formatCoord(item.lon, 'lon')}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#526478]">
                      <span>Saved {formatTimestamp(item.savedAt)}</span>
                      {item.note && (
                        <span className="truncate max-w-full">· {item.note}</span>
                      )}
                    </div>
                  </button>

                  {/* Action Footer — Remove kept separate with confirmation */}
                  <div className="px-4 py-2.5 border-t border-[#DCE4EC] bg-slate-50/60 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleViewSavedOnMap(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#0F4C81] text-white hover:bg-[#0B3A63] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        View on Map
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSavedDetailsId(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-[#DCE4EC] bg-white text-[#0B1F3A] hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Open Details
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setPendingRemovePlace(item)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-rose-700 hover:text-rose-900 hover:bg-rose-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      aria-label={`Remove ${item.name} from saved locations`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t.common.remove}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Complete Saved Location Details Dialog */}
      {activeSavedDetailsId && (() => {
        const savedPlace = savedFishing.find((p) => p.id === activeSavedDetailsId);
        if (!savedPlace) return null;
        const matchedZone = FISHING_ZONES.find((z) => z.id === savedPlace.id) ?? null;
        const entry = matchedZone
          ? evaluatedZones.find((e) => e.zone.id === matchedZone.id) ?? null
          : null;
        return (
          <SavedLocationDetailsModal
            place={savedPlace}
            matchedZone={matchedZone}
            reading={entry?.reading ?? null}
            evaluation={entry?.evaluation ?? null}
            selectedSpecies={selectedSpecies}
            batchFetchedAt={batchFetchedAt}
            units={units}
            t={t}
            onClose={() => setActiveSavedDetailsId(null)}
            onViewOnMap={handleViewSavedOnMap}
            onRequestRemove={(place) => setPendingRemovePlace(place)}
          />
        );
      })()}

      {/* Delete Confirmation Dialog */}
      {pendingRemovePlace && (
        <ConfirmRemoveSavedModal
          place={pendingRemovePlace}
          onCancel={() => setPendingRemovePlace(null)}
          onConfirm={handleConfirmRemove}
        />
      )}
    </div>
  );
}
