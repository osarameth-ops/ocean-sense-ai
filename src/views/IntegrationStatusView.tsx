import { useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import { DataProviderStatus, NavModuleId, ProviderRegistrySummary } from '../types/marine';
import { formatTimestamp } from '../utils/marineMath';
import { ErrorState, LoadingSkeletonRows } from '../components/DataMeta';

interface IntegrationStatusViewProps {
  providers: DataProviderStatus[];
  summary: ProviderRegistrySummary | null;
  updatedAt: string | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onNavigate: (moduleId: NavModuleId) => void;
}

type StatusFilter = 'all' | 'connected' | 'not_configured' | 'external_reference';

const STATUS_META: Record<
  DataProviderStatus['status'],
  { label: string; glyph: string; textClass: string }
> = {
  live: { label: 'Connected', glyph: '●', textClass: 'text-[#0B7883]' },
  configured: { label: 'Credential detected (pending pipeline)', glyph: '◐', textClass: 'text-amber-800' },
  not_configured: { label: 'Integration not configured', glyph: '○', textClass: 'text-[#526478]' },
  external_reference: { label: 'External reference', glyph: '◇', textClass: 'text-[#0F4C81]' },
  unavailable: { label: 'Unavailable', glyph: '×', textClass: 'text-rose-700' },
};

const SCOPE_LABELS: Record<'server' | 'client' | 'none', string> = {
  server: 'Server-side only (never exposed to browser)',
  client: 'Browser / client-side (no private secret)',
  none: 'No credentials required',
};

const WORKS_WITHOUT_KEYS = [
  { label: 'Marine & Weather Forecasts', detail: 'Open-Meteo waves, swell, SST, currents, wind, and 7-day forecasts' },
  { label: 'Interactive Maps & Seamarks', detail: 'OpenStreetMap & OpenSeaMap layers with Fishing Zone popups' },
  { label: 'Device GPS "My Location"', detail: 'On-demand browser geolocation and emergency coordinate sharing' },
  { label: 'Local Preferences & Saved Places', detail: 'Language, Metric/Nautical units, and saved locations via localStorage' },
];

export function IntegrationStatusView({
  providers,
  summary,
  updatedAt,
  loading,
  error,
  onRefresh,
  onNavigate,
}: IntegrationStatusViewProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');

  const computedSummary = useMemo<ProviderRegistrySummary>(() => {
    if (summary) return summary;
    return {
      total: providers.length,
      connected: providers.filter((p) => p.status === 'live').length,
      configuredPendingPipeline: providers.filter((p) => p.status === 'configured').length,
      notConfigured: providers.filter((p) => p.status === 'not_configured').length,
      externalReference: providers.filter((p) => p.status === 'external_reference').length,
      coreWorksWithoutKeys: true,
    };
  }, [providers, summary]);

  const filteredProviders = useMemo(() => {
    if (filter === 'all') return providers;
    if (filter === 'connected') return providers.filter((p) => p.status === 'live');
    if (filter === 'not_configured') {
      return providers.filter((p) => p.status === 'not_configured' || p.status === 'configured');
    }
    return providers.filter((p) => p.status === 'external_reference');
  }, [filter, providers]);

  const filterButtons: Array<{ id: StatusFilter; label: string; count: number }> = [
    { id: 'all', label: 'All services', count: computedSummary.total },
    { id: 'connected', label: 'Connected', count: computedSummary.connected },
    {
      id: 'not_configured',
      label: 'Optional / unconfigured',
      count: computedSummary.notConfigured + computedSummary.configuredPendingPipeline,
    },
    { id: 'external_reference', label: 'External reference', count: computedSummary.externalReference },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#0F4C81]">Platform Configuration &amp; Transparency</p>
          <h1 className="text-2xl font-semibold text-[#0B1F3A] tracking-tight mt-1">
            Integration Status
          </h1>
          <p className="text-sm text-[#526478] mt-1 max-w-2xl leading-relaxed">
            See which marine data services are active right now and which optional integrations are
            not configured. No external API keys are required for the core website to run.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-white border border-[#DCE4EC] text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh status
        </button>
      </header>

      {error && (
        <ErrorState
          title="Unable to check integration status"
          message={error}
          retryLabel="Try again"
          onRetry={onRefresh}
        />
      )}

      {/* Summary Strip */}
      <section aria-label="Integration summary">
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#DCE4EC] rounded-lg overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-[#DCE4EC]">
          <div className="p-4">
            <p className="text-xs text-[#526478]">Connected &amp; active</p>
            <p className="metric-value text-2xl font-semibold text-[#0B7883] mt-1">
              {loading && providers.length === 0 ? '—' : computedSummary.connected}
            </p>
            <p className="text-[11px] text-[#526478] mt-1">Ready with zero setup</p>
          </div>
          <div className="p-4">
            <p className="text-xs text-[#526478]">Optional / not configured</p>
            <p className="metric-value text-2xl font-semibold text-[#0B1F3A] mt-1">
              {loading && providers.length === 0
                ? '—'
                : computedSummary.notConfigured + computedSummary.configuredPendingPipeline}
            </p>
            <p className="text-[11px] text-[#526478] mt-1">Site loads normally without them</p>
          </div>
          <div className="p-4">
            <p className="text-xs text-[#526478]">External reference</p>
            <p className="metric-value text-2xl font-semibold text-[#0F4C81] mt-1">
              {loading && providers.length === 0 ? '—' : computedSummary.externalReference}
            </p>
            <p className="text-[11px] text-[#526478] mt-1">Official links checked manually</p>
          </div>
          <div className="p-4 bg-slate-50/70">
            <p className="text-xs text-[#526478]">Mandatory external keys</p>
            <p className="metric-value text-2xl font-semibold text-[#0B1F3A] mt-1">0</p>
            <p className="text-[11px] text-[#526478] mt-1">
              {updatedAt ? `Checked ${formatTimestamp(updatedAt)}` : 'All integrations optional'}
            </p>
          </div>
        </div>
      </section>

      {/* Core Features Working Without Keys */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0B1F3A] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0E9AA7] shrink-0" />
              Core features active without API keys
            </h2>
            <p className="text-xs text-[#526478] mt-1">
              Copernicus, Global Fishing Watch, AISStream, Gemini, and Firebase are all optional.
              Missing credentials never block the website.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="text-xs font-semibold text-[#0F4C81] hover:text-[#0B3A63] whitespace-nowrap cursor-pointer"
          >
            Back to Overview
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-[#DCE4EC]">
          {WORKS_WITHOUT_KEYS.map((item) => (
            <div key={item.label} className="space-y-1">
              <p className="text-xs font-semibold text-[#0F1E30]">{item.label}</p>
              <p className="text-[11px] text-[#526478] leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Filter Controls & Service Registry */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE4EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#0B1F3A]">Connected &amp; Optional Services</h2>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter integrations">
            {filterButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                  filter === btn.id
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-[#0F1E30] border-[#DCE4EC] hover:bg-slate-50'
                }`}
              >
                {btn.label} <span className="metric-value opacity-75 ms-1">{btn.count}</span>
              </button>
            ))}
          </div>
        </div>

        {loading && providers.length === 0 ? (
          <div className="p-5">
            <LoadingSkeletonRows rows={4} />
          </div>
        ) : filteredProviders.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#526478]">
            No integrations match this filter.
          </div>
        ) : (
          <div className="divide-y divide-[#DCE4EC]">
            {filteredProviders.map((provider) => {
              const meta = STATUS_META[provider.status] ?? STATUS_META.unavailable;
              const scopeText = provider.configScope ? SCOPE_LABELS[provider.configScope] : 'No credentials required';
              return (
                <article
                  key={provider.id}
                  className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs"
                >
                  <div className="lg:col-span-5 space-y-1.5">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <a
                        href={provider.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-semibold text-[#0B1F3A] hover:text-[#0F4C81] inline-flex items-center gap-1"
                      >
                        {provider.name}
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                      <span className="text-[11px] font-medium text-[#526478]">
                        {provider.optional === false ? 'Core open feed' : 'Optional'}
                      </span>
                    </div>
                    <p className="text-[#526478]">{provider.category}</p>
                    <p className={`font-semibold inline-flex items-center gap-1.5 pt-0.5 ${meta.textClass}`}>
                      <span aria-hidden="true" className="text-[10px]">
                        {meta.glyph}
                      </span>
                      {meta.label}
                    </p>
                    {provider.friendlyStatusNote && (
                      <p className="text-[11px] text-[#0F1E30] leading-relaxed">
                        {provider.friendlyStatusNote}
                      </p>
                    )}
                  </div>

                  <div className="lg:col-span-4 space-y-1.5 text-[#526478]">
                    <p>
                      <span className="font-medium text-[#0F1E30]">Credential scope: </span>
                      {scopeText}
                    </p>
                    {provider.envVarName && (
                      <p>
                        <span className="font-medium text-[#0F1E30]">Variable name: </span>
                        <code className="font-mono text-[10px] text-[#0F1E30] bg-slate-100 px-1.5 py-0.5 rounded">
                          {provider.envVarName}
                        </code>
                      </p>
                    )}
                    {provider.usedIn && provider.usedIn.length > 0 && (
                      <p>
                        <span className="font-medium text-[#0F1E30]">Used in: </span>
                        {provider.usedIn.join(', ')}
                      </p>
                    )}
                  </div>

                  <div className="lg:col-span-3 space-y-1.5 text-[#526478]">
                    <p>
                      <span className="font-medium text-[#0F1E30]">Updates: </span>
                      {provider.updateCadence}
                    </p>
                    <p className="leading-relaxed">
                      <span className="font-medium text-[#0F1E30]">Note: </span>
                      {provider.limitations}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Security Architecture Note */}
      <section className="bg-slate-50 border border-[#DCE4EC] rounded-lg p-5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#0F4C81] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="text-xs text-[#526478] space-y-1 leading-relaxed">
          <p className="font-semibold text-[#0B1F3A]">Credential &amp; Privacy Safeguards</p>
          <p>
            Private tokens (Gemini, Copernicus Marine, Global Fishing Watch, and AISStream) are read
            only on the server runtime and are never exposed through browser{' '}
            <code className="font-mono text-[11px] text-[#0F1E30]">VITE_</code> variables or API
            responses. This page shows connection status only—never secret values—and does not ask
            you to enter API keys in the browser.
          </p>
        </div>
      </section>
    </div>
  );
}
