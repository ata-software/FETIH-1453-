// Bölüm 20 & 21: %100 Çevrimdışı Üç Dilli (TR / EN / RU) Yerel Sözlük ve Şehir Adı Çeviricisi
(function () {
  const ORDER = ["tr", "en", "ru"];
  const DICTS = {};
  let currentLang = "tr";
  try {
    const raw = localStorage.getItem("fetih1453_prefs_v1");
    if (raw) {
      const p = JSON.parse(raw);
      if (ORDER.includes(p.lang)) currentLang = p.lang;
    }
  } catch {}

  const CYPRUS_NAMES = {
    nicosia:   { tr: "Lefkoşa",     en: "Nicosia",    ru: "Никосия" },
    kyrenia:   { tr: "Girne",       en: "Kyrenia",    ru: "Кирения" },
    famagusta: { tr: "Gazimağusa",  en: "Famagusta",  ru: "Фамагуста" },
    morphou:   { tr: "Güzelyurt",   en: "Morphou",    ru: "Морфу" },
    trikomo:   { tr: "İskele",      en: "Trikomo",    ru: "Искеле" },
    lefka:     { tr: "Lefke",       en: "Lefka",      ru: "Лефка" },
    larnaka:   { tr: "Larnaka",     en: "Larnaca",    ru: "Ларнака" },
    larnaca:   { tr: "Larnaka",     en: "Larnaca",    ru: "Ларнака" },
    lemosos:   { tr: "Limasol",     en: "Limassol",   ru: "Лимасол" },
    limassol:  { tr: "Limasol",     en: "Limassol",   ru: "Лимасол" },
    paphos:    { tr: "Baf",         en: "Paphos",     ru: "Пафос" }
  };

  async function loadAll() {
    await Promise.all(ORDER.map(async (lang) => {
      try {
        const res = await fetch(`assets/i18n/${lang}.json`);
        if (res.ok) DICTS[lang] = await res.json();
      } catch {}
    }));
  }

  function t(key, fallback) {
    const d = DICTS[currentLang] || DICTS.tr || {};
    if (key in d) return d[key];
    return fallback != null ? fallback : key;
  }

  function unitName(type, fallback) {
    const d = DICTS[currentLang] || DICTS.tr || {};
    if (d.units && d.units[type]) return d.units[type];
    return fallback || type;
  }

  function cityName(rawName) {
    if (!rawName) return "";
    const low = String(rawName).trim().toLowerCase();
    const cy = CYPRUS_NAMES[low];
    if (cy) return cy[currentLang] || cy.tr;
    return rawName;
  }

  function setLang(lang) {
    if (!ORDER.includes(lang)) return;
    currentLang = lang;
    try {
      const raw = localStorage.getItem("fetih1453_prefs_v1");
      const p = raw ? JSON.parse(raw) : {};
      p.lang = lang;
      localStorage.setItem("fetih1453_prefs_v1", JSON.stringify(p));
    } catch {}
    if (typeof window.applyI18nToDom === "function") window.applyI18nToDom();
  }

  window.I18N = {
    ORDER,
    loadAll,
    t,
    unitName,
    cityName,
    getLang: () => currentLang,
    setLang
  };
})();
