import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Compass,
  Copy,
  ExternalLink,
  Loader2,
  LocateFixed,
  MessageCircle,
  MessageSquare,
  Phone,
  Share2,
  X,
} from 'lucide-react';
import { MarineForecastResponse, SavedPlace, UnitSystem } from '../types/marine';
import { TranslationDictionary } from '../i18n/types';
import { EMERGENCY_CONTACTS, HARBOR_WAYPOINTS } from '../data/sriLankaCatalog';
import { fetchMarineForecast } from '../services/oceanApi';
import {
  degToCompass,
  formatCoord,
  formatDistance,
  formatSpeed,
  formatTimestamp,
  formatWaveHeight,
  haversineDistanceKm,
  initialBearingDeg,
} from '../utils/marineMath';
import { NoticeCallout, SourceFooterLine } from '../components/DataMeta';
import { OceanMap, OceanMapMarker, OceanMapUserPosition } from '../components/OceanMap';

interface NavigationViewProps {
  t: TranslationDictionary;
  units: UnitSystem;
  onToggleSave: (place: Omit<SavedPlace, 'savedAt'>) => void;
}

const PRIORITY_SOS_NUMBERS = new Set(['106', '105', '119', '112', '110', '117']);

function sanitizePhoneForSms(raw: string): string {
  const trimmed = raw.trim();
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return hasLeadingPlus ? `+${digits}` : digits;
}

function sanitizePhoneForWhatsApp(raw: string): string {
  return raw.replace(/\D/g, '');
}

function isValidRecipient(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function buildGoogleMapsUrl(lat: number, lon: number): string {
  const q = `${lat.toFixed(6)},${lon.toFixed(6)}`;
  return `https://www.google.com/maps?q=${encodeURIComponent(q)}`;
}

function buildEmergencyLocationMessage(pos: OceanMapUserPosition, note: string): string {
  const mapsUrl = buildGoogleMapsUrl(pos.lat, pos.lon);
  const lines = [
    'OCEAN SENSE AI — Emergency GPS Location',
    `Latitude: ${formatCoord(pos.lat, 'lat')} (${pos.lat.toFixed(5)})`,
    `Longitude: ${formatCoord(pos.lon, 'lon')} (${pos.lon.toFixed(5)})`,
  ];
  if (pos.accuracy && Number.isFinite(pos.accuracy)) {
    lines.push(`Reported Accuracy: ±${Math.round(pos.accuracy)} m`);
  }
  if (pos.timestamp) {
    lines.push(`GPS Fix Time: ${formatTimestamp(pos.timestamp)}`);
  }
  if (note.trim()) {
    lines.push(`Note: ${note.trim().slice(0, 140)}`);
  }
  lines.push(`Google Maps: ${mapsUrl}`);
  return lines.join('\n');
}

export function NavigationView({ t, units, onToggleSave }: NavigationViewProps) {
  const [fromId, setFromId] = useState(HARBOR_WAYPOINTS[3].id); // Galle
  const [toId, setToId] = useState(HARBOR_WAYPOINTS[4].id); // Mirissa
  const [speedKnots, setSpeedKnots] = useState(8);

  const [userPos, setUserPos] = useState<OceanMapUserPosition | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  // Sharing state (strictly manual, user-initiated, never auto-sent)
  const [recipientInput, setRecipientInput] = useState('');
  const [userNote, setUserNote] = useState('');
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [shareGpsLoading, setShareGpsLoading] = useState(false);
  const [shareNeedsTapGesture, setShareNeedsTapGesture] = useState(false);
  const [copied, setCopied] = useState(false);

  // Separate SOS assistance panel (never pretends to auto-contact services)
  const [sosOpen, setSosOpen] = useState(false);
  const [sosCopied, setSosCopied] = useState(false);
  const [dialFeedback, setDialFeedback] = useState<string | null>(null);
  const [sharePreviewOpen, setSharePreviewOpen] = useState(false);

  const shareSectionRef = useRef<HTMLDivElement | null>(null);

  const [routeForecast, setRouteForecast] = useState<MarineForecastResponse | null>(null);

  const fromWp = HARBOR_WAYPOINTS.find((h) => h.id === fromId) ?? HARBOR_WAYPOINTS[0];
  const toWp = HARBOR_WAYPOINTS.find((h) => h.id === toId) ?? HARBOR_WAYPOINTS[1];

  const distanceKm = haversineDistanceKm(fromWp.lat, fromWp.lon, toWp.lat, toWp.lon);
  const bearingDeg = initialBearingDeg(fromWp.lat, fromWp.lon, toWp.lat, toWp.lon);
  const speedKmh = Math.max(1, speedKnots * 1.852);
  const etaHours = distanceKm / speedKmh;
  const etaHrsWhole = Math.floor(etaHours);
  const etaMins = Math.round((etaHours - etaHrsWhole) * 60);

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    const controller = new AbortController();
    fetchMarineForecast(fromWp.lat, fromWp.lon, 2, controller.signal)
      .then(setRouteForecast)
      .catch(() => setRouteForecast(null));
    return () => controller.abort();
  }, [fromWp.lat, fromWp.lon]);

  useEffect(() => {
    if (!sosOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSosOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sosOpen]);

  const handleRequestGps = () => {
    setGpsError(null);
    setShareFeedback(null);

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsError(
        'Location requires a secure HTTPS connection. Please open this website over HTTPS to request your device GPS coordinates.'
      );
      return;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError(
        'Your browser does not support GPS location. Try opening this page in a modern Chrome, Safari, Edge, or Firefox browser.'
      );
      return;
    }

    setGpsLoading(true);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserPos({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined,
          timestamp: new Date(pos.timestamp || Date.now()).toISOString(),
        });
        setGpsLoading(false);
        setGpsError(null);
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            'Location permission was denied. Allow location access in your browser settings and tap Request GPS Location again.'
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsError(
            'Your GPS location is currently unavailable. Check that Location Services / GPS is turned on for your device and try again.'
          );
        } else if (err.code === err.TIMEOUT) {
          setGpsError(
            'Finding your location timed out. Move near an open sky or window, check your signal, and tap Request GPS Location again.'
          );
        } else {
          setGpsError('Unable to determine your GPS position right now. Please try again.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 }
    );
  };

  // Exact Google Maps URL & message strictly derived from actual device GPS coordinates
  const googleMapsUrl = useMemo(() => {
    if (!userPos) return null;
    return buildGoogleMapsUrl(userPos.lat, userPos.lon);
  }, [userPos]);

  const shareMessage = useMemo(() => {
    if (!userPos) return '';
    return buildEmergencyLocationMessage(userPos, userNote);
  }, [userPos, userNote]);

  const recipientValid = isValidRecipient(recipientInput);
  // WhatsApp & SMS open with the pre-filled message immediately once real GPS exists;
  // if user enters a recipient number, it pre-fills that chat/contact too.
  const whatsappUrl = useMemo(() => {
    if (!userPos || !shareMessage) return null;
    const digits = recipientValid ? sanitizePhoneForWhatsApp(recipientInput) : '';
    return `https://wa.me/${digits}?text=${encodeURIComponent(shareMessage)}`;
  }, [userPos, recipientValid, recipientInput, shareMessage]);

  const smsUrl = useMemo(() => {
    if (!userPos || !shareMessage) return null;
    const cleanPhone = recipientValid ? sanitizePhoneForSms(recipientInput) : '';
    return `sms:${cleanPhone}?body=${encodeURIComponent(shareMessage)}`;
  }, [userPos, recipientValid, recipientInput, shareMessage]);

  const formatGpsErrorMessage = (err: GeolocationPositionError): string => {
    if (err.code === err.PERMISSION_DENIED) {
      return 'Location permission was denied. Allow location access in your browser settings and tap again.';
    }
    if (err.code === err.POSITION_UNAVAILABLE) {
      return 'Your GPS location is currently unavailable. Check that Location Services / GPS is turned on for your device and try again.';
    }
    if (err.code === err.TIMEOUT) {
      return 'Finding your location timed out. Move near an open sky or window, check your signal, and try again.';
    }
    return 'Unable to determine your GPS position right now. Please try again.';
  };

  const invokeNativeShare = async (message: string) => {
    if (!canNativeShare) {
      setShareNeedsTapGesture(false);
      setShareFeedback(
        'Native sharing is not supported in this browser. Choose WhatsApp, SMS, or Copy Location below.'
      );
      return;
    }
    try {
      // Include coordinates + Google Maps URL cleanly inside text so WhatsApp/SMS preserve everything
      await navigator.share({
        title: 'Emergency GPS Location — OCEAN SENSE AI',
        text: message,
      });
      setShareNeedsTapGesture(false);
      setShareFeedback(
        'Share menu opened. Choose WhatsApp, SMS, or another app, select your recipient, and press Send.'
      );
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      if (name === 'AbortError') {
        setShareNeedsTapGesture(false);
        setShareFeedback(
          'Sharing cancelled. Your latest GPS coordinates remain ready below—no message was sent.'
        );
        return;
      }
      if (name === 'NotAllowedError') {
        // Common on iOS Safari if async GPS took longer than the browser's user-gesture window
        setShareNeedsTapGesture(true);
        setShareFeedback(
          'Fresh GPS coordinates are ready. Tap "Open Share Menu Now" below, or use WhatsApp, SMS, or Copy Location.'
        );
        return;
      }
      setShareNeedsTapGesture(false);
      setShareFeedback(
        'Unable to open the device share menu right now. Use WhatsApp, SMS, or Copy Location below.'
      );
    }
  };

  const handleEmergencyShareMyLocation = () => {
    setGpsError(null);
    setShareFeedback(null);
    setShareNeedsTapGesture(false);

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsError(
        'Location requires a secure HTTPS connection. Please open this website over HTTPS to share your actual GPS coordinates.'
      );
      return;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError(
        'Your browser does not support GPS location. Try opening this page in Chrome, Safari, Edge, or Firefox.'
      );
      return;
    }

    setShareGpsLoading(true);
    setGpsLoading(true);

    // Always request fresh GPS coordinates (maximumAge: 0) before sharing
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const freshPos: OceanMapUserPosition = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined,
          timestamp: new Date(pos.timestamp || Date.now()).toISOString(),
        };
        setUserPos(freshPos);
        setGpsLoading(false);
        setShareGpsLoading(false);
        setGpsError(null);

        const freshMessage = buildEmergencyLocationMessage(freshPos, userNote);
        await invokeNativeShare(freshMessage);
      },
      (err) => {
        setGpsLoading(false);
        setShareGpsLoading(false);
        setGpsError(formatGpsErrorMessage(err));
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleCopyMessage = async () => {
    if (!shareMessage) return;
    try {
      await navigator.clipboard.writeText(shareMessage);
      setCopied(true);
      setShareFeedback('Location message copied to clipboard. Paste it into your chosen app and send manually.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setShareFeedback(
        'Automatic copy is unavailable in this browser. Please select and copy the exact message shown in the preview.'
      );
    }
  };

  const handleNativeShareNow = async () => {
    if (!shareMessage) return;
    setShareFeedback(null);
    await invokeNativeShare(shareMessage);
  };

  const handleEmergencyDialHint = (serviceName: string, number: string) => {
    setDialFeedback(
      `Opening your device dialer for ${serviceName} (${number}). Calls are never placed automatically—if this device cannot make calls, dial ${number} from a phone.`
    );
  };

  const handleJumpToShare = () => {
    if (shareSectionRef.current) {
      shareSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setSharePreviewOpen(true);
  };

  const handleCopySosCoords = async () => {
    const text = userPos
      ? [
          'OCEAN SENSE AI — Emergency Position Reference',
          `Latitude: ${formatCoord(userPos.lat, 'lat')} (${userPos.lat.toFixed(5)})`,
          `Longitude: ${formatCoord(userPos.lon, 'lon')} (${userPos.lon.toFixed(5)})`,
          userPos.accuracy ? `Accuracy: ±${Math.round(userPos.accuracy)} m` : 'Accuracy: Unavailable',
          `Google Maps: ${buildGoogleMapsUrl(userPos.lat, userPos.lon)}`,
          `GPS Fix Time: ${userPos.timestamp ? formatTimestamp(userPos.timestamp) : 'Unknown'}`,
        ].join('\n')
      : 'No device GPS location acquired yet. Call official emergency services directly and describe your nearest coastal landmark or harbor.';

    try {
      await navigator.clipboard.writeText(text);
      setSosCopied(true);
      setTimeout(() => setSosCopied(false), 2500);
    } catch {
      setSosCopied(false);
    }
  };

  const markers: OceanMapMarker[] = HARBOR_WAYPOINTS.map((h) => ({
    id: h.id,
    lat: h.lat,
    lon: h.lon,
    label: h.name,
    subtitle: h.region,
    color: h.id === fromId ? '#0E9AA7' : h.id === toId ? '#D97706' : '#0B1F3A',
    radius: h.id === fromId || h.id === toId ? 9 : 6,
    selected: h.id === fromId || h.id === toId,
    onSelect: () => setToId(h.id),
  }));

  const sosContacts = EMERGENCY_CONTACTS.filter((c) => PRIORITY_SOS_NUMBERS.has(c.number));

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#0F4C81]">Module 02 · Safety &amp; Routing Support</p>
          <h1 className="text-2xl font-semibold text-[#0B1F3A] tracking-tight mt-1">
            {t.navigation.title}
          </h1>
          <p className="text-sm text-[#526478] mt-1">{t.navigation.subtitle}</p>
        </div>

        {/* Distinct, Separate SOS Assistance Trigger */}
        <button
          type="button"
          onClick={() => setSosOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-rose-700 text-white hover:bg-rose-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          SOS — Emergency Help
        </button>
      </header>

      <NoticeCallout
        title={t.navigation.warningTitle}
        body={t.navigation.warningBody}
        tone="danger"
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 flex flex-col gap-3">
          <OceanMap
            center={
              userPos
                ? [userPos.lat, userPos.lon]
                : [(fromWp.lat + toWp.lat) / 2, (fromWp.lon + toWp.lon) / 2]
            }
            zoom={userPos ? 10 : 8}
            focusKey={userPos ? `gps-${userPos.lat.toFixed(5)},${userPos.lon.toFixed(5)}` : `route-${fromId}-${toId}`}
            heightClass="h-[400px] sm:h-[440px]"
            markers={markers}
            userPosition={userPos}
            onUserPositionChange={(pos) => {
              setUserPos(pos);
              if (pos) setGpsError(null);
            }}
            routeLine={{
              from: [fromWp.lat, fromWp.lon],
              to: [toWp.lat, toWp.lon],
              color: '#0F4C81',
            }}
            showSeamarksDefault={true}
            legendItems={[
              { label: 'Departure', color: '#0E9AA7' },
              { label: 'Destination', color: '#D97706' },
              { label: 'Harbor approach', color: '#0B1F3A' },
              {
                label: 'My Location (GPS)',
                color: '#2563EB',
                variant: 'gps',
                description: 'Device GPS position',
              },
            ]}
          />
          {routeForecast && (
            <SourceFooterLine
              source="Open-Meteo Marine & Weather API"
              updatedAt={routeForecast.fetchedAt}
              modelTime={routeForecast.current.modelTime}
              classification="forecast"
              t={t}
            />
          )}
        </div>

        <div className="xl:col-span-5 flex flex-col gap-4">
          {/* GPS Position Card */}
          <section className="bg-white border border-[#DCE4EC] rounded-lg p-5 space-y-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[#0B1F3A] flex items-center gap-2">
                <LocateFixed className="w-4 h-4 text-[#0E9AA7]" />
                {t.navigation.gpsTitle}
              </h2>
              <p className="text-xs text-[#526478] mt-1 leading-relaxed">
                {t.navigation.gpsPrivacyNote}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRequestGps}
                disabled={gpsLoading}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#0F4C81] text-white hover:bg-[#0B3A63] disabled:opacity-65 transition-colors cursor-pointer"
              >
                {gpsLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Getting GPS location…
                  </>
                ) : (
                  <>
                    <LocateFixed className="w-3.5 h-3.5" />
                    {t.navigation.enableGps}
                  </>
                )}
              </button>

              {userPos && (
                <button
                  type="button"
                  onClick={() =>
                    onToggleSave({
                      id: `gps-${Date.now()}`,
                      name: 'Saved GPS Waypoint',
                      region: 'Device GPS position',
                      lat: userPos.lat,
                      lon: userPos.lon,
                      category: 'waypoint',
                      note: 'Explicitly saved from browser GPS',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#DCE4EC] text-[#0B1F3A] hover:bg-slate-50 cursor-pointer"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  Save waypoint
                </button>
              )}
            </div>

            {gpsLoading && (
              <div
                role="status"
                aria-live="polite"
                className="text-xs text-[#1E3A8A] bg-[#EFF6FF] border border-[#BFDBFE] rounded-md px-3.5 py-2.5 flex items-center gap-2"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#2563EB]" />
                <span>Waiting for your device GPS… Please approve location permission if asked.</span>
              </div>
            )}

            {gpsError && (
              <div
                role="alert"
                className="text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded-md px-3.5 py-2.5 leading-relaxed"
              >
                {gpsError}
              </div>
            )}

            {userPos ? (
              <div className="pt-3 border-t border-[#DCE4EC] space-y-3">
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <dt className="text-[11px] text-[#526478]">Latitude</dt>
                    <dd className="metric-value font-semibold text-[#0B1F3A] mt-0.5">
                      {formatCoord(userPos.lat, 'lat')}
                    </dd>
                    <dd className="metric-value text-[10px] text-[#526478]">
                      {userPos.lat.toFixed(5)}°
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#526478]">Longitude</dt>
                    <dd className="metric-value font-semibold text-[#0B1F3A] mt-0.5">
                      {formatCoord(userPos.lon, 'lon')}
                    </dd>
                    <dd className="metric-value text-[10px] text-[#526478]">
                      {userPos.lon.toFixed(5)}°
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#526478]">Accuracy</dt>
                    <dd className="metric-value font-semibold text-[#0B1F3A] mt-0.5">
                      {userPos.accuracy && Number.isFinite(userPos.accuracy)
                        ? `±${Math.round(userPos.accuracy)} m`
                        : 'Unavailable'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#526478]">GPS Fix Time</dt>
                    <dd className="metric-value font-medium text-[#0F1E30] mt-0.5">
                      {userPos.timestamp ? formatTimestamp(userPos.timestamp) : 'Unavailable'}
                    </dd>
                  </div>
                </dl>

                {googleMapsUrl && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <a
                      href={googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#DCE4EC] bg-slate-50 text-[#0B1F3A] hover:bg-slate-100 transition-colors"
                    >
                      Open in Google Maps
                      <ExternalLink className="w-3.5 h-3.5 text-[#0F4C81]" />
                    </a>
                    <button
                      type="button"
                      onClick={handleJumpToShare}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[#0B1F3A] text-white hover:bg-[#0F4C81] transition-colors cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Share My Location
                    </button>
                  </div>
                )}
              </div>
            ) : (
              !gpsLoading &&
              !gpsError && (
                <p className="text-[11px] text-[#526478] pt-2 border-t border-[#DCE4EC]">
                  No GPS position acquired yet. Tap <strong>{t.navigation.enableGps}</strong> to
                  read your device&apos;s actual coordinates—no simulated coordinates are used.
                </p>
              )
            )}
          </section>

          {/* Route Distance & Bearing Calculator */}
          <section className="bg-white border border-[#DCE4EC] rounded-lg p-5">
            <h2 className="text-sm font-semibold text-[#0B1F3A] flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#0F4C81]" />
              {t.navigation.routeTitle}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
              <div>
                <label htmlFor="nav-from" className="block text-[11px] text-[#526478] mb-1">
                  {t.navigation.fromWaypoint}
                </label>
                <select
                  id="nav-from"
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#DCE4EC] rounded-md text-[#0B1F3A]"
                >
                  {HARBOR_WAYPOINTS.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="nav-to" className="block text-[11px] text-[#526478] mb-1">
                  {t.navigation.toWaypoint}
                </label>
                <select
                  id="nav-to"
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#DCE4EC] rounded-md text-[#0B1F3A]"
                >
                  {HARBOR_WAYPOINTS.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-3">
              <label htmlFor="nav-speed" className="flex justify-between text-[11px] text-[#526478] mb-1">
                <span>{t.navigation.vesselSpeed}</span>
                <span className="metric-value font-medium text-[#0B1F3A]">{speedKnots} kn</span>
              </label>
              <input
                id="nav-speed"
                type="range"
                min={2}
                max={30}
                step={1}
                value={speedKnots}
                onChange={(e) => setSpeedKnots(Number(e.target.value))}
                className="w-full accent-[#0F4C81]"
              />
            </div>

            <dl className="mt-4 pt-3 border-t border-[#DCE4EC] grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-[#526478]">{t.navigation.distanceLabel}</dt>
                <dd className="metric-value font-semibold text-[#0B1F3A] mt-0.5">
                  {formatDistance(distanceKm, units)}
                </dd>
              </div>
              <div>
                <dt className="text-[#526478]">{t.navigation.bearingLabel}</dt>
                <dd className="metric-value font-semibold text-[#0B1F3A] mt-0.5">
                  {Math.round(bearingDeg)}° {degToCompass(bearingDeg)}
                </dd>
              </div>
              <div>
                <dt className="text-[#526478]">{t.navigation.etaLabel}</dt>
                <dd className="metric-value font-semibold text-[#0B1F3A] mt-0.5">
                  {etaHrsWhole}h {etaMins}m
                </dd>
              </div>
            </dl>
            <p className="text-[11px] text-[#526478] mt-2">
              Straight-line distance only. Does not avoid land, reefs, or shipping traffic separation schemes.
            </p>
            {routeForecast && (
              <p className="text-[11px] text-[#0F4C81] mt-2 pt-2 border-t border-[#DCE4EC] metric-value">
                Departure forecast: Wave {formatWaveHeight(routeForecast.current.waveHeightM, units)} · Wind{' '}
                {formatSpeed(routeForecast.current.windSpeedKmh, units)} {degToCompass(routeForecast.current.windDirectionDeg)}
              </p>
            )}
          </section>

          {/* AIS Status Note */}
          <section className="bg-slate-50 border border-[#DCE4EC] rounded-lg p-4">
            <h2 className="text-xs font-semibold text-[#0B1F3A]">{t.navigation.aisTitle}</h2>
            <p className="text-xs text-[#526478] mt-1 leading-relaxed">{t.navigation.aisNote}</p>
          </section>
        </div>
      </div>

      {/* Manual Emergency Location Sharing & Official Sri Lankan Contacts */}
      <section className="bg-white border border-[#DCE4EC] rounded-lg p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-[#DCE4EC]">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-base font-semibold text-[#0B1F3A]">{t.navigation.emergencyTitle}</h2>
            <p className="text-xs text-[#526478] leading-relaxed">
              Review the exact coordinates and message below before choosing how to share. Your
              location is never sent automatically or without your consent.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setSosOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Open SOS Assistance
          </button>
        </div>

        {/* Assistance-Tool Warning */}
        <div className="bg-amber-50 border border-amber-200 rounded-md px-4 py-3 text-xs text-amber-950 leading-relaxed">
          <strong className="font-semibold">Safety notice:</strong> This website is an assistance
          tool only and does not replace official emergency services, VHF radios, EPIRBs, life
          jackets, or certified marine safety equipment.
        </div>

        {/* Share My Location Panel */}
        <div
          ref={shareSectionRef}
          className={`grid grid-cols-1 lg:grid-cols-12 gap-5 items-start scroll-mt-20 ${
            sharePreviewOpen ? 'ring-2 ring-[#0F4C81]/25 rounded-lg p-3 -m-3 bg-[#EFF6FF]/30' : ''
          }`}
        >
          <div className="lg:col-span-6 space-y-3.5">
            <div>
              <h3 className="text-sm font-semibold text-[#0B1F3A]">Emergency Location Sharing</h3>
              <p className="text-xs text-[#526478] mt-0.5 leading-relaxed">
                Gets your fresh GPS coordinates first, then opens your device&apos;s share menu so
                you can pick WhatsApp, SMS, or another app and press Send yourself.
              </p>
            </div>

            {/* Prominent One-Tap Primary Action */}
            <button
              type="button"
              onClick={handleEmergencyShareMyLocation}
              disabled={shareGpsLoading || gpsLoading}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 text-sm font-semibold tracking-wide rounded-md bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-70 transition-colors cursor-pointer"
            >
              {shareGpsLoading || gpsLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  GETTING FRESH GPS LOCATION…
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4 shrink-0" />
                  SHARE MY LOCATION
                </>
              )}
            </button>

            {/* Immediate one-tap retry when iOS/browser blocks async navigator.share gesture */}
            {shareNeedsTapGesture && userPos && canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShareNow}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-[#0B1F3A] text-white hover:bg-[#0F4C81] transition-colors cursor-pointer"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                Open Share Menu Now (Fresh GPS Ready)
              </button>
            )}

            {gpsError && (
              <div
                role="alert"
                className="text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded-md px-3.5 py-2.5 leading-relaxed"
              >
                {gpsError}
              </div>
            )}

            {shareFeedback && (
              <p
                className="text-xs text-[#0B7883] bg-[#E8F4F6]/60 border border-[#0E9AA7]/30 rounded-md px-3.5 py-2.5 leading-relaxed"
                role="status"
              >
                {shareFeedback}
              </p>
            )}

            {!canNativeShare && (
              <p className="text-[11px] text-[#526478] bg-slate-50 border border-[#DCE4EC] rounded-md px-3 py-2">
                Native share menu is not supported in this browser. Once your GPS coordinates are
                ready, use <strong>WhatsApp</strong>, <strong>SMS</strong>, or{' '}
                <strong>Copy Location</strong> below.
              </p>
            )}

            {/* Direct Fallback Options (WhatsApp, SMS, Secondary Copy Location) */}
            {userPos && (
              <div className="pt-2 border-t border-[#DCE4EC] space-y-3">
                <p className="text-[11px] font-medium text-[#0B1F3A]">
                  Direct fallback options (select recipient &amp; press Send manually)
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#0E9AA7] text-white hover:bg-[#0B7883] transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      WhatsApp
                    </a>
                  )}

                  {smsUrl && (
                    <a
                      href={smsUrl}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] text-white hover:bg-[#0B3A63] transition-colors whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                      SMS
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#DCE4EC] bg-white text-[#526478] hover:text-[#0B1F3A] hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-[#0B7883]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied ? t.navigation.copiedCoords : 'Copy Location'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label
                      htmlFor="share-recipient"
                      className="block text-[11px] font-medium text-[#526478] mb-1"
                    >
                      Optional recipient number
                    </label>
                    <input
                      id="share-recipient"
                      type="tel"
                      inputMode="tel"
                      value={recipientInput}
                      onChange={(e) => setRecipientInput(e.target.value)}
                      placeholder="Leave blank to pick in app"
                      className="w-full px-3 py-2 text-xs border border-[#DCE4EC] rounded-md bg-white text-[#0F1E30] metric-value"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="share-note"
                      className="block text-[11px] font-medium text-[#526478] mb-1"
                    >
                      Optional short note
                    </label>
                    <input
                      id="share-note"
                      type="text"
                      maxLength={140}
                      value={userNote}
                      onChange={(e) => setUserNote(e.target.value)}
                      placeholder="e.g. Engine trouble off Galle"
                      className="w-full px-3 py-2 text-xs border border-[#DCE4EC] rounded-md bg-white text-[#0F1E30]"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Exact Message Preview Before Sharing */}
          <div className="lg:col-span-6 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0B1F3A]">
                Exact Message Preview (Before Sharing)
              </h3>
              {googleMapsUrl && (
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-medium text-[#0F4C81] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                >
                  Open in Google Maps
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {userPos ? (
              <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed bg-slate-50 border border-[#DCE4EC] rounded-md p-3.5 text-[#0F1E30]">
                {shareMessage}
              </pre>
            ) : (
              <div className="border border-dashed border-[#CBD5E1] rounded-md p-4 text-xs text-[#526478] bg-slate-50/60 leading-relaxed">
                Preview will appear here with your actual latitude, longitude, accuracy, timestamp,
                and Google Maps link after you tap <strong>Request GPS Location</strong>.
              </div>
            )}
            <p className="text-[11px] text-[#526478]">
              Nothing is sent until you tap Share My Location, WhatsApp, SMS, or Copy Location and
              confirm inside your device&apos;s app.
            </p>
          </div>
        </div>

        {/* Official Sri Lankan Emergency Contacts */}
        <div className="pt-4 border-t border-[#DCE4EC] space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0B1F3A]">
              Official Sri Lankan Emergency Numbers
            </h3>
            <p className="text-xs text-[#526478] mt-0.5">
              Tap any emergency service below to open your device&apos;s phone dialer with the
              number ready. Calls are never placed automatically—you must confirm the call.
            </p>
          </div>

          {dialFeedback && (
            <div
              role="status"
              className="text-xs text-[#0F1E30] bg-[#EFF6FF] border border-[#BFDBFE] rounded-md px-3.5 py-2.5 flex items-start justify-between gap-3"
            >
              <span className="leading-relaxed">{dialFeedback}</span>
              <button
                type="button"
                onClick={() => setDialFeedback(null)}
                aria-label="Dismiss dialer notice"
                className="p-0.5 text-[#526478] hover:text-[#0B1F3A] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {EMERGENCY_CONTACTS.map((c) => {
              const telUri = `tel:${c.number.replace(/[^+\d]/g, '')}`;
              return (
                <a
                  key={c.id}
                  href={telUri}
                  onClick={() => handleEmergencyDialHint(c.name, c.number)}
                  aria-label={`Call ${c.name} at ${c.number}`}
                  className="border border-[#DCE4EC] rounded-md p-3.5 bg-slate-50/70 hover:bg-white hover:border-[#0F4C81] transition-colors flex flex-col justify-between gap-2 min-h-[96px]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0B1F3A] leading-snug">{c.name}</p>
                    <Phone className="w-4 h-4 text-[#0F4C81] shrink-0 mt-0.5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="metric-value text-base font-semibold text-[#0F4C81]">
                      {c.number}
                    </p>
                    <p className="text-[11px] text-[#526478] leading-snug mt-0.5">{c.note}</p>
                  </div>
                </a>
              );
            })}
          </div>
          <p className="text-[11px] text-[#526478]">
            If direct calling is not supported on your browser or computer, dial the number manually
            from a mobile phone or use VHF Channel 16 at sea where equipped.
          </p>
        </div>
      </section>

      {/* Separate SOS Manual Assistance Dialog (Zero Fake Dispatch) */}
      {sosOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="sos-dialog-title"
        >
          <div
            className="fixed inset-0 bg-[#071527]/70"
            onClick={() => setSosOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-t-xl sm:rounded-xl border border-rose-300 shadow-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold text-rose-700 inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Manual Emergency Assistance
                </p>
                <h2 id="sos-dialog-title" className="text-lg font-semibold text-[#0B1F3A] mt-0.5">
                  Call Official Emergency Services Directly
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSosOpen(false)}
                aria-label="Close SOS assistance dialog"
                className="p-2 -me-1 -mt-1 text-[#526478] hover:text-[#0B1F3A] rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-rose-50 border border-rose-200 rounded-md p-3 text-xs text-rose-950 leading-relaxed">
              <strong>Important:</strong> OCEAN SENSE AI does <strong>NOT</strong> automatically
              contact Police, Sri Lanka Coast Guard, Sri Lanka Navy, or rescue services. You must
              place the call or radio message yourself.
            </div>

            {/* Prominent One-Tap SHARE MY LOCATION inside SOS dialog */}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleEmergencyShareMyLocation}
                disabled={shareGpsLoading || gpsLoading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold tracking-wide rounded-md bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-70 transition-colors cursor-pointer"
              >
                {shareGpsLoading || gpsLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    GETTING FRESH GPS LOCATION…
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4 shrink-0" />
                    SHARE MY LOCATION
                  </>
                )}
              </button>

              {shareNeedsTapGesture && userPos && canNativeShare && (
                <button
                  type="button"
                  onClick={handleNativeShareNow}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-[#0B1F3A] text-white hover:bg-[#0F4C81] transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  Open Share Menu Now
                </button>
              )}

              {gpsError && (
                <p className="text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded-md px-3 py-2" role="alert">
                  {gpsError}
                </p>
              )}

              {shareFeedback && (
                <p className="text-[11px] text-[#0B7883] bg-[#E8F4F6]/60 border border-[#0E9AA7]/30 rounded-md px-3 py-2" role="status">
                  {shareFeedback}
                </p>
              )}

              {userPos && (
                <div className="flex flex-wrap items-center gap-2">
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-[#0E9AA7] text-white hover:bg-[#0B7883]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  )}
                  {smsUrl && (
                    <a
                      href={smsUrl}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-[#0F4C81] text-white hover:bg-[#0B3A63]"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      SMS
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleCopySosCoords}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#DCE4EC] bg-white text-[#526478] hover:text-[#0B1F3A] cursor-pointer"
                  >
                    {sosCopied ? <Check className="w-3.5 h-3.5 text-[#0B7883]" /> : <Copy className="w-3.5 h-3.5" />}
                    {sosCopied ? 'Copied' : 'Copy Location'}
                  </button>
                </div>
              )}
            </div>

            <div className="bg-slate-50 border border-[#DCE4EC] rounded-md p-3 text-xs space-y-1.5">
              <span className="font-semibold text-[#0B1F3A] block">Latest GPS Coordinates</span>
              {userPos ? (
                <div className="metric-value text-[#0F1E30]">
                  <p>
                    {formatCoord(userPos.lat, 'lat')} · {formatCoord(userPos.lon, 'lon')}
                  </p>
                  <p className="text-[11px] text-[#526478] mt-0.5">
                    Decimal: {userPos.lat.toFixed(5)}, {userPos.lon.toFixed(5)}
                    {userPos.accuracy ? ` · ±${Math.round(userPos.accuracy)} m` : ''}
                  </p>
                </div>
              ) : (
                <p className="text-[#526478]">
                  Tap <strong>SHARE MY LOCATION</strong> above to capture your actual GPS position.
                  You must still select a recipient and press Send manually.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {sosContacts.map((c) => (
                <a
                  key={c.id}
                  href={`tel:${c.number.replace(/[^+\d]/g, '')}`}
                  className="flex items-center justify-between gap-2 border border-[#DCE4EC] rounded-md px-3.5 py-2.5 hover:bg-slate-50 transition-colors"
                >
                  <span className="text-xs font-medium text-[#0B1F3A]">{c.name}</span>
                  <span className="metric-value text-sm font-semibold text-rose-700 inline-flex items-center gap-1 shrink-0">
                    <Phone className="w-3.5 h-3.5" />
                    {c.number}
                  </span>
                </a>
              ))}
            </div>

            <p className="text-[11px] text-[#526478] leading-relaxed">
              This website is an assistance tool only and is not a replacement for official emergency
              services or certified marine safety equipment (VHF Ch. 16, EPIRB, flares, life
              jackets).
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
