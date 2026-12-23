// server.ts
import "dotenv/config";
import express from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

// server/providers.ts
var PLACEHOLDER_PATTERNS = [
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
  /^null$/i
];
function isConfiguredEnvVar(value, minLength = 8) {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < minLength) return false;
  const unquoted = trimmed.replace(/^["'](.*)["']$/, "$1").trim();
  if (unquoted.length < minLength) return false;
  if (PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(unquoted))) return false;
  return true;
}
function getDataProviderRegistry() {
  const hasGemini = isConfiguredEnvVar(process.env.GEMINI_API_KEY, 10);
  const hasCopernicus = isConfiguredEnvVar(process.env.COPERNICUS_MARINE_TOKEN, 8);
  const hasGfw = isConfiguredEnvVar(process.env.GFW_API_TOKEN, 8);
  const hasAis = isConfiguredEnvVar(process.env.AISSTREAM_API_KEY, 8);
  const hasFirebase = isConfiguredEnvVar(process.env.VITE_FIREBASE_API_KEY, 10) && isConfiguredEnvVar(process.env.VITE_FIREBASE_PROJECT_ID, 3);
  return [
    {
      id: "open-meteo-marine",
      name: "Open-Meteo Marine API",
      category: "Wave, Swell, SST & Ocean Currents",
      status: "live",
      dataLabel: "forecast",
      requiresKey: false,
      optional: false,
      requiredForCoreApp: false,
      configScope: "none",
      friendlyStatusNote: "Connected \u2014 works automatically without API keys.",
      usedIn: ["Overview", "AI Fish Finder", "Surf Forecast", "Swim Safety", "Boat & Safety", "Ocean Intelligence"],
      licenseNote: "CC BY 4.0 (Open-Meteo / DWD / Copernicus marine model outputs). Non-commercial free tier.",
      costNote: "Free for non-commercial prototypes; commercial API plan required for high-volume production.",
      updateCadence: "Hourly model updates (multiple runs daily)",
      officialUrl: "https://open-meteo.com/en/docs/marine-weather-api",
      limitations: "Model-based gridded forecast (~8 km resolution); nearshore reef/beach shoaling differs locally. Does not include tide tables or satellite chlorophyll.",
      variables: ["Wave height & period", "Swell height, period & direction", "Sea surface temperature", "Ocean current velocity & direction"]
    },
    {
      id: "open-meteo-weather",
      name: "Open-Meteo Weather & Geocoding API",
      category: "Coastal Wind, Pressure & Global Search",
      status: "live",
      dataLabel: "forecast",
      requiresKey: false,
      optional: false,
      requiredForCoreApp: false,
      configScope: "none",
      friendlyStatusNote: "Connected \u2014 works automatically without API keys.",
      usedIn: ["Overview", "AI Fish Finder", "Surf Forecast", "Swim Safety", "Boat & Safety"],
      licenseNote: "CC BY 4.0. Free non-commercial access with fair-use rate limits.",
      costNote: "Free for development/prototype; commercial plan recommended above 10,000 requests/day.",
      updateCadence: "Hourly forecast updates",
      officialUrl: "https://open-meteo.com/en/docs",
      limitations: "Global NWP model output; sudden localized coastal squalls and sea breezes may exceed forecast gusts.",
      variables: ["Wind speed, gusts & direction", "Air temperature & cloud cover", "Mean sea-level pressure", "Precipitation & UV index"]
    },
    {
      id: "osm-openseamap",
      name: "OpenStreetMap & OpenSeaMap Tiles",
      category: "Basemap & Nautical Seamark Overlay",
      status: "live",
      dataLabel: "latest",
      requiresKey: false,
      optional: false,
      requiredForCoreApp: false,
      configScope: "none",
      friendlyStatusNote: "Connected \u2014 open map tiles load directly with no API key.",
      usedIn: ["Overview", "AI Fish Finder", "Boat & Safety", "Ocean Intelligence"],
      licenseNote: "Open Database License (ODbL). Attribution required.",
      costNote: "Free public tile servers for low traffic; self-hosted or commercial tile provider needed for production scale.",
      updateCadence: "Community-updated continuously",
      officialUrl: "https://www.openseamap.org/",
      limitations: "Not an official hydrographic chart. Never use OpenSeaMap as a substitute for certified ENC charts.",
      variables: ["Coastlines & harbors", "Reference seamarks & buoys"]
    },
    {
      id: "browser-gps",
      name: "Browser Geolocation (Device GPS)",
      category: "Optional On-Device Positioning",
      status: "live",
      dataLabel: "latest",
      requiresKey: false,
      optional: true,
      requiredForCoreApp: false,
      configScope: "client",
      friendlyStatusNote: "Ready \u2014 requests device permission only when you tap My Location.",
      usedIn: ["Map My Location", "Boat & Safety"],
      licenseNote: "Built-in W3C browser standard. No third-party API key or tracking server.",
      costNote: "Free (runs locally in your browser).",
      updateCadence: "On-demand when requested by user",
      officialUrl: "https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API",
      limitations: "Requires HTTPS or localhost and user permission. Accuracy depends on device hardware and sky visibility.",
      variables: ["Latitude & longitude", "Reported accuracy radius"]
    },
    {
      id: "gemini-analysis",
      name: "Gemini Server-Side Analysis Engine",
      category: "Optional AI Environmental Briefings",
      status: hasGemini ? "live" : "not_configured",
      dataLabel: hasGemini ? "latest" : "unavailable",
      requiresKey: true,
      optional: true,
      requiredForCoreApp: false,
      configScope: "server",
      envVarName: "GEMINI_API_KEY",
      friendlyStatusNote: hasGemini ? "Connected on server \u2014 optional environmental briefings are active." : "Integration not configured \u2014 core platform works normally; optional briefings are disabled.",
      usedIn: ["AI Fish Finder", "Surf Forecast", "Swim Safety"],
      licenseNote: "Google AI Studio / Gemini API Terms of Service.",
      costNote: "Free tier rate limits apply; billed usage required at production scale.",
      updateCadence: "On-demand analysis grounded in latest Open-Meteo readings",
      officialUrl: "https://ai.google.dev/",
      limitations: "Explanations synthesize model weather data only and never observe fish directly or replace maritime advisories.",
      variables: ["Species-habitat interpretation", "Coastal safety summaries", "Uncertainty explanations"]
    },
    {
      id: "copernicus-marine",
      name: "Copernicus Marine Service (CMEMS)",
      category: "Satellite Chlorophyll-a & Ocean Fronts",
      status: hasCopernicus ? "configured" : "not_configured",
      dataLabel: hasCopernicus ? "delayed" : "unavailable",
      requiresKey: true,
      optional: true,
      requiredForCoreApp: false,
      configScope: "server",
      envVarName: "COPERNICUS_MARINE_TOKEN",
      friendlyStatusNote: hasCopernicus ? "Credential detected on server \u2014 raster tile processing pipeline not yet enabled." : "Integration not configured \u2014 chlorophyll-a shows as Data unavailable while Open-Meteo layers remain active.",
      usedIn: ["AI Fish Finder", "Ocean Intelligence"],
      licenseNote: "Free & open Copernicus data policy (registration required).",
      costNote: "Data access is free; server storage/processing for NetCDF/Zarr tiles incurs hosting cost.",
      updateCadence: "Daily satellite composites (delayed 1\u20133 days; cloud gaps common)",
      officialUrl: "https://marine.copernicus.eu/",
      limitations: "Not yet streaming live chlorophyll rasters until a Copernicus account & server processor are connected. Optical satellites cannot see through clouds.",
      variables: ["Chlorophyll-a concentration (mg/m\xB3)", "High-resolution SST anomalies", "Sub-mesoscale eddy fronts"]
    },
    {
      id: "global-fishing-watch",
      name: "Global Fishing Watch API",
      category: "Public Apparent Fishing Effort",
      status: hasGfw ? "configured" : "not_configured",
      dataLabel: hasGfw ? "delayed" : "unavailable",
      requiresKey: true,
      optional: true,
      requiredForCoreApp: false,
      configScope: "server",
      envVarName: "GFW_API_TOKEN",
      friendlyStatusNote: hasGfw ? "Credential detected on server \u2014 vessel effort layer integration is staged for future release." : "Integration not configured \u2014 optional historical effort layer is disabled.",
      usedIn: ["Ocean Intelligence"],
      licenseNote: "Non-commercial free API registration required with attribution.",
      costNote: "Free for research/non-commercial apps; commercial licensing required otherwise.",
      updateCadence: "Delayed (~72 hours typical)",
      officialUrl: "https://globalfishingwatch.org/our-apis/",
      limitations: "Shows only AIS/VMS-equipped vessel activity, never small artisanal boats without transponders.",
      variables: ["Apparent fishing effort", "Historical vessel presence"]
    },
    {
      id: "aisstream",
      name: "AISStream / Coastal AIS Feed",
      category: "Near-Real-Time Vessel Positions",
      status: hasAis ? "configured" : "not_configured",
      dataLabel: hasAis ? "latest" : "unavailable",
      requiresKey: true,
      optional: true,
      requiredForCoreApp: false,
      configScope: "server",
      envVarName: "AISSTREAM_API_KEY",
      friendlyStatusNote: hasAis ? "Credential detected on server \u2014 live WebSocket stream viewer is staged for future release." : "Integration not configured \u2014 GPS positioning and route distance tools still work normally.",
      usedIn: ["Boat & Safety"],
      licenseNote: "API key required; subject to WebSocket coverage and rate limits.",
      costNote: "Free developer tier available; commercial coastal AIS receivers/aggregators incur subscription cost.",
      updateCadence: "Real-time where terrestrial AIS receivers exist",
      officialUrl: "https://aisstream.io/",
      limitations: "AIS does NOT show all vessels. Small fishing boats, kayaks, and vessels with disabled transponders remain invisible.",
      variables: ["MMSI, vessel name & type", "Course & speed over ground"]
    },
    {
      id: "firebase-cloud",
      name: "Firebase Auth & Cloud Sync",
      category: "Optional Cloud Accounts & Saved Places",
      status: hasFirebase ? "configured" : "not_configured",
      dataLabel: hasFirebase ? "latest" : "unavailable",
      requiresKey: false,
      optional: true,
      requiredForCoreApp: false,
      configScope: "client",
      envVarName: "VITE_FIREBASE_API_KEY / VITE_FIREBASE_PROJECT_ID",
      friendlyStatusNote: hasFirebase ? "Optional client config detected \u2014 cloud sync layer not yet enabled; localStorage remains active." : "Integration not configured \u2014 running smoothly in local-only mode with browser localStorage.",
      usedIn: ["Account & Setup", "Saved Locations"],
      licenseNote: "Google Firebase Terms of Service (public web client config only; never expose service-account secrets).",
      costNote: "Spark free tier available; optional upgrade if cross-device sync is added later.",
      updateCadence: "Not active (local-only mode active now)",
      officialUrl: "https://firebase.google.com/",
      limitations: "Cloud login and cross-device sync are intentionally optional so anyone can browse public ocean data immediately.",
      variables: ["Optional user sign-in", "Cross-device saved locations"]
    },
    {
      id: "sl-meteo",
      name: "Sri Lanka Department of Meteorology (Marine)",
      category: "Official National Marine Advisories",
      status: "external_reference",
      dataLabel: "unavailable",
      requiresKey: false,
      optional: true,
      requiredForCoreApp: false,
      configScope: "none",
      friendlyStatusNote: "External reference \u2014 open the official website directly for national sea bulletins.",
      usedIn: ["Overview", "Swim Safety", "Boat & Safety"],
      licenseNote: "Public government bulletins; automated scraping is avoided to respect terms and reliability.",
      costNote: "Direct public website link (free). Formal machine-readable feed requires agency agreement.",
      updateCadence: "Manual official bulletin check",
      officialUrl: "https://meteo.gov.lk/marine",
      limitations: "No verified public JSON API endpoint integrated yet; linked directly so mariners can check official national advisories.",
      variables: ["Official sea area bulletins", "Thunderstorm & wind advisories"]
    },
    {
      id: "noaa-oceanwatch",
      name: "NOAA CoastWatch / ERDDAP",
      category: "Global Ocean Color & Thermal Fronts",
      status: "external_reference",
      dataLabel: "unavailable",
      requiresKey: false,
      optional: true,
      requiredForCoreApp: false,
      configScope: "none",
      friendlyStatusNote: "External reference \u2014 available for future server-cached raster layers.",
      usedIn: ["Ocean Intelligence"],
      licenseNote: "U.S. public domain scientific data; polite request throttling required.",
      costNote: "Free scientific access; requires dedicated server caching layer for reliable UI overlays.",
      updateCadence: "Daily / 8-day satellite composites",
      officialUrl: "https://coastwatch.noaa.gov/",
      limitations: "Available for future raster integration. Direct client polling is disabled to prevent timeouts on mobile connections.",
      variables: ["MODIS/VIIRS SST", "Ocean color composites", "Anomaly time series"]
    }
  ];
}
function getProviderRegistrySummary(providers) {
  return {
    total: providers.length,
    connected: providers.filter((p) => p.status === "live").length,
    configuredPendingPipeline: providers.filter((p) => p.status === "configured").length,
    notConfigured: providers.filter((p) => p.status === "not_configured").length,
    externalReference: providers.filter((p) => p.status === "external_reference").length,
    coreWorksWithoutKeys: true
  };
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var app = express();
var PORT = Number(process.env.PORT) || 3e3;
app.use(express.json({ limit: "120kb" }));
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
var responseCache = /* @__PURE__ */ new Map();
var CACHE_TTL_MS = 10 * 60 * 1e3;
var MAX_CACHE_ENTRIES = 250;
function getCached(key) {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return hit.value;
}
function setCached(key, value, ttlMs = CACHE_TTL_MS) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}
function parseCoordinate(value, min, max) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return Number(parsed.toFixed(4));
}
async function fetchJsonWithTimeout(url, timeoutMs = 9500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "OceanSenseAI-Web/1.0 (marine-platform)" }
    });
    if (!res.ok) {
      throw new Error(`Upstream service returned HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
app.get("/api/providers", (_req, res) => {
  const providers = getDataProviderRegistry();
  res.json({
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    coreWorksWithoutKeys: true,
    summary: getProviderRegistrySummary(providers),
    providers
  });
});
app.get("/api/marine", async (req, res) => {
  const lat = parseCoordinate(req.query.lat, -90, 90);
  const lon = parseCoordinate(req.query.lon, -180, 180);
  const daysRaw = Number(req.query.days ?? 7);
  const forecastDays = Number.isInteger(daysRaw) && daysRaw >= 1 && daysRaw <= 7 ? daysRaw : 7;
  if (lat === null || lon === null) {
    res.status(400).json({ error: "Valid latitude (-90 to 90) and longitude (-180 to 180) are required." });
    return;
  }
  const cacheKey = `marine:${lat}:${lon}:${forecastDays}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.json({ ...cached, fromCache: true });
    return;
  }
  const marineUrl = new URL("https://marine-api.open-meteo.com/v1/marine");
  marineUrl.searchParams.set("latitude", String(lat));
  marineUrl.searchParams.set("longitude", String(lon));
  marineUrl.searchParams.set(
    "current",
    [
      "wave_height",
      "wave_direction",
      "wave_period",
      "wind_wave_height",
      "swell_wave_height",
      "swell_wave_direction",
      "swell_wave_period",
      "sea_surface_temperature",
      "ocean_current_velocity",
      "ocean_current_direction"
    ].join(",")
  );
  marineUrl.searchParams.set(
    "hourly",
    [
      "wave_height",
      "wave_direction",
      "wave_period",
      "swell_wave_height",
      "swell_wave_direction",
      "swell_wave_period",
      "sea_surface_temperature",
      "ocean_current_velocity",
      "ocean_current_direction"
    ].join(",")
  );
  marineUrl.searchParams.set("forecast_days", String(forecastDays));
  marineUrl.searchParams.set("timezone", "auto");
  const weatherUrl = new URL("https://api.open-meteo.com/v1/forecast");
  weatherUrl.searchParams.set("latitude", String(lat));
  weatherUrl.searchParams.set("longitude", String(lon));
  weatherUrl.searchParams.set(
    "current",
    [
      "temperature_2m",
      "wind_speed_10m",
      "wind_direction_10m",
      "wind_gusts_10m",
      "surface_pressure",
      "cloud_cover",
      "precipitation",
      "weather_code"
    ].join(",")
  );
  weatherUrl.searchParams.set(
    "hourly",
    [
      "temperature_2m",
      "wind_speed_10m",
      "wind_direction_10m",
      "wind_gusts_10m",
      "precipitation",
      "cloud_cover",
      "weather_code",
      "surface_pressure"
    ].join(",")
  );
  weatherUrl.searchParams.set("forecast_days", String(forecastDays));
  weatherUrl.searchParams.set("timezone", "auto");
  try {
    const [marineResult, weatherResult] = await Promise.allSettled([
      fetchJsonWithTimeout(marineUrl.toString()),
      fetchJsonWithTimeout(weatherUrl.toString())
    ]);
    const marineData = marineResult.status === "fulfilled" ? marineResult.value : null;
    const weatherData = weatherResult.status === "fulfilled" ? weatherResult.value : null;
    if (!marineData && !weatherData) {
      res.status(502).json({
        error: "Unable to reach Open-Meteo marine and weather services right now.",
        availability: "unavailable"
      });
      return;
    }
    const payload = {
      coordinates: { lat, lon },
      fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
      timezone: marineData?.timezone ?? weatherData?.timezone ?? "UTC",
      dataClassification: "forecast",
      sources: {
        marine: {
          name: "Open-Meteo Marine API",
          status: marineData ? "available" : "unavailable",
          error: marineResult.status === "rejected" ? "Marine model temporarily unavailable" : null,
          units: marineData?.current_units ?? null
        },
        weather: {
          name: "Open-Meteo Weather API",
          status: weatherData ? "available" : "unavailable",
          error: weatherResult.status === "rejected" ? "Weather model temporarily unavailable" : null,
          units: weatherData?.current_units ?? null
        },
        chlorophyll: {
          name: "Copernicus Marine Service",
          status: "not_configured",
          message: isConfiguredEnvVar(process.env.COPERNICUS_MARINE_TOKEN, 8) ? "Satellite chlorophyll-a raster processing pipeline is not yet enabled." : "Integration not configured \u2014 optional satellite chlorophyll-a layer is unavailable."
        }
      },
      current: {
        waveHeightM: marineData?.current?.wave_height ?? null,
        waveDirectionDeg: marineData?.current?.wave_direction ?? null,
        wavePeriodS: marineData?.current?.wave_period ?? null,
        windWaveHeightM: marineData?.current?.wind_wave_height ?? null,
        swellHeightM: marineData?.current?.swell_wave_height ?? null,
        swellDirectionDeg: marineData?.current?.swell_wave_direction ?? null,
        swellPeriodS: marineData?.current?.swell_wave_period ?? null,
        sstC: marineData?.current?.sea_surface_temperature ?? null,
        currentVelocityKmh: marineData?.current?.ocean_current_velocity ?? null,
        currentDirectionDeg: marineData?.current?.ocean_current_direction ?? null,
        airTempC: weatherData?.current?.temperature_2m ?? null,
        windSpeedKmh: weatherData?.current?.wind_speed_10m ?? null,
        windDirectionDeg: weatherData?.current?.wind_direction_10m ?? null,
        windGustsKmh: weatherData?.current?.wind_gusts_10m ?? null,
        pressureHpa: weatherData?.current?.surface_pressure ?? null,
        cloudCoverPct: weatherData?.current?.cloud_cover ?? null,
        precipitationMm: weatherData?.current?.precipitation ?? null,
        weatherCode: weatherData?.current?.weather_code ?? null,
        modelTime: marineData?.current?.time ?? weatherData?.current?.time ?? null
      },
      hourly: {
        time: marineData?.hourly?.time ?? weatherData?.hourly?.time ?? [],
        waveHeightM: marineData?.hourly?.wave_height ?? [],
        wavePeriodS: marineData?.hourly?.wave_period ?? [],
        waveDirectionDeg: marineData?.hourly?.wave_direction ?? [],
        swellHeightM: marineData?.hourly?.swell_wave_height ?? [],
        swellPeriodS: marineData?.hourly?.swell_wave_period ?? [],
        swellDirectionDeg: marineData?.hourly?.swell_wave_direction ?? [],
        sstC: marineData?.hourly?.sea_surface_temperature ?? [],
        currentVelocityKmh: marineData?.hourly?.ocean_current_velocity ?? [],
        currentDirectionDeg: marineData?.hourly?.ocean_current_direction ?? [],
        windSpeedKmh: weatherData?.hourly?.wind_speed_10m ?? [],
        windDirectionDeg: weatherData?.hourly?.wind_direction_10m ?? [],
        windGustsKmh: weatherData?.hourly?.wind_gusts_10m ?? [],
        airTempC: weatherData?.hourly?.temperature_2m ?? [],
        precipitationMm: weatherData?.hourly?.precipitation ?? [],
        pressureHpa: weatherData?.hourly?.surface_pressure ?? [],
        cloudCoverPct: weatherData?.hourly?.cloud_cover ?? [],
        weatherCode: weatherData?.hourly?.weather_code ?? []
      },
      fromCache: false
    };
    setCached(cacheKey, payload);
    res.json(payload);
  } catch (err) {
    console.error("[api/marine] error:", err instanceof Error ? err.message : err);
    res.status(502).json({
      error: "Failed to retrieve marine forecast data.",
      availability: "unavailable"
    });
  }
});
app.post("/api/marine/batch", async (req, res) => {
  const points = Array.isArray(req.body?.points) ? req.body.points.slice(0, 14) : [];
  if (points.length === 0) {
    res.status(400).json({ error: "Provide between 1 and 14 coordinate points." });
    return;
  }
  const sanitized = [];
  for (const pt of points) {
    const lat = parseCoordinate(pt?.lat, -90, 90);
    const lon = parseCoordinate(pt?.lon, -180, 180);
    const id = typeof pt?.id === "string" ? pt.id.slice(0, 48).replace(/[^a-zA-Z0-9_-]/g, "") : "";
    if (lat !== null && lon !== null && id) {
      sanitized.push({ id, lat, lon });
    }
  }
  if (sanitized.length === 0) {
    res.status(400).json({ error: "No valid coordinates provided." });
    return;
  }
  const cacheKey = `batch:${sanitized.map((p) => `${p.id}@${p.lat},${p.lon}`).join("|")}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.json({ ...cached, fromCache: true });
    return;
  }
  const lats = sanitized.map((p) => p.lat).join(",");
  const lons = sanitized.map((p) => p.lon).join(",");
  const marineUrl = new URL("https://marine-api.open-meteo.com/v1/marine");
  marineUrl.searchParams.set("latitude", lats);
  marineUrl.searchParams.set("longitude", lons);
  marineUrl.searchParams.set(
    "current",
    "wave_height,wave_period,swell_wave_height,sea_surface_temperature,ocean_current_velocity,ocean_current_direction"
  );
  const weatherUrl = new URL("https://api.open-meteo.com/v1/forecast");
  weatherUrl.searchParams.set("latitude", lats);
  weatherUrl.searchParams.set("longitude", lons);
  weatherUrl.searchParams.set("current", "wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,surface_pressure");
  try {
    const [mRes, wRes] = await Promise.allSettled([
      fetchJsonWithTimeout(marineUrl.toString()),
      fetchJsonWithTimeout(weatherUrl.toString())
    ]);
    const mArr = mRes.status === "fulfilled" ? Array.isArray(mRes.value) ? mRes.value : [mRes.value] : [];
    const wArr = wRes.status === "fulfilled" ? Array.isArray(wRes.value) ? wRes.value : [wRes.value] : [];
    const items = sanitized.map((pt, idx) => {
      const m = mArr[idx]?.current ?? null;
      const w = wArr[idx]?.current ?? null;
      return {
        id: pt.id,
        lat: pt.lat,
        lon: pt.lon,
        waveHeightM: m?.wave_height ?? null,
        wavePeriodS: m?.wave_period ?? null,
        swellHeightM: m?.swell_wave_height ?? null,
        sstC: m?.sea_surface_temperature ?? null,
        currentVelocityKmh: m?.ocean_current_velocity ?? null,
        currentDirectionDeg: m?.ocean_current_direction ?? null,
        windSpeedKmh: w?.wind_speed_10m ?? null,
        windDirectionDeg: w?.wind_direction_10m ?? null,
        windGustsKmh: w?.wind_gusts_10m ?? null,
        weatherCode: w?.weather_code ?? null,
        pressureHpa: w?.surface_pressure ?? null,
        modelTime: m?.time ?? w?.time ?? null
      };
    });
    const payload = {
      fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
      source: "Open-Meteo Marine & Weather API",
      dataClassification: "forecast",
      items,
      fromCache: false
    };
    setCached(cacheKey, payload);
    res.json(payload);
  } catch (err) {
    console.error("[api/marine/batch] error:", err instanceof Error ? err.message : err);
    res.status(502).json({ error: "Unable to fetch batch marine readings." });
  }
});
app.get("/api/geocode", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (q.length < 2 || q.length > 80) {
    res.status(400).json({ error: "Search query must be between 2 and 80 characters." });
    return;
  }
  const cacheKey = `geo:${q.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }
  const geoUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
  geoUrl.searchParams.set("name", q);
  geoUrl.searchParams.set("count", "8");
  geoUrl.searchParams.set("language", "en");
  geoUrl.searchParams.set("format", "json");
  try {
    const data = await fetchJsonWithTimeout(geoUrl.toString(), 7e3);
    const results = Array.isArray(data?.results) ? data.results.map((item) => ({
      id: `geo-${item.id}`,
      name: String(item.name ?? ""),
      country: String(item.country ?? ""),
      admin1: String(item.admin1 ?? ""),
      lat: Number(item.latitude),
      lon: Number(item.longitude)
    })) : [];
    const payload = { results, source: "Open-Meteo Geocoding API" };
    setCached(cacheKey, payload, 60 * 60 * 1e3);
    res.json(payload);
  } catch (err) {
    console.error("[api/geocode] error:", err instanceof Error ? err.message : err);
    res.status(502).json({ error: "Location search is temporarily unavailable." });
  }
});
app.post("/api/ai/analyze", async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || !isConfiguredEnvVar(apiKey, 10)) {
    res.status(503).json({
      error: "Integration not configured. Optional environmental briefings are currently unavailable.",
      code: "NOT_CONFIGURED"
    });
    return;
  }
  const mode = req.body?.mode;
  if (mode !== "fishing" && mode !== "surf" && mode !== "safety") {
    res.status(400).json({ error: "Invalid analysis mode." });
    return;
  }
  const locationName = typeof req.body?.locationName === "string" ? req.body.locationName.slice(0, 80) : "Selected ocean area";
  const speciesName = typeof req.body?.speciesName === "string" ? req.body.speciesName.slice(0, 60) : "";
  const languageName = typeof req.body?.languageName === "string" ? req.body.languageName.slice(0, 40) : "English";
  const metrics = typeof req.body?.metrics === "object" && req.body.metrics !== null ? req.body.metrics : {};
  const safeMetrics = {
    waveHeightM: typeof metrics.waveHeightM === "number" ? Number(metrics.waveHeightM.toFixed(2)) : null,
    wavePeriodS: typeof metrics.wavePeriodS === "number" ? Number(metrics.wavePeriodS.toFixed(1)) : null,
    swellHeightM: typeof metrics.swellHeightM === "number" ? Number(metrics.swellHeightM.toFixed(2)) : null,
    sstC: typeof metrics.sstC === "number" ? Number(metrics.sstC.toFixed(1)) : null,
    currentVelocityKmh: typeof metrics.currentVelocityKmh === "number" ? Number(metrics.currentVelocityKmh.toFixed(1)) : null,
    windSpeedKmh: typeof metrics.windSpeedKmh === "number" ? Number(metrics.windSpeedKmh.toFixed(1)) : null,
    windGustsKmh: typeof metrics.windGustsKmh === "number" ? Number(metrics.windGustsKmh.toFixed(1)) : null,
    pressureHpa: typeof metrics.pressureHpa === "number" ? Number(metrics.pressureHpa.toFixed(1)) : null,
    chlorophyllAvailable: "No (Copernicus Marine not connected)",
    officialWarningsAvailable: "No (check Sri Lanka Dept. of Meteorology meteo.gov.lk/marine)"
  };
  const systemInstruction = [
    "You are a careful, scientifically rigorous oceanographer writing a concise environmental briefing (3 short paragraphs, under 150 words total) in plain language.",
    "Write in the requested language.",
    "SCIENTIFIC HONESTY RULES:",
    "- NEVER claim satellites or models directly see individual fish, species, or catch quantities.",
    '- For fishing mode, always frame findings as a "potential fishing zone estimate" and note missing chlorophyll/front data.',
    "- For safety mode, NEVER declare any beach completely safe or claim sharks/rip currents are absent.",
    "- For surf mode, note that nearshore reef/sandbar effects alter model wave heights.",
    "- Only cite the numeric model metrics explicitly provided in the input; mark missing values as unavailable.",
    "- Remind users to verify official maritime bulletins and use certified navigation equipment."
  ].join("\n");
  const prompt = JSON.stringify({
    task: mode,
    location: locationName,
    targetSpecies: speciesName || void 0,
    language: languageName,
    openMeteoForecastMetrics: safeMetrics
  });
  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: "low" },
      store: false
    });
    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: "The analysis model returned an empty response." });
      return;
    }
    res.json({
      summary: text,
      generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      model: "gemini-helium",
      sourceBasis: "Open-Meteo Marine & Weather forecast model metrics"
    });
  } catch (err) {
    const status = Number(err?.status ?? err?.statusCode ?? 502);
    console.error("[api/ai/analyze] error:", err instanceof Error ? err.message : err);
    if (status === 401 || status === 403 || status === 400) {
      res.status(status).json({
        error: "Optional environmental briefing service could not authenticate with the server configuration."
      });
      return;
    }
    if (status === 429) {
      res.status(429).json({
        error: "Analysis request limit reached temporarily. Please try again shortly."
      });
      return;
    }
    res.status(502).json({ error: "Environmental analysis service is temporarily unavailable." });
  }
});
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  const distPath = path.resolve(__dirname, "dist");
  const prodDistPath = path.resolve(__dirname, "..", "dist");
  const staticRoot = fs.existsSync(distPath) ? distPath : prodDistPath;
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true"
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(staticRoot)) {
    app.use(express.static(staticRoot));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(staticRoot, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`OCEAN SENSE AI server running at http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
