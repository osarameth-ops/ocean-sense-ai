export type ProviderStatus =
  | 'live'
  | 'configured'
  | 'not_configured'
  | 'external_reference'
  | 'unavailable';

export interface DataProviderInfo {
  id: string;
  name: string;
  category: string;
  status: ProviderStatus;
  dataLabel: 'forecast' | 'latest' | 'delayed' | 'unavailable';
  requiresKey: boolean;
  optional: boolean;
  requiredForCoreApp: boolean;
  configScope: 'server' | 'client' | 'none';
  envVarName?: string;
  friendlyStatusNote: string;
  usedIn: string[];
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

const PLACEHOLDER_PATTERNS = [
  /^my_/i,
  /^your_/i,
  /^replace_/i,
  /^example/i,
  /^placeholder/i,
  /^changeme/i,
  /^todo/i,
  /^test_key/i,
  /^fake/i,
  /^<.*>$/,
  /^none$/i,
  /^null$/i,
];

/**
 * Returns true only when an env var holds a plausible non-placeholder value.
 * Never returns or logs the secret itself.
 */
export function isConfiguredEnvVar(value: string | undefined, minLength = 8): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < minLength) return false;
  // Strip matching surrounding quotes if any
  const unquoted = trimmed.replace(/^["'](.*)["']$/, '$1').trim();
  if (unquoted.length < minLength) return false;
  if (PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(unquoted))) return false;
  return true;
}

export type ServerEnv = Record<string, string | undefined>;

export function getDataProviderRegistry(
  env: ServerEnv = typeof process !== 'undefined' ? process.env : {}
): DataProviderInfo[] {
  const hasGemini = isConfiguredEnvVar(env.GEMINI_API_KEY, 10);
  const hasCopernicus = isConfiguredEnvVar(env.COPERNICUS_MARINE_TOKEN, 8);
  const hasGfw = isConfiguredEnvVar(env.GFW_API_TOKEN, 8);
  const hasAis = isConfiguredEnvVar(env.AISSTREAM_API_KEY, 8);
  const hasFirebase =
    isConfiguredEnvVar(env.VITE_FIREBASE_API_KEY, 10) &&
    isConfiguredEnvVar(env.VITE_FIREBASE_PROJECT_ID, 3);

  return [
    {
      id: 'open-meteo-marine',
      name: 'Open-Meteo Marine API',
      category: 'Wave, Swell, SST & Ocean Currents',
      status: 'live',
      dataLabel: 'forecast',
      requiresKey: false,
      optional: false,
      requiredForCoreApp: false,
      configScope: 'none',
      friendlyStatusNote: 'Connected — works automatically without API keys.',
      usedIn: ['Overview', 'AI Fish Finder', 'Surf Forecast', 'Swim Safety', 'Boat & Safety', 'Ocean Intelligence'],
      licenseNote: 'CC BY 4.0 (Open-Meteo / DWD / Copernicus marine model outputs). Non-commercial free tier.',
      costNote: 'Free for non-commercial prototypes; commercial API plan required for high-volume production.',
      updateCadence: 'Hourly model updates (multiple runs daily)',
      officialUrl: 'https://open-meteo.com/en/docs/marine-weather-api',
      limitations: 'Model-based gridded forecast (~8 km resolution); nearshore reef/beach shoaling differs locally. Does not include tide tables or satellite chlorophyll.',
      variables: ['Wave height & period', 'Swell height, period & direction', 'Sea surface temperature', 'Ocean current velocity & direction'],
    },
    {
      id: 'open-meteo-weather',
      name: 'Open-Meteo Weather & Geocoding API',
      category: 'Coastal Wind, Pressure & Global Search',
      status: 'live',
      dataLabel: 'forecast',
      requiresKey: false,
      optional: false,
      requiredForCoreApp: false,
      configScope: 'none',
      friendlyStatusNote: 'Connected — works automatically without API keys.',
      usedIn: ['Overview', 'AI Fish Finder', 'Surf Forecast', 'Swim Safety', 'Boat & Safety'],
      licenseNote: 'CC BY 4.0. Free non-commercial access with fair-use rate limits.',
      costNote: 'Free for development/prototype; commercial plan recommended above 10,000 requests/day.',
      updateCadence: 'Hourly forecast updates',
      officialUrl: 'https://open-meteo.com/en/docs',
      limitations: 'Global NWP model output; sudden localized coastal squalls and sea breezes may exceed forecast gusts.',
      variables: ['Wind speed, gusts & direction', 'Air temperature & cloud cover', 'Mean sea-level pressure', 'Precipitation & UV index'],
    },
    {
      id: 'osm-openseamap',
      name: 'OpenStreetMap & OpenSeaMap Tiles',
      category: 'Basemap & Nautical Seamark Overlay',
      status: 'live',
      dataLabel: 'latest',
      requiresKey: false,
      optional: false,
      requiredForCoreApp: false,
      configScope: 'none',
      friendlyStatusNote: 'Connected — open map tiles load directly with no API key.',
      usedIn: ['Overview', 'AI Fish Finder', 'Boat & Safety', 'Ocean Intelligence'],
      licenseNote: 'Open Database License (ODbL). Attribution required.',
      costNote: 'Free public tile servers for low traffic; self-hosted or commercial tile provider needed for production scale.',
      updateCadence: 'Community-updated continuously',
      officialUrl: 'https://www.openseamap.org/',
      limitations: 'Not an official hydrographic chart. Never use OpenSeaMap as a substitute for certified ENC charts.',
      variables: ['Coastlines & harbors', 'Reference seamarks & buoys'],
    },
    {
      id: 'browser-gps',
      name: 'Browser Geolocation (Device GPS)',
      category: 'Optional On-Device Positioning',
      status: 'live',
      dataLabel: 'latest',
      requiresKey: false,
      optional: true,
      requiredForCoreApp: false,
      configScope: 'client',
      friendlyStatusNote: 'Ready — requests device permission only when you tap My Location.',
      usedIn: ['Map My Location', 'Boat & Safety'],
      licenseNote: 'Built-in W3C browser standard. No third-party API key or tracking server.',
      costNote: 'Free (runs locally in your browser).',
      updateCadence: 'On-demand when requested by user',
      officialUrl: 'https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API',
      limitations: 'Requires HTTPS or localhost and user permission. Accuracy depends on device hardware and sky visibility.',
      variables: ['Latitude & longitude', 'Reported accuracy radius'],
    },
    {
      id: 'gemini-analysis',
      name: 'Gemini Server-Side Analysis Engine',
      category: 'Optional AI Environmental Briefings',
      status: hasGemini ? 'live' : 'not_configured',
      dataLabel: hasGemini ? 'latest' : 'unavailable',
      requiresKey: true,
      optional: true,
      requiredForCoreApp: false,
      configScope: 'server',
      envVarName: 'GEMINI_API_KEY',
      friendlyStatusNote: hasGemini
        ? 'Connected on server — optional environmental briefings are active.'
        : 'Integration not configured — core platform works normally; optional briefings are disabled.',
      usedIn: ['AI Fish Finder', 'Surf Forecast', 'Swim Safety'],
      licenseNote: 'Google AI Studio / Gemini API Terms of Service.',
      costNote: 'Free tier rate limits apply; billed usage required at production scale.',
      updateCadence: 'On-demand analysis grounded in latest Open-Meteo readings',
      officialUrl: 'https://ai.google.dev/',
      limitations: 'Explanations synthesize model weather data only and never observe fish directly or replace maritime advisories.',
      variables: ['Species-habitat interpretation', 'Coastal safety summaries', 'Uncertainty explanations'],
    },
    {
      id: 'copernicus-marine',
      name: 'Copernicus Marine Service (CMEMS)',
      category: 'Satellite Chlorophyll-a & Ocean Fronts',
      status: hasCopernicus ? 'configured' : 'not_configured',
      dataLabel: hasCopernicus ? 'delayed' : 'unavailable',
      requiresKey: true,
      optional: true,
      requiredForCoreApp: false,
      configScope: 'server',
      envVarName: 'COPERNICUS_MARINE_TOKEN',
      friendlyStatusNote: hasCopernicus
        ? 'Credential detected on server — raster tile processing pipeline not yet enabled.'
        : 'Integration not configured — chlorophyll-a shows as Data unavailable while Open-Meteo layers remain active.',
      usedIn: ['AI Fish Finder', 'Ocean Intelligence'],
      licenseNote: 'Free & open Copernicus data policy (registration required).',
      costNote: 'Data access is free; server storage/processing for NetCDF/Zarr tiles incurs hosting cost.',
      updateCadence: 'Daily satellite composites (delayed 1–3 days; cloud gaps common)',
      officialUrl: 'https://marine.copernicus.eu/',
      limitations: 'Not yet streaming live chlorophyll rasters until a Copernicus account & server processor are connected. Optical satellites cannot see through clouds.',
      variables: ['Chlorophyll-a concentration (mg/m³)', 'High-resolution SST anomalies', 'Sub-mesoscale eddy fronts'],
    },
    {
      id: 'global-fishing-watch',
      name: 'Global Fishing Watch API',
      category: 'Public Apparent Fishing Effort',
      status: hasGfw ? 'configured' : 'not_configured',
      dataLabel: hasGfw ? 'delayed' : 'unavailable',
      requiresKey: true,
      optional: true,
      requiredForCoreApp: false,
      configScope: 'server',
      envVarName: 'GFW_API_TOKEN',
      friendlyStatusNote: hasGfw
        ? 'Credential detected on server — vessel effort layer integration is staged for future release.'
        : 'Integration not configured — optional historical effort layer is disabled.',
      usedIn: ['Ocean Intelligence'],
      licenseNote: 'Non-commercial free API registration required with attribution.',
      costNote: 'Free for research/non-commercial apps; commercial licensing required otherwise.',
      updateCadence: 'Delayed (~72 hours typical)',
      officialUrl: 'https://globalfishingwatch.org/our-apis/',
      limitations: 'Shows only AIS/VMS-equipped vessel activity, never small artisanal boats without transponders.',
      variables: ['Apparent fishing effort', 'Historical vessel presence'],
    },
    {
      id: 'aisstream',
      name: 'AISStream / Coastal AIS Feed',
      category: 'Near-Real-Time Vessel Positions',
      status: hasAis ? 'configured' : 'not_configured',
      dataLabel: hasAis ? 'latest' : 'unavailable',
      requiresKey: true,
      optional: true,
      requiredForCoreApp: false,
      configScope: 'server',
      envVarName: 'AISSTREAM_API_KEY',
      friendlyStatusNote: hasAis
        ? 'Credential detected on server — live WebSocket stream viewer is staged for future release.'
        : 'Integration not configured — GPS positioning and route distance tools still work normally.',
      usedIn: ['Boat & Safety'],
      licenseNote: 'API key required; subject to WebSocket coverage and rate limits.',
      costNote: 'Free developer tier available; commercial coastal AIS receivers/aggregators incur subscription cost.',
      updateCadence: 'Real-time where terrestrial AIS receivers exist',
      officialUrl: 'https://aisstream.io/',
      limitations: 'AIS does NOT show all vessels. Small fishing boats, kayaks, and vessels with disabled transponders remain invisible.',
      variables: ['MMSI, vessel name & type', 'Course & speed over ground'],
    },
    {
      id: 'firebase-cloud',
      name: 'Firebase Auth & Cloud Sync',
      category: 'Optional Cloud Accounts & Saved Places',
      status: hasFirebase ? 'configured' : 'not_configured',
      dataLabel: hasFirebase ? 'latest' : 'unavailable',
      requiresKey: false,
      optional: true,
      requiredForCoreApp: false,
      configScope: 'client',
      envVarName: 'VITE_FIREBASE_API_KEY / VITE_FIREBASE_PROJECT_ID',
      friendlyStatusNote: hasFirebase
        ? 'Optional client config detected — cloud sync layer not yet enabled; localStorage remains active.'
        : 'Integration not configured — running smoothly in local-only mode with browser localStorage.',
      usedIn: ['Account & Setup', 'Saved Locations'],
      licenseNote: 'Google Firebase Terms of Service (public web client config only; never expose service-account secrets).',
      costNote: 'Spark free tier available; optional upgrade if cross-device sync is added later.',
      updateCadence: 'Not active (local-only mode active now)',
      officialUrl: 'https://firebase.google.com/',
      limitations: 'Cloud login and cross-device sync are intentionally optional so anyone can browse public ocean data immediately.',
      variables: ['Optional user sign-in', 'Cross-device saved locations'],
    },
    {
      id: 'sl-meteo',
      name: 'Sri Lanka Department of Meteorology (Marine)',
      category: 'Official National Marine Advisories',
      status: 'external_reference',
      dataLabel: 'unavailable',
      requiresKey: false,
      optional: true,
      requiredForCoreApp: false,
      configScope: 'none',
      friendlyStatusNote: 'External reference — open the official website directly for national sea bulletins.',
      usedIn: ['Overview', 'Swim Safety', 'Boat & Safety'],
      licenseNote: 'Public government bulletins; automated scraping is avoided to respect terms and reliability.',
      costNote: 'Direct public website link (free). Formal machine-readable feed requires agency agreement.',
      updateCadence: 'Manual official bulletin check',
      officialUrl: 'https://meteo.gov.lk/marine',
      limitations: 'No verified public JSON API endpoint integrated yet; linked directly so mariners can check official national advisories.',
      variables: ['Official sea area bulletins', 'Thunderstorm & wind advisories'],
    },
    {
      id: 'noaa-oceanwatch',
      name: 'NOAA CoastWatch / ERDDAP',
      category: 'Global Ocean Color & Thermal Fronts',
      status: 'external_reference',
      dataLabel: 'unavailable',
      requiresKey: false,
      optional: true,
      requiredForCoreApp: false,
      configScope: 'none',
      friendlyStatusNote: 'External reference — available for future server-cached raster layers.',
      usedIn: ['Ocean Intelligence'],
      licenseNote: 'U.S. public domain scientific data; polite request throttling required.',
      costNote: 'Free scientific access; requires dedicated server caching layer for reliable UI overlays.',
      updateCadence: 'Daily / 8-day satellite composites',
      officialUrl: 'https://coastwatch.noaa.gov/',
      limitations: 'Available for future raster integration. Direct client polling is disabled to prevent timeouts on mobile connections.',
      variables: ['MODIS/VIIRS SST', 'Ocean color composites', 'Anomaly time series'],
    },
  ];
}

export function getProviderRegistrySummary(providers: DataProviderInfo[]): ProviderRegistrySummary {
  return {
    total: providers.length,
    connected: providers.filter((p) => p.status === 'live').length,
    configuredPendingPipeline: providers.filter((p) => p.status === 'configured').length,
    notConfigured: providers.filter((p) => p.status === 'not_configured').length,
    externalReference: providers.filter((p) => p.status === 'external_reference').length,
    coreWorksWithoutKeys: true,
  };
}
