export type NavModuleId =
  | 'dashboard'
  | 'fish-finder'
  | 'sonar'
  | 'navigation'
  | 'surf'
  | 'swim-safety'
  | 'intelligence'
  | 'integrations'
  | 'account';

export type LanguageCode = 'en' | 'si' | 'ta' | 'es' | 'fr' | 'de' | 'ja' | 'zh' | 'hi' | 'ar';

export type UnitSystem = 'metric' | 'nautical';

export type DataClassification =
  | 'live'
  | 'latest'
  | 'delayed'
  | 'forecast'
  | 'demo'
  | 'unavailable';

export interface Coordinates {
  lat: number;
  lon: number;
}

export interface OceanLocation {
  id: string;
  name: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  kind: 'harbor' | 'fishing_zone' | 'surf_break' | 'beach' | 'search';
  seasonNote?: string;
  breakType?: string;
  skillRange?: string;
  coastSide?: 'West' | 'South' | 'East' | 'North' | 'Global';
}

export interface FishSpeciesProfile {
  id: string;
  commonName: string;
  scientificName: string;
  preferredSstMinC: number;
  preferredSstMaxC: number;
  preferredMaxWaveM: number;
  preferredDepthNote: string;
  habitatNote: string;
  sriLankaSeason: string;
}

export interface MarineForecastResponse {
  coordinates: Coordinates;
  fetchedAt: string;
  timezone: string;
  utcOffsetSeconds?: number | null;
  dataClassification: DataClassification;
  fromCache?: boolean;
  sources: {
    marine: {
      name: string;
      status: 'available' | 'unavailable';
      error: string | null;
      units: Record<string, string> | null;
    };
    weather: {
      name: string;
      status: 'available' | 'unavailable';
      error: string | null;
      units: Record<string, string> | null;
    };
    chlorophyll: {
      name: string;
      status: 'not_configured' | 'available';
      message: string;
    };
  };
  current: {
    waveHeightM: number | null;
    waveDirectionDeg: number | null;
    wavePeriodS: number | null;
    windWaveHeightM: number | null;
    swellHeightM: number | null;
    swellDirectionDeg: number | null;
    swellPeriodS: number | null;
    sstC: number | null;
    currentVelocityKmh: number | null;
    currentDirectionDeg: number | null;
    airTempC: number | null;
    windSpeedKmh: number | null;
    windDirectionDeg: number | null;
    windGustsKmh: number | null;
    pressureHpa: number | null;
    cloudCoverPct: number | null;
    precipitationMm: number | null;
    weatherCode: number | null;
    modelTime: string | null;
  };
  hourly: {
    time: string[];
    waveHeightM: (number | null)[];
    wavePeriodS: (number | null)[];
    waveDirectionDeg: (number | null)[];
    swellHeightM: (number | null)[];
    swellPeriodS: (number | null)[];
    swellDirectionDeg: (number | null)[];
    sstC: (number | null)[];
    currentVelocityKmh: (number | null)[];
    currentDirectionDeg: (number | null)[];
    windSpeedKmh: (number | null)[];
    windDirectionDeg: (number | null)[];
    windGustsKmh: (number | null)[];
    airTempC: (number | null)[];
    precipitationMm: (number | null)[];
    pressureHpa: (number | null)[];
    cloudCoverPct: (number | null)[];
    weatherCode: (number | null)[];
  };
}

export interface BatchMarineItem {
  id: string;
  lat: number;
  lon: number;
  waveHeightM: number | null;
  wavePeriodS: number | null;
  swellHeightM: number | null;
  sstC: number | null;
  currentVelocityKmh: number | null;
  currentDirectionDeg: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  windGustsKmh: number | null;
  weatherCode: number | null;
  pressureHpa: number | null;
  modelTime: string | null;
}

export interface DataProviderStatus {
  id: string;
  name: string;
  category: string;
  status: 'live' | 'configured' | 'not_configured' | 'external_reference' | 'unavailable';
  dataLabel: 'forecast' | 'latest' | 'delayed' | 'unavailable';
  requiresKey: boolean;
  optional?: boolean;
  requiredForCoreApp?: boolean;
  configScope?: 'server' | 'client' | 'none';
  envVarName?: string;
  friendlyStatusNote?: string;
  usedIn?: string[];
  licenseNote: string;
  costNote: string;
  updateCadence: string;
  officialUrl: string;
  limitations: string;
  variables: string[];
}

export interface ProviderRegistrySummary {
  total: number;
  connected: number;
  configuredPendingPipeline: number;
  notConfigured: number;
  externalReference: number;
  coreWorksWithoutKeys: boolean;
}

export interface SavedPlace {
  id: string;
  name: string;
  lat: number;
  lon: number;
  region?: string;
  category: 'fishing' | 'beach' | 'waypoint';
  note?: string;
  savedAt: string;
}

export interface LocalProfile {
  displayName: string;
  role: 'fisher' | 'surfer' | 'skipper' | 'swimmer' | 'researcher';
  homeRegion: string;
  createdAt: string;
}

export type SwimSafetyStatus =
  | 'official_warning'
  | 'caution'
  | 'unavailable'
  | 'no_current_warning';

export interface EnvironmentalBriefResponse {
  summary: string;
  generatedAt: string;
  model: string;
  sourceBasis: string;
}

export interface SurfAiAnalysisResponse {
  summary: string;
  conditionsExplanation: string;
  positiveFactors: string[];
  potentialRisks: string[];
  recommendations: string[];
  limitationsNote: string;
  generatedAt: string;
  model: string;
  sourceBasis: string;
  locationName: string;
}

