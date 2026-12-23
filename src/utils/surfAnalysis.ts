import { MarineForecastResponse, OceanLocation, UnitSystem } from '../types/marine';
import {
  degToCompass,
  formatSpeed,
  formatTemp,
  formatWaveHeight,
  wmoWeatherLabel,
} from './marineMath';

export type SurfFactorTone = 'favorable' | 'moderate' | 'caution' | 'unavailable';

export interface SurfConditionItem {
  id: string;
  label: string;
  value: string;
  subvalue?: string;
  explanation: string;
  tone: SurfFactorTone;
  available: boolean;
}

export interface SurfTimeWindow {
  id: string;
  dateLabelSriLanka: string;
  timeRangeSriLanka: string;
  localTimeNote: string | null;
  hoursCount: number;
  daylightNote: 'Daylight hours' | 'Early / low light' | 'Nighttime' | 'Time zone approximate';
  minWaveM: number;
  maxWaveM: number;
  avgPeriodS: number;
  avgWindKmh: number | null;
  maxWindKmh: number | null;
  waveDirDeg: number | null;
  windDirDeg: number | null;
  rating: 'Potentially Favorable' | 'Fair / Mixed';
  reason: string;
  score: number;
}

export interface SurfDifficultyEstimate {
  level: 'Beginner' | 'Intermediate' | 'Advanced' | 'Unavailable';
  tone: 'teal' | 'amber' | 'rose' | 'slate';
  headline: string;
  reasons: string[];
  safetyDisclaimer: string;
}

export interface SurfRiskFlag {
  id: string;
  severity: 'High Caution' | 'Moderate Caution' | 'Watch';
  title: string;
  detail: string;
  source: 'Current forecast' | 'Upcoming 12–24h trend' | 'Break context';
}

export interface SurfForecastComparisonItem {
  id: string;
  label: string;
  timeLabelSriLanka: string;
  waveHeightM: number | null;
  wavePeriodS: number | null;
  windSpeedKmh: number | null;
  windDirDeg: number | null;
  waveDeltaM: number | null;
  periodDeltaS: number | null;
  windDeltaKmh: number | null;
  trend: 'Improving' | 'Worsening' | 'Steady' | 'Mixed' | 'Unavailable';
  summary: string;
}

export interface SurfDataTransparencyItem {
  label: string;
  available: boolean;
  note: string;
}

export interface SurfForecastAnalysis {
  spotName: string;
  spotRegion: string;
  isSriLanka: boolean;
  dataUpdatedSriLanka: string;
  modelTimeSriLanka: string;
  timezoneLabel: string;
  conditions: SurfConditionItem[];
  conditionsSummary: string;
  bestWindows: SurfTimeWindow[];
  bestWindowsNote: string;
  difficulty: SurfDifficultyEstimate;
  risks: SurfRiskFlag[];
  overallTrend: 'Improving' | 'Worsening' | 'Steady' | 'Mixed' | 'Unavailable';
  overallTrendDetail: string;
  comparisons: SurfForecastComparisonItem[];
  transparency: SurfDataTransparencyItem[];
  availableCount: number;
  totalTrackedCount: number;
  missingCriticalFields: string[];
}

const SRI_LANKA_OFFSET_SECONDS = 19800; // UTC+05:30

function isValidNum(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function resolveOffsetSeconds(timezone: string | undefined, utcOffsetSeconds: number | null | undefined): number | null {
  if (isValidNum(utcOffsetSeconds)) return utcOffsetSeconds;
  if (timezone === 'Asia/Colombo') return SRI_LANKA_OFFSET_SECONDS;
  if (timezone === 'UTC' || timezone === 'GMT') return 0;
  return null;
}

/**
 * Parses an Open-Meteo timestamp (which may omit timezone offset when timezone=auto)
 * into a true UTC Date instance without guessing offsets.
 */
export function parseForecastTimestamp(
  rawIso: string | null | undefined,
  timezone: string | undefined,
  utcOffsetSeconds: number | null | undefined
): { date: Date | null; offsetKnown: boolean } {
  if (!rawIso) return { date: null, offsetKnown: false };

  // Already carries explicit timezone (Z or +/-HH:MM)
  if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(rawIso)) {
    const d = new Date(rawIso);
    return { date: Number.isNaN(d.getTime()) ? null : d, offsetKnown: !Number.isNaN(d.getTime()) };
  }

  const m = rawIso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) {
    const fallback = new Date(rawIso);
    return { date: Number.isNaN(fallback.getTime()) ? null : fallback, offsetKnown: false };
  }

  const [, y, mo, da, hh, mm, ss] = m;
  const offset = resolveOffsetSeconds(timezone, utcOffsetSeconds);
  if (offset === null) {
    return { date: null, offsetKnown: false };
  }

  const utcMs =
    Date.UTC(Number(y), Number(mo) - 1, Number(da), Number(hh), Number(mm), Number(ss ?? '0')) -
    offset * 1000;
  return { date: new Date(utcMs), offsetKnown: true };
}

export function formatSriLankaDate(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatSriLankaTime(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatSriLankaDateTime(date: Date): string {
  return `${formatSriLankaDate(date)}, ${formatSriLankaTime(date)} IST`;
}

function formatHourInZone(rawIso: string, timezone: string | undefined, utcOffsetSeconds: number | null | undefined): string {
  const parsed = parseForecastTimestamp(rawIso, timezone, utcOffsetSeconds);
  if (parsed.date && parsed.offsetKnown) {
    return formatSriLankaTime(parsed.date);
  }
  const match = rawIso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : rawIso.slice(11, 16);
}

function getLocalHourNumber(rawIso: string): number | null {
  const match = rawIso.match(/T(\d{2}):/);
  if (!match) return null;
  const hr = Number(match[1]);
  return Number.isFinite(hr) ? hr : null;
}

function circularMeanDeg(angles: number[]): number | null {
  if (angles.length === 0) return null;
  let sinSum = 0;
  let cosSum = 0;
  for (const deg of angles) {
    const rad = (deg * Math.PI) / 180;
    sinSum += Math.sin(rad);
    cosSum += Math.cos(rad);
  }
  if (Math.abs(sinSum) < 1e-6 && Math.abs(cosSum) < 1e-6) return null;
  const mean = (Math.atan2(sinSum, cosSum) * 180) / Math.PI;
  return (mean + 360) % 360;
}

function describeWaveHeight(h: number | null): { text: string; tone: SurfFactorTone } {
  if (!isValidNum(h)) return { text: 'Wave height data is unavailable from the marine forecast.', tone: 'unavailable' };
  if (h < 0.5) return { text: 'Very small surface waves—likely weak or nearly flat at most breaks.', tone: 'moderate' };
  if (h < 0.9) return { text: 'Small, gentle waves suited mostly to mellow sessions or larger boards depending on break shape.', tone: 'favorable' };
  if (h <= 1.8) return { text: 'Moderate wave height offering usable surf energy if wind and period align.', tone: 'favorable' };
  if (h <= 2.5) return { text: 'Larger, overhead-potential surf energy that demands stronger paddling and experience.', tone: 'moderate' };
  return { text: 'High, heavy wave height in the offshore model—potentially hazardous at exposed beaches and reefs.', tone: 'caution' };
}

function describeWavePeriod(p: number | null): { text: string; tone: SurfFactorTone } {
  if (!isValidNum(p)) return { text: 'Wave period data is unavailable.', tone: 'unavailable' };
  if (p < 7) return { text: 'Short-period wind chop—waves tend to arrive close together and feel steeper or messy.', tone: 'moderate' };
  if (p < 10) return { text: 'Mid-period swell—moderate energy and spacing between wave sets.', tone: 'moderate' };
  if (p < 14) return { text: 'Longer-period groundswell—cleaner wave spacing and stronger push toward shore.', tone: 'favorable' };
  return { text: 'Very long-period groundswell—delivers noticeably more energy and stronger currents than wave height alone suggests.', tone: 'caution' };
}

function describeWind(speed: number | null, gusts: number | null, dirDeg: number | null): { text: string; tone: SurfFactorTone } {
  if (!isValidNum(speed)) return { text: 'Wind speed forecast is unavailable.', tone: 'unavailable' };
  const dirNote = isValidNum(dirDeg) ? ` blowing from the ${degToCompass(dirDeg)} (${Math.round(dirDeg)}°)` : '';
  const gustHigh = isValidNum(gusts) && gusts >= 38;
  const gustText = isValidNum(gusts) ? ` with gusts around ${gusts.toFixed(1)} km/h` : '';
  if (speed < 12 && !gustHigh) {
    return { text: `Light wind${dirNote}${gustText}. Light breezes usually help keep wave faces smoother.`, tone: 'favorable' };
  }
  if (speed < 22 && !gustHigh) {
    return { text: `Gentle to moderate breeze${dirNote}${gustText}. Expect mild surface texture depending on local shelter.`, tone: 'favorable' };
  }
  if (speed < 32 && !gustHigh) {
    return { text: `Fresh wind${dirNote}${gustText}. Surface chop may build unless the break is sheltered from this direction.`, tone: 'moderate' };
  }
  return { text: `Strong wind${dirNote}${gustText}. Choppy, drifting, or rapidly deteriorating sea conditions are likely.`, tone: 'caution' };
}

function scoreHourForSurf(waveM: number | null, periodS: number | null, windKmh: number | null, weatherCode: number | null): number | null {
  if (!isValidNum(waveM) || !isValidNum(periodS)) return null;
  if (waveM >= 2.8) return 0;
  if (isValidNum(windKmh) && windKmh >= 35) return 0;
  if (isValidNum(weatherCode) && weatherCode >= 95) return 0;

  let score = 0;
  // Wave height comfort band for general surfing
  if (waveM >= 0.8 && waveM <= 1.8) score += 3;
  else if ((waveM >= 0.5 && waveM < 0.8) || (waveM > 1.8 && waveM <= 2.3)) score += 2;
  else if (waveM >= 0.3 && waveM < 0.5) score += 1;

  // Wave period (groundswell clarity)
  if (periodS >= 11 && periodS <= 15) score += 3;
  else if ((periodS >= 9 && periodS < 11) || periodS > 15) score += 2;
  else if (periodS >= 7) score += 1;

  // Wind speed (cleanliness)
  if (isValidNum(windKmh)) {
    if (windKmh < 12) score += 3;
    else if (windKmh < 20) score += 2;
    else if (windKmh < 28) score += 1;
    else score -= 1;
  }

  return Math.max(0, score);
}

function findCurrentHourIndex(times: string[], modelTime: string | null): number {
  if (times.length === 0) return -1;
  if (modelTime) {
    const exact = times.indexOf(modelTime);
    if (exact >= 0) return exact;
    const hourPrefix = modelTime.slice(0, 13);
    const prefixMatch = times.findIndex((t) => t.startsWith(hourPrefix));
    if (prefixMatch >= 0) return prefixMatch;
  }
  return 0;
}

function compareSnapshot(
  curWave: number | null,
  curPeriod: number | null,
  curWind: number | null,
  fWave: number | null,
  fPeriod: number | null,
  fWind: number | null
): { trend: SurfForecastComparisonItem['trend']; summary: string } {
  const hasAnyFuture = isValidNum(fWave) || isValidNum(fPeriod) || isValidNum(fWind);
  if (!hasAnyFuture) {
    return { trend: 'Unavailable', summary: 'Forecast values are unavailable for this horizon.' };
  }

  let improvePts = 0;
  let worsenPts = 0;
  const notes: string[] = [];

  if (isValidNum(curWind) && isValidNum(fWind)) {
    const dw = fWind - curWind;
    if (dw <= -5) {
      improvePts++;
      notes.push(`wind easing by ${Math.abs(dw).toFixed(0)} km/h`);
    } else if (dw >= 6) {
      worsenPts++;
      notes.push(`wind strengthening by ${dw.toFixed(0)} km/h`);
    }
  }

  if (isValidNum(curPeriod) && isValidNum(fPeriod)) {
    const dp = fPeriod - curPeriod;
    if (dp >= 1.5) {
      improvePts++;
      notes.push(`period lengthening by ${dp.toFixed(1)} s`);
    } else if (dp <= -1.5) {
      worsenPts++;
      notes.push(`period shortening by ${Math.abs(dp).toFixed(1)} s`);
    }
  }

  if (isValidNum(curWave) && isValidNum(fWave)) {
    const dh = fWave - curWave;
    if (fWave >= 2.6 && dh > 0.2) {
      worsenPts += 2;
      notes.push(`waves building toward heavier size (${fWave.toFixed(2)} m)`);
    } else if (curWave >= 2.4 && dh <= -0.3) {
      improvePts++;
      notes.push(`large waves easing by ${Math.abs(dh).toFixed(2)} m`);
    } else if (curWave < 0.7 && dh >= 0.25 && fWave <= 1.8) {
      improvePts++;
      notes.push(`small surf filling in (+${dh.toFixed(2)} m)`);
    } else if (Math.abs(dh) >= 0.35) {
      notes.push(dh > 0 ? `waves rising (+${dh.toFixed(2)} m)` : `waves dropping (${dh.toFixed(2)} m)`);
    }
  }

  if (improvePts > 0 && worsenPts === 0) {
    return {
      trend: 'Improving',
      summary: notes.length ? `Likely cleaner or more balanced: ${notes.join(', ')}.` : 'Slightly more favorable than now.',
    };
  }
  if (worsenPts > 0 && improvePts === 0) {
    return {
      trend: 'Worsening',
      summary: notes.length ? `Conditions may become rougher: ${notes.join(', ')}.` : 'Higher wind or rougher energy forecast.',
    };
  }
  if (improvePts > 0 && worsenPts > 0) {
    return {
      trend: 'Mixed',
      summary: notes.length ? `Trade-offs expected: ${notes.join(', ')}.` : 'Some factors improve while others worsen.',
    };
  }
  return {
    trend: 'Steady',
    summary: notes.length ? `Broadly similar overall (${notes.join(', ')}).` : 'Minimal change expected compared to current forecast.',
  };
}

export function analyzeSurfForecast(
  forecast: MarineForecastResponse,
  spot: OceanLocation,
  units: UnitSystem
): SurfForecastAnalysis {
  const cur = forecast.current;
  const h = forecast.hourly;
  const tz = forecast.timezone;
  const offset = forecast.utcOffsetSeconds ?? null;
  const isSriLanka = spot.country?.toLowerCase() === 'sri lanka' || tz === 'Asia/Colombo';

  const fetchedDate = new Date(forecast.fetchedAt);
  const dataUpdatedSriLanka = Number.isNaN(fetchedDate.getTime())
    ? forecast.fetchedAt
    : formatSriLankaDateTime(fetchedDate);

  const parsedModel = parseForecastTimestamp(cur.modelTime, tz, offset);
  const modelTimeSriLanka = parsedModel.date && parsedModel.offsetKnown
    ? formatSriLankaDateTime(parsedModel.date)
    : cur.modelTime
      ? `${cur.modelTime.replace('T', ' ')} (${tz})`
      : 'Unavailable';

  const timezoneLabel =
    tz === 'Asia/Colombo'
      ? 'Sri Lanka Standard Time (Asia/Colombo, UTC+05:30)'
      : `Location: ${tz} · Times converted to Sri Lanka Time (IST, UTC+05:30)`;

  // 1. Conditions Breakdown
  const waveDesc = describeWaveHeight(cur.waveHeightM);
  const periodDesc = describeWavePeriod(cur.wavePeriodS);
  const windDesc = describeWind(cur.windSpeedKmh, cur.windGustsKmh, cur.windDirectionDeg);

  const waveDirText = isValidNum(cur.waveDirectionDeg)
    ? `Primary waves arriving from ${degToCompass(cur.waveDirectionDeg)} (${Math.round(cur.waveDirectionDeg)}°).${
        spot.coastSide && spot.coastSide !== 'Global'
          ? ` Compare this angle against ${spot.name}'s ${spot.coastSide.toLowerCase()}-coast orientation and local headland shelter.`
          : ' Match this angle to local beach exposure and sandbar or reef orientation.'
      }`
    : 'Wave direction is unavailable from the current marine model response.';

  const windDirText = isValidNum(cur.windDirectionDeg)
    ? `Wind blowing from ${degToCompass(cur.windDirectionDeg)} (${Math.round(cur.windDirectionDeg)}°).${
        isValidNum(cur.waveDirectionDeg)
          ? ' Whether this acts offshore (cleaner faces) or onshore (bumpier surf) depends on the exact shoreline direction at the break.'
          : ' Local beach orientation determines whether this feels offshore, cross-shore, or onshore.'
      }`
    : 'Wind direction is unavailable from the weather forecast response.';

  const currentTone: SurfFactorTone = !isValidNum(cur.currentVelocityKmh)
    ? 'unavailable'
    : cur.currentVelocityKmh >= 2.2
      ? 'caution'
      : cur.currentVelocityKmh >= 1.2
        ? 'moderate'
        : 'favorable';

  const weatherTone: SurfFactorTone = !isValidNum(cur.weatherCode)
    ? 'unavailable'
    : cur.weatherCode >= 95
      ? 'caution'
      : cur.weatherCode >= 61
        ? 'moderate'
        : 'favorable';

  const conditions: SurfConditionItem[] = [
    {
      id: 'wave-height',
      label: 'Wave Height',
      value: isValidNum(cur.waveHeightM) ? formatWaveHeight(cur.waveHeightM, units) : 'Data unavailable',
      subvalue: isValidNum(cur.swellHeightM) ? `Swell: ${formatWaveHeight(cur.swellHeightM, units)}` : undefined,
      explanation: waveDesc.text,
      tone: waveDesc.tone,
      available: isValidNum(cur.waveHeightM),
    },
    {
      id: 'wave-period',
      label: 'Wave Period',
      value: isValidNum(cur.wavePeriodS) ? `${cur.wavePeriodS.toFixed(1)} s` : 'Data unavailable',
      subvalue: isValidNum(cur.swellPeriodS) ? `Swell period: ${cur.swellPeriodS.toFixed(1)} s` : undefined,
      explanation: periodDesc.text,
      tone: periodDesc.tone,
      available: isValidNum(cur.wavePeriodS),
    },
    {
      id: 'wave-direction',
      label: 'Wave Direction',
      value: isValidNum(cur.waveDirectionDeg)
        ? `${degToCompass(cur.waveDirectionDeg)} (${Math.round(cur.waveDirectionDeg)}°)`
        : 'Data unavailable',
      subvalue: isValidNum(cur.swellDirectionDeg)
        ? `Swell: ${degToCompass(cur.swellDirectionDeg)} (${Math.round(cur.swellDirectionDeg)}°)`
        : undefined,
      explanation: waveDirText,
      tone: isValidNum(cur.waveDirectionDeg) ? 'moderate' : 'unavailable',
      available: isValidNum(cur.waveDirectionDeg),
    },
    {
      id: 'wind-speed',
      label: 'Wind Speed & Gusts',
      value: isValidNum(cur.windSpeedKmh) ? formatSpeed(cur.windSpeedKmh, units) : 'Data unavailable',
      subvalue: isValidNum(cur.windGustsKmh) ? `Gusts: ${formatSpeed(cur.windGustsKmh, units)}` : undefined,
      explanation: windDesc.text,
      tone: windDesc.tone,
      available: isValidNum(cur.windSpeedKmh),
    },
    {
      id: 'wind-direction',
      label: 'Wind Direction',
      value: isValidNum(cur.windDirectionDeg)
        ? `${degToCompass(cur.windDirectionDeg)} (${Math.round(cur.windDirectionDeg)}°)`
        : 'Data unavailable',
      explanation: windDirText,
      tone: isValidNum(cur.windDirectionDeg) ? 'moderate' : 'unavailable',
      available: isValidNum(cur.windDirectionDeg),
    },
    {
      id: 'weather',
      label: 'Weather & Air',
      value: isValidNum(cur.weatherCode) ? wmoWeatherLabel(cur.weatherCode) : 'Data unavailable',
      subvalue: [
        isValidNum(cur.airTempC) ? formatTemp(cur.airTempC) : null,
        isValidNum(cur.precipitationMm) ? `${cur.precipitationMm.toFixed(1)} mm rain` : null,
      ]
        .filter(Boolean)
        .join(' · ') || undefined,
      explanation: !isValidNum(cur.weatherCode)
        ? 'Weather condition code is unavailable.'
        : cur.weatherCode >= 95
          ? 'Thunderstorm risk modeled—exit the water immediately if lightning or squalls develop.'
          : cur.weatherCode >= 61
            ? 'Rain showers may lower visibility and bring passing wind gusts.'
            : 'No severe weather code in the current model step; local squalls can still form quickly.',
      tone: weatherTone,
      available: isValidNum(cur.weatherCode),
    },
  ];

  if (isValidNum(cur.currentVelocityKmh)) {
    conditions.push({
      id: 'current',
      label: 'Ocean Surface Current',
      value: formatSpeed(cur.currentVelocityKmh, units),
      subvalue: isValidNum(cur.currentDirectionDeg)
        ? `Toward ${degToCompass(cur.currentDirectionDeg)}`
        : undefined,
      explanation:
        cur.currentVelocityKmh >= 2.2
          ? 'Stronger offshore model drift—stay alert for sweeping currents along the lineup.'
          : cur.currentVelocityKmh >= 1.2
            ? 'Moderate modeled surface flow; expect gentle sideways drift.'
            : 'Relatively light modeled offshore surface current. Note: nearshore rip currents are NOT measured here.',
      tone: currentTone,
      available: true,
    });
  }

  const missingCriticalFields: string[] = [];
  if (!isValidNum(cur.waveHeightM)) missingCriticalFields.push('wave height');
  if (!isValidNum(cur.wavePeriodS)) missingCriticalFields.push('wave period');
  if (!isValidNum(cur.waveDirectionDeg)) missingCriticalFields.push('wave direction');
  if (!isValidNum(cur.windSpeedKmh)) missingCriticalFields.push('wind speed');
  if (!isValidNum(cur.windDirectionDeg)) missingCriticalFields.push('wind direction');

  const conditionsSummaryParts: string[] = [];
  if (isValidNum(cur.waveHeightM) && isValidNum(cur.wavePeriodS)) {
    conditionsSummaryParts.push(
      `Model forecasts ${formatWaveHeight(cur.waveHeightM, units)} waves at ${cur.wavePeriodS.toFixed(1)} s${
        isValidNum(cur.waveDirectionDeg) ? ` from the ${degToCompass(cur.waveDirectionDeg)}` : ''
      }`
    );
  } else {
    conditionsSummaryParts.push('Core wave height or period data is partially unavailable right now');
  }
  if (isValidNum(cur.windSpeedKmh)) {
    conditionsSummaryParts.push(
      `with ${formatSpeed(cur.windSpeedKmh, units)} wind${
        isValidNum(cur.windDirectionDeg) ? ` from the ${degToCompass(cur.windDirectionDeg)}` : ''
      }`
    );
  }
  const conditionsSummary = `${conditionsSummaryParts.join(' ')}. ${
    missingCriticalFields.length > 0
      ? `Missing current readings: ${missingCriticalFields.join(', ')}. `
      : ''
  }Remember that open-ocean models do not capture local sandbars, reef shelves, or tide shape.`;

  // 2. Best Surfing Time Windows (from actual upcoming hourly forecast)
  const startIdx = findCurrentHourIndex(h.time, cur.modelTime);
  const scanEnd = startIdx >= 0 ? Math.min(h.time.length, startIdx + 72) : 0;
  const candidateHours: Array<{
    idx: number;
    score: number;
    waveM: number;
    periodS: number;
    windKmh: number | null;
    waveDir: number | null;
    windDir: number | null;
    rawIso: string;
    localHour: number | null;
    daylightBonus: number;
  }> = [];

  for (let i = Math.max(0, startIdx); i < scanEnd; i++) {
    const wm = h.waveHeightM[i] ?? null;
    const ps = h.wavePeriodS[i] ?? null;
    const wk = h.windSpeedKmh[i] ?? null;
    const wc = h.weatherCode[i] ?? null;
    const sc = scoreHourForSurf(wm, ps, wk, wc);
    if (sc === null || sc < 4 || !isValidNum(wm) || !isValidNum(ps)) continue;
    const localHour = getLocalHourNumber(h.time[i]);
    const isDaylight = localHour !== null && localHour >= 6 && localHour <= 17;
    const isDawnDusk = localHour !== null && (localHour === 5 || localHour === 18);
    candidateHours.push({
      idx: i,
      score: sc,
      waveM: wm,
      periodS: ps,
      windKmh: wk,
      waveDir: h.waveDirectionDeg[i] ?? null,
      windDir: h.windDirectionDeg[i] ?? null,
      rawIso: h.time[i],
      localHour,
      daylightBonus: isDaylight ? 1.5 : isDawnDusk ? 0.5 : -1.5,
    });
  }

  // Group contiguous hours (max 6 hours per window)
  const groupedWindows: typeof candidateHours[] = [];
  for (const ch of candidateHours) {
    const lastGroup = groupedWindows[groupedWindows.length - 1];
    if (
      lastGroup &&
      ch.idx === lastGroup[lastGroup.length - 1].idx + 1 &&
      lastGroup.length < 6 &&
      h.time[ch.idx].slice(0, 10) === h.time[lastGroup[0].idx].slice(0, 10)
    ) {
      lastGroup.push(ch);
    } else {
      groupedWindows.push([ch]);
    }
  }

  const bestWindows: SurfTimeWindow[] = groupedWindows
    .map((grp, idx) => {
      const avgScore = grp.reduce((acc, item) => acc + item.score + item.daylightBonus, 0) / grp.length;
      const baseQuality = grp.reduce((acc, item) => acc + item.score, 0) / grp.length;
      const minWaveM = Math.min(...grp.map((x) => x.waveM));
      const maxWaveM = Math.max(...grp.map((x) => x.waveM));
      const avgPeriodS = grp.reduce((acc, x) => acc + x.periodS, 0) / grp.length;
      const winds = grp.map((x) => x.windKmh).filter(isValidNum);
      const avgWindKmh = winds.length ? winds.reduce((a, b) => a + b, 0) / winds.length : null;
      const maxWindKmh = winds.length ? Math.max(...winds) : null;
      const waveDirs = grp.map((x) => x.waveDir).filter(isValidNum);
      const windDirs = grp.map((x) => x.windDir).filter(isValidNum);
      const startIso = grp[0].rawIso;
      const endIso = grp[grp.length - 1].rawIso;

      const parsedStart = parseForecastTimestamp(startIso, tz, offset);
      const parsedEnd = parseForecastTimestamp(endIso, tz, offset);
      const endPlusHour = parsedEnd.date ? new Date(parsedEnd.date.getTime() + 3600_000) : null;

      let dateLabelSriLanka = startIso.slice(0, 10);
      let timeRangeSriLanka = `${formatHourInZone(startIso, tz, offset)}–${formatHourInZone(endIso, tz, offset)} (+1h)`;
      let localTimeNote: string | null = null;

      if (parsedStart.date && parsedStart.offsetKnown && endPlusHour) {
        const startDateStr = formatSriLankaDate(parsedStart.date);
        const endDateStr = formatSriLankaDate(endPlusHour);
        dateLabelSriLanka =
          startDateStr === endDateStr ? startDateStr : `${startDateStr} → ${endDateStr}`;
        timeRangeSriLanka = `${formatSriLankaTime(parsedStart.date)}–${formatSriLankaTime(endPlusHour)} IST`;

        if (!isSriLanka) {
          const sH = startIso.slice(11, 16);
          const eHrNum = getLocalHourNumber(endIso);
          const eH = eHrNum !== null ? `${String((eHrNum + 1) % 24).padStart(2, '0')}:00` : endIso.slice(11, 16);
          localTimeNote = `Break local time: ${sH}–${eH} (${tz})`;
        }
      } else {
        localTimeNote = `Source timezone: ${tz}`;
      }

      const avgLocalHour =
        grp.map((x) => x.localHour).filter(isValidNum).reduce((a, b) => a + b, 0) /
        Math.max(1, grp.filter((x) => isValidNum(x.localHour)).length);
      const daylightNote: SurfTimeWindow['daylightNote'] = !parsedStart.offsetKnown
        ? 'Time zone approximate'
        : avgLocalHour >= 6.5 && avgLocalHour <= 17.5
          ? 'Daylight hours'
          : avgLocalHour >= 5 && avgLocalHour < 6.5 || avgLocalHour > 17.5 && avgLocalHour <= 19
            ? 'Early / low light'
            : 'Nighttime';

      const rating: SurfTimeWindow['rating'] =
        baseQuality >= 6.5 && (avgWindKmh === null || avgWindKmh < 20)
          ? 'Potentially Favorable'
          : 'Fair / Mixed';

      const reasonParts: string[] = [];
      if (avgPeriodS >= 10) reasonParts.push(`consistent ${avgPeriodS.toFixed(1)} s swell`);
      else reasonParts.push(`moderate ${avgPeriodS.toFixed(1)} s period`);
      if (avgWindKmh !== null) {
        reasonParts.push(
          avgWindKmh < 14
            ? `light wind (~${avgWindKmh.toFixed(0)} km/h)`
            : avgWindKmh < 22
              ? `manageable wind (~${avgWindKmh.toFixed(0)} km/h)`
              : `breezy (~${avgWindKmh.toFixed(0)} km/h)`
        );
      } else {
        reasonParts.push('wind forecast unavailable for this block');
      }

      return {
        id: `win-${idx}-${startIso}`,
        dateLabelSriLanka,
        timeRangeSriLanka,
        localTimeNote,
        hoursCount: grp.length,
        daylightNote,
        minWaveM,
        maxWaveM,
        avgPeriodS,
        avgWindKmh,
        maxWindKmh,
        waveDirDeg: circularMeanDeg(waveDirs),
        windDirDeg: circularMeanDeg(windDirs),
        rating,
        reason: `Forecast shows ${reasonParts.join(' and ')}.`,
        score: avgScore,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  const bestWindowsNote =
    h.time.length === 0
      ? 'Hourly forecast data is unavailable, so suitable surfing time windows cannot be identified.'
      : bestWindows.length === 0
        ? 'No clearly favorable surf window met the wave height, period, and wind thresholds across the next 72 forecast hours. Conditions may be too flat, windy, stormy, or heavy.'
        : `Derived strictly from the next ${Math.min(72, Math.max(0, h.time.length - Math.max(0, startIdx)))} hours of Open-Meteo model data. Tide height and local wind shelter are not included.`;

  // 3. Surfing Difficulty Estimate
  const breakLower = (spot.breakType ?? '').toLowerCase();
  const isReefOrRock = breakLower.includes('reef') || breakLower.includes('rock');
  const difficultyReasons: string[] = [];
  let difficulty: SurfDifficultyEstimate;

  if (!isValidNum(cur.waveHeightM) || !isValidNum(cur.wavePeriodS)) {
    difficulty = {
      level: 'Unavailable',
      tone: 'slate',
      headline: 'Insufficient wave data to estimate skill suitability',
      reasons: ['Wave height or wave period is missing from the current forecast response.'],
      safetyDisclaimer:
        'Forecast data cannot guarantee that any break is safe. Check live beach conditions and local lifeguards before entering the water.',
    };
  } else {
    const wh = cur.waveHeightM;
    const wp = cur.wavePeriodS;
    const ws = cur.windSpeedKmh;
    const wg = cur.windGustsKmh;
    const cv = cur.currentVelocityKmh;

    const heavyEnergy = wh >= 2.1 || (wh >= 1.6 && wp >= 13);
    const strongWindOrCurrent =
      (isValidNum(ws) && ws >= 28) ||
      (isValidNum(wg) && wg >= 38) ||
      (isValidNum(cv) && cv >= 2.2);
    const moderateEnergy = wh >= 1.1 || (wh >= 0.85 && wp >= 11) || (isValidNum(ws) && ws >= 20);

    if (heavyEnergy || strongWindOrCurrent) {
      if (wh >= 2.1) difficultyReasons.push(`Modeled wave height is elevated (${formatWaveHeight(wh, units)}).`);
      if (wh >= 1.6 && wp >= 13) difficultyReasons.push(`Long wave period (${wp.toFixed(1)} s) adds significant wave power.`);
      if (isValidNum(ws) && ws >= 28) difficultyReasons.push(`Strong wind (${formatSpeed(ws, units)}) can create heavy chop and drifting.`);
      if (isValidNum(wg) && wg >= 38) difficultyReasons.push(`Gusts up to ${formatSpeed(wg, units)} increase paddling fatigue.`);
      if (isValidNum(cv) && cv >= 2.2) difficultyReasons.push(`Strong modeled surface current (${formatSpeed(cv, units)}).`);
      if (isReefOrRock) difficultyReasons.push(`${spot.name} includes reef/rock terrain (${spot.breakType}), raising wipeout risk.`);

      difficulty = {
        level: 'Advanced',
        tone: 'rose',
        headline: 'More suited to experienced surfers under current forecast energy',
        reasons: difficultyReasons,
        safetyDisclaimer:
          'This level is an estimate from offshore forecast data and does NOT guarantee safety—always assess the water in person and follow local lifeguards.',
      };
    } else if (moderateEnergy || isReefOrRock) {
      difficultyReasons.push(`Modeled waves are ${formatWaveHeight(wh, units)} at ${wp.toFixed(1)} s period.`);
      if (isValidNum(ws)) difficultyReasons.push(`Wind forecast is ${formatSpeed(ws, units)}.`);
      if (isReefOrRock) {
        difficultyReasons.push(
          `Although modeled swell may look manageable, ${spot.name} is cataloged as "${spot.breakType}", which requires stronger wave awareness than an open sandy beach.`
        );
      } else {
        difficultyReasons.push('Moderate wave energy generally requires reliable paddling, positioning, and wipeout control.');
      }

      difficulty = {
        level: 'Intermediate',
        tone: 'amber',
        headline: 'Potentially suitable for confident intermediate surfers',
        reasons: difficultyReasons,
        safetyDisclaimer:
          'Forecast suitability never guarantees safe conditions. Always observe sets, currents, and local lifeguard flags before paddling out.',
      };
    } else {
      difficultyReasons.push(`Smaller modeled wave height (${formatWaveHeight(wh, units)}) with ${wp.toFixed(1)} s period.`);
      if (isValidNum(ws)) difficultyReasons.push(`Light to gentle modeled wind (${formatSpeed(ws, units)}).`);
      if (spot.breakType) difficultyReasons.push(`Break type: ${spot.breakType}.`);
      difficultyReasons.push('Lower modeled swell energy is often friendlier for learners—depending on local tide, beach slope, and rip currents.');

      difficulty = {
        level: 'Beginner',
        tone: 'teal',
        headline: 'Potentially suitable for beginner practice (subject to local beach check)',
        reasons: difficultyReasons,
        safetyDisclaimer:
          'Even small forecast waves can hide strong shorebreak or rip currents. Never assume a beach is guaranteed safe—follow local lifeguards.',
      };
    }
  }

  // 4. Environmental Risk Analysis
  const risks: SurfRiskFlag[] = [];
  if (isValidNum(cur.waveHeightM) && cur.waveHeightM >= 2.6) {
    risks.push({
      id: 'high-wave',
      severity: 'High Caution',
      title: 'High Wave Height Forecast',
      detail: `Offshore model reads ${formatWaveHeight(cur.waveHeightM, units)}. Larger sets can close out shallow bars and overpower paddlers.`,
      source: 'Current forecast',
    });
  } else if (isValidNum(cur.waveHeightM) && cur.waveHeightM >= 1.9) {
    risks.push({
      id: 'elevated-wave',
      severity: 'Moderate Caution',
      title: 'Elevated Swell Height',
      detail: `Waves around ${formatWaveHeight(cur.waveHeightM, units)} may produce stronger shorebreak and deeper hold-downs.`,
      source: 'Current forecast',
    });
  }

  if (isValidNum(cur.waveHeightM) && isValidNum(cur.wavePeriodS) && cur.waveHeightM >= 1.4 && cur.wavePeriodS >= 13) {
    risks.push({
      id: 'long-period-energy',
      severity: 'Moderate Caution',
      title: 'Powerful Long-Period Swell',
      detail: `A ${cur.wavePeriodS.toFixed(1)} s period carries substantially more water movement and surging currents than height alone implies.`,
      source: 'Current forecast',
    });
  }

  if (isValidNum(cur.windSpeedKmh) && cur.windSpeedKmh >= 30) {
    risks.push({
      id: 'strong-wind',
      severity: 'High Caution',
      title: 'Strong Wind Warning',
      detail: `Sustained wind forecast at ${formatSpeed(cur.windSpeedKmh, units)}${
        isValidNum(cur.windGustsKmh) ? ` (gusts ${formatSpeed(cur.windGustsKmh, units)})` : ''
      }. High risk of chop, drift, and rapid fatigue.`,
      source: 'Current forecast',
    });
  } else if (isValidNum(cur.windGustsKmh) && cur.windGustsKmh >= 36) {
    risks.push({
      id: 'strong-gusts',
      severity: 'Moderate Caution',
      title: 'Gusty Wind Conditions',
      detail: `Wind gusts up to ${formatSpeed(cur.windGustsKmh, units)} may create sudden choppy patches and drifting.`,
      source: 'Current forecast',
    });
  }

  if (isValidNum(cur.weatherCode) && cur.weatherCode >= 95) {
    risks.push({
      id: 'thunderstorm',
      severity: 'High Caution',
      title: 'Thunderstorm Risk in Forecast',
      detail: 'Lightning is extremely dangerous in open water. Stay ashore until storms pass completely.',
      source: 'Current forecast',
    });
  } else if (isValidNum(cur.precipitationMm) && cur.precipitationMm >= 4) {
    risks.push({
      id: 'heavy-rain',
      severity: 'Watch',
      title: 'Moderate to Heavy Rain',
      detail: `Forecast rain (${cur.precipitationMm.toFixed(1)} mm/h) can reduce visibility and accompany sudden squalls.`,
      source: 'Current forecast',
    });
  }

  if (isValidNum(cur.currentVelocityKmh) && cur.currentVelocityKmh >= 2.0) {
    risks.push({
      id: 'strong-current',
      severity: 'Moderate Caution',
      title: 'Stronger Modeled Surface Current',
      detail: `Surface current velocity reaches ${formatSpeed(cur.currentVelocityKmh, units)} in the ocean model.`,
      source: 'Current forecast',
    });
  }

  // Check changing conditions over next 12 hours
  if (startIdx >= 0) {
    const end12 = Math.min(h.time.length, startIdx + 13);
    let maxFutureWave = cur.waveHeightM ?? -Infinity;
    let maxFutureWind = cur.windSpeedKmh ?? -Infinity;
    let minFuturePressure = cur.pressureHpa ?? Infinity;
    for (let i = startIdx + 1; i < end12; i++) {
      if (isValidNum(h.waveHeightM[i]) && h.waveHeightM[i]! > maxFutureWave) maxFutureWave = h.waveHeightM[i]!;
      if (isValidNum(h.windSpeedKmh[i]) && h.windSpeedKmh[i]! > maxFutureWind) maxFutureWind = h.windSpeedKmh[i]!;
      if (isValidNum(h.pressureHpa[i]) && h.pressureHpa[i]! < minFuturePressure) minFuturePressure = h.pressureHpa[i]!;
    }
    if (isValidNum(cur.waveHeightM) && maxFutureWave > -Infinity && maxFutureWave - cur.waveHeightM >= 0.55) {
      risks.push({
        id: 'rising-swell',
        severity: 'Watch',
        title: 'Rapidly Building Swell (Next 12h)',
        detail: `Forecast wave height climbs from ${formatWaveHeight(cur.waveHeightM, units)} toward ${formatWaveHeight(maxFutureWave, units)}. Conditions can change mid-session.`,
        source: 'Upcoming 12–24h trend',
      });
    }
    if (isValidNum(cur.windSpeedKmh) && maxFutureWind > -Infinity && maxFutureWind - cur.windSpeedKmh >= 12) {
      risks.push({
        id: 'rising-wind',
        severity: 'Watch',
        title: 'Increasing Wind Ahead (Next 12h)',
        detail: `Wind speed is forecast to rise from ${formatSpeed(cur.windSpeedKmh, units)} up to ${formatSpeed(maxFutureWind, units)}.`,
        source: 'Upcoming 12–24h trend',
      });
    }
    if (isValidNum(cur.pressureHpa) && minFuturePressure < Infinity && cur.pressureHpa - minFuturePressure >= 3.5) {
      risks.push({
        id: 'pressure-drop',
        severity: 'Watch',
        title: 'Falling Barometric Pressure (Next 12h)',
        detail: `Pressure drops ${(cur.pressureHpa - minFuturePressure).toFixed(1)} hPa—often linked to unsettled weather or squalls.`,
        source: 'Upcoming 12–24h trend',
      });
    }
  }

  if (isReefOrRock) {
    risks.push({
      id: 'reef-context',
      severity: 'Watch',
      title: 'Reef / Rock Break Hazard',
      detail: `${spot.name} is cataloged as "${spot.breakType}". Shallow reefs and rocks increase impact risk—especially near lower tides (tide data unavailable here).`,
      source: 'Break context',
    });
  }

  // 5. Forecast Comparison (Current vs +6h / +12h / +24h / +48h)
  const horizons = [
    { id: 'plus-6h', label: '+6 Hours', offsetHrs: 6 },
    { id: 'plus-12h', label: '+12 Hours', offsetHrs: 12 },
    { id: 'plus-24h', label: '+24 Hours', offsetHrs: 24 },
    { id: 'plus-48h', label: '+48 Hours', offsetHrs: 48 },
  ];

  const comparisons: SurfForecastComparisonItem[] = horizons.map((hz) => {
    const idx = startIdx >= 0 ? startIdx + hz.offsetHrs : -1;
    if (idx < 0 || idx >= h.time.length) {
      return {
        id: hz.id,
        label: hz.label,
        timeLabelSriLanka: 'Data unavailable',
        waveHeightM: null,
        wavePeriodS: null,
        windSpeedKmh: null,
        windDirDeg: null,
        waveDeltaM: null,
        periodDeltaS: null,
        windDeltaKmh: null,
        trend: 'Unavailable',
        summary: 'Forecast horizon not available in response.',
      };
    }

    const rawIso = h.time[idx];
    const parsed = parseForecastTimestamp(rawIso, tz, offset);
    const timeLabelSriLanka = parsed.date && parsed.offsetKnown
      ? `${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', weekday: 'short', day: 'numeric', month: 'short' }).format(parsed.date)}, ${formatSriLankaTime(parsed.date)} IST`
      : rawIso.replace('T', ' ');

    const fWave = h.waveHeightM[idx] ?? null;
    const fPeriod = h.wavePeriodS[idx] ?? null;
    const fWind = h.windSpeedKmh[idx] ?? null;
    const fWindDir = h.windDirectionDeg[idx] ?? null;
    const comp = compareSnapshot(cur.waveHeightM, cur.wavePeriodS, cur.windSpeedKmh, fWave, fPeriod, fWind);

    return {
      id: hz.id,
      label: hz.label,
      timeLabelSriLanka,
      waveHeightM: fWave,
      wavePeriodS: fPeriod,
      windSpeedKmh: fWind,
      windDirDeg: fWindDir,
      waveDeltaM: isValidNum(cur.waveHeightM) && isValidNum(fWave) ? fWave - cur.waveHeightM : null,
      periodDeltaS: isValidNum(cur.wavePeriodS) && isValidNum(fPeriod) ? fPeriod - cur.wavePeriodS : null,
      windDeltaKmh: isValidNum(cur.windSpeedKmh) && isValidNum(fWind) ? fWind - cur.windSpeedKmh : null,
      trend: comp.trend,
      summary: comp.summary,
    };
  });

  // Overall near-term trend (favor +6h to +24h)
  const near = comparisons.slice(0, 3).filter((c) => c.trend !== 'Unavailable');
  let overallTrend: SurfForecastAnalysis['overallTrend'] = 'Unavailable';
  let overallTrendDetail = 'Not enough upcoming hourly forecast data to compare trends.';
  if (near.length > 0) {
    const imp = near.filter((c) => c.trend === 'Improving').length;
    const wor = near.filter((c) => c.trend === 'Worsening').length;
    if (imp > wor && wor === 0) {
      overallTrend = 'Improving';
      overallTrendDetail = 'Upcoming 6–24h forecast leans cleaner or more balanced compared to the current model step.';
    } else if (wor > imp && imp === 0) {
      overallTrend = 'Worsening';
      overallTrendDetail = 'Upcoming 6–24h forecast leans windier, choppier, or heavier than current model readings.';
    } else if (imp > 0 && wor > 0) {
      overallTrend = 'Mixed';
      overallTrendDetail = 'Upcoming 6–24h forecast shifts between improving and worsening windows—check the breakdown below.';
    } else {
      overallTrend = 'Steady';
      overallTrendDetail = 'Upcoming 6–24h forecast remains broadly comparable to current modeled conditions.';
    }
  }

  // 6. Data Transparency Inventory
  const transparency: SurfDataTransparencyItem[] = [
    {
      label: 'Marine wave & swell forecast (Open-Meteo)',
      available: forecast.sources.marine.status === 'available' && isValidNum(cur.waveHeightM),
      note:
        forecast.sources.marine.status === 'available'
          ? 'Model forecast (NOT live buoy sensor)'
          : forecast.sources.marine.error ?? 'Marine feed unavailable',
    },
    {
      label: 'Wind, gusts, rain & pressure forecast (Open-Meteo)',
      available: forecast.sources.weather.status === 'available' && isValidNum(cur.windSpeedKmh),
      note:
        forecast.sources.weather.status === 'available'
          ? 'Model forecast (NOT beach weather station)'
          : forecast.sources.weather.error ?? 'Weather feed unavailable',
    },
    {
      label: 'Hourly wave direction & period',
      available: h.wavePeriodS.some(isValidNum) && h.waveDirectionDeg.some(isValidNum),
      note: 'Used to rank upcoming surfing time windows',
    },
    {
      label: 'Ocean surface current velocity',
      available: isValidNum(cur.currentVelocityKmh),
      note: 'Coarse open-ocean model; does not detect rip currents',
    },
    {
      label: 'Astronomical tide height & chart',
      available: false,
      note: 'Not connected — check local Sri Lanka tide tables',
    },
    {
      label: 'Rip current, shark & reef hazard sensors',
      available: false,
      note: 'Not available via forecast APIs',
    },
    {
      label: 'Official lifeguard beach flags & surf cams',
      available: false,
      note: 'Verify directly on-site before entering the water',
    },
  ];

  const availableCount = transparency.filter((item) => item.available).length;

  return {
    spotName: spot.name,
    spotRegion: spot.region,
    isSriLanka,
    dataUpdatedSriLanka,
    modelTimeSriLanka,
    timezoneLabel,
    conditions,
    conditionsSummary,
    bestWindows,
    bestWindowsNote,
    difficulty,
    risks,
    overallTrend,
    overallTrendDetail,
    comparisons,
    transparency,
    availableCount,
    totalTrackedCount: transparency.length,
    missingCriticalFields,
  };
}
