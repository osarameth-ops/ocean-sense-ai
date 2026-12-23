import {
  BatchMarineItem,
  DataProviderStatus,
  EnvironmentalBriefResponse,
  MarineForecastResponse,
  OceanLocation,
  ProviderRegistrySummary,
} from '../types/marine';

export async function fetchMarineForecast(
  lat: number,
  lon: number,
  days = 7,
  signal?: AbortSignal
): Promise<MarineForecastResponse> {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    days: String(days),
  });
  const res = await fetch(`/api/marine?${params.toString()}`, { signal });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to load marine forecast (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchBatchMarine(
  points: Array<{ id: string; lat: number; lon: number }>,
  signal?: AbortSignal
): Promise<{
  fetchedAt: string;
  source: string;
  dataClassification: 'forecast';
  items: BatchMarineItem[];
  fromCache?: boolean;
}> {
  const res = await fetch('/api/marine/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ points }),
    signal,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to load regional marine readings (HTTP ${res.status})`);
  }
  return res.json();
}

export async function fetchProviders(signal?: AbortSignal): Promise<{
  updatedAt: string;
  coreWorksWithoutKeys?: boolean;
  summary?: ProviderRegistrySummary;
  providers: DataProviderStatus[];
}> {
  const res = await fetch('/api/providers', { signal });
  if (!res.ok) {
    throw new Error(`Unable to fetch data provider status (HTTP ${res.status})`);
  }
  return res.json();
}

export async function searchCoastalLocations(query: string): Promise<OceanLocation[]> {
  const params = new URLSearchParams({ q: query });
  const res = await fetch(`/api/geocode?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Location search unavailable');
  }
  const data = await res.json();
  return (data.results ?? []).map((item: any) => ({
    id: item.id,
    name: item.name,
    region: item.admin1 || item.country || 'Coastal area',
    country: item.country || '',
    lat: item.lat,
    lon: item.lon,
    kind: 'search' as const,
    coastSide: 'Global' as const,
  }));
}

export async function requestEnvironmentalBrief(params: {
  mode: 'fishing' | 'surf' | 'safety';
  locationName: string;
  speciesName?: string;
  languageName: string;
  metrics: Record<string, number | null | undefined>;
}): Promise<EnvironmentalBriefResponse> {
  const res = await fetch('/api/ai/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Analysis unavailable (HTTP ${res.status})`) as Error & {
      code?: string;
    };
    if (typeof data.code === 'string') {
      err.code = data.code;
    }
    throw err;
  }
  return data;
}

export async function requestSurfAiAnalysis(params: {
  locationName: string;
  region?: string;
  breakType?: string;
  coastSide?: string;
  languageName: string;
  modelTime: string | null;
  timezone: string;
  current: {
    waveHeightM: number | null;
    wavePeriodS: number | null;
    waveDirectionDeg: number | null;
    swellHeightM: number | null;
    swellPeriodS: number | null;
    swellDirectionDeg: number | null;
    windSpeedKmh: number | null;
    windDirectionDeg: number | null;
    windGustsKmh: number | null;
    currentVelocityKmh: number | null;
    airTempC: number | null;
    sstC: number | null;
    precipitationMm: number | null;
    weatherCode: number | null;
  };
  difficultyLevel: string;
  overallTrend: string;
  bestWindows: Array<{
    dateLabel: string;
    timeRange: string;
    waveRangeM: string;
    avgPeriodS: number;
    avgWindKmh: number | null;
    rating: string;
  }>;
  riskTitles: string[];
  comparisons: Array<{
    label: string;
    waveHeightM: number | null;
    wavePeriodS: number | null;
    windSpeedKmh: number | null;
    trend: string;
  }>;
  missingData: string[];
  signal?: AbortSignal;
}): Promise<import('../types/marine').SurfAiAnalysisResponse> {
  const { signal, ...body } = params;
  const res = await fetch('/api/ai/surf-analysis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `AI surf analysis unavailable (HTTP ${res.status})`) as Error & {
      code?: string;
    };
    if (typeof data.code === 'string') {
      err.code = data.code;
    }
    throw err;
  }
  return data;
}

