import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  CATEGORY_TRANSLATIONS,
  STATUS_TRANSLATIONS,
  SUPPORTED_LANGUAGES,
  TRANSLATIONS
} from '../i18n/translations';

const STORAGE_KEY = 'pb_user_language';
const VALID_CODES = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));

function getInitialLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && VALID_CODES.has(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return 'en';
}

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(getInitialLanguage);

  const setLanguage = useCallback((nextCode) => {
    if (!VALID_CODES.has(nextCode)) return;
    setLanguageState(nextCode);
    try {
      localStorage.setItem(STORAGE_KEY, nextCode);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const t = useCallback(
    (key, vars = null) => {
      const dict = TRANSLATIONS[language] || TRANSLATIONS.en;
      const template = dict[key] ?? TRANSLATIONS.en[key] ?? key;
      if (!vars) return template;
      return template.replace(/\{(\w+)\}/g, (_match, k) =>
        vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : `{${k}}`
      );
    },
    [language]
  );

  const tCategory = useCallback(
    (category) => {
      if (!category) return '';
      const entry = CATEGORY_TRANSLATIONS[category];
      return entry?.[language] || entry?.en || category;
    },
    [language]
  );

  const tStatus = useCallback(
    (status) => {
      if (!status) return '';
      const entry = STATUS_TRANSLATIONS[status];
      return entry?.[language] || entry?.en || status;
    },
    [language]
  );

  const localizeProduct = useCallback(
    (product) => {
      if (!product) return product;
      const tr = product.translations?.[language];
      if (!tr) return product;
      return {
        ...product,
        name: tr.name || product.name,
        description: tr.description || product.description,
        technicalSpecs:
          Array.isArray(tr.technicalSpecs) && tr.technicalSpecs.length > 0
            ? tr.technicalSpecs
            : product.technicalSpecs
      };
    },
    [language]
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        languages: SUPPORTED_LANGUAGES,
        t,
        tCategory,
        tStatus,
        localizeProduct
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
