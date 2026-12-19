import React, { createContext, useContext, useState, useEffect } from 'react';
import { Language, LANGUAGES, t } from '../i18n/translations';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  dir: 'rtl' | 'ltr';
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem('madrasa_lang') as Language;
    return saved && ['ur', 'ps', 'ar', 'en', 'ru'].includes(saved) ? saved : 'en';
  });

  const currentMeta = LANGUAGES.find((l) => l.code === language) || LANGUAGES.find((l) => l.code === 'en') || LANGUAGES[0];
  const dir = currentMeta.dir;

  useEffect(() => {
    localStorage.setItem('madrasa_lang', language);
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
  };

  const translate = (key: string) => t(key, language);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, dir, t: translate }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
