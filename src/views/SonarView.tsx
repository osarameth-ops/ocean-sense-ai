import { useState } from 'react';
import { Bluetooth, Radio, Wifi } from 'lucide-react';
import { TranslationDictionary } from '../i18n/types';
import { NoticeCallout } from '../components/DataMeta';

interface SonarViewProps {
  t: TranslationDictionary;
}

const PROTOCOL_MATRIX = [
  {
    name: 'Web Bluetooth (BLE Sonar Pods)',
    status: 'Architecture planned',
    limitation: 'Supported mainly on Chromium browsers (Android/Desktop Chrome & Edge). Not supported on iOS Safari.',
    hardware: 'Compatible Bluetooth Low Energy fish-finders exposing documented GATT services.',
  },
  {
    name: 'Wi-Fi Local Gateway / NMEA 0183 / 2000',
    status: 'Coming soon',
    limitation: 'Requires local boat Wi-Fi bridge (Signal K or NMEA-to-WebSocket) and browser mixed-content handling.',
    hardware: 'Garmin, Lowrance, Raymarine, Furuno MFDs via documented gateways.',
  },
  {
    name: 'Vendor Cloud / Documented Partner APIs',
    status: 'Not configured',
    limitation: 'Requires official manufacturer API approval, OAuth credentials, and data licensing.',
    hardware: 'Cloud-synced transducer logs and bathymetry exports.',
  },
];

export function SonarView({ t }: SonarViewProps) {
  const [btResult, setBtResult] = useState<string | null>(null);

  const hasWebBluetooth =
    typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  const hasWebSerial =
    typeof navigator !== 'undefined' && 'serial' in navigator;
  const isSecureContext =
    typeof window !== 'undefined' && window.isSecureContext;

  const handleCheckBluetooth = async () => {
    if (!hasWebBluetooth) {
      setBtResult(
        'Web Bluetooth is not supported in this browser. On iPhone/iPad Safari or Firefox, external sonar pairing requires a companion Wi-Fi gateway or vendor web export.'
      );
      return;
    }
    try {
      const bt = (navigator as any).bluetooth;
      const available = await bt.getAvailability();
      setBtResult(
        available
          ? 'Browser reports Bluetooth hardware is available. No certified sonar device profile is connected yet — Coming soon.'
          : 'Bluetooth adapter appears unavailable or permission is restricted on this device.'
      );
    } catch {
      setBtResult(
        'Bluetooth capability check was blocked by browser permissions or embedded frame policy.'
      );
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-medium text-[#0F4C81]">Hardware Interface Architecture</p>
        <h1 className="text-2xl font-semibold text-[#0B1F3A] tracking-tight mt-1">
          {t.sonar.title}
        </h1>
        <p className="text-sm text-[#526478] mt-1">{t.sonar.subtitle}</p>
      </header>

      <NoticeCallout
        title={t.sonar.statusDisconnected}
        body={t.sonar.comingSoonBanner}
        tone="neutral"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Empty Honest Sonar Readout Card */}
        <section className="lg:col-span-7 bg-white border border-[#DCE4EC] rounded-lg overflow-hidden flex flex-col">
          <div className="relative h-48 bg-[#0B1F3A]">
            <img
              src="/src/assets/images/marine_research_vessel_1797937892487.jpg"
              alt="Coastal marine survey equipment overlooking calm deep blue water"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-75"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#071527]/90 via-[#0B1F3A]/45 to-transparent" />
            <div className="absolute bottom-4 inset-x-5 text-white">
              <p className="text-xs text-[#7DD3DC] font-medium">Real-time transducer feed</p>
              <h2 className="text-lg font-semibold mt-0.5">{t.sonar.noReadingsTitle}</h2>
            </div>
          </div>
          <div className="p-6 flex-1 flex flex-col justify-between gap-4">
            <p className="text-sm text-[#526478] leading-relaxed">{t.sonar.noReadingsBody}</p>
            <div className="grid grid-cols-3 border-t border-[#DCE4EC] pt-4 text-center">
              <div>
                <p className="text-[11px] text-[#526478]">Depth</p>
                <p className="metric-value text-lg font-semibold text-[#526478] mt-1">— —</p>
              </div>
              <div className="border-x border-[#DCE4EC]">
                <p className="text-[11px] text-[#526478]">Water temp (probe)</p>
                <p className="metric-value text-lg font-semibold text-[#526478] mt-1">— —</p>
              </div>
              <div>
                <p className="text-[11px] text-[#526478]">Bottom echo</p>
                <p className="metric-value text-lg font-semibold text-[#526478] mt-1">Offline</p>
              </div>
            </div>
          </div>
        </section>

        {/* Browser Capability Check */}
        <section className="lg:col-span-5 bg-white border border-[#DCE4EC] rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#0B1F3A]">{t.sonar.browserCheckHeading}</h2>
            <p className="text-xs text-[#526478] mt-1">
              Honest feature detection in your current browser session.
            </p>
            <dl className="mt-4 divide-y divide-[#DCE4EC] text-xs">
              <div className="py-3 flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2 text-[#0F1E30]">
                  <Bluetooth className="w-4 h-4 text-[#0F4C81]" />
                  Web Bluetooth API
                </dt>
                <dd className="font-medium text-[#526478]">
                  {hasWebBluetooth ? 'API present' : 'Not supported'}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2 text-[#0F1E30]">
                  <Radio className="w-4 h-4 text-[#0F4C81]" />
                  Web Serial (NMEA USB)
                </dt>
                <dd className="font-medium text-[#526478]">
                  {hasWebSerial ? 'API present' : 'Not supported'}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2 text-[#0F1E30]">
                  <Wifi className="w-4 h-4 text-[#0F4C81]" />
                  Secure HTTPS Context
                </dt>
                <dd className="font-medium text-[#0B7883]">
                  {isSecureContext ? 'Verified' : 'Required for BLE'}
                </dd>
              </div>
            </dl>

            {btResult && (
              <div className="mt-4 p-3 rounded-md bg-slate-50 border border-[#DCE4EC] text-xs text-[#0F1E30] leading-relaxed">
                {btResult}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCheckBluetooth}
            className="mt-5 w-full px-4 py-2.5 text-xs font-medium rounded-md bg-[#0F4C81] text-white hover:bg-[#0B3A63] transition-colors cursor-pointer"
          >
            {t.sonar.requestBluetooth}
          </button>
        </section>
      </div>

      {/* Compatibility Matrix */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE4EC]">
          <h2 className="text-base font-semibold text-[#0B1F3A]">{t.sonar.compatibilityHeading}</h2>
        </div>
        <div className="divide-y divide-[#DCE4EC]">
          {PROTOCOL_MATRIX.map((row) => (
            <div key={row.name} className="p-5 grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
              <div className="md:col-span-4">
                <p className="text-sm font-semibold text-[#0B1F3A]">{row.name}</p>
                <p className="text-[#526478] mt-1">{row.status}</p>
              </div>
              <div className="md:col-span-4 text-[#0F1E30] leading-relaxed">
                <span className="font-medium text-[#526478] block mb-0.5">Target hardware</span>
                {row.hardware}
              </div>
              <div className="md:col-span-4 text-[#526478] leading-relaxed">
                <span className="font-medium text-[#0F1E30] block mb-0.5">Browser & device limits</span>
                {row.limitation}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
