import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  MarineForecastResponse,
  OceanLocation,
  SurfAiAnalysisResponse,
  UnitSystem,
} from '../types/marine';
import { TranslationDictionary } from '../i18n/types';
import { requestSurfAiAnalysis } from '../services/oceanApi';
import { degToCompass, formatSpeed, formatTimestamp, formatWaveHeight } from '../utils/marineMath';
import { analyzeSurfForecast, SurfFactorTone } from '../utils/surfAnalysis';

interface SurfAiAnalysisPanelProps {
  spot: OceanLocation;
  forecast: MarineForecastResponse | null;
  loading: boolean;
  units: UnitSystem;
  languageName: string;
  t: TranslationDictionary;
}

function toneTextClass(tone: SurfFactorTone): string {
  if (tone === 'favorable') return 'text-[#0B7883]';
  if (tone === 'caution') return 'text-rose-700';
  if (tone === 'moderate') return 'text-amber-700';
  return 'text-[#526478]';
}

function toneLabel(tone: SurfFactorTone): string {
  if (tone === 'favorable') return 'Favorable';
  if (tone === 'caution') return 'Caution';
  if (tone === 'moderate') return 'Moderate';
  return 'Unavailable';
}

function trendBadgeClass(trend: string): string {
  if (trend === 'Improving') return 'text-[#0B7883]';
  if (trend === 'Worsening') return 'text-rose-700';
  if (trend === 'Mixed') return 'text-amber-700';
  return 'text-[#526478]';
}

function TrendIcon({ trend }: { trend: string }) {
  if (trend === 'Improving') return <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />;
  if (trend === 'Worsening') return <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />;
  if (trend === 'Mixed') return <TrendingUp className="w-3.5 h-3.5 shrink-0" />;
  return <ArrowRight className="w-3.5 h-3.5 shrink-0" />;
}

function formatDeltaWave(deltaM: number | null, units: UnitSystem): string {
  if (deltaM === null || !Number.isFinite(deltaM)) return '—';
  const val = units === 'nautical' ? deltaM * 3.28084 : deltaM;
  const unit = units === 'nautical' ? 'ft' : 'm';
  const sign = val > 0.01 ? '+' : '';
  return `${sign}${val.toFixed(units === 'nautical' ? 1 : 2)} ${unit}`;
}

function formatDeltaSpeed(deltaKmh: number | null, units: UnitSystem): string {
  if (deltaKmh === null || !Number.isFinite(deltaKmh)) return '—';
  const val = units === 'nautical' ? deltaKmh * 0.539957 : deltaKmh;
  const unit = units === 'nautical' ? 'kn' : 'km/h';
  const sign = val > 0.1 ? '+' : '';
  return `${sign}${val.toFixed(1)} ${unit}`;
}

function formatDeltaPeriod(deltaS: number | null): string {
  if (deltaS === null || !Number.isFinite(deltaS)) return '—';
  const sign = deltaS > 0.05 ? '+' : '';
  return `${sign}${deltaS.toFixed(1)} s`;
}

export function SurfAiAnalysisPanel({
  spot,
  forecast,
  loading,
  units,
  languageName,
  t,
}: SurfAiAnalysisPanelProps) {
  const forecastMatchesSpot = useMemo(() => {
    if (!forecast) return false;
    return (
      Math.abs(forecast.coordinates.lat - spot.lat) < 0.02 &&
      Math.abs(forecast.coordinates.lon - spot.lon) < 0.02
    );
  }, [forecast, spot.lat, spot.lon]);

  const analysis = useMemo(() => {
    if (!forecast || !forecastMatchesSpot) return null;
    return analyzeSurfForecast(forecast, spot, units);
  }, [forecast, forecastMatchesSpot, spot, units]);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<SurfAiAnalysisResponse | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNotConfigured, setAiNotConfigured] = useState(false);
  const activeAbortRef = useRef<AbortController | null>(null);

  // Immediately clear stale AI summary whenever location, coordinates, or language change
  useEffect(() => {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    setAiResult(null);
    setAiError(null);
    setAiNotConfigured(false);
    setAiLoading(false);
  }, [spot.id, spot.lat, spot.lon, languageName]);

  useEffect(() => {
    return () => {
      if (activeAbortRef.current) activeAbortRef.current.abort();
    };
  }, []);

  const handleGenerateAiSummary = async () => {
    if (!forecast || !forecastMatchesSpot || !analysis || loading) return;

    if (activeAbortRef.current) activeAbortRef.current.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setAiLoading(true);
    setAiError(null);
    setAiNotConfigured(false);

    try {
      const cur = forecast.current;
      const result = await requestSurfAiAnalysis({
        locationName: spot.name,
        region: spot.region,
        breakType: spot.breakType,
        coastSide: spot.coastSide,
        languageName,
        modelTime: cur.modelTime,
        timezone: forecast.timezone,
        current: {
          waveHeightM: cur.waveHeightM,
          wavePeriodS: cur.wavePeriodS,
          waveDirectionDeg: cur.waveDirectionDeg,
          swellHeightM: cur.swellHeightM,
          swellPeriodS: cur.swellPeriodS,
          swellDirectionDeg: cur.swellDirectionDeg,
          windSpeedKmh: cur.windSpeedKmh,
          windDirectionDeg: cur.windDirectionDeg,
          windGustsKmh: cur.windGustsKmh,
          currentVelocityKmh: cur.currentVelocityKmh,
          airTempC: cur.airTempC,
          sstC: cur.sstC,
          precipitationMm: cur.precipitationMm,
          weatherCode: cur.weatherCode,
        },
        difficultyLevel: analysis.difficulty.level,
        overallTrend: analysis.overallTrend,
        bestWindows: analysis.bestWindows.map((w) => ({
          dateLabel: w.dateLabelSriLanka,
          timeRange: w.timeRangeSriLanka,
          waveRangeM: `${w.minWaveM.toFixed(2)}–${w.maxWaveM.toFixed(2)} m`,
          avgPeriodS: Number(w.avgPeriodS.toFixed(1)),
          avgWindKmh: w.avgWindKmh !== null ? Number(w.avgWindKmh.toFixed(1)) : null,
          rating: w.rating,
        })),
        riskTitles: analysis.risks.map((r) => `${r.severity}: ${r.title}`),
        comparisons: analysis.comparisons.map((c) => ({
          label: c.label,
          waveHeightM: c.waveHeightM !== null ? Number(c.waveHeightM.toFixed(2)) : null,
          wavePeriodS: c.wavePeriodS !== null ? Number(c.wavePeriodS.toFixed(1)) : null,
          windSpeedKmh: c.windSpeedKmh !== null ? Number(c.windSpeedKmh.toFixed(1)) : null,
          trend: c.trend,
        })),
        missingData: analysis.missingCriticalFields,
        signal: controller.signal,
      });

      if (!controller.signal.aborted) {
        setAiResult(result);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (err?.code === 'NOT_CONFIGURED') {
        setAiNotConfigured(true);
      } else {
        setAiError(err instanceof Error ? err.message : 'Unable to generate AI surf summary.');
      }
    } finally {
      if (activeAbortRef.current === controller) {
        setAiLoading(false);
        activeAbortRef.current = null;
      }
    }
  };

  if (loading && (!forecast || !forecastMatchesSpot)) {
    return (
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5">
        <div className="flex items-center gap-2 text-xs text-[#526478]">
          <Loader2 className="w-4 h-4 animate-spin text-[#0F4C81]" />
          Loading forecast data for AI Surf Analysis at {spot.name}…
        </div>
      </section>
    );
  }

  if (!forecast || !forecastMatchesSpot || !analysis) {
    return (
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5">
        <h2 className="text-base font-semibold text-[#0B1F3A]">AI Surf Analysis</h2>
        <p className="text-xs text-[#526478] mt-1">
          Forecast data is currently unavailable for {spot.name}. No measurements or surf times have
          been estimated. Please retry loading the forecast.
        </p>
      </section>
    );
  }

  const diffToneClasses =
    analysis.difficulty.tone === 'teal'
      ? 'bg-[#E8F4F6]/60 border-[#0E9AA7]/35 text-[#0B7883]'
      : analysis.difficulty.tone === 'rose'
        ? 'bg-rose-50 border-rose-200 text-rose-800'
        : analysis.difficulty.tone === 'amber'
          ? 'bg-amber-50 border-amber-200 text-amber-800'
          : 'bg-slate-50 border-[#DCE4EC] text-[#526478]';

  return (
    <div className="space-y-5" aria-label={`AI Surf Analysis for ${spot.name}`}>
      {/* Header Banner */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-[#DCE4EC]">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[#0B7883]">
              AI Surf Analysis · Model Forecast Interpretation
            </p>
            <h2 className="text-lg font-semibold text-[#0B1F3A] text-balance">
              {spot.name} — Conditions, Best Times &amp; Risk Outlook
            </h2>
            <p className="text-xs text-[#526478] leading-relaxed">
              {spot.region}
              {spot.country ? `, ${spot.country}` : ''}
              {' · '}
              Updated <span className="metric-value font-medium text-[#0F1E30]">{analysis.dataUpdatedSriLanka}</span>
              {' · '}
              Forecast data (not real-time sensor reading)
            </p>
          </div>
          <div className="text-left md:text-right shrink-0">
            <p className="text-[11px] text-[#526478]">Next 6–24h Trend</p>
            <p className={`text-sm font-semibold inline-flex items-center gap-1 mt-0.5 ${trendBadgeClass(analysis.overallTrend)}`}>
              <TrendIcon trend={analysis.overallTrend} />
              {analysis.overallTrend}
            </p>
            <p className="text-[11px] text-[#526478] mt-0.5 metric-value">
              Data coverage: {analysis.availableCount}/{analysis.totalTrackedCount} sources
            </p>
          </div>
        </div>

        {/* Section 1: AI Surf Conditions Analysis */}
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0B1F3A] flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#0F4C81]" />
              01. Surf Conditions Analysis
            </h3>
            <p className="text-xs text-[#526478] mt-1 leading-relaxed">
              {analysis.conditionsSummary}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {analysis.conditions.map((item) => (
              <div
                key={item.id}
                className="border border-[#DCE4EC] rounded-md p-3.5 bg-slate-50/50 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#526478]">{item.label}</span>
                  <span className={`text-[11px] font-semibold ${toneTextClass(item.tone)}`}>
                    {toneLabel(item.tone)}
                  </span>
                </div>
                <p className="metric-value text-base font-semibold text-[#0B1F3A]">{item.value}</p>
                {item.subvalue && (
                  <p className="metric-value text-[11px] text-[#526478]">{item.subvalue}</p>
                )}
                <p className="text-xs text-[#0F1E30] leading-relaxed pt-1">{item.explanation}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 2 & 3: Best Surfing Time + Skill Level */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Best Surfing Time */}
        <section className="xl:col-span-7 bg-white border border-[#DCE4EC] rounded-lg p-5 flex flex-col gap-3.5">
          <div>
            <h3 className="text-sm font-semibold text-[#0B1F3A] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#0E9AA7]" />
              02. Best Surfing Time (Sri Lankan Time · IST)
            </h3>
            <p className="text-xs text-[#526478] mt-1 leading-relaxed">
              {analysis.bestWindowsNote}
            </p>
          </div>

          {analysis.bestWindows.length > 0 ? (
            <div className="space-y-3">
              {analysis.bestWindows.map((win, idx) => (
                <article
                  key={win.id}
                  className="border border-[#DCE4EC] rounded-md p-3.5 bg-slate-50/50 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-medium text-[#526478]">
                        Window {idx + 1} · {win.daylightNote} · {win.hoursCount}h block
                      </p>
                      <p className="text-sm font-semibold text-[#0B1F3A] mt-0.5">
                        {win.dateLabelSriLanka}
                      </p>
                      <p className="metric-value text-xs font-semibold text-[#0F4C81]">
                        {win.timeRangeSriLanka}
                      </p>
                      {win.localTimeNote && (
                        <p className="text-[11px] text-[#526478] mt-0.5">{win.localTimeNote}</p>
                      )}
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        win.rating === 'Potentially Favorable' ? 'text-[#0B7883]' : 'text-amber-700'
                      }`}
                    >
                      {win.rating}
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[#DCE4EC] text-xs">
                    <div>
                      <dt className="text-[11px] text-[#526478]">Wave Height</dt>
                      <dd className="metric-value font-semibold text-[#0B1F3A]">
                        {formatWaveHeight(win.minWaveM, units)}–{formatWaveHeight(win.maxWaveM, units)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#526478]">Avg Period</dt>
                      <dd className="metric-value font-semibold text-[#0B1F3A]">
                        {win.avgPeriodS.toFixed(1)} s
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#526478]">Avg Wind</dt>
                      <dd className="metric-value font-semibold text-[#0B1F3A]">
                        {win.avgWindKmh !== null ? formatSpeed(win.avgWindKmh, units) : 'Unavailable'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#526478]">Direction</dt>
                      <dd className="metric-value font-medium text-[#0F1E30]">
                        {win.waveDirDeg !== null ? `W ${degToCompass(win.waveDirDeg)}` : 'W —'}
                        {' / '}
                        {win.windDirDeg !== null ? `Wd ${degToCompass(win.windDirDeg)}` : 'Wd —'}
                      </dd>
                    </div>
                  </dl>
                  <p className="text-xs text-[#526478]">{win.reason}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="border border-dashed border-[#CBD5E1] rounded-md p-4 text-xs text-[#526478] bg-slate-50/60 leading-relaxed">
              No suitable surfing windows were identified in the upcoming forecast hours with the
              available data. Check back after the next forecast update or inspect the hourly chart above.
            </div>
          )}
          <p className="text-[11px] text-[#526478] mt-auto pt-1">{analysis.timezoneLabel}</p>
        </section>

        {/* Skill Level & Safety Warnings */}
        <div className="xl:col-span-5 flex flex-col gap-5">
          {/* Section 3: Surfing Difficulty */}
          <section className="bg-white border border-[#DCE4EC] rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#0B1F3A]">
              03. Skill Level Suitability (Estimate)
            </h3>

            <div className={`border rounded-md p-3.5 ${diffToneClasses}`}>
              <p className="text-[11px] font-medium opacity-90">Estimated Difficulty</p>
              <p className="text-xl font-semibold mt-0.5">{analysis.difficulty.level}</p>
              <p className="text-xs mt-1 leading-relaxed">{analysis.difficulty.headline}</p>
            </div>

            <ul className="space-y-1.5 text-xs text-[#0F1E30] leading-relaxed list-disc pl-4">
              {analysis.difficulty.reasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>

            <p className="text-[11px] text-[#526478] pt-2 border-t border-[#DCE4EC] leading-relaxed">
              {analysis.difficulty.safetyDisclaimer}
            </p>
          </section>

          {/* Section 4: Safety Warnings & Environmental Risk Analysis */}
          <section className="bg-white border border-[#DCE4EC] rounded-lg p-5 space-y-3 flex-1">
            <h3 className="text-sm font-semibold text-[#0B1F3A] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-700" />
              04. Safety Warnings &amp; Risk Analysis
            </h3>

            {analysis.risks.length > 0 ? (
              <div className="space-y-2.5">
                {analysis.risks.map((risk) => (
                  <div
                    key={risk.id}
                    className={`border rounded-md p-3 text-xs space-y-1 ${
                      risk.severity === 'High Caution'
                        ? 'bg-rose-50 border-rose-200 text-rose-950'
                        : risk.severity === 'Moderate Caution'
                          ? 'bg-amber-50 border-amber-200 text-amber-950'
                          : 'bg-slate-50 border-[#DCE4EC] text-[#0F1E30]'
                    }`}
                  >
                    <p className="font-semibold flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        {risk.title}
                      </span>
                      <span className="text-[11px] shrink-0">{risk.severity}</span>
                    </p>
                    <p className="leading-relaxed">{risk.detail}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="border border-[#DCE4EC] rounded-md p-3 text-xs text-[#0F1E30] bg-slate-50/70 leading-relaxed">
                No elevated wave, strong wind, storm, or sudden-change warnings were triggered in the
                connected forecast model. This does <strong>not</strong> guarantee safe water conditions.
              </div>
            )}

            <div className="border border-amber-200 bg-amber-50 rounded-md p-3 text-xs text-amber-950 leading-relaxed">
              <strong className="font-semibold">Local hazards warning:</strong> Rip currents,
              submerged rocks, shallow coral reefs, shorebreak, and marine life may{' '}
              <strong>not</strong> be detected by forecast models. Never assume a beach is
              completely safe—always follow local lifeguards and official warnings (such as Sri
              Lanka Dept. of Meteorology at{' '}
              <a
                href="https://meteo.gov.lk/marine"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-medium"
              >
                meteo.gov.lk/marine
              </a>
              ).
            </div>
          </section>
        </div>
      </div>

      {/* Section 5: Forecast Comparison */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE4EC] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#0B1F3A]">
              05. Forecast Comparison (Now vs Upcoming Periods)
            </h3>
            <p className="text-xs text-[#526478] mt-0.5">{analysis.overallTrendDetail}</p>
          </div>
          <span
            className={`text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${trendBadgeClass(
              analysis.overallTrend
            )}`}
          >
            <TrendIcon trend={analysis.overallTrend} />
            Overall: {analysis.overallTrend}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[660px]">
            <thead>
              <tr className="bg-slate-50 border-b border-[#DCE4EC] text-[11px] font-semibold text-[#526478]">
                <th className="py-2.5 px-4">Period (IST)</th>
                <th className="py-2.5 px-3 text-right">Wave Height</th>
                <th className="py-2.5 px-3 text-right">Wave Period</th>
                <th className="py-2.5 px-3 text-right">Wind Speed</th>
                <th className="py-2.5 px-3">Outlook</th>
                <th className="py-2.5 px-4">Change Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE4EC] text-xs">
              <tr className="bg-[#EFF6FF]/40">
                <td className="py-2.5 px-4">
                  <p className="font-semibold text-[#0B1F3A]">Current Forecast</p>
                  <p className="metric-value text-[11px] text-[#526478]">
                    {analysis.modelTimeSriLanka}
                  </p>
                </td>
                <td className="py-2.5 px-3 text-right metric-value font-semibold text-[#0B1F3A]">
                  {formatWaveHeight(forecast.current.waveHeightM, units)}
                </td>
                <td className="py-2.5 px-3 text-right metric-value font-semibold text-[#0B1F3A]">
                  {forecast.current.wavePeriodS !== null
                    ? `${forecast.current.wavePeriodS.toFixed(1)} s`
                    : '—'}
                </td>
                <td className="py-2.5 px-3 text-right metric-value font-semibold text-[#0B1F3A]">
                  {formatSpeed(forecast.current.windSpeedKmh, units)}
                </td>
                <td className="py-2.5 px-3 font-medium text-[#526478]">Baseline</td>
                <td className="py-2.5 px-4 text-[#526478]">
                  Current model step used for comparison
                </td>
              </tr>
              {analysis.comparisons.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4">
                    <p className="font-semibold text-[#0B1F3A]">{row.label}</p>
                    <p className="metric-value text-[11px] text-[#526478]">
                      {row.timeLabelSriLanka}
                    </p>
                  </td>
                  <td className="py-2.5 px-3 text-right metric-value">
                    <p className="font-medium text-[#0B1F3A]">
                      {formatWaveHeight(row.waveHeightM, units)}
                    </p>
                    <p className="text-[11px] text-[#526478]">
                      {formatDeltaWave(row.waveDeltaM, units)}
                    </p>
                  </td>
                  <td className="py-2.5 px-3 text-right metric-value">
                    <p className="font-medium text-[#0B1F3A]">
                      {row.wavePeriodS !== null ? `${row.wavePeriodS.toFixed(1)} s` : '—'}
                    </p>
                    <p className="text-[11px] text-[#526478]">
                      {formatDeltaPeriod(row.periodDeltaS)}
                    </p>
                  </td>
                  <td className="py-2.5 px-3 text-right metric-value">
                    <p className="font-medium text-[#0B1F3A]">
                      {formatSpeed(row.windSpeedKmh, units)}
                    </p>
                    <p className="text-[11px] text-[#526478]">
                      {formatDeltaSpeed(row.windDeltaKmh, units)}
                    </p>
                  </td>
                  <td className={`py-2.5 px-3 font-semibold whitespace-nowrap ${trendBadgeClass(row.trend)}`}>
                    <span className="inline-flex items-center gap-1">
                      <TrendIcon trend={row.trend} />
                      {row.trend}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-[#0F1E30] leading-relaxed">{row.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 6: AI Environmental Summary */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0B1F3A] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#0E9AA7]" />
              06. AI Environmental Summary — {spot.name}
            </h3>
            <p className="text-xs text-[#526478] mt-1 leading-relaxed">
              Generates a plain-language summary of wave, wind, weather, positive conditions,
              risks, and safety recommendations strictly from the fetched forecast data for{' '}
              <strong>{spot.name}</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateAiSummary}
            disabled={aiLoading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#0F4C81] text-white hover:bg-[#0B3A63] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {aiLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {t.common.generatingBrief}
              </>
            ) : aiResult ? (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh AI Summary
              </>
            ) : (
              'Generate AI Surf Summary'
            )}
          </button>
        </div>

        {aiNotConfigured && (
          <div className="text-xs text-[#526478] bg-slate-50 border border-[#DCE4EC] rounded-md px-3.5 py-2.5 leading-relaxed">
            <span className="font-semibold text-[#0B1F3A]">Integration not configured.</span>{' '}
            Optional AI narrative summaries are currently unavailable. All forecast-based Surf
            Conditions, Best Times, Skill Level, Risk Analysis, and Comparison sections above remain
            active from Open-Meteo data.
          </div>
        )}

        {aiError && (
          <div
            role="alert"
            className="text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
          >
            <span>{aiError}</span>
            <button
              type="button"
              onClick={handleGenerateAiSummary}
              className="text-xs font-semibold underline cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {aiResult ? (
          <div className="pt-4 border-t border-[#DCE4EC] space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-medium text-[#0B1F3A] leading-relaxed">
                {aiResult.summary}
              </p>
              <p className="text-xs text-[#0F1E30] leading-relaxed">
                {aiResult.conditionsExplanation}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="border border-[#DCE4EC] rounded-md p-3.5 bg-slate-50/60 space-y-2">
                <h4 className="text-xs font-semibold text-[#0B7883] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  Positive Conditions
                </h4>
                {aiResult.positiveFactors.length > 0 ? (
                  <ul className="space-y-1.5 text-xs text-[#0F1E30] list-disc pl-4 leading-relaxed">
                    {aiResult.positiveFactors.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#526478]">None highlighted in current forecast.</p>
                )}
              </div>

              <div className="border border-[#DCE4EC] rounded-md p-3.5 bg-slate-50/60 space-y-2">
                <h4 className="text-xs font-semibold text-rose-700 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Possible Risks
                </h4>
                {aiResult.potentialRisks.length > 0 ? (
                  <ul className="space-y-1.5 text-xs text-[#0F1E30] list-disc pl-4 leading-relaxed">
                    {aiResult.potentialRisks.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#526478]">Always watch for rip currents and local hazards.</p>
                )}
              </div>

              <div className="border border-[#DCE4EC] rounded-md p-3.5 bg-slate-50/60 space-y-2">
                <h4 className="text-xs font-semibold text-[#0F4C81] flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  Recommendations
                </h4>
                {aiResult.recommendations.length > 0 ? (
                  <ul className="space-y-1.5 text-xs text-[#0F1E30] list-disc pl-4 leading-relaxed">
                    {aiResult.recommendations.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#526478]">Follow local lifeguards and official warnings.</p>
                )}
              </div>
            </div>

            <div className="space-y-1 pt-2 border-t border-[#DCE4EC] text-[11px] text-[#526478]">
              <p>{aiResult.limitationsNote}</p>
              <p>
                Location: <strong className="text-[#0B1F3A]">{aiResult.locationName}</strong> · Basis:{' '}
                {aiResult.sourceBasis} · Generated{' '}
                <span className="metric-value">{formatTimestamp(aiResult.generatedAt)}</span>
              </p>
            </div>
          </div>
        ) : (
          !aiLoading &&
          !aiError &&
          !aiNotConfigured && (
            <p className="text-xs text-[#526478] pt-3 border-t border-[#DCE4EC]">
              Click <strong>Generate AI Surf Summary</strong> to synthesize the latest forecast for{' '}
              <strong>{spot.name}</strong> into positives, risks, and recommendations. Switching
              locations clears any previous summary automatically.
            </p>
          )
        )}
      </section>

      {/* Section 7: Data Transparency */}
      <section className="bg-slate-50 border border-[#DCE4EC] rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#0B1F3A]">
              07. Data Transparency &amp; Limitations
            </h3>
            <p className="text-xs text-[#526478] mt-0.5 leading-relaxed">
              Source: Open-Meteo Marine &amp; Weather API · Classification:{' '}
              <strong className="text-[#0B1F3A]">Model Forecast</strong> (not real-time buoy or
              on-beach sensor measurements)
            </p>
          </div>
          <p className="text-[11px] text-[#526478] metric-value">
            Last updated: {analysis.dataUpdatedSriLanka}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {analysis.transparency.map((item) => (
            <div
              key={item.label}
              className="bg-white border border-[#DCE4EC] rounded-md px-3 py-2.5 space-y-0.5"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium text-[#0B1F3A] leading-snug">{item.label}</span>
                <span
                  className={`text-[11px] font-semibold shrink-0 ${
                    item.available ? 'text-[#0B7883]' : 'text-[#526478]'
                  }`}
                >
                  {item.available ? 'Available' : 'Unavailable'}
                </span>
              </div>
              <p className="text-[11px] text-[#526478] leading-snug">{item.note}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
