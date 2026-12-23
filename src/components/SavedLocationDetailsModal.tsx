import { useEffect } from 'react';
import {
  BookmarkCheck,
  Compass,
  Droplets,
  MapPin,
  Thermometer,
  Trash2,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  BatchMarineItem,
  FishSpeciesProfile,
  OceanLocation,
  SavedPlace,
  UnitSystem,
} from '../types/marine';
import { TranslationDictionary } from '../i18n/types';
import {
  degToCompass,
  FactorStatus,
  FishingEnvironmentalEvaluation,
  formatCoord,
  formatSpeed,
  formatTemp,
  formatTimestamp,
  formatWaveHeight,
} from '../utils/marineMath';
import { DataLabelText } from './DataMeta';

interface SavedLocationDetailsModalProps {
  place: SavedPlace;
  matchedZone: OceanLocation | null;
  reading: BatchMarineItem | null;
  evaluation: FishingEnvironmentalEvaluation | null;
  selectedSpecies: FishSpeciesProfile;
  batchFetchedAt: string | null;
  units: UnitSystem;
  t: TranslationDictionary;
  onClose: () => void;
  onViewOnMap: (place: SavedPlace) => void;
  onRequestRemove: (place: SavedPlace) => void;
}

const FACTOR_TEXT_CLASS: Record<FactorStatus, string> = {
  favorable: 'text-[#0B7883]',
  moderate: 'text-amber-700',
  caution: 'text-rose-700',
  unavailable: 'text-[#526478]',
};

const FACTOR_GLYPH: Record<FactorStatus, string> = {
  favorable: '●',
  moderate: '◐',
  caution: '▲',
  unavailable: '○',
};

export function SavedLocationDetailsModal({
  place,
  matchedZone,
  reading,
  evaluation,
  selectedSpecies,
  batchFetchedAt,
  units,
  t,
  onClose,
  onViewOnMap,
  onRequestRemove,
}: SavedLocationDetailsModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const resolvedRegion =
    matchedZone?.region ?? place.region ?? 'Sri Lanka saved coordinate';
  const hasActualData = Boolean(evaluation?.hasActualData);
  const windText =
    reading?.windSpeedKmh !== null && reading?.windSpeedKmh !== undefined
      ? `${formatSpeed(reading.windSpeedKmh, units)}${
          reading.windDirectionDeg !== null && reading.windDirectionDeg !== undefined
            ? ` ${degToCompass(reading.windDirectionDeg)}`
            : ''
        }`
      : 'Data unavailable';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="saved-details-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#071527]/60"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Dialog Content */}
      <div className="relative z-10 w-full sm:max-w-xl max-h-[90vh] overflow-y-auto bg-white rounded-t-xl sm:rounded-xl border border-[#DCE4EC] shadow-xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white border-b border-[#DCE4EC] px-5 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#0B7883] inline-flex items-center gap-1.5">
              <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
              Saved Fishing Location
            </p>
            <h2
              id="saved-details-title"
              className="text-lg font-semibold text-[#0B1F3A] mt-0.5 leading-snug"
            >
              {place.name}
            </h2>
            <p className="text-xs text-[#526478] mt-0.5">
              {resolvedRegion}
              {matchedZone?.coastSide ? ` · ${matchedZone.coastSide} coast` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved location details"
            className="p-2 -me-1 -mt-1 rounded-md text-[#526478] hover:text-[#0B1F3A] hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 text-xs">
          {/* Saved Record Metadata */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-[#DCE4EC] rounded-lg p-3.5">
            <div>
              <p className="text-[11px] text-[#526478]">Coordinates</p>
              <p className="metric-value font-semibold text-[#0B1F3A] mt-0.5">
                {formatCoord(place.lat, 'lat')} · {formatCoord(place.lon, 'lon')}
              </p>
              <p className="metric-value text-[10px] text-[#526478] mt-0.5">
                {place.lat.toFixed(5)}, {place.lon.toFixed(5)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#526478]">Saved date</p>
              <p className="metric-value font-medium text-[#0F1E30] mt-0.5">
                {formatTimestamp(place.savedAt)}
              </p>
              {place.note && (
                <p className="text-[11px] text-[#526478] mt-0.5">{place.note}</p>
              )}
            </div>
          </section>

          {/* Latest Environmental Model Conditions */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0B1F3A]">
                Fishing-Zone Conditions
              </h3>
              <DataLabelText
                classification={hasActualData ? 'forecast' : 'unavailable'}
                t={t}
              />
            </div>

            {matchedZone && reading && evaluation ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="border border-[#DCE4EC] rounded-md p-3">
                    <p className="text-[11px] text-[#526478] inline-flex items-center gap-1">
                      <Thermometer className="w-3.5 h-3.5 text-[#0F4C81]" />
                      {t.metrics.sst}
                    </p>
                    <p className="metric-value text-base font-semibold text-[#0B1F3A] mt-1">
                      {formatTemp(reading.sstC)}
                    </p>
                  </div>
                  <div className="border border-[#DCE4EC] rounded-md p-3">
                    <p className="text-[11px] text-[#526478] inline-flex items-center gap-1">
                      <Waves className="w-3.5 h-3.5 text-[#0E9AA7]" />
                      {t.metrics.waveHeight}
                    </p>
                    <p className="metric-value text-base font-semibold text-[#0B1F3A] mt-1">
                      {formatWaveHeight(reading.waveHeightM, units)}
                    </p>
                  </div>
                  <div className="border border-[#DCE4EC] rounded-md p-3">
                    <p className="text-[11px] text-[#526478] inline-flex items-center gap-1">
                      <Wind className="w-3.5 h-3.5 text-[#0F4C81]" />
                      {t.metrics.wind}
                    </p>
                    <p className="metric-value text-sm font-semibold text-[#0B1F3A] mt-1">
                      {windText}
                    </p>
                  </div>
                  <div className="border border-[#DCE4EC] rounded-md p-3">
                    <p className="text-[11px] text-[#526478] inline-flex items-center gap-1">
                      <Compass className="w-3.5 h-3.5 text-[#0E9AA7]" />
                      {t.metrics.current}
                    </p>
                    <p className="metric-value text-sm font-semibold text-[#0B1F3A] mt-1">
                      {formatSpeed(reading.currentVelocityKmh, units)}
                    </p>
                  </div>
                  <div className="col-span-2 border border-[#DCE4EC] rounded-md p-3 bg-slate-50/75 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#526478] inline-flex items-center gap-1">
                      <Droplets className="w-3.5 h-3.5 text-[#526478]" />
                      {t.metrics.chlorophyll}
                    </span>
                    <span className="text-[11px] font-medium text-[#526478]">
                      Data unavailable — Integration not configured
                    </span>
                  </div>
                </div>

                {/* Suitability Summary */}
                <div className="border border-[#DCE4EC] rounded-md p-3.5 bg-slate-50 space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0B1F3A]">
                      {evaluation.label}
                    </p>
                    <p className="text-[11px] text-[#526478]">
                      Target: <strong className="font-medium text-[#0F1E30]">{selectedSpecies.commonName}</strong>
                    </p>
                  </div>
                  <p className="text-[11px] text-[#0F1E30] leading-relaxed">
                    {evaluation.summaryReason}
                  </p>
                  <dl className="divide-y divide-[#DCE4EC] pt-1">
                    {evaluation.factors.slice(0, 5).map((factor) => (
                      <div key={factor.id} className="py-1.5 flex items-center justify-between gap-3">
                        <dt className="text-[11px] text-[#526478] truncate">{factor.label}</dt>
                        <dd
                          className={`text-[11px] font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${FACTOR_TEXT_CLASS[factor.status]}`}
                        >
                          <span aria-hidden="true" className="text-[9px]">
                            {FACTOR_GLYPH[factor.status]}
                          </span>
                          {factor.statusText}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                {/* Provenance */}
                <div className="text-[11px] text-[#526478] space-y-1 leading-relaxed">
                  {matchedZone.seasonNote && (
                    <p>
                      <strong className="font-medium text-[#0F1E30]">Region note:</strong>{' '}
                      {matchedZone.seasonNote}.
                    </p>
                  )}
                  <p>
                    <strong className="font-medium text-[#0F1E30]">Data source:</strong> Open-Meteo
                    Marine &amp; Weather API (gridded forecast model)
                    {reading.modelTime ? ` · Forecast ${formatTimestamp(reading.modelTime)}` : ''}
                    {batchFetchedAt ? ` · Updated ${formatTimestamp(batchFetchedAt)}` : ''}.
                  </p>
                  <p>
                    Potential fishing zone estimate only. Forecast models cannot directly detect
                    individual fish.
                  </p>
                </div>
              </>
            ) : (
              <div className="border border-[#DCE4EC] rounded-md p-4 bg-slate-50 text-[#526478] leading-relaxed">
                Data unavailable for this saved location right now. You can still view its exact
                saved coordinates on the map or keep it saved in this browser.
              </div>
            )}
          </section>
        </div>

        {/* Footer Actions — Remove stays clearly separated */}
        <div className="sticky bottom-0 bg-white border-t border-[#DCE4EC] px-5 py-3.5 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => onRequestRemove(place)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove saved location
          </button>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#DCE4EC] bg-white text-[#0B1F3A] hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => onViewOnMap(place)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#0F4C81] text-white hover:bg-[#0B3A63] cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              View on Map
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ConfirmRemoveModalProps {
  place: SavedPlace;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmRemoveSavedModal({
  place,
  onCancel,
  onConfirm,
}: ConfirmRemoveModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-remove-title"
      aria-describedby="confirm-remove-desc"
    >
      <div
        className="fixed inset-0 bg-[#071527]/65"
        onClick={onCancel}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-sm bg-white rounded-xl border border-[#DCE4EC] shadow-xl p-5 space-y-4">
        <div>
          <h2 id="confirm-remove-title" className="text-base font-semibold text-[#0B1F3A]">
            Remove saved location?
          </h2>
          <p id="confirm-remove-desc" className="text-xs text-[#526478] mt-1.5 leading-relaxed">
            Are you sure you want to remove{' '}
            <strong className="font-semibold text-[#0F1E30]">{place.name}</strong> (
            <span className="metric-value">
              {formatCoord(place.lat, 'lat')}, {formatCoord(place.lon, 'lon')}
            </span>
            ) from your saved fishing locations?
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#DCE4EC] bg-white text-[#0B1F3A] hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-rose-700 text-white hover:bg-rose-800 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}
