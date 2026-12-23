import { AlertTriangle, CheckCircle2, Clock, Info, RefreshCw } from 'lucide-react';
import { DataClassification } from '../types/marine';
import { TranslationDictionary } from '../i18n/types';
import { formatTimestamp } from '../utils/marineMath';

interface DataLabelTextProps {
  classification: DataClassification;
  t: TranslationDictionary;
}

/**
 * Unboxed typographic data classification label (zero pill boxes).
 * Pairs explicit glyph + readable text + semantic color for accessibility.
 */
export function DataLabelText({ classification, t }: DataLabelTextProps) {
  const styles: Record<DataClassification, { color: string; prefix: string }> = {
    live: { color: 'text-[#0B7883]', prefix: '●' },
    latest: { color: 'text-[#0F4C81]', prefix: '●' },
    delayed: { color: 'text-amber-700', prefix: '◐' },
    forecast: { color: 'text-[#0F4C81]', prefix: '◆' },
    demo: { color: 'text-amber-800', prefix: '◇' },
    unavailable: { color: 'text-slate-600', prefix: '○' },
  };
  const cfg = styles[classification];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${cfg.color}`}>
      <span aria-hidden="true" className="text-[10px] leading-none">
        {cfg.prefix}
      </span>
      {t.labels[classification]}
    </span>
  );
}

interface SourceFooterLineProps {
  source: string;
  updatedAt?: string | null;
  modelTime?: string | null;
  classification: DataClassification;
  t: TranslationDictionary;
}

export function SourceFooterLine({
  source,
  updatedAt,
  modelTime,
  classification,
  t,
}: SourceFooterLineProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#526478]">
      <DataLabelText classification={classification} t={t} />
      <span aria-hidden="true">·</span>
      <span>
        {t.common.dataSource}: <strong className="font-medium text-[#0F1E30]">{source}</strong>
      </span>
      {updatedAt && (
        <>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3 h-3 shrink-0" />
            {t.common.lastUpdated}: <span className="metric-value">{formatTimestamp(updatedAt)}</span>
          </span>
        </>
      )}
      {modelTime && (
        <>
          <span aria-hidden="true">·</span>
          <span>
            {t.common.modelTime}: <span className="metric-value">{formatTimestamp(modelTime)}</span>
          </span>
        </>
      )}
    </div>
  );
}

interface NoticeCalloutProps {
  title: string;
  body: string;
  tone?: 'info' | 'caution' | 'danger' | 'neutral';
}

export function NoticeCallout({ title, body, tone = 'info' }: NoticeCalloutProps) {
  const map = {
    info: {
      wrap: 'bg-[#E8F4F6]/65 border-[#B6DCE1] text-[#0B3A4A]',
      icon: Info,
      iconColor: 'text-[#0B7883]',
    },
    caution: {
      wrap: 'bg-amber-50/90 border-amber-200 text-amber-950',
      icon: AlertTriangle,
      iconColor: 'text-amber-700',
    },
    danger: {
      wrap: 'bg-rose-50/90 border-rose-200 text-rose-950',
      icon: AlertTriangle,
      iconColor: 'text-rose-700',
    },
    neutral: {
      wrap: 'bg-slate-50 border-[#DCE4EC] text-[#0F1E30]',
      icon: CheckCircle2,
      iconColor: 'text-[#526478]',
    },
  }[tone];
  const Icon = map.icon;

  return (
    <div className={`border rounded-lg px-4 py-3.5 flex items-start gap-3 ${map.wrap}`} role="note">
      <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${map.iconColor}`} aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-semibold leading-snug">{title}</p>
        <p className="text-xs leading-relaxed mt-1 opacity-90">{body}</p>
      </div>
    </div>
  );
}

interface ErrorStateProps {
  title: string;
  message: string;
  retryLabel: string;
  onRetry: () => void;
}

export function ErrorState({ title, message, retryLabel, onRetry }: ErrorStateProps) {
  return (
    <div
      className="border border-rose-200 bg-rose-50/70 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-rose-950">{title}</p>
          <p className="text-xs text-rose-900/85 mt-1">{message}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-white border border-rose-200 text-rose-900 hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        {retryLabel}
      </button>
    </div>
  );
}

export function LoadingSkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-11 rounded-md bg-slate-200/70 animate-pulse" />
      ))}
    </div>
  );
}
