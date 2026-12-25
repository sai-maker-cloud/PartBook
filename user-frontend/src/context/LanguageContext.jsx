import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  CATEGORY_TRANSLATIONS,
  STATUS_TRANSLATIONS,
  SUPPORTED_LANGUAGES,
  TRANSLATIONS
} from '../i18n/translations';
import {
  computeProductContentHash,
  getCachedClientProductTranslation,
  productNeedsClientTranslation,
  translateProductClient
} from '../utils/clientTranslator';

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
  const [clientTranslations, setClientTranslations] = useState({});
  const inFlightRef = useRef(new Set());
  const clientTranslationsRef = useRef({});
  clientTranslationsRef.current = clientTranslations;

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

  const makeCacheKey = useCallback((product, targetLang) => {
    const idPart = product?._id || product?.productId || product?.partNumber || '';
    if (!idPart) return '';
    return `${idPart}:${targetLang}:${computeProductContentHash(product)}`;
  }, []);

  const ensureProductTranslated = useCallback(
    (product, targetLang = language) => {
      if (!product || !productNeedsClientTranslation(product, targetLang)) return;

      const cacheKey = makeCacheKey(product, targetLang);
      if (!cacheKey || clientTranslationsRef.current[cacheKey] || inFlightRef.current.has(cacheKey)) {
        return;
      }

      const persisted = getCachedClientProductTranslation(product, targetLang);
      if (persisted) {
        setClientTranslations((prev) =>
          prev[cacheKey] ? prev : { ...prev, [cacheKey]: persisted }
        );
        return;
      }

      inFlightRef.current.add(cacheKey);
      translateProductClient(product, targetLang)
        .then((entry) => {
          if (entry) {
            setClientTranslations((prev) => ({ ...prev, [cacheKey]: entry }));
          }
        })
        .catch(() => {})
        .finally(() => {
          inFlightRef.current.delete(cacheKey);
        });
    },
    [language, makeCacheKey]
  );

  const localizeProduct = useCallback(
    (product) => {
      if (!product) return product;
      const serverTr = product.translations?.[language];
      if (serverTr) {
        return {
          ...product,
          name: serverTr.name || product.name,
          description: serverTr.description || product.description,
          technicalSpecs:
            Array.isArray(serverTr.technicalSpecs) && serverTr.technicalSpecs.length > 0
              ? serverTr.technicalSpecs
              : product.technicalSpecs
        };
      }
      const cacheKey = makeCacheKey(product, language);
      const clientTr =
        (cacheKey && clientTranslations[cacheKey]) ||
        getCachedClientProductTranslation(product, language);
      if (clientTr) {
        return {
          ...product,
          name: clientTr.name || product.name,
          description: clientTr.description || product.description,
          technicalSpecs:
            Array.isArray(clientTr.technicalSpecs) && clientTr.technicalSpecs.length > 0
              ? clientTr.technicalSpecs
              : product.technicalSpecs
        };
      }
      return product;
    },
    [language, clientTranslations, makeCacheKey]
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
        localizeProduct,
        ensureProductTranslated
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function useLocalizedProduct(product) {
  const { language, localizeProduct, ensureProductTranslated } = useLanguage();
  useEffect(() => {
    if (product) {
      ensureProductTranslated(product, language);
    }
  }, [product, language, ensureProductTranslated]);
  return localizeProduct(product);
}
