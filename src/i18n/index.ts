import { LanguageCode } from '../types/marine';
import { TranslationDictionary } from './types';
import { en } from './en';
import { si, ta, es, fr } from './translations_part1';
import { de, ja, zh, hi, ar } from './translations_part2';

export interface LanguageOption {
  code: LanguageCode;
  nativeName: string;
  englishName: string;
  dir: 'ltr' | 'rtl';
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', dir: 'ltr' },
  { code: 'si', nativeName: 'සිංහල', englishName: 'Sinhala', dir: 'ltr' },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', dir: 'ltr' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', dir: 'ltr' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', dir: 'ltr' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', dir: 'ltr' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', dir: 'ltr' },
  { code: 'zh', nativeName: '简体中文', englishName: 'Simplified Chinese', dir: 'ltr' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', dir: 'ltr' },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', dir: 'rtl' },
];

export const DICTIONARIES: Record<LanguageCode, TranslationDictionary> = {
  en,
  si,
  ta,
  es,
  fr,
  de,
  ja,
  zh,
  hi,
  ar,
};

export function getDictionary(code: LanguageCode): TranslationDictionary {
  return DICTIONARIES[code] ?? en;
}

export function getLanguageDir(code: LanguageCode): 'ltr' | 'rtl' {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code)?.dir ?? 'ltr';
}
