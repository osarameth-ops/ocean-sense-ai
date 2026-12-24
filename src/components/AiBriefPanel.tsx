import { useEffect, useRef, useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { EnvironmentalBriefResponse } from '../types/marine';
import { TranslationDictionary } from '../i18n/types';
import { requestEnvironmentalBrief } from '../services/oceanApi';
import { formatTimestamp } from '../utils/marineMath';

interface AiBriefPanelProps {
  mode: 'fishing' | 'surf' | 'safety';
  locationName: string;
  speciesName?: string;
  languageName: string;
  metrics: Record<string, number | null | undefined>;
  disabled?: boolean;
  t: TranslationDictionary;
}

export function AiBriefPanel({
  mode,
  locationName,
  speciesName,
  languageName,
  metrics,
  disabled = false,
  t,
}: AiBriefPanelProps) {
  const [loading, setLoading] = useState(false);
  const [brief, setBrief] = useState<EnvironmentalBriefResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notConfigured, setNotConfigured] = useState(false);
  const requestIdRef = useRef(0);

  const requestKey = `${mode}|${locationName}|${speciesName ?? ''}|${languageName}`;

  useEffect(() => {
    requestIdRef.current += 1;
    setLoading(false);
    setBrief(null);
    setError(null);
    setNotConfigured(false);
  }, [requestKey]);

  const handleGenerate = async () => {
    if (disabled) return;
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    setNotConfigured(false);
    try {
      const result = await requestEnvironmentalBrief({
        mode,
        locationName,
        speciesName,
        languageName,
        metrics,
      });
      if (reqId !== requestIdRef.current) return;
      setBrief(result);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      const code = (err as { code?: string } | null)?.code;
      if (code === 'NOT_CONFIGURED') {
        setNotConfigured(true);
      } else {
        setError(err instanceof Error ? err.message : 'Analysis unavailable.');
      }
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  };

  return (
    <section className="bg-white border border-[#DCE4EC] rounded-lg p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#0B1F3A] flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#0E9AA7]" />
            {t.common.aiBriefTitle}
          </h3>
          <p className="text-xs text-[#526478] mt-1">
            Synthesizes the currently fetched Open-Meteo model readings with scientific uncertainty notes.
          </p>
        </div>
        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading || disabled}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#0F4C81] text-white hover:bg-[#0B3A63] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {t.common.generatingBrief}
            </>
          ) : (
            t.common.generateBrief
          )}
        </button>
      </div>

      {notConfigured && (
        <div className="mt-4 text-xs text-[#526478] bg-slate-50 border border-[#DCE4EC] rounded-md px-3.5 py-2.5">
          <span className="font-semibold text-[#0B1F3A]">Integration not configured.</span>{' '}
          Optional AI environmental briefings are currently disabled. Live Open-Meteo forecasts remain active above.
        </div>
      )}

      {error && (
        <div className="mt-4 text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded-md px-3.5 py-2.5">
          {error}
        </div>
      )}

      {brief && (
        <div className="mt-4 pt-4 border-t border-[#DCE4EC]">
          <div className="space-y-2.5 text-sm leading-relaxed text-[#0F1E30]">
            {brief.summary
              .split(/\n+/)
              .filter(Boolean)
              .map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}
          </div>
          <p className="mt-3 text-xs text-[#526478]">
            Basis: {brief.sourceBasis} · Generated <span className="metric-value">{formatTimestamp(brief.generatedAt)}</span>
          </p>
        </div>
      )}
    </section>
  );
}
