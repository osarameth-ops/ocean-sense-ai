import express, { Request, Response, NextFunction, Express } from 'express';
import { GoogleGenAI } from '@google/genai/web';
import {
  getDataProviderRegistry,
  getProviderRegistrySummary,
  isConfiguredEnvVar,
  ServerEnv,
} from './providers.ts';

export type EnvSource = ServerEnv | (() => ServerEnv);

// Simple in-memory TTL cache to protect free open APIs from duplicate bursts.
// On Cloudflare Workers this acts as a best-effort per-isolate cache.
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}
const responseCache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CACHE_ENTRIES = 250;

function getCached<T>(key: string): T | null {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setCached<T>(key: string, value: T, ttlMs = CACHE_TTL_MS): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function parseCoordinate(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return Number(parsed.toFixed(4));
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 9500): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'OceanSenseAI-Web/1.0 (marine-platform)' },
    });
    if (!res.ok) {
      throw new Error(`Upstream service returned HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Shared Express API app factory compatible with both local Node.js (server.ts)
 * and Cloudflare Workers (worker.ts via httpServerHandler).
 * Contains zero dotenv, fs, path, or Vite imports.
 */
export function createApiApp(
  envSource: EnvSource = () => (typeof process !== 'undefined' ? process.env : {})
): Express {
  const getEnv = (): ServerEnv => (typeof envSource === 'function' ? envSource() : envSource);
  const app = express();

  app.use(express.json({ limit: '120kb' }));

  // Security headers suitable for embedded web preview and standalone hosting
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // 1. Provider Registry Endpoint (never exposes raw secret values)
  app.get('/api/providers', (_req: Request, res: Response) => {
    const providers = getDataProviderRegistry(getEnv());
    res.json({
      updatedAt: new Date().toISOString(),
      coreWorksWithoutKeys: true,
      summary: getProviderRegistrySummary(providers),
      providers,
    });
  });

  // 2. Combined Open-Meteo Marine + Weather Endpoint (Free, no API key required)
  app.get('/api/marine', async (req: Request, res: Response) => {
    const lat = parseCoordinate(req.query.lat, -90, 90);
    const lon = parseCoordinate(req.query.lon, -180, 180);
    const daysRaw = Number(req.query.days ?? 7);
    const forecastDays = Number.isInteger(daysRaw) && daysRaw >= 1 && daysRaw <= 7 ? daysRaw : 7;

    if (lat === null || lon === null) {
      res.status(400).json({ error: 'Valid latitude (-90 to 90) and longitude (-180 to 180) are required.' });
      return;
    }

    const cacheKey = `marine:${lat}:${lon}:${forecastDays}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json({ ...cached, fromCache: true });
      return;
    }

    const marineUrl = new URL('https://marine-api.open-meteo.com/v1/marine');
    marineUrl.searchParams.set('latitude', String(lat));
    marineUrl.searchParams.set('longitude', String(lon));
    marineUrl.searchParams.set(
      'current',
      [
        'wave_height',
        'wave_direction',
        'wave_period',
        'wind_wave_height',
        'swell_wave_height',
        'swell_wave_direction',
        'swell_wave_period',
        'sea_surface_temperature',
        'ocean_current_velocity',
        'ocean_current_direction',
      ].join(',')
    );
    marineUrl.searchParams.set(
      'hourly',
      [
        'wave_height',
        'wave_direction',
        'wave_period',
        'swell_wave_height',
        'swell_wave_direction',
        'swell_wave_period',
        'sea_surface_temperature',
        'ocean_current_velocity',
        'ocean_current_direction',
      ].join(',')
    );
    marineUrl.searchParams.set('forecast_days', String(forecastDays));
    marineUrl.searchParams.set('timezone', 'auto');

    const weatherUrl = new URL('https://api.open-meteo.com/v1/forecast');
    weatherUrl.searchParams.set('latitude', String(lat));
    weatherUrl.searchParams.set('longitude', String(lon));
    weatherUrl.searchParams.set(
      'current',
      [
        'temperature_2m',
        'wind_speed_10m',
        'wind_direction_10m',
        'wind_gusts_10m',
        'surface_pressure',
        'cloud_cover',
        'precipitation',
        'weather_code',
      ].join(',')
    );
    weatherUrl.searchParams.set(
      'hourly',
      [
        'temperature_2m',
        'wind_speed_10m',
        'wind_direction_10m',
        'wind_gusts_10m',
        'precipitation',
        'cloud_cover',
        'weather_code',
        'surface_pressure',
      ].join(',')
    );
    weatherUrl.searchParams.set('forecast_days', String(forecastDays));
    weatherUrl.searchParams.set('timezone', 'auto');

    try {
      const [marineResult, weatherResult] = await Promise.allSettled([
        fetchJsonWithTimeout(marineUrl.toString()),
        fetchJsonWithTimeout(weatherUrl.toString()),
      ]);

      const marineData = marineResult.status === 'fulfilled' ? marineResult.value : null;
      const weatherData = weatherResult.status === 'fulfilled' ? weatherResult.value : null;

      if (!marineData && !weatherData) {
        res.status(502).json({
          error: 'Unable to reach Open-Meteo marine and weather services right now.',
          availability: 'unavailable',
        });
        return;
      }

      const payload = {
        coordinates: { lat, lon },
        fetchedAt: new Date().toISOString(),
        timezone: marineData?.timezone ?? weatherData?.timezone ?? 'UTC',
        utcOffsetSeconds:
          typeof marineData?.utc_offset_seconds === 'number'
            ? marineData.utc_offset_seconds
            : typeof weatherData?.utc_offset_seconds === 'number'
              ? weatherData.utc_offset_seconds
              : null,
        dataClassification: 'forecast' as const,
        sources: {
          marine: {
            name: 'Open-Meteo Marine API',
            status: marineData ? 'available' : 'unavailable',
            error: marineResult.status === 'rejected' ? 'Marine model temporarily unavailable' : null,
            units: marineData?.current_units ?? null,
          },
          weather: {
            name: 'Open-Meteo Weather API',
            status: weatherData ? 'available' : 'unavailable',
            error: weatherResult.status === 'rejected' ? 'Weather model temporarily unavailable' : null,
            units: weatherData?.current_units ?? null,
          },
          chlorophyll: {
            name: 'Copernicus Marine Service',
            status: 'not_configured',
            message: isConfiguredEnvVar(getEnv().COPERNICUS_MARINE_TOKEN, 8)
              ? 'Satellite chlorophyll-a raster processing pipeline is not yet enabled.'
              : 'Integration not configured — optional satellite chlorophyll-a layer is unavailable.',
          },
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
          modelTime: marineData?.current?.time ?? weatherData?.current?.time ?? null,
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
          weatherCode: weatherData?.hourly?.weather_code ?? [],
        },
        fromCache: false,
      };

      setCached(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      console.error('[api/marine] error:', err instanceof Error ? err.message : err);
      res.status(502).json({
        error: 'Failed to retrieve marine forecast data.',
        availability: 'unavailable',
      });
    }
  });

  // 3. Multi-point Batch Endpoint for Sri Lanka Ocean Zones & Map Comparison
  app.post('/api/marine/batch', async (req: Request, res: Response) => {
    const points = Array.isArray(req.body?.points) ? req.body.points.slice(0, 14) : [];
    if (points.length === 0) {
      res.status(400).json({ error: 'Provide between 1 and 14 coordinate points.' });
      return;
    }

    const sanitized: Array<{ id: string; lat: number; lon: number }> = [];
    for (const pt of points) {
      const lat = parseCoordinate(pt?.lat, -90, 90);
      const lon = parseCoordinate(pt?.lon, -180, 180);
      const id = typeof pt?.id === 'string' ? pt.id.slice(0, 48).replace(/[^a-zA-Z0-9_-]/g, '') : '';
      if (lat !== null && lon !== null && id) {
        sanitized.push({ id, lat, lon });
      }
    }

    if (sanitized.length === 0) {
      res.status(400).json({ error: 'No valid coordinates provided.' });
      return;
    }

    const cacheKey = `batch:${sanitized.map((p) => `${p.id}@${p.lat},${p.lon}`).join('|')}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json({ ...cached, fromCache: true });
      return;
    }

    const lats = sanitized.map((p) => p.lat).join(',');
    const lons = sanitized.map((p) => p.lon).join(',');

    const marineUrl = new URL('https://marine-api.open-meteo.com/v1/marine');
    marineUrl.searchParams.set('latitude', lats);
    marineUrl.searchParams.set('longitude', lons);
    marineUrl.searchParams.set(
      'current',
      'wave_height,wave_period,swell_wave_height,sea_surface_temperature,ocean_current_velocity,ocean_current_direction'
    );

    const weatherUrl = new URL('https://api.open-meteo.com/v1/forecast');
    weatherUrl.searchParams.set('latitude', lats);
    weatherUrl.searchParams.set('longitude', lons);
    weatherUrl.searchParams.set('current', 'wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,surface_pressure');

    try {
      const [mRes, wRes] = await Promise.allSettled([
        fetchJsonWithTimeout(marineUrl.toString()),
        fetchJsonWithTimeout(weatherUrl.toString()),
      ]);

      const mArr =
        mRes.status === 'fulfilled'
          ? Array.isArray(mRes.value)
            ? mRes.value
            : [mRes.value]
          : [];
      const wArr =
        wRes.status === 'fulfilled'
          ? Array.isArray(wRes.value)
            ? wRes.value
            : [wRes.value]
          : [];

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
          modelTime: m?.time ?? w?.time ?? null,
        };
      });

      const payload = {
        fetchedAt: new Date().toISOString(),
        source: 'Open-Meteo Marine & Weather API',
        dataClassification: 'forecast' as const,
        items,
        fromCache: false,
      };

      setCached(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      console.error('[api/marine/batch] error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Unable to fetch batch marine readings.' });
    }
  });

  // 4. Global Coastal Geocoding Search (Open-Meteo Geocoding API — free, no key)
  app.get('/api/geocode', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 80) {
      res.status(400).json({ error: 'Search query must be between 2 and 80 characters.' });
      return;
    }

    const cacheKey = `geo:${q.toLowerCase()}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const geoUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
    geoUrl.searchParams.set('name', q);
    geoUrl.searchParams.set('count', '8');
    geoUrl.searchParams.set('language', 'en');
    geoUrl.searchParams.set('format', 'json');

    try {
      const data = await fetchJsonWithTimeout(geoUrl.toString(), 7000);
      const results = Array.isArray(data?.results)
        ? data.results.map((item: any) => ({
            id: `geo-${item.id}`,
            name: String(item.name ?? ''),
            country: String(item.country ?? ''),
            admin1: String(item.admin1 ?? ''),
            lat: Number(item.latitude),
            lon: Number(item.longitude),
          }))
        : [];

      const payload = { results, source: 'Open-Meteo Geocoding API' };
      setCached(cacheKey, payload, 60 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      console.error('[api/geocode] error:', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Location search is temporarily unavailable.' });
    }
  });

  // 5. Server-side Gemini Environmental Brief (strictly grounded in provided Open-Meteo metrics)
  app.post('/api/ai/analyze', async (req: Request, res: Response) => {
    const apiKey = getEnv().GEMINI_API_KEY?.trim();
    if (!apiKey || !isConfiguredEnvVar(apiKey, 10)) {
      res.status(503).json({
        error: 'Integration not configured. Optional environmental briefings are currently unavailable.',
        code: 'NOT_CONFIGURED',
      });
      return;
    }

    const mode = req.body?.mode;
    if (mode !== 'fishing' && mode !== 'surf' && mode !== 'safety') {
      res.status(400).json({ error: 'Invalid analysis mode.' });
      return;
    }

    const locationName = typeof req.body?.locationName === 'string' ? req.body.locationName.slice(0, 80) : 'Selected ocean area';
    const speciesName = typeof req.body?.speciesName === 'string' ? req.body.speciesName.slice(0, 60) : '';
    const languageName = typeof req.body?.languageName === 'string' ? req.body.languageName.slice(0, 40) : 'English';
    const metrics = typeof req.body?.metrics === 'object' && req.body.metrics !== null ? req.body.metrics : {};

    // Allowlist numeric metrics only to prevent prompt injection / oversized payloads
    const safeMetrics: Record<string, number | string | null> = {
      waveHeightM: typeof metrics.waveHeightM === 'number' ? Number(metrics.waveHeightM.toFixed(2)) : null,
      wavePeriodS: typeof metrics.wavePeriodS === 'number' ? Number(metrics.wavePeriodS.toFixed(1)) : null,
      swellHeightM: typeof metrics.swellHeightM === 'number' ? Number(metrics.swellHeightM.toFixed(2)) : null,
      sstC: typeof metrics.sstC === 'number' ? Number(metrics.sstC.toFixed(1)) : null,
      currentVelocityKmh: typeof metrics.currentVelocityKmh === 'number' ? Number(metrics.currentVelocityKmh.toFixed(1)) : null,
      windSpeedKmh: typeof metrics.windSpeedKmh === 'number' ? Number(metrics.windSpeedKmh.toFixed(1)) : null,
      windGustsKmh: typeof metrics.windGustsKmh === 'number' ? Number(metrics.windGustsKmh.toFixed(1)) : null,
      pressureHpa: typeof metrics.pressureHpa === 'number' ? Number(metrics.pressureHpa.toFixed(1)) : null,
      chlorophyllAvailable: 'No (Copernicus Marine not connected)',
      officialWarningsAvailable: 'No (check Sri Lanka Dept. of Meteorology meteo.gov.lk/marine)',
    };

    const systemInstruction = [
      'You are a careful, scientifically rigorous oceanographer writing a concise environmental briefing (3 short paragraphs, under 150 words total) in plain language.',
      'Write in the requested language.',
      'SCIENTIFIC HONESTY RULES:',
      '- NEVER claim satellites or models directly see individual fish, species, or catch quantities.',
      '- For fishing mode, always frame findings as a "potential fishing zone estimate" and note missing chlorophyll/front data.',
      '- For safety mode, NEVER declare any beach completely safe or claim sharks/rip currents are absent.',
      '- For surf mode, note that nearshore reef/sandbar effects alter model wave heights.',
      '- Only cite the numeric model metrics explicitly provided in the input; mark missing values as unavailable.',
      '- Remind users to verify official maritime bulletins and use certified navigation equipment.',
    ].join('\n');

    const prompt = JSON.stringify({
      task: mode,
      location: locationName,
      targetSpecies: speciesName || undefined,
      language: languageName,
      openMeteoForecastMetrics: safeMetrics,
    });

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'The analysis model returned an empty response.' });
        return;
      }

      res.json({
        summary: text,
        generatedAt: new Date().toISOString(),
        model: 'gemini-helium',
        sourceBasis: 'Open-Meteo Marine & Weather forecast model metrics',
      });
    } catch (err: any) {
      const status = Number(err?.status ?? err?.statusCode ?? 502);
      console.error('[api/ai/analyze] error:', err instanceof Error ? err.message : err);
      if (status === 401 || status === 403 || status === 400) {
        res.status(status).json({
          error: 'Optional environmental briefing service could not authenticate with the server configuration.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: 'Analysis request limit reached temporarily. Please try again shortly.',
        });
        return;
      }
      res.status(502).json({ error: 'Environmental analysis service is temporarily unavailable.' });
    }
  });

  // 5b. Dedicated Server-side Gemini Surf Analysis (structured JSON, grounded strictly in provided Open-Meteo metrics)
  app.post('/api/ai/surf-analysis', async (req: Request, res: Response) => {
    const apiKey = getEnv().GEMINI_API_KEY?.trim();
    if (!apiKey || !isConfiguredEnvVar(apiKey, 10)) {
      res.status(503).json({
        error: 'Integration not configured. Optional AI surf summaries are unavailable right now, while forecast analysis remains active.',
        code: 'NOT_CONFIGURED',
      });
      return;
    }

    const sanitizeText = (v: unknown, maxLen: number): string =>
      typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen) : '';
    const sanitizeNum = (v: unknown, decimals = 2): number | null =>
      typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(decimals)) : null;

    const locationName = sanitizeText(req.body?.locationName, 90) || 'Selected surf break';
    const region = sanitizeText(req.body?.region, 80);
    const breakType = sanitizeText(req.body?.breakType, 80);
    const coastSide = sanitizeText(req.body?.coastSide, 30);
    const languageName = sanitizeText(req.body?.languageName, 40) || 'English';
    const modelTime = sanitizeText(req.body?.modelTime, 40) || null;
    const timezone = sanitizeText(req.body?.timezone, 50) || 'UTC';
    const difficultyLevel = sanitizeText(req.body?.difficultyLevel, 30) || 'Unavailable';
    const overallTrend = sanitizeText(req.body?.overallTrend, 30) || 'Unavailable';

    const rawCur = typeof req.body?.current === 'object' && req.body.current !== null ? req.body.current : {};
    const current = {
      waveHeightM: sanitizeNum(rawCur.waveHeightM, 2),
      wavePeriodS: sanitizeNum(rawCur.wavePeriodS, 1),
      waveDirectionDeg: sanitizeNum(rawCur.waveDirectionDeg, 0),
      swellHeightM: sanitizeNum(rawCur.swellHeightM, 2),
      swellPeriodS: sanitizeNum(rawCur.swellPeriodS, 1),
      swellDirectionDeg: sanitizeNum(rawCur.swellDirectionDeg, 0),
      windSpeedKmh: sanitizeNum(rawCur.windSpeedKmh, 1),
      windDirectionDeg: sanitizeNum(rawCur.windDirectionDeg, 0),
      windGustsKmh: sanitizeNum(rawCur.windGustsKmh, 1),
      currentVelocityKmh: sanitizeNum(rawCur.currentVelocityKmh, 2),
      airTempC: sanitizeNum(rawCur.airTempC, 1),
      sstC: sanitizeNum(rawCur.sstC, 1),
      precipitationMm: sanitizeNum(rawCur.precipitationMm, 1),
      weatherCode: sanitizeNum(rawCur.weatherCode, 0),
    };

    const bestWindows = Array.isArray(req.body?.bestWindows)
      ? req.body.bestWindows.slice(0, 4).map((w: any) => ({
          dateLabel: sanitizeText(w?.dateLabel, 40),
          timeRange: sanitizeText(w?.timeRange, 40),
          waveRangeM: sanitizeText(w?.waveRangeM, 30),
          avgPeriodS: sanitizeNum(w?.avgPeriodS, 1),
          avgWindKmh: sanitizeNum(w?.avgWindKmh, 1),
          rating: sanitizeText(w?.rating, 30),
        }))
      : [];

    const riskTitles = Array.isArray(req.body?.riskTitles)
      ? req.body.riskTitles.slice(0, 10).map((r: unknown) => sanitizeText(r, 90)).filter(Boolean)
      : [];

    const comparisons = Array.isArray(req.body?.comparisons)
      ? req.body.comparisons.slice(0, 5).map((c: any) => ({
          label: sanitizeText(c?.label, 24),
          waveHeightM: sanitizeNum(c?.waveHeightM, 2),
          wavePeriodS: sanitizeNum(c?.wavePeriodS, 1),
          windSpeedKmh: sanitizeNum(c?.windSpeedKmh, 1),
          trend: sanitizeText(c?.trend, 24),
        }))
      : [];

    const missingData = Array.isArray(req.body?.missingData)
      ? req.body.missingData.slice(0, 10).map((m: unknown) => sanitizeText(m, 60)).filter(Boolean)
      : [];

    const systemInstruction = [
      'You are an experienced marine forecaster and ocean safety communicator preparing a concise, structured surf analysis based strictly on the provided Open-Meteo model forecast JSON.',
      `Write every field in ${languageName}.`,
      'CRITICAL RELIABILITY & SAFETY RULES:',
      '- Use ONLY the numbers, dates, times, and locations present in the input JSON. NEVER invent wave heights, wind speeds, times, tide heights, or sensor observations.',
      '- Clearly state that inputs come from a weather/marine forecast model, not real-time buoy or beach sensors.',
      '- If key values are null or listed in missingData, state clearly that those readings are unavailable and note the limitation.',
      '- Explain wave height, wave period, wave direction, wind speed/direction, and weather in simple everyday language.',
      '- Mention rip currents, shallow reefs, shorebreak, and unmonitored local beach hazards explicitly.',
      '- NEVER declare any beach completely safe or guarantee safe surfing conditions.',
      '- Advise surfers to follow local lifeguards, beach flags, and official warnings (e.g., Sri Lanka Dept. of Meteorology for Sri Lankan breaks).',
      '- Keep each bullet crisp (1 short sentence).',
    ].join('\n');

    const prompt = JSON.stringify({
      locationName,
      region: region || undefined,
      breakType: breakType || undefined,
      coastSide: coastSide || undefined,
      modelTime,
      timezone,
      estimatedDifficulty: difficultyLevel,
      overallForecastTrend: overallTrend,
      currentForecastMetrics: current,
      identifiedSurfWindows: bestWindows,
      flaggedRisks: riskTitles,
      upcomingComparison: comparisons,
      unavailableOrMissingData: [
        ...missingData,
        'astronomical tide levels',
        'rip current sensors',
        'real-time buoy observations',
        'official lifeguard beach flags',
      ],
    });

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: {
                type: 'string',
                description: 'Readable 2-3 sentence overall surf summary for the selected location.',
              },
              conditionsExplanation: {
                type: 'string',
                description: 'Plain-language explanation of wave, wind, and weather conditions using only provided data.',
              },
              positiveFactors: {
                type: 'array',
                items: { type: 'string' },
                description: 'Up to 3 positive or usable forecast conditions based on provided data.',
              },
              potentialRisks: {
                type: 'array',
                items: { type: 'string' },
                description: 'Up to 4 possible risks including rip current / unmonitored beach hazard notes.',
              },
              recommendations: {
                type: 'array',
                items: { type: 'string' },
                description: 'Up to 4 practical recommendations including checking lifeguards and official warnings.',
              },
              limitationsNote: {
                type: 'string',
                description: 'Short note highlighting forecast vs real-time limits and missing data.',
              },
            },
            required: [
              'summary',
              'conditionsExplanation',
              'positiveFactors',
              'potentialRisks',
              'recommendations',
              'limitationsNote',
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'The AI surf analysis model returned an empty response.' });
        return;
      }

      let parsed: any;
      try {
        parsed = JSON.parse(raw);
      } catch {
        res.status(502).json({ error: 'The AI surf analysis model returned an unreadable response.' });
        return;
      }

      const toStringList = (val: unknown): string[] =>
        Array.isArray(val)
          ? val.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 5)
          : [];

      res.json({
        summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
        conditionsExplanation:
          typeof parsed.conditionsExplanation === 'string' ? parsed.conditionsExplanation.trim() : '',
        positiveFactors: toStringList(parsed.positiveFactors),
        potentialRisks: toStringList(parsed.potentialRisks),
        recommendations: toStringList(parsed.recommendations),
        limitationsNote:
          typeof parsed.limitationsNote === 'string' ? parsed.limitationsNote.trim() : '',
        generatedAt: new Date().toISOString(),
        model: 'gemini-helium',
        sourceBasis: 'Open-Meteo Marine & Weather forecast model metrics',
        locationName,
      });
    } catch (err: any) {
      const status = Number(err?.status ?? err?.statusCode ?? 502);
      console.error('[api/ai/surf-analysis] error:', err instanceof Error ? err.message : err);
      if (status === 401 || status === 403 || status === 400) {
        res.status(status).json({
          error: 'Optional AI surf summary service could not authenticate with the server configuration.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: 'AI surf analysis limit reached temporarily. Please try again shortly.',
        });
        return;
      }
      res.status(502).json({ error: 'AI surf analysis service is temporarily unavailable.' });
    }
  });

  return app;
}
