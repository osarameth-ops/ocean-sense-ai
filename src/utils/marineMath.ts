import { BatchMarineItem, FishSpeciesProfile, SwimSafetyStatus, UnitSystem } from '../types/marine';

const COMPASS_POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

export function degToCompass(deg: number | null | undefined): string {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return '—';
  const norm = ((deg % 360) + 360) % 360;
  return COMPASS_POINTS[Math.round(norm / 22.5) % 16];
}

export function formatSpeed(kmh: number | null | undefined, units: UnitSystem): string {
  if (kmh === null || kmh === undefined || !Number.isFinite(kmh)) return '—';
  if (units === 'nautical') return `${(kmh * 0.539957).toFixed(1)} kn`;
  return `${kmh.toFixed(1)} km/h`;
}

export function formatWaveHeight(m: number | null | undefined, units: UnitSystem): string {
  if (m === null || m === undefined || !Number.isFinite(m)) return '—';
  if (units === 'nautical') return `${(m * 3.28084).toFixed(1)} ft`;
  return `${m.toFixed(2)} m`;
}

export function formatTemp(c: number | null | undefined): string {
  if (c === null || c === undefined || !Number.isFinite(c)) return '—';
  return `${c.toFixed(1)} °C`;
}

export function formatDistance(km: number, units: UnitSystem): string {
  if (units === 'nautical') return `${(km * 0.539957).toFixed(2)} nm`;
  return `${km.toFixed(2)} km`;
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Unavailable';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCoord(val: number, axis: 'lat' | 'lon'): string {
  const dir = axis === 'lat' ? (val >= 0 ? 'N' : 'S') : (val >= 0 ? 'E' : 'W');
  return `${Math.abs(val).toFixed(4)}° ${dir}`;
}

export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function initialBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return ((toDeg(Math.atan2(y, x)) % 360) + 360) % 360;
}

export function wmoWeatherLabel(code: number | null | undefined): string {
  if (code === null || code === undefined) return 'Unavailable';
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code <= 48) return 'Haze / Fog';
  if (code <= 55) return 'Light drizzle';
  if (code <= 65) return 'Rain showers';
  if (code <= 82) return 'Passing rain';
  if (code >= 95) return 'Thunderstorm risk';
  return 'Variable sky';
}

export type FactorStatus = 'favorable' | 'moderate' | 'caution' | 'unavailable';

export interface FishingFactorBreakdown {
  id: 'sst' | 'wave' | 'current' | 'wind' | 'chlorophyll' | 'fronts';
  label: string;
  status: FactorStatus;
  statusText: string;
  detail: string;
  includedInEstimate: boolean;
}

export interface FishingEnvironmentalEvaluation {
  label: 'Favorable conditions' | 'Moderate conditions' | 'Challenging sea state' | 'Data unavailable';
  tone: 'teal' | 'amber' | 'slate' | 'rose';
  hasActualData: boolean;
  availableCount: number;
  favorableCount: number;
  sstMatch: 'Within typical range' | 'Outside typical range' | 'Unavailable';
  seaStateNote: string;
  currentNote: string;
  windNote: string;
  dataCoverage: string;
  summaryReason: string;
  factors: FishingFactorBreakdown[];
}

export function evaluateFishingEnvironment(
  item: Pick<BatchMarineItem, 'sstC' | 'waveHeightM' | 'windSpeedKmh' | 'windGustsKmh' | 'currentVelocityKmh'>,
  species: FishSpeciesProfile
): FishingEnvironmentalEvaluation {
  const hasSst = item.sstC !== null && Number.isFinite(item.sstC);
  const hasWave = item.waveHeightM !== null && Number.isFinite(item.waveHeightM);
  const hasCurrent = item.currentVelocityKmh !== null && Number.isFinite(item.currentVelocityKmh);
  const hasWind = item.windSpeedKmh !== null && Number.isFinite(item.windSpeedKmh);

  const hasActualData = hasSst || hasWave || hasCurrent || hasWind;

  if (!hasActualData) {
    return {
      label: 'Data unavailable',
      tone: 'slate',
      hasActualData: false,
      availableCount: 0,
      favorableCount: 0,
      sstMatch: 'Unavailable',
      seaStateNote: 'Wave forecast unavailable',
      currentNote: 'Ocean current unavailable',
      windNote: 'Wind forecast unavailable',
      dataCoverage: '0 of 4 Open-Meteo forecast layers available · Chlorophyll & fronts unavailable',
      summaryReason: 'No actual marine or weather model measurements were returned for this zone.',
      factors: [
        {
          id: 'sst',
          label: 'Sea Surface Temperature',
          status: 'unavailable',
          statusText: 'Data unavailable',
          detail: `Target range: ${species.preferredSstMinC}–${species.preferredSstMaxC} °C`,
          includedInEstimate: false,
        },
        {
          id: 'wave',
          label: 'Wave Height & Sea State',
          status: 'unavailable',
          statusText: 'Data unavailable',
          detail: `Reference max wave: ${species.preferredMaxWaveM.toFixed(1)} m`,
          includedInEstimate: false,
        },
        {
          id: 'current',
          label: 'Ocean Currents',
          status: 'unavailable',
          statusText: 'Data unavailable',
          detail: 'Surface circulation data not received',
          includedInEstimate: false,
        },
        {
          id: 'wind',
          label: 'Wind Conditions',
          status: 'unavailable',
          statusText: 'Data unavailable',
          detail: 'Wind speed and gusts not received',
          includedInEstimate: false,
        },
        {
          id: 'chlorophyll',
          label: 'Chlorophyll-a Concentration',
          status: 'unavailable',
          statusText: 'Data unavailable',
          detail: 'Integration not configured — optional satellite chlorophyll-a layer',
          includedInEstimate: false,
        },
        {
          id: 'fronts',
          label: 'Thermal & Ocean Fronts',
          status: 'unavailable',
          statusText: 'Data unavailable',
          detail: 'High-resolution SST gradient rasters are not connected',
          includedInEstimate: false,
        },
      ],
    };
  }

  let available = 0;
  let favorable = 0;
  const factors: FishingFactorBreakdown[] = [];

  let sstMatch: FishingEnvironmentalEvaluation['sstMatch'] = 'Unavailable';
  let sstFactorStatus: FactorStatus = 'unavailable';
  if (hasSst && item.sstC !== null) {
    available++;
    if (item.sstC >= species.preferredSstMinC && item.sstC <= species.preferredSstMaxC) {
      sstMatch = 'Within typical range';
      sstFactorStatus = 'favorable';
      favorable++;
    } else {
      sstMatch = 'Outside typical range';
      sstFactorStatus = 'moderate';
    }
  }
  factors.push({
    id: 'sst',
    label: 'Sea Surface Temperature',
    status: sstFactorStatus,
    statusText: sstMatch,
    detail: hasSst
      ? `Model ${item.sstC?.toFixed(1)} °C vs typical ${species.commonName} range (${species.preferredSstMinC}–${species.preferredSstMaxC} °C)`
      : `Typical range: ${species.preferredSstMinC}–${species.preferredSstMaxC} °C`,
    includedInEstimate: hasSst,
  });

  let seaStateNote = 'Wave height unavailable';
  let waveFactorStatus: FactorStatus = 'unavailable';
  if (hasWave && item.waveHeightM !== null) {
    available++;
    if (item.waveHeightM > 2.6) {
      seaStateNote = 'Rough sea state exceeding typical small-craft limits';
      waveFactorStatus = 'caution';
    } else if (item.waveHeightM <= species.preferredMaxWaveM) {
      seaStateNote = 'Within manageable small-craft wave envelope';
      waveFactorStatus = 'favorable';
      favorable++;
    } else {
      seaStateNote = 'Elevated wave height for small vessels';
      waveFactorStatus = 'moderate';
    }
  }
  factors.push({
    id: 'wave',
    label: 'Wave Height & Sea State',
    status: waveFactorStatus,
    statusText:
      waveFactorStatus === 'favorable'
        ? 'Manageable'
        : waveFactorStatus === 'caution'
          ? 'Rough sea state'
          : waveFactorStatus === 'moderate'
            ? 'Elevated swell'
            : 'Data unavailable',
    detail: hasWave
      ? `Model ${item.waveHeightM?.toFixed(2)} m vs reference limit (${species.preferredMaxWaveM.toFixed(1)} m)`
      : 'Wave height reading missing from Open-Meteo Marine response',
    includedInEstimate: hasWave,
  });

  let currentNote = 'Current speed unavailable';
  let currentFactorStatus: FactorStatus = 'unavailable';
  if (hasCurrent && item.currentVelocityKmh !== null) {
    available++;
    if (item.currentVelocityKmh >= 0.4 && item.currentVelocityKmh <= 3.5) {
      currentNote = 'Moderate circulation may help transport forage';
      currentFactorStatus = 'favorable';
      favorable++;
    } else if (item.currentVelocityKmh > 3.5) {
      currentNote = 'Strong surface current; exercise vessel caution';
      currentFactorStatus = 'caution';
    } else {
      currentNote = 'Weak surface circulation (lower mixing signal)';
      currentFactorStatus = 'moderate';
    }
  }
  factors.push({
    id: 'current',
    label: 'Ocean Currents',
    status: currentFactorStatus,
    statusText:
      currentFactorStatus === 'favorable'
        ? 'Moderate drift'
        : currentFactorStatus === 'caution'
          ? 'Strong current'
          : currentFactorStatus === 'moderate'
            ? 'Weak drift'
            : 'Data unavailable',
    detail: currentNote,
    includedInEstimate: hasCurrent,
  });

  let windNote = 'Wind speed unavailable';
  let windFactorStatus: FactorStatus = 'unavailable';
  const windElevated = hasWind && item.windSpeedKmh !== null && item.windSpeedKmh > 32;
  const gustElevated = item.windGustsKmh !== null && item.windGustsKmh !== undefined && item.windGustsKmh > 42;
  if (hasWind && item.windSpeedKmh !== null) {
    available++;
    if (windElevated || gustElevated) {
      windNote = 'Strong wind/gusts forecast; challenging offshore operation';
      windFactorStatus = 'caution';
    } else if (item.windSpeedKmh <= 22) {
      windNote = 'Light to moderate wind favorable for surface observation';
      windFactorStatus = 'favorable';
      favorable++;
    } else {
      windNote = 'Fresh breeze; monitor choppy wind waves offshore';
      windFactorStatus = 'moderate';
    }
  }
  factors.push({
    id: 'wind',
    label: 'Wind Conditions',
    status: windFactorStatus,
    statusText:
      windFactorStatus === 'favorable'
        ? 'Light / moderate'
        : windFactorStatus === 'caution'
          ? 'Strong wind'
          : windFactorStatus === 'moderate'
            ? 'Fresh breeze'
            : 'Data unavailable',
    detail: windNote,
    includedInEstimate: hasWind,
  });

  factors.push({
    id: 'chlorophyll',
    label: 'Chlorophyll-a Concentration',
    status: 'unavailable',
    statusText: 'Data unavailable',
    detail: 'Integration not configured — optional satellite chlorophyll-a layer excluded from estimate',
    includedInEstimate: false,
  });

  factors.push({
    id: 'fronts',
    label: 'Thermal & Ocean Fronts',
    status: 'unavailable',
    statusText: 'Data unavailable',
    detail: 'Not included in estimate — gridded SST gradient front rasters are not connected',
    includedInEstimate: false,
  });

  if (windElevated || gustElevated || (hasWave && item.waveHeightM !== null && item.waveHeightM > 2.6)) {
    return {
      label: 'Challenging sea state',
      tone: 'rose',
      hasActualData: true,
      availableCount: available,
      favorableCount: favorable,
      sstMatch,
      seaStateNote,
      currentNote,
      windNote,
      dataCoverage: `${available} of 4 Open-Meteo layers available · Chlorophyll & fronts unavailable`,
      summaryReason: 'Forecast wind or wave height exceeds typical safe small-vessel comfort thresholds.',
      factors,
    };
  }

  if (favorable >= 3 && available >= 3) {
    return {
      label: 'Favorable conditions',
      tone: 'teal',
      hasActualData: true,
      availableCount: available,
      favorableCount: favorable,
      sstMatch,
      seaStateNote,
      currentNote,
      windNote,
      dataCoverage: `${available} of 4 Open-Meteo layers available · Chlorophyll & fronts unavailable`,
      summaryReason: `${favorable} of ${available} available environmental model factors align with ${species.commonName} thresholds.`,
      factors,
    };
  }

  if (favorable >= 2 && available === 2) {
    return {
      label: 'Favorable conditions',
      tone: 'teal',
      hasActualData: true,
      availableCount: available,
      favorableCount: favorable,
      sstMatch,
      seaStateNote,
      currentNote,
      windNote,
      dataCoverage: `${available} of 4 Open-Meteo layers available · Chlorophyll & fronts unavailable`,
      summaryReason: 'Available forecast factors align, though some ocean layers are missing.',
      factors,
    };
  }

  return {
    label: 'Moderate conditions',
    tone: 'amber',
    hasActualData: true,
    availableCount: available,
    favorableCount: favorable,
    sstMatch,
    seaStateNote,
    currentNote,
    windNote,
    dataCoverage: `${available} of 4 Open-Meteo layers available · Chlorophyll & fronts unavailable`,
    summaryReason: `Mixed environmental signals (${favorable} of ${available} available factors favorable) for ${species.commonName}.`,
    factors,
  };
}

export function evaluateSurfSuitability(
  waveHeightM: number | null,
  wavePeriodS: number | null,
  windSpeedKmh: number | null
): { label: string; detail: string; tone: 'teal' | 'amber' | 'rose' | 'slate' } {
  if (waveHeightM === null || wavePeriodS === null) {
    return {
      label: 'Data unavailable',
      detail: 'Wave height or period missing from the model feed.',
      tone: 'slate',
    };
  }
  if (waveHeightM >= 2.6 || (windSpeedKmh !== null && windSpeedKmh >= 38)) {
    return {
      label: 'Heavy / Experienced only',
      detail: 'Elevated swell energy or strong winds forecast. Verify local beach conditions before paddling out.',
      tone: 'rose',
    };
  }
  if (waveHeightM >= 0.8 && waveHeightM <= 2.1 && wavePeriodS >= 10 && (windSpeedKmh === null || windSpeedKmh < 24)) {
    return {
      label: 'Potentially clean swell window',
      detail: 'Consistent period with moderate wind forecast. Local reef/sandbar shape and tide will dictate wave quality.',
      tone: 'teal',
    };
  }
  if (waveHeightM < 0.6) {
    return {
      label: 'Small / Gentle surf',
      detail: 'Low modeled swell energy; often suited to longboards or beginners depending on local exposure.',
      tone: 'amber',
    };
  }
  return {
    label: 'Mixed / Moderate conditions',
    detail: 'Moderate swell and/or wind chop forecast. Check break shelter and wind direction.',
    tone: 'amber',
  };
}

export function evaluateSwimStatus(
  waveHeightM: number | null,
  windSpeedKmh: number | null,
  currentVelocityKmh: number | null,
  weatherCode: number | null
): { status: SwimSafetyStatus; reason: string } {
  if (waveHeightM === null && windSpeedKmh === null && currentVelocityKmh === null) {
    return {
      status: 'unavailable',
      reason: 'Model wave, wind, and current readings are currently unavailable. Check on-site warnings.',
    };
  }

  const thunderstorm = weatherCode !== null && weatherCode >= 95;
  const highWaves = waveHeightM !== null && waveHeightM >= 1.6;
  const strongCurrent = currentVelocityKmh !== null && currentVelocityKmh >= 2.2;
  const strongWind = windSpeedKmh !== null && windSpeedKmh >= 28;

  if (thunderstorm || highWaves || strongCurrent || strongWind) {
    const reasons: string[] = [];
    if (thunderstorm) reasons.push('thunderstorm risk in weather model');
    if (highWaves) reasons.push(`elevated waves (${waveHeightM?.toFixed(2)} m)`);
    if (strongCurrent) reasons.push(`stronger surface current (${currentVelocityKmh?.toFixed(1)} km/h)`);
    if (strongWind) reasons.push(`gusty wind (${windSpeedKmh?.toFixed(1)} km/h)`);
    return {
      status: 'caution',
      reason: `Exercise caution due to forecast ${reasons.join(', ')}. Official beach warnings and rip-current feeds are not connected.`,
    };
  }

  return {
    status: 'no_current_warning',
    reason:
      'No current warning found in the connected forecast sources. This does NOT mean the beach is completely safe — rip currents, marine life, and local advisories are not monitored here.',
  };
}

export function downloadFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
