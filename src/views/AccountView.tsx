import { FormEvent, useState } from 'react';
import { Globe, Trash2, User } from 'lucide-react';
import { LanguageCode, LocalProfile, SavedPlace, UnitSystem } from '../types/marine';
import { TranslationDictionary } from '../i18n/types';
import { SUPPORTED_LANGUAGES } from '../i18n';
import { formatCoord, formatTimestamp } from '../utils/marineMath';
import { NoticeCallout } from '../components/DataMeta';
import { ConfirmRemoveSavedModal } from '../components/SavedLocationDetailsModal';

interface AccountViewProps {
  t: TranslationDictionary;
  language: LanguageCode;
  onChangeLanguage: (code: LanguageCode) => void;
  units: UnitSystem;
  onChangeUnits: (u: UnitSystem) => void;
  profile: LocalProfile | null;
  onSaveProfile: (profile: LocalProfile | null) => void;
  savedPlaces: SavedPlace[];
  onRemoveSaved: (id: string) => void;
  onOpenIntegrations?: () => void;
}

const EXPANSION_ROADMAP = [
  { area: 'Admin Dashboard & Provider Control', state: 'Architecture planned (Phase 5+)' },
  { area: 'International Coastal Catalogues', state: 'Open-Meteo global search already live' },
  { area: 'Firebase Auth & Cloud Sync', state: 'Optional; zero-cost localStorage active now' },
  { area: 'Satellite Chlorophyll-a & Thermal Fronts', state: 'Awaiting Copernicus Marine / NOAA setup' },
  { area: 'Compatible Sonar Hardware Drivers', state: 'Coming soon — Web Bluetooth / NMEA bridge' },
  { area: 'AIS Coastal Vessel Layer', state: 'Awaiting AISStream API & licensing review' },
];

export function AccountView({
  t,
  language,
  onChangeLanguage,
  units,
  onChangeUnits,
  profile,
  onSaveProfile,
  savedPlaces,
  onRemoveSaved,
  onOpenIntegrations,
}: AccountViewProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [role, setRole] = useState<LocalProfile['role']>(profile?.role ?? 'fisher');
  const [homeRegion, setHomeRegion] = useState(profile?.homeRegion ?? 'Southern Province, Sri Lanka');
  const [pendingRemovePlace, setPendingRemovePlace] = useState<SavedPlace | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) return;
    onSaveProfile({
      displayName: trimmed.slice(0, 60),
      role,
      homeRegion: homeRegion.trim().slice(0, 80) || 'Sri Lanka',
      createdAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-medium text-[#0F4C81]">Workspace & Expansion Readiness</p>
        <h1 className="text-2xl font-semibold text-[#0B1F3A] tracking-tight mt-1">
          {t.account.title}
        </h1>
        <p className="text-sm text-[#526478] mt-1">{t.account.subtitle}</p>
      </header>

      <NoticeCallout
        title="Optional Cloud Accounts (Firebase)"
        body={t.account.firebaseNote}
        tone="info"
      />

      {onOpenIntegrations && (
        <div className="flex justify-end -mt-3">
          <button
            type="button"
            onClick={onOpenIntegrations}
            className="text-xs font-semibold text-[#0F4C81] hover:text-[#0B3A63] cursor-pointer"
          >
            View Integration Status →
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Local Profile */}
        <section className="lg:col-span-6 bg-white border border-[#DCE4EC] rounded-lg p-5">
          <h2 className="text-base font-semibold text-[#0B1F3A] flex items-center gap-2">
            <User className="w-4 h-4 text-[#0F4C81]" />
            {t.account.profileTitle}
          </h2>
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div>
              <label htmlFor="acc-name" className="block text-xs font-medium text-[#526478] mb-1">
                Display name
              </label>
              <input
                id="acc-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Kasun Perera"
                className="w-full px-3 py-2 text-sm border border-[#DCE4EC] rounded-md bg-white text-[#0F1E30]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="acc-role" className="block text-xs font-medium text-[#526478] mb-1">
                  Primary marine activity
                </label>
                <select
                  id="acc-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as LocalProfile['role'])}
                  className="w-full px-3 py-2 text-xs border border-[#DCE4EC] rounded-md bg-white text-[#0F1E30]"
                >
                  <option value="fisher">Fishing</option>
                  <option value="surfer">Surfing</option>
                  <option value="skipper">Small Boat / Skipper</option>
                  <option value="swimmer">Beach / Swimming</option>
                  <option value="researcher">Marine Research</option>
                </select>
              </div>
              <div>
                <label htmlFor="acc-region" className="block text-xs font-medium text-[#526478] mb-1">
                  Home region
                </label>
                <input
                  id="acc-region"
                  type="text"
                  value={homeRegion}
                  onChange={(e) => setHomeRegion(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#DCE4EC] rounded-md bg-white text-[#0F1E30]"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium bg-[#0F4C81] text-white rounded-md hover:bg-[#0B3A63] cursor-pointer"
              >
                {t.account.createLocalProfile}
              </button>
              {profile && (
                <button
                  type="button"
                  onClick={() => {
                    onSaveProfile(null);
                    setDisplayName('');
                  }}
                  className="px-4 py-2 text-xs font-medium bg-white border border-[#DCE4EC] text-rose-700 rounded-md hover:bg-rose-50 cursor-pointer"
                >
                  {t.account.signOutLocal}
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Language & Units */}
        <section className="lg:col-span-6 bg-white border border-[#DCE4EC] rounded-lg p-5">
          <h2 className="text-base font-semibold text-[#0B1F3A] flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0E9AA7]" />
            {t.account.preferences}
          </h2>
          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="acc-lang" className="block text-xs font-medium text-[#526478] mb-1.5">
                Interface language (supports Arabic RTL, Sinhala & Tamil)
              </label>
              <select
                id="acc-lang"
                value={language}
                onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
                className="w-full px-3 py-2 text-sm border border-[#DCE4EC] rounded-md bg-white text-[#0F1E30]"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nativeName} — {lang.englishName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <p className="text-xs font-medium text-[#526478] mb-1.5">Measurement units</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeUnits('metric')}
                  className={`px-3 py-2 text-xs font-medium rounded-md border cursor-pointer ${
                    units === 'metric'
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-[#0F1E30] border-[#DCE4EC] hover:bg-slate-50'
                  }`}
                >
                  {t.common.unitsMetric}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeUnits('nautical')}
                  className={`px-3 py-2 text-xs font-medium rounded-md border cursor-pointer ${
                    units === 'nautical'
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-[#0F1E30] border-[#DCE4EC] hover:bg-slate-50'
                  }`}
                >
                  {t.common.unitsNautical}
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Saved Places */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5">
        <h2 className="text-base font-semibold text-[#0B1F3A]">{t.account.savedLocations}</h2>
        {savedPlaces.length === 0 ? (
          <p className="text-xs text-[#526478] mt-2">
            No saved locations yet. Save a fishing zone, surf break, beach, or GPS waypoint from any module.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-[#DCE4EC]">
            {savedPlaces.map((item) => (
              <div key={item.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-[#0B1F3A]">{item.name}</p>
                  <p className="text-[#526478] metric-value mt-0.5">
                    {item.category}
                    {item.region ? ` · ${item.region}` : ''} · {formatCoord(item.lat, 'lat')},{' '}
                    {formatCoord(item.lon, 'lon')} · Saved {formatTimestamp(item.savedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingRemovePlace(item)}
                  className="inline-flex items-center gap-1 text-rose-700 hover:text-rose-900 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t.common.remove}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Cost Control & Expansion Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-6 bg-white border border-[#DCE4EC] rounded-lg p-5">
          <h2 className="text-base font-semibold text-[#0B1F3A]">{t.account.costControl}</h2>
          <ul className="mt-3 space-y-2 text-xs text-[#526478] leading-relaxed list-disc ps-4">
            <li>Open-Meteo Marine, Weather, and Geocoding APIs run free with no key for non-commercial prototyping.</li>
            <li>OpenStreetMap and OpenSeaMap tiles are free at prototype scale; high-traffic production requires commercial or self-hosted tiles.</li>
            <li>Gemini environmental briefings use server-side keys with free-tier limits; heavy traffic requires billed usage.</li>
            <li>Copernicus Marine, Global Fishing Watch, and AISStream remain optional and require provider accounts/terms acceptance.</li>
            <li>No paid subscription processing is implemented in this prototype.</li>
          </ul>
        </section>

        <section className="lg:col-span-6 bg-white border border-[#DCE4EC] rounded-lg p-5">
          <h2 className="text-base font-semibold text-[#0B1F3A]">{t.account.roadmapTitle}</h2>
          <dl className="mt-3 divide-y divide-[#DCE4EC] text-xs">
            {EXPANSION_ROADMAP.map((row) => (
              <div key={row.area} className="py-2 flex items-center justify-between gap-3">
                <dt className="font-medium text-[#0F1E30]">{row.area}</dt>
                <dd className="text-[#526478] text-right">{row.state}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {pendingRemovePlace && (
        <ConfirmRemoveSavedModal
          place={pendingRemovePlace}
          onCancel={() => setPendingRemovePlace(null)}
          onConfirm={() => {
            onRemoveSaved(pendingRemovePlace.id);
            setPendingRemovePlace(null);
          }}
        />
      )}
    </div>
  );
}
