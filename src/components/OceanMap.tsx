import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertCircle,
  Crosshair,
  Layers,
  Loader2,
  LocateFixed,
  Maximize2,
  Radar,
  X,
} from 'lucide-react';
import { formatCoord, formatTimestamp } from '../utils/marineMath';

export interface OceanMapUserPosition {
  lat: number;
  lon: number;
  accuracy?: number;
  timestamp?: string;
}

export interface OceanMapPopupFactor {
  label: string;
  value: string;
  tone: 'teal' | 'amber' | 'rose' | 'slate';
}

export interface OceanMapPopupDetails {
  zoneName: string;
  province: string;
  targetSpecies: string;
  targetSpeciesScientific?: string;
  suitabilityLabel: string;
  suitabilityTone: 'teal' | 'amber' | 'rose' | 'slate';
  suitabilityReason: string;
  sst: string;
  waveHeight: string;
  chlorophyll: string;
  wind: string;
  factors: OceanMapPopupFactor[];
  sourceName: string;
  timestamp: string;
  fetchedAt?: string;
  dataStatus: 'Live' | 'Delayed' | 'Forecast' | 'Demonstration' | 'Unavailable';
  saved?: boolean;
  disclaimer: string;
}

export interface OceanMapMarker {
  id: string;
  lat: number;
  lon: number;
  label: string;
  subtitle?: string;
  metricLine?: string;
  color: string;
  radius?: number;
  selected?: boolean;
  saved?: boolean;
  shape?: 'circle' | 'diamond';
  popupDetails?: OceanMapPopupDetails;
  onSelect?: () => void;
}

export interface OceanMapZone {
  id: string;
  lat: number;
  lon: number;
  radiusMeters: number;
  color: string;
  fillOpacity?: number;
  dashed?: boolean;
  selected?: boolean;
  label: string;
  onSelect?: () => void;
}

export interface OceanMapLine {
  from: [number, number];
  to: [number, number];
  color?: string;
}

interface OceanMapProps {
  center?: [number, number];
  zoom?: number;
  focusKey?: string;
  heightClass?: string;
  markers: OceanMapMarker[];
  zones?: OceanMapZone[];
  showZonesToggle?: boolean;
  showZonesDefault?: boolean;
  showGpsButton?: boolean;
  userPosition?: OceanMapUserPosition | null;
  onUserPositionChange?: (position: OceanMapUserPosition | null) => void;
  routeLine?: OceanMapLine | null;
  legendItems?: Array<{
    label: string;
    color: string;
    variant?: 'dot' | 'zone' | 'dashed-zone' | 'selected-ring' | 'diamond' | 'saved-ring' | 'gps';
    description?: string;
  }>;
  legendNote?: string;
  showSeamarksDefault?: boolean;
  onSelectMarkerId?: (id: string) => void;
  ariaLabel?: string;
}

export function OceanMap({
  center = [7.65, 80.72],
  zoom = 7,
  focusKey,
  heightClass = 'h-[400px]',
  markers,
  zones = [],
  showZonesToggle = false,
  showZonesDefault = true,
  showGpsButton = true,
  userPosition = null,
  onUserPositionChange,
  routeLine = null,
  legendItems = [],
  legendNote,
  showSeamarksDefault = false,
  onSelectMarkerId,
  ariaLabel = 'Interactive Ocean Map',
}: OceanMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const zonesLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const seamarksLayerRef = useRef<L.TileLayer | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);

  const [showSeamarks, setShowSeamarks] = useState(showSeamarksDefault);
  const [showZones, setShowZones] = useState(showZonesDefault);

  // Built-in browser GPS state (never uses hardcoded or simulated coordinates)
  const [internalGpsPos, setInternalGpsPos] = useState<OceanMapUserPosition | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const activeUserPosition = internalGpsPos ?? userPosition;

  // Keep internal GPS state cleared if parent explicitly resets controlled prop to null after setting
  const prevParentPosRef = useRef<OceanMapUserPosition | null>(userPosition);
  useEffect(() => {
    if (prevParentPosRef.current && !userPosition) {
      setInternalGpsPos(null);
    }
    prevParentPosRef.current = userPosition;
  }, [userPosition]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const seamarks = L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', {
      maxZoom: 18,
      opacity: 0.85,
      attribution: 'OpenSeaMap',
    });

    if (showSeamarksDefault) {
      seamarks.addTo(map);
    }

    zonesLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    seamarksLayerRef.current = seamarks;
    mapRef.current = map;

    const observer = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      zonesLayerRef.current = null;
      markersLayerRef.current = null;
      seamarksLayerRef.current = null;
      routeLayerRef.current = null;
      userLayerRef.current = null;
    };
  }, []);

  // Sync OpenSeaMap seamark overlay
  useEffect(() => {
    const map = mapRef.current;
    const seamarks = seamarksLayerRef.current;
    if (!map || !seamarks) return;
    if (showSeamarks && !map.hasLayer(seamarks)) {
      seamarks.addTo(map);
    } else if (!showSeamarks && map.hasLayer(seamarks)) {
      map.removeLayer(seamarks);
    }
  }, [showSeamarks]);

  // Recenter when explicit center/zoom or focusKey changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView(center, zoom, { animate: false });
  }, [focusKey ?? `${center[0]},${center[1]},${zoom}`]);

  // Render suitability zone halos strictly for provided zones
  useEffect(() => {
    const layer = zonesLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!showZones || zones.length === 0) return;

    zones.forEach((z) => {
      const halo = L.circle([z.lat, z.lon], {
        radius: z.radiusMeters,
        color: z.selected ? '#0B1F3A' : z.color,
        weight: z.selected ? 2.5 : 1.5,
        opacity: z.selected ? 0.9 : 0.65,
        dashArray: z.dashed ? '6, 6' : undefined,
        fillColor: z.color,
        fillOpacity: z.selected ? Math.min((z.fillOpacity ?? 0.22) + 0.08, 0.4) : (z.fillOpacity ?? 0.2),
      });

      halo.on('click', () => {
        if (z.onSelect) z.onSelect();
        if (onSelectMarkerId) onSelectMarkerId(z.id);
      });

      halo.addTo(layer);
    });
  }, [zones, showZones, onSelectMarkerId]);

  // Render markers safely via DOM nodes (zero HTML injection)
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    markers.forEach((m) => {
      let mapMarker: L.Layer;

      if (m.shape === 'diamond') {
        const icon = L.divIcon({
          className: 'custom-ocean-diamond',
          html: `<div style="width:12px;height:12px;transform:rotate(45deg);background:${m.color};border:2px solid #ffffff;box-shadow:0 1px 3px rgba(11,31,58,0.45);"></div>`,
          iconSize: [12, 12],
          iconAnchor: [6, 6],
        });
        mapMarker = L.marker([m.lat, m.lon], { icon });
      } else {
        mapMarker = L.circleMarker([m.lat, m.lon], {
          radius: m.selected ? (m.radius ?? 9) + 3 : (m.radius ?? 8),
          color: m.selected ? '#0B1F3A' : m.saved ? '#0B1F3A' : '#FFFFFF',
          weight: m.selected ? 3.5 : m.saved ? 2.5 : 2,
          fillColor: m.color,
          fillOpacity: m.selected ? 1 : 0.9,
        });
      }

      const statusColorMap: Record<OceanMapPopupDetails['dataStatus'], { text: string; glyph: string }> = {
        Live: { text: '#0B7883', glyph: '●' },
        Delayed: { text: '#B45309', glyph: '◐' },
        Forecast: { text: '#0F4C81', glyph: '◆' },
        Demonstration: { text: '#92400E', glyph: '◇' },
        Unavailable: { text: '#526478', glyph: '○' },
      };

      const toneTextMap: Record<'teal' | 'amber' | 'rose' | 'slate', string> = {
        teal: '#0B7883',
        amber: '#B45309',
        rose: '#B91C1C',
        slate: '#526478',
      };

      const toneGlyphMap: Record<'teal' | 'amber' | 'rose' | 'slate', string> = {
        teal: '●',
        amber: '◐',
        rose: '▲',
        slate: '○',
      };

      const popupContent = document.createElement('div');

      if (m.popupDetails) {
        const d = m.popupDetails;
        popupContent.className = 'ocean-zone-popup text-[11px] leading-snug w-[262px] max-w-[74vw] text-[#0F1E30] space-y-2.5';

        // 1. Zone name, province & clear data status
        const header = document.createElement('div');
        header.className = 'pb-2 border-b border-[#DCE4EC]';

        const statusMeta = statusColorMap[d.dataStatus];
        const statusEl = document.createElement('div');
        statusEl.className = 'text-[10px] font-semibold flex items-center justify-between gap-2 mb-0.5';
        const statusLabel = document.createElement('span');
        statusLabel.style.color = statusMeta.text;
        statusLabel.textContent = `${statusMeta.glyph} ${d.dataStatus} data${d.saved ? ' · Saved' : ''}`;
        statusEl.appendChild(statusLabel);
        header.appendChild(statusEl);

        const titleEl = document.createElement('div');
        titleEl.className = 'font-semibold text-[#0B1F3A] text-sm leading-tight';
        titleEl.textContent = d.zoneName;
        header.appendChild(titleEl);

        const provEl = document.createElement('div');
        provEl.className = 'text-[11px] text-[#526478] mt-0.5';
        provEl.textContent = d.province;
        header.appendChild(provEl);
        popupContent.appendChild(header);

        // 2. Target species selected by user
        const speciesRow = document.createElement('div');
        speciesRow.className = 'text-[11px]';
        const spLabel = document.createElement('span');
        spLabel.className = 'text-[#526478]';
        spLabel.textContent = 'Target species: ';
        speciesRow.appendChild(spLabel);
        const spVal = document.createElement('strong');
        spVal.className = 'font-semibold text-[#0B1F3A]';
        spVal.textContent = d.targetSpecies;
        speciesRow.appendChild(spVal);
        if (d.targetSpeciesScientific) {
          const spSci = document.createElement('span');
          spSci.className = 'italic text-[#526478]';
          spSci.textContent = ` (${d.targetSpeciesScientific})`;
          speciesRow.appendChild(spSci);
        }
        popupContent.appendChild(speciesRow);

        // 3–6. SST, Wave height, Chlorophyll, Wind speed & direction
        const grid = document.createElement('div');
        grid.className = 'grid grid-cols-2 gap-x-3 gap-y-2 py-2 border-y border-[#DCE4EC]';

        const addMetric = (label: string, value: string, fullWidth = false) => {
          const cell = document.createElement('div');
          if (fullWidth) cell.className = 'col-span-2';
          const lbl = document.createElement('div');
          lbl.className = 'text-[10px] text-[#526478]';
          lbl.textContent = label;
          const val = document.createElement('div');
          const isUnavail = value.toLowerCase().includes('unavailable');
          val.className = isUnavail
            ? 'text-[11px] font-medium text-[#526478] mt-0.5'
            : 'font-mono text-[11px] font-semibold text-[#0B1F3A] mt-0.5';
          val.textContent = value;
          cell.appendChild(lbl);
          cell.appendChild(val);
          grid.appendChild(cell);
        };

        addMetric('Sea Surface Temp', d.sst);
        addMetric('Wave Height', d.waveHeight);
        addMetric('Wind Speed & Dir', d.wind, true);
        addMetric('Chlorophyll-a', d.chlorophyll, true);
        popupContent.appendChild(grid);

        // 7. Suitability estimate & factor explanation
        const suitBox = document.createElement('div');
        suitBox.className = 'bg-slate-50 border border-[#DCE4EC] rounded-md p-2';

        const suitTitle = document.createElement('div');
        suitTitle.className = 'text-[11px] font-semibold';
        suitTitle.style.color = toneTextMap[d.suitabilityTone];
        suitTitle.textContent = `${toneGlyphMap[d.suitabilityTone]} ${d.suitabilityLabel}`;
        suitBox.appendChild(suitTitle);

        const suitReason = document.createElement('div');
        suitReason.className = 'text-[10px] text-[#0F1E30] mt-0.5 leading-snug';
        suitReason.textContent = d.suitabilityReason;
        suitBox.appendChild(suitReason);

        if (d.factors.length > 0) {
          const factorList = document.createElement('div');
          factorList.className = 'mt-1.5 pt-1.5 border-t border-[#DCE4EC] space-y-0.5';
          d.factors.forEach((f) => {
            const fRow = document.createElement('div');
            fRow.className = 'flex items-center justify-between gap-2 text-[10px]';
            const fName = document.createElement('span');
            fName.className = 'text-[#526478] truncate';
            fName.textContent = f.label;
            const fVal = document.createElement('span');
            fVal.className = 'font-medium whitespace-nowrap shrink-0';
            fVal.style.color = toneTextMap[f.tone];
            fVal.textContent = f.value;
            fRow.appendChild(fName);
            fRow.appendChild(fVal);
            factorList.appendChild(fRow);
          });
          suitBox.appendChild(factorList);
        }
        popupContent.appendChild(suitBox);

        // 8–10. Exact coordinates, data source name, observation/forecast timestamp
        const meta = document.createElement('div');
        meta.className = 'space-y-1 text-[10px] text-[#526478] leading-snug';

        const addMeta = (label: string, value: string, mono = false) => {
          const row = document.createElement('div');
          const lbl = document.createElement('span');
          lbl.className = 'font-medium text-[#0F1E30]';
          lbl.textContent = `${label}: `;
          const val = document.createElement('span');
          if (mono) val.className = 'font-mono';
          val.textContent = value;
          row.appendChild(lbl);
          row.appendChild(val);
          meta.appendChild(row);
        };

        addMeta('Coords', `${formatCoord(m.lat, 'lat')}, ${formatCoord(m.lon, 'lon')}`, true);
        addMeta('Source', d.sourceName);
        addMeta('Forecast time', d.timestamp, true);
        if (d.fetchedAt) {
          addMeta('Updated', d.fetchedAt, true);
        }

        const discEl = document.createElement('div');
        discEl.className = 'pt-1.5 mt-1 border-t border-[#DCE4EC] text-[9.5px] text-[#526478] leading-snug';
        discEl.textContent = d.disclaimer;
        meta.appendChild(discEl);

        popupContent.appendChild(meta);
      } else {
        popupContent.className = 'text-xs leading-snug min-w-[180px]';

        const titleEl = document.createElement('div');
        titleEl.className = 'font-semibold text-[#0B1F3A] text-sm';
        titleEl.textContent = m.label;
        popupContent.appendChild(titleEl);

        if (m.subtitle) {
          const subEl = document.createElement('div');
          subEl.className = 'text-[#526478] mt-0.5';
          subEl.textContent = m.subtitle;
          popupContent.appendChild(subEl);
        }

        if (m.metricLine) {
          const metricEl = document.createElement('div');
          metricEl.className = 'font-mono text-[11px] text-[#0F4C81] mt-1.5 pt-1.5 border-t border-[#DCE4EC]';
          metricEl.textContent = m.metricLine;
          popupContent.appendChild(metricEl);
        }

        const coordEl = document.createElement('div');
        coordEl.className = 'font-mono text-[10px] text-[#526478] mt-1';
        coordEl.textContent = `${m.lat.toFixed(4)}°, ${m.lon.toFixed(4)}°${m.saved ? ' · Saved' : ''}`;
        popupContent.appendChild(coordEl);
      }

      (
        mapMarker as L.Layer & {
          bindPopup: (content: HTMLElement, options?: L.PopupOptions) => void;
        }
      ).bindPopup(popupContent, {
        maxWidth: 300,
        minWidth: m.popupDetails ? 240 : 180,
        autoPanPadding: [16, 16],
      });

      mapMarker.on('click', () => {
        if (m.onSelect) m.onSelect();
        if (onSelectMarkerId) onSelectMarkerId(m.id);
      });

      mapMarker.addTo(layer);
    });
  }, [markers, onSelectMarkerId]);

  // Render optional route line
  useEffect(() => {
    const layer = routeLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!routeLine) return;

    L.polyline([routeLine.from, routeLine.to], {
      color: routeLine.color ?? '#0F4C81',
      weight: 3,
      dashArray: '6, 8',
      opacity: 0.9,
    }).addTo(layer);
  }, [routeLine]);

  // Render distinctive blue GPS "My Location" marker (completely separate from fishing zones/seamarks)
  useEffect(() => {
    const layer = userLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!activeUserPosition) return;

    const { lat, lon, accuracy, timestamp } = activeUserPosition;

    if (accuracy && Number.isFinite(accuracy) && accuracy > 0) {
      L.circle([lat, lon], {
        radius: Math.min(accuracy, 8000),
        color: '#2563EB',
        weight: 1.5,
        dashArray: '4, 4',
        fillColor: '#3B82F6',
        fillOpacity: 0.14,
      }).addTo(layer);
    }

    // Soft outer halo ring for clear visual distinction
    L.circleMarker([lat, lon], {
      radius: 14,
      color: '#2563EB',
      weight: 1.5,
      fillColor: '#3B82F6',
      fillOpacity: 0.22,
      interactive: false,
    }).addTo(layer);

    const marker = L.circleMarker([lat, lon], {
      radius: 8,
      color: '#FFFFFF',
      weight: 3,
      fillColor: '#2563EB',
      fillOpacity: 1,
    });

    marker.bindTooltip('My Location', {
      permanent: true,
      direction: 'top',
      offset: [0, -12],
      className: 'gps-location-tooltip',
    });

    const popup = document.createElement('div');
    popup.className = 'text-xs leading-snug min-w-[175px]';

    const titleEl = document.createElement('div');
    titleEl.className = 'font-semibold text-[#1D4ED8] text-sm';
    titleEl.textContent = 'My Location (Device GPS)';
    popup.appendChild(titleEl);

    const coordEl = document.createElement('div');
    coordEl.className = 'font-mono text-[11px] text-[#0F1E30] mt-1';
    coordEl.textContent = `${formatCoord(lat, 'lat')}, ${formatCoord(lon, 'lon')}`;
    popup.appendChild(coordEl);

    const decEl = document.createElement('div');
    decEl.className = 'font-mono text-[10px] text-[#526478] mt-0.5';
    decEl.textContent = `Decimal: ${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    popup.appendChild(decEl);

    if (accuracy && Number.isFinite(accuracy)) {
      const accEl = document.createElement('div');
      accEl.className = 'text-[10px] text-[#526478] mt-1 pt-1 border-t border-[#DCE4EC]';
      accEl.textContent = `Reported accuracy: ±${Math.round(accuracy)} m`;
      popup.appendChild(accEl);
    }

    if (timestamp) {
      const timeEl = document.createElement('div');
      timeEl.className = 'text-[10px] text-[#526478] mt-0.5';
      timeEl.textContent = `Fix time: ${formatTimestamp(timestamp)}`;
      popup.appendChild(timeEl);
    }

    marker.bindPopup(popup);
    marker.addTo(layer);
  }, [activeUserPosition]);

  const handleRequestMyLocation = useCallback(() => {
    setGpsError(null);

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsError(
        'Location requires a secure HTTPS connection. Please open this website over HTTPS to use My Location.'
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
        const nextPos: OceanMapUserPosition = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined,
          timestamp: new Date(pos.timestamp || Date.now()).toISOString(),
        };

        setInternalGpsPos(nextPos);
        setGpsLoading(false);
        setGpsError(null);

        if (onUserPositionChange) {
          onUserPositionChange(nextPos);
        }

        const map = mapRef.current;
        if (map) {
          const targetZoom = Math.max(map.getZoom(), 11);
          map.setView([nextPos.lat, nextPos.lon], targetZoom, { animate: true });
        }
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            'Location permission was denied. To see My Location on the map, allow location access in your browser settings and tap the GPS button again.'
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsError(
            'Your GPS location is currently unavailable. Check that Location Services / GPS is turned on for your device and try again.'
          );
        } else if (err.code === err.TIMEOUT) {
          setGpsError(
            'Finding your location timed out. Move near a window or open sky, check your signal, and tap My Location to try again.'
          );
        } else {
          setGpsError(
            'Unable to read your device location right now. Please try again in a moment.'
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 15000,
      }
    );
  }, [onUserPositionChange]);

  const handleRecenterGps = () => {
    const map = mapRef.current;
    if (!map || !activeUserPosition) return;
    map.setView([activeUserPosition.lat, activeUserPosition.lon], Math.max(map.getZoom(), 11), {
      animate: true,
    });
  };

  const handleClearGps = () => {
    setInternalGpsPos(null);
    setGpsError(null);
    if (onUserPositionChange) {
      onUserPositionChange(null);
    }
  };

  const handleResetView = () => {
    const map = mapRef.current;
    if (!map) return;
    if (markers.length > 1) {
      const bounds = L.latLngBounds(markers.map((m) => [m.lat, m.lon] as [number, number]));
      map.fitBounds(bounds.pad(0.18), { animate: true, maxZoom: 10 });
    } else {
      map.setView(center, zoom, { animate: true });
    }
  };

  const hasGpsLegendEntry = legendItems.some((item) => item.variant === 'gps');
  const displayLegendItems =
    activeUserPosition && !hasGpsLegendEntry && legendItems.length > 0
      ? [
          ...legendItems,
          {
            label: 'My Location (GPS)',
            color: '#2563EB',
            variant: 'gps' as const,
            description: 'Your device’s actual browser GPS position',
          },
        ]
      : legendItems;

  return (
    <div className="relative rounded-lg overflow-hidden border border-[#DCE4EC] bg-[#D8E6F0]">
      <div
        ref={containerRef}
        className={`w-full ${heightClass}`}
        role="region"
        aria-label={ariaLabel}
      />

      {/* Map Toolbar Controls — responsive wrapping without hiding or overlapping */}
      <div className="absolute top-3 right-3 z-[6] flex flex-wrap justify-end gap-1.5 max-w-[82%]">
        {showGpsButton && (
          <button
            type="button"
            onClick={handleRequestMyLocation}
            disabled={gpsLoading}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border shadow-sm transition-colors cursor-pointer whitespace-nowrap disabled:opacity-80 ${
              activeUserPosition
                ? 'bg-[#2563EB] text-white border-[#1D4ED8] hover:bg-[#1D4ED8]'
                : 'bg-white/95 text-[#1D4ED8] border-[#BFDBFE] hover:bg-[#EFF6FF]'
            }`}
            aria-label={gpsLoading ? 'Getting your GPS location' : 'My Location (GPS)'}
            title="Show your actual current GPS location on the map"
          >
            {gpsLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Crosshair className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden sm:inline">{gpsLoading ? 'Locating…' : 'My Location'}</span>
          </button>
        )}

        {showZonesToggle && (
          <button
            type="button"
            onClick={() => setShowZones((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border shadow-sm transition-colors cursor-pointer whitespace-nowrap ${
              showZones
                ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                : 'bg-white/95 text-[#0B1F3A] border-[#DCE4EC] hover:bg-white'
            }`}
            aria-pressed={showZones}
            title="Toggle potential suitability zone overlays"
          >
            <Radar className="w-3.5 h-3.5 shrink-0" />
            Zones
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowSeamarks((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border shadow-sm transition-colors cursor-pointer whitespace-nowrap ${
            showSeamarks
              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
              : 'bg-white/95 text-[#0B1F3A] border-[#DCE4EC] hover:bg-white'
          }`}
          aria-pressed={showSeamarks}
          title="Toggle OpenSeaMap nautical seamark overlay"
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          Seamarks
        </button>

        <button
          type="button"
          onClick={handleResetView}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border shadow-sm bg-white/95 text-[#0B1F3A] border-[#DCE4EC] hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
          title="Fit all map markers in view"
          aria-label="Reset map view"
        >
          <Maximize2 className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Fit all</span>
        </button>
      </div>

      {/* Compact GPS Status / Coordinates Info Panel */}
      {(gpsLoading || gpsError || activeUserPosition) && (
        <div
          className={`border-t px-4 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            gpsError
              ? 'bg-rose-50 border-rose-200 text-rose-950'
              : gpsLoading
                ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]'
                : 'bg-[#EFF6FF]/85 border-[#BFDBFE] text-[#0F1E30]'
          }`}
          role={gpsError ? 'alert' : 'status'}
          aria-live="polite"
        >
          {gpsLoading ? (
            <div className="flex items-center gap-2 font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB] shrink-0" />
              <span>Getting your current GPS location… Please approve browser permission if asked.</span>
            </div>
          ) : gpsError ? (
            <>
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <span className="leading-snug">{gpsError}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  onClick={handleRequestMyLocation}
                  className="px-2.5 py-1 text-[11px] font-medium rounded border border-rose-300 bg-white text-rose-900 hover:bg-rose-100 cursor-pointer whitespace-nowrap"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={() => setGpsError(null)}
                  aria-label="Dismiss GPS error"
                  className="p-1 text-rose-700 hover:text-rose-950 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : activeUserPosition ? (
            <>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D4ED8] whitespace-nowrap">
                  <span
                    className="w-2.5 h-2.5 rounded-full bg-[#2563EB] ring-2 ring-[#2563EB]/25 inline-block"
                    aria-hidden="true"
                  />
                  My Location
                </span>
                <span className="metric-value text-[#0F1E30]">
                  Lat {activeUserPosition.lat.toFixed(5)}° · Lon {activeUserPosition.lon.toFixed(5)}°
                </span>
                {activeUserPosition.accuracy && Number.isFinite(activeUserPosition.accuracy) && (
                  <span className="text-[11px] text-[#526478]">
                    (±{Math.round(activeUserPosition.accuracy)} m accuracy)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  onClick={handleRecenterGps}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#BFDBFE] bg-white text-[#1D4ED8] hover:bg-[#DBEAFE]/60 cursor-pointer whitespace-nowrap"
                >
                  <LocateFixed className="w-3 h-3" />
                  Center
                </button>
                <button
                  type="button"
                  onClick={handleClearGps}
                  aria-label="Clear My Location marker"
                  className="p-1 text-[#526478] hover:text-[#0B1F3A] cursor-pointer"
                  title="Clear My Location marker"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Clear Structured Legend */}
      {displayLegendItems.length > 0 && (
        <div className="bg-white border-t border-[#DCE4EC] px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#0B1F3A]">Map Legend</span>
            <span className="text-[10px] text-[#526478]">Not for certified navigation</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2 text-[11px] text-[#0F1E30]">
            {displayLegendItems.map((item) => (
              <div key={item.label} className="flex items-start gap-2 min-w-0">
                <span className="mt-0.5 shrink-0 flex items-center justify-center w-4 h-4" aria-hidden="true">
                  {item.variant === 'gps' ? (
                    <span className="w-3.5 h-3.5 rounded-full bg-[#2563EB] border-2 border-white ring-2 ring-[#2563EB]/35 inline-block" />
                  ) : item.variant === 'zone' ? (
                    <span
                      className="w-4 h-4 rounded-full border-2 inline-block"
                      style={{
                        borderColor: item.color,
                        backgroundColor: `${item.color}33`,
                      }}
                    />
                  ) : item.variant === 'dashed-zone' ? (
                    <span
                      className="w-4 h-4 rounded-full border-2 border-dashed inline-block"
                      style={{
                        borderColor: item.color,
                        backgroundColor: `${item.color}1A`,
                      }}
                    />
                  ) : item.variant === 'selected-ring' ? (
                    <span className="w-3.5 h-3.5 rounded-full border-[3px] border-[#0B1F3A] bg-white inline-block" />
                  ) : item.variant === 'saved-ring' ? (
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-[#0B1F3A] bg-[#E8F4F6] inline-block" />
                  ) : item.variant === 'diamond' ? (
                    <span
                      className="w-2.5 h-2.5 rotate-45 inline-block border border-white shadow-sm"
                      style={{ backgroundColor: item.color }}
                    />
                  ) : (
                    <span
                      className="w-2.5 h-2.5 rounded-full inline-block"
                      style={{ backgroundColor: item.color }}
                    />
                  )}
                </span>
                <div className="min-w-0 leading-tight">
                  <span className="font-medium block">{item.label}</span>
                  {item.description && (
                    <span className="text-[10px] text-[#526478] block mt-0.5">{item.description}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
          {legendNote && (
            <p className="text-[10px] text-[#526478] pt-1.5 border-t border-[#DCE4EC]/80 leading-relaxed">
              {legendNote}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
