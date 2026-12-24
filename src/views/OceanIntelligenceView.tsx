import { useMemo, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BatchMarineItem, DataProviderStatus, UnitSystem } from '../types/marine';
import { TranslationDictionary } from '../i18n/types';
import { FISHING_ZONES } from '../data/sriLankaCatalog';
import { downloadFile, formatSpeed, formatTemp, formatWaveHeight } from '../utils/marineMath';
import {
  DataLabelText,
  ErrorState,
  LoadingSkeletonRows,
  NoticeCallout,
  SourceFooterLine,
} from '../components/DataMeta';
import { OceanMap, OceanMapMarker } from '../components/OceanMap';

interface OceanIntelligenceViewProps {
  t: TranslationDictionary;
  units: UnitSystem;
  batchItems: BatchMarineItem[];
  batchFetchedAt: string | null;
  batchLoading?: boolean;
  batchError?: string | null;
  onRetryBatch?: () => void;
  providers: DataProviderStatus[];
  forecastDays: number;
  onChangeForecastDays: (days: number) => void;
}

type LayerKey = 'sst' | 'wave' | 'wind' | 'current' | 'chlorophyll';

export function OceanIntelligenceView({
  t,
  units,
  batchItems,
  batchFetchedAt,
  batchLoading = false,
  batchError = null,
  onRetryBatch,
  providers,
  forecastDays,
  onChangeForecastDays,
}: OceanIntelligenceViewProps) {
  const [layer, setLayer] = useState<LayerKey>('sst');

  const batchById = useMemo(() => {
    const map = new Map<string, BatchMarineItem>();
    batchItems.forEach((b) => map.set(b.id, b));
    return map;
  }, [batchItems]);

  const mapMarkers: OceanMapMarker[] = useMemo(() => {
    return FISHING_ZONES.map((z) => {
      const b = batchById.get(z.id);
      let color = '#64748B';
      let metricLine = 'Data unavailable';

      if (layer === 'chlorophyll') {
        color = '#94A3B8';
        metricLine = 'Chlorophyll-a: Integration not configured';
      } else if (b) {
        if (layer === 'sst' && b.sstC !== null) {
          color = b.sstC >= 29 ? '#DC2626' : b.sstC >= 27.5 ? '#D97706' : '#0E9AA7';
          metricLine = `SST: ${formatTemp(b.sstC)}`;
        } else if (layer === 'wave' && b.waveHeightM !== null) {
          color = b.waveHeightM >= 2.2 ? '#DC2626' : b.waveHeightM >= 1.2 ? '#0F4C81' : '#0E9AA7';
          metricLine = `Wave: ${formatWaveHeight(b.waveHeightM, units)}`;
        } else if (layer === 'wind' && b.windSpeedKmh !== null) {
          color = b.windSpeedKmh >= 30 ? '#DC2626' : b.windSpeedKmh >= 18 ? '#D97706' : '#0E9AA7';
          metricLine = `Wind: ${formatSpeed(b.windSpeedKmh, units)}`;
        } else if (layer === 'current' && b.currentVelocityKmh !== null) {
          color = b.currentVelocityKmh >= 2.5 ? '#0B1F3A' : b.currentVelocityKmh >= 1 ? '#0F4C81' : '#0E9AA7';
          metricLine = `Current: ${formatSpeed(b.currentVelocityKmh, units)}`;
        }
      }

      return {
        id: z.id,
        lat: z.lat,
        lon: z.lon,
        label: z.name,
        subtitle: z.region,
        metricLine,
        color,
        radius: 11,
      };
    });
  }, [batchById, layer, units]);

  const chartData = useMemo(() => {
    return FISHING_ZONES.map((z) => {
      const b = batchById.get(z.id);
      return {
        name: z.name.split(' ')[0],
        sst: b?.sstC ?? null,
        wave: b?.waveHeightM ?? null,
        wind: b?.windSpeedKmh ?? null,
        current: b?.currentVelocityKmh ?? null,
      };
    });
  }, [batchById]);

  const hasChartData = useMemo(
    () =>
      chartData.some(
        (d) =>
          (layer === 'wave' && d.wave !== null) ||
          (layer === 'wind' && d.wind !== null) ||
          (layer === 'current' && d.current !== null) ||
          ((layer === 'sst' || layer === 'chlorophyll') && d.sst !== null)
      ),
    [chartData, layer]
  );

  const handleDownloadCsv = () => {
    const header = 'id,name,lat,lon,sst_c,wave_m,wind_kmh,current_kmh,pressure_hpa,model_time\n';
    const rows = FISHING_ZONES.map((z) => {
      const b = batchById.get(z.id);
      return [
        z.id,
        `"${z.name}"`,
        z.lat,
        z.lon,
        b?.sstC ?? '',
        b?.waveHeightM ?? '',
        b?.windSpeedKmh ?? '',
        b?.currentVelocityKmh ?? '',
        b?.pressureHpa ?? '',
        b?.modelTime ?? '',
      ].join(',');
    }).join('\n');
    downloadFile('ocean-sense-ai-srilanka-snapshot.csv', header + rows, 'text/csv;charset=utf-8');
  };

  const handleDownloadJson = () => {
    const payload = {
      platform: 'OCEAN SENSE AI',
      source: 'Open-Meteo Marine & Weather API',
      classification: 'forecast',
      exportedAt: new Date().toISOString(),
      fetchedAt: batchFetchedAt,
      zones: FISHING_ZONES.map((z) => ({ ...z, reading: batchById.get(z.id) ?? null })),
    };
    downloadFile(
      'ocean-sense-ai-srilanka-snapshot.json',
      JSON.stringify(payload, null, 2),
      'application/json'
    );
  };

  const layerButtons: Array<{ id: LayerKey; label: string }> = [
    { id: 'sst', label: t.metrics.sst },
    { id: 'wave', label: t.metrics.waveHeight },
    { id: 'wind', label: t.metrics.wind },
    { id: 'current', label: t.metrics.current },
    { id: 'chlorophyll', label: `${t.metrics.chlorophyll} (optional)` },
  ];

  const activeMetricKey = layer === 'chlorophyll' ? 'sst' : layer;

  return (
    <div className="space-y-6">
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#0F4C81]">Module 05 · Multi-Layer Data Center</p>
          <h1 className="text-2xl font-semibold text-[#0B1F3A] tracking-tight mt-1">
            {t.intelligence.title}
          </h1>
          <p className="text-sm text-[#526478] mt-1">{t.intelligence.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-white border border-[#DCE4EC] text-[#0B1F3A] hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t.common.downloadCsv}
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[#0F4C81] text-white hover:bg-[#0B3A63] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t.common.downloadJson}
          </button>
        </div>
      </header>

      {/* Layer Selector & Date Range Window */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-[#526478] me-2">{t.intelligence.mapLayers}:</span>
          {layerButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setLayer(btn.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                layer === btn.id
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-[#0F1E30] border-[#DCE4EC] hover:bg-slate-50'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-[#526478]">{t.intelligence.dateWindow}:</span>
          <select
            aria-label="Forecast day window"
            value={forecastDays}
            onChange={(e) => onChangeForecastDays(Number(e.target.value))}
            className="px-2.5 py-1.5 text-xs border border-[#DCE4EC] rounded-md bg-white text-[#0B1F3A]"
          >
            <option value={2}>48 hours</option>
            <option value={4}>4 days</option>
            <option value={7}>7 days</option>
          </select>
        </div>
      </section>

      {layer === 'chlorophyll' && (
        <NoticeCallout
          title="Chlorophyll-a Layer — Integration not configured"
          body="This optional satellite layer is currently disabled. No fabricated chlorophyll values are displayed, and all Open-Meteo marine layers remain fully active."
          tone="info"
        />
      )}

      {batchError && onRetryBatch && (
        <ErrorState
          title={t.common.errorTitle}
          message={batchError}
          retryLabel={t.common.retry}
          onRetry={onRetryBatch}
        />
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 flex flex-col gap-3">
          <OceanMap
            center={[7.65, 80.72]}
            zoom={7}
            heightClass="h-[390px]"
            markers={mapMarkers}
            legendItems={
              layer === 'chlorophyll'
                ? [{ label: 'Integration not configured', color: '#94A3B8' }]
                : layer === 'sst'
                  ? [
                      { label: '< 27.5 °C', color: '#0E9AA7' },
                      { label: '27.5–28.9 °C', color: '#D97706' },
                      { label: '≥ 29.0 °C', color: '#DC2626' },
                    ]
                  : [
                      { label: 'Lower intensity', color: '#0E9AA7' },
                      { label: 'Moderate intensity', color: '#0F4C81' },
                      { label: 'Higher intensity', color: '#DC2626' },
                    ]
            }
          />
          <SourceFooterLine
            source="Open-Meteo Marine & Weather API"
            updatedAt={batchFetchedAt}
            classification={layer === 'chlorophyll' || !hasChartData ? 'unavailable' : 'forecast'}
            t={t}
          />
        </div>

        <section className="xl:col-span-5 bg-white border border-[#DCE4EC] rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#0B1F3A]">{t.intelligence.comparisonTitle}</h2>
            <p className="text-xs text-[#526478] mt-1">
              Regional point snapshot ({activeMetricKey.toUpperCase()}) across {FISHING_ZONES.length} Sri Lankan offshore zones.
            </p>
            {batchLoading && !hasChartData ? (
              <div className="mt-4">
                <LoadingSkeletonRows rows={4} />
              </div>
            ) : !hasChartData ? (
              <div className="h-[260px] mt-4 flex items-center justify-center rounded-md border border-dashed border-[#DCE4EC] bg-slate-50 px-4 text-center text-xs text-[#526478]">
                Data unavailable for this layer right now. Missing readings are never plotted as zero.
              </div>
            ) : (
              <div className="h-[260px] mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5ECF2" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#526478' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#526478' }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 8,
                        border: '1px solid #DCE4EC',
                        fontSize: 12,
                      }}
                    />
                    <Bar
                      dataKey={activeMetricKey}
                      name={activeMetricKey.toUpperCase()}
                      fill="#0F4C81"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
          <p className="text-[11px] text-[#526478] pt-3 border-t border-[#DCE4EC]">
            {t.intelligence.anomalyNote}
          </p>
        </section>
      </div>

      {/* Full Data Source Registry Matrix */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE4EC]">
          <h2 className="text-base font-semibold text-[#0B1F3A]">{t.intelligence.providersMatrix}</h2>
        </div>
        <div className="divide-y divide-[#DCE4EC]">
          {providers.map((p) => (
            <div key={p.id} className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
              <div className="lg:col-span-4 space-y-1">
                <a
                  href={p.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-[#0B1F3A] hover:text-[#0F4C81] inline-flex items-center gap-1"
                >
                  {p.name}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <p className="text-[#526478]">{p.category}</p>
                <div className="pt-1">
                  <DataLabelText classification={p.dataLabel} t={t} />
                  {p.envVarName && (
                    <span className="ms-2 font-mono text-[10px] text-[#526478]">
                      env: {p.envVarName}
                    </span>
                  )}
                </div>
              </div>
              <div className="lg:col-span-4 space-y-1.5">
                <p className="text-[#0F1E30] leading-relaxed">
                  <span className="font-medium text-[#526478]">Licensing: </span>
                  {p.licenseNote}
                </p>
                <p className="text-[#0F1E30] leading-relaxed">
                  <span className="font-medium text-[#526478]">Cost: </span>
                  {p.costNote}
                </p>
              </div>
              <div className="lg:col-span-4 space-y-1.5">
                <p className="text-[#526478] leading-relaxed">
                  <span className="font-medium text-[#0F1E30]">Cadence: </span>
                  {p.updateCadence}
                </p>
                <p className="text-[#526478] leading-relaxed">
                  <span className="font-medium text-[#0F1E30]">Limitations: </span>
                  {p.limitations}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
