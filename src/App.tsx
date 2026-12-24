import { useCallback, useEffect, useState } from 'react';
import {
  Anchor,
  Compass,
  Fish,
  Globe2,
  LayoutDashboard,
  Menu,
  Plug,
  Radio,
  ShieldCheck,
  User,
  Waves,
  WifiOff,
  X,
} from 'lucide-react';
import {
  BatchMarineItem,
  DataProviderStatus,
  LanguageCode,
  MarineForecastResponse,
  NavModuleId,
  OceanLocation,
  ProviderRegistrySummary,
} from './types/marine';
import { DEFAULT_LOCATION, FISHING_ZONES } from './data/sriLankaCatalog';
import { getDictionary, getLanguageDir, SUPPORTED_LANGUAGES } from './i18n';
import { useOceanStorage } from './hooks/useOceanStorage';
import { fetchBatchMarine, fetchMarineForecast, fetchProviders } from './services/oceanApi';
import { DashboardView } from './views/DashboardView';
import { FishFinderView } from './views/FishFinderView';
import { SonarView } from './views/SonarView';
import { NavigationView } from './views/NavigationView';
import { SurfForecastView } from './views/SurfForecastView';
import { SwimSafetyView } from './views/SwimSafetyView';
import { OceanIntelligenceView } from './views/OceanIntelligenceView';
import { IntegrationStatusView } from './views/IntegrationStatusView';
import { AccountView } from './views/AccountView';

export default function App() {
  const {
    language,
    setLanguage,
    units,
    setUnits,
    savedPlaces,
    toggleSavedPlace,
    removeSavedPlace,
    isPlaceSaved,
    profile,
    setProfile,
  } = useOceanStorage();

  const t = getDictionary(language);
  const dir = getLanguageDir(language);
  const activeLanguageMeta =
    SUPPORTED_LANGUAGES.find((l) => l.code === language) ?? SUPPORTED_LANGUAGES[0];

  const [activeModule, setActiveModule] = useState<NavModuleId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const [selectedLocation, setSelectedLocation] = useState<OceanLocation>(DEFAULT_LOCATION);
  const [forecastDays, setForecastDays] = useState<number>(7);

  const [forecast, setForecast] = useState<MarineForecastResponse | null>(null);
  const [forecastLoading, setForecastLoading] = useState<boolean>(true);
  const [forecastError, setForecastError] = useState<string | null>(null);

  const [batchItems, setBatchItems] = useState<BatchMarineItem[]>([]);
  const [batchFetchedAt, setBatchFetchedAt] = useState<string | null>(null);
  const [batchLoading, setBatchLoading] = useState<boolean>(true);
  const [batchError, setBatchError] = useState<string | null>(null);

  const [providers, setProviders] = useState<DataProviderStatus[]>([]);
  const [providerSummary, setProviderSummary] = useState<ProviderRegistrySummary | null>(null);
  const [providersUpdatedAt, setProvidersUpdatedAt] = useState<string | null>(null);
  const [providersLoading, setProvidersLoading] = useState<boolean>(true);
  const [providersError, setProvidersError] = useState<string | null>(null);

  // Apply RTL/LTR and language code at document root
  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = language;
  }, [dir, language]);

  // Network offline detection
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Escape closes mobile drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadSelectedForecast = useCallback(
    (loc: OceanLocation, days: number, signal?: AbortSignal) => {
      setForecastLoading(true);
      setForecastError(null);
      fetchMarineForecast(loc.lat, loc.lon, days, signal)
        .then((data) => {
          setForecast(data);
          setForecastLoading(false);
        })
        .catch((err) => {
          if (err?.name === 'AbortError') return;
          setForecastError(err instanceof Error ? err.message : 'Unable to fetch marine forecast.');
          setForecastLoading(false);
        });
    },
    []
  );

  const loadBatchZones = useCallback((signal?: AbortSignal) => {
    setBatchLoading(true);
    setBatchError(null);
    fetchBatchMarine(
      FISHING_ZONES.map((z) => ({ id: z.id, lat: z.lat, lon: z.lon })),
      signal
    )
      .then((res) => {
        setBatchItems(res.items);
        setBatchFetchedAt(res.fetchedAt);
        setBatchLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setBatchError(err instanceof Error ? err.message : 'Unable to fetch regional ocean readings.');
        setBatchLoading(false);
      });
  }, []);

  const loadProviders = useCallback((signal?: AbortSignal) => {
    setProvidersLoading(true);
    setProvidersError(null);
    fetchProviders(signal)
      .then((res) => {
        setProviders(res.providers);
        setProviderSummary(res.summary ?? null);
        setProvidersUpdatedAt(res.updatedAt);
        setProvidersLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setProvidersError(
          err instanceof Error ? err.message : 'Unable to check integration status.'
        );
        setProvidersLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadSelectedForecast(selectedLocation, forecastDays, controller.signal);
    return () => controller.abort();
  }, [selectedLocation, forecastDays, loadSelectedForecast]);

  useEffect(() => {
    const controller = new AbortController();
    loadBatchZones(controller.signal);
    loadProviders(controller.signal);
    return () => controller.abort();
  }, [loadBatchZones, loadProviders]);

  const navItems: Array<{
    id: NavModuleId;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'fish-finder', label: t.nav.fishFinder, icon: Fish },
    { id: 'sonar', label: t.nav.sonar, icon: Radio },
    { id: 'navigation', label: t.nav.navigation, icon: Compass },
    { id: 'surf', label: t.nav.surf, icon: Waves },
    { id: 'swim-safety', label: t.nav.swimSafety, icon: ShieldCheck },
    { id: 'intelligence', label: t.nav.intelligence, icon: Globe2 },
    { id: 'integrations', label: t.nav.integrations, icon: Plug },
    { id: 'account', label: t.nav.account, icon: User },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeModule)?.label ?? t.nav.dashboard;

  const handleNavigate = (moduleId: NavModuleId) => {
    setActiveModule(moduleId);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex bg-[#F4F7FA] text-[#0F1E30]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[252px] shrink-0 bg-[#0B1F3A] text-white sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-white/10">
          <div className="w-8 h-8 rounded-lg bg-[#0E9AA7] flex items-center justify-center shrink-0">
            <Anchor className="w-4 h-4 text-white" aria-hidden="true" />
          </div>
          <span className="font-semibold tracking-tight text-sm whitespace-nowrap">
            {t.brand}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0F4C81] text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0 opacity-90" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-[11px] text-slate-300/90 leading-relaxed">
          <p className="font-medium text-white">Sri Lanka MVP</p>
          <p className="mt-0.5 opacity-80">{t.tagline}</p>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#071527]/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[272px] max-w-[85vw] bg-[#0B1F3A] text-white h-full flex flex-col shadow-xl z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-[#0E9AA7] flex items-center justify-center">
                  <Anchor className="w-3.5 h-3.5 text-white" />
                </div>
                <span className="text-sm font-semibold">{t.brand}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={t.common.closeMenu}
                className="p-2 text-slate-200 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1" aria-label="Mobile navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-3 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0F4C81] text-white'
                        : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean One-Row Top Bar */}
        <header className="h-14 lg:h-16 bg-white border-b border-[#DCE4EC] px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t.common.openMenu}
              className="lg:hidden p-2 -ms-2 text-[#0B1F3A] hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-semibold text-sm text-[#0B1F3A] truncate whitespace-nowrap">
              {activeNavLabel}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setUnits(units === 'metric' ? 'nautical' : 'metric')}
              className="hidden sm:inline-flex items-center px-3 py-1.5 text-xs font-medium border border-[#DCE4EC] rounded-md text-[#0B1F3A] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Toggle Metric / Nautical units"
            >
              {units === 'metric' ? 'm · km/h' : 'ft · kn'}
            </button>
            <label htmlFor="global-lang" className="sr-only">
              Select language
            </label>
            <select
              id="global-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="px-2.5 py-1.5 text-xs font-medium border border-[#DCE4EC] rounded-md bg-white text-[#0B1F3A] max-w-[130px] sm:max-w-[160px] cursor-pointer"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeName}
                </option>
              ))}
            </select>
          </div>
        </header>

        {/* Offline Banner */}
        {isOffline && (
          <div
            role="status"
            className="bg-amber-100 border-b border-amber-300 px-4 sm:px-6 py-2 text-xs text-amber-950 flex items-center gap-2"
          >
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>{t.common.offlineBanner}</span>
          </div>
        )}

        {/* Active Module Viewport */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activeModule === 'dashboard' && (
            <DashboardView
              t={t}
              units={units}
              selectedLocation={selectedLocation}
              onSelectLocation={setSelectedLocation}
              forecast={forecast}
              forecastLoading={forecastLoading}
              forecastError={forecastError}
              onRetryForecast={() => loadSelectedForecast(selectedLocation, forecastDays)}
              batchItems={batchItems}
              providers={providers}
              onNavigate={handleNavigate}
            />
          )}

          {activeModule === 'fish-finder' && (
            <FishFinderView
              t={t}
              units={units}
              languageName={activeLanguageMeta.englishName}
              batchItems={batchItems}
              batchFetchedAt={batchFetchedAt}
              batchLoading={batchLoading}
              batchError={batchError}
              onRetryBatch={() => loadBatchZones()}
              providers={providers}
              savedPlaces={savedPlaces}
              onToggleSave={toggleSavedPlace}
              onRemoveSave={removeSavedPlace}
              isPlaceSaved={isPlaceSaved}
            />
          )}

          {activeModule === 'sonar' && <SonarView t={t} />}

          {activeModule === 'navigation' && (
            <NavigationView
              t={t}
              units={units}
              onToggleSave={toggleSavedPlace}
            />
          )}

          {activeModule === 'surf' && (
            <SurfForecastView
              t={t}
              units={units}
              languageName={activeLanguageMeta.englishName}
              onToggleSave={toggleSavedPlace}
              isPlaceSaved={isPlaceSaved}
            />
          )}

          {activeModule === 'swim-safety' && (
            <SwimSafetyView
              t={t}
              units={units}
              languageName={activeLanguageMeta.englishName}
              onToggleSave={toggleSavedPlace}
              isPlaceSaved={isPlaceSaved}
            />
          )}

          {activeModule === 'intelligence' && (
            <OceanIntelligenceView
              t={t}
              units={units}
              batchItems={batchItems}
              batchFetchedAt={batchFetchedAt}
              batchLoading={batchLoading}
              batchError={batchError}
              onRetryBatch={() => loadBatchZones()}
              providers={providers}
              forecastDays={forecastDays}
              onChangeForecastDays={setForecastDays}
            />
          )}

          {activeModule === 'integrations' && (
            <IntegrationStatusView
              providers={providers}
              summary={providerSummary}
              updatedAt={providersUpdatedAt}
              loading={providersLoading}
              error={providersError}
              onRefresh={() => loadProviders()}
              onNavigate={handleNavigate}
            />
          )}

          {activeModule === 'account' && (
            <AccountView
              t={t}
              language={language}
              onChangeLanguage={setLanguage}
              units={units}
              onChangeUnits={setUnits}
              profile={profile}
              onSaveProfile={setProfile}
              savedPlaces={savedPlaces}
              onRemoveSaved={removeSavedPlace}
              onOpenIntegrations={() => handleNavigate('integrations')}
            />
          )}
        </main>

        {/* Quiet Safety Footer */}
        <footer className="border-t border-[#DCE4EC] bg-white px-4 sm:px-6 lg:px-8 py-4 mt-8">
          <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#526478]">
            <p>{t.footer.disclaimer}</p>
            <p className="whitespace-nowrap">{t.footer.rights}</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
