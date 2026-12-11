import i18next from 'i18next';
import { useEffect, useState } from 'preact/hooks';
import en from './locales/en.json';

/**
 * All user-facing text goes through translation keys. Add a language by adding a file under
 * locales/ and listing it in `resources`.
 */
export const i18n = i18next.createInstance();

void i18n.init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: en } },
  initAsync: false,
  interpolation: { escapeValue: false },
});

export const t = i18n.t.bind(i18n);

/** Re-renders the component when the language changes. */
export function useTranslation() {
  const [, setLanguage] = useState(i18n.language);
  useEffect(() => {
    i18n.on('languageChanged', setLanguage);
    return () => i18n.off('languageChanged', setLanguage);
  }, []);
  return t;
}
