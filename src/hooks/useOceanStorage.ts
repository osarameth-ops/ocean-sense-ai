import { useCallback, useEffect, useState } from 'react';
import { LanguageCode, LocalProfile, SavedPlace, UnitSystem } from '../types/marine';

const STORAGE_KEYS = {
  language: 'oceansense_lang_v1',
  units: 'oceansense_units_v1',
  savedPlaces: 'oceansense_saved_v1',
  profile: 'oceansense_profile_v1',
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useOceanStorage() {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    const stored = safeReadJson<string>(STORAGE_KEYS.language, 'en');
    const valid: LanguageCode[] = ['en', 'si', 'ta', 'es', 'fr', 'de', 'ja', 'zh', 'hi', 'ar'];
    return valid.includes(stored as LanguageCode) ? (stored as LanguageCode) : 'en';
  });

  const [units, setUnitsState] = useState<UnitSystem>(() => {
    const stored = safeReadJson<string>(STORAGE_KEYS.units, 'metric');
    return stored === 'nautical' ? 'nautical' : 'metric';
  });

  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>(() => {
    const raw = safeReadJson<unknown>(STORAGE_KEYS.savedPlaces, []);
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is SavedPlace =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as SavedPlace).id === 'string' &&
        typeof (item as SavedPlace).name === 'string' &&
        typeof (item as SavedPlace).lat === 'number' &&
        typeof (item as SavedPlace).lon === 'number'
    );
  });

  const [profile, setProfileState] = useState<LocalProfile | null>(() =>
    safeReadJson<LocalProfile | null>(STORAGE_KEYS.profile, null)
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.language, JSON.stringify(language));
    } catch {
      // Ignore storage quota issues on restricted browsers
    }
  }, [language]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.units, JSON.stringify(units));
    } catch {
      // Ignore
    }
  }, [units]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.savedPlaces, JSON.stringify(savedPlaces));
    } catch {
      // Ignore
    }
  }, [savedPlaces]);

  useEffect(() => {
    try {
      if (profile) {
        localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
      } else {
        localStorage.removeItem(STORAGE_KEYS.profile);
      }
    } catch {
      // Ignore
    }
  }, [profile]);

  const setLanguage = useCallback((code: LanguageCode) => setLanguageState(code), []);
  const setUnits = useCallback((u: UnitSystem) => setUnitsState(u), []);

  const toggleSavedPlace = useCallback((place: Omit<SavedPlace, 'savedAt'>) => {
    setSavedPlaces((prev) => {
      const exists = prev.some((p) => p.id === place.id);
      if (exists) {
        return prev.filter((p) => p.id !== place.id);
      }
      return [{ ...place, savedAt: new Date().toISOString() }, ...prev];
    });
  }, []);

  const removeSavedPlace = useCallback((id: string) => {
    setSavedPlaces((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const isPlaceSaved = useCallback(
    (id: string) => savedPlaces.some((p) => p.id === id),
    [savedPlaces]
  );

  const setProfile = useCallback((next: LocalProfile | null) => setProfileState(next), []);

  return {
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
  };
}
