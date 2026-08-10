/**
 * @file ui-strings.ts
 * @description Built-in translations for UI-chrome strings that are baked into
 * section components (not part of the user's translatable page content). These
 * are rendered automatically in the page's current language.
 *
 * Keyed by string key first, then by language code (ISO 639-1, matching
 * SUPPORTED_LANGUAGES in ./languages.ts). `t()` falls back to the English value
 * when a language — or a specific key for that language — is missing, so an
 * unknown or partially-covered locale is always safe.
 *
 * Period labels keep their leading "/" so they slot straight into the pricing
 * markup with no other changes.
 */

export type UiStringKey =
  | "mostPopular"
  | "perMonth"
  | "perYear"
  | "perEvent"
  | "cookieNotice"
  | "cookieAccept"
  | "cookieDismiss"
  | "cookieManage"
  | "cookiePreferences"
  | "cookieEssential"
  | "cookieEssentialDesc"
  | "cookieAnalytics"
  | "cookieAnalyticsDesc"
  | "cookieCancel"
  | "cookieSave"
  | "cookiePolicy";

/** English is always present and acts as the fallback for every key. */
type LangTable = { en: string } & Record<string, string>;

const UI_STRINGS: Record<UiStringKey, LangTable> = {
  mostPopular: {
    en: "Most Popular",
    ar: "الأكثر شيوعاً",
    eu: "Ospetsuena",
    bn: "সবচেয়ে জনপ্রিয়",
    bg: "Най-популярен",
    ca: "Més popular",
    zh: "最受欢迎",
    hr: "Najpopularnije",
    cs: "Nejoblíbenější",
    da: "Mest populær",
    nl: "Meest populair",
    et: "Kõige populaarsem",
    tl: "Pinakasikat",
    fi: "Suosituin",
    fr: "Le plus populaire",
    de: "Am beliebtesten",
    el: "Πιο δημοφιλές",
    he: "הכי פופולרי",
    hi: "सबसे लोकप्रिय",
    hu: "Legnépszerűbb",
    id: "Paling Populer",
    it: "Più popolare",
    ja: "最も人気",
    ko: "가장 인기 있는",
    lv: "Populārākais",
    lt: "Populiariausias",
    ms: "Paling Popular",
    no: "Mest populær",
    fa: "محبوب‌ترین",
    pl: "Najpopularniejszy",
    pt: "Mais popular",
    ro: "Cel mai popular",
    ru: "Самый популярный",
    sr: "Најпопуларније",
    sk: "Najobľúbenejšie",
    sl: "Najbolj priljubljeno",
    es: "Más popular",
    sw: "Maarufu zaidi",
    sv: "Populärast",
    ta: "மிகவும் பிரபலமானது",
    th: "ยอดนิยมที่สุด",
    tr: "En Popüler",
    uk: "Найпопулярніший",
    ur: "سب سے مقبول",
    vi: "Phổ biến nhất",
  },
  perMonth: {
    en: "/month",
    ar: "/شهر",
    eu: "/hilabete",
    bn: "/মাস",
    bg: "/месец",
    ca: "/mes",
    zh: "/月",
    hr: "/mjesec",
    cs: "/měsíc",
    da: "/måned",
    nl: "/maand",
    et: "/kuu",
    tl: "/buwan",
    fi: "/kuukausi",
    fr: "/mois",
    de: "/Monat",
    el: "/μήνα",
    he: "/חודש",
    hi: "/माह",
    hu: "/hónap",
    id: "/bulan",
    it: "/mese",
    ja: "/月",
    ko: "/월",
    lv: "/mēnesī",
    lt: "/mėnuo",
    ms: "/bulan",
    no: "/måned",
    fa: "/ماه",
    pl: "/miesiąc",
    pt: "/mês",
    ro: "/lună",
    ru: "/месяц",
    sr: "/месец",
    sk: "/mesiac",
    sl: "/mesec",
    es: "/mes",
    sw: "/mwezi",
    sv: "/månad",
    ta: "/மாதம்",
    th: "/เดือน",
    tr: "/ay",
    uk: "/місяць",
    ur: "/ماہ",
    vi: "/tháng",
  },
  perYear: {
    en: "/year",
    ar: "/سنة",
    eu: "/urte",
    bn: "/বছর",
    bg: "/година",
    ca: "/any",
    zh: "/年",
    hr: "/godina",
    cs: "/rok",
    da: "/år",
    nl: "/jaar",
    et: "/aasta",
    tl: "/taon",
    fi: "/vuosi",
    fr: "/an",
    de: "/Jahr",
    el: "/έτος",
    he: "/שנה",
    hi: "/वर्ष",
    hu: "/év",
    id: "/tahun",
    it: "/anno",
    ja: "/年",
    ko: "/년",
    lv: "/gads",
    lt: "/metai",
    ms: "/tahun",
    no: "/år",
    fa: "/سال",
    pl: "/rok",
    pt: "/ano",
    ro: "/an",
    ru: "/год",
    sr: "/година",
    sk: "/rok",
    sl: "/leto",
    es: "/año",
    sw: "/mwaka",
    sv: "/år",
    ta: "/ஆண்டு",
    th: "/ปี",
    tr: "/yıl",
    uk: "/рік",
    ur: "/سال",
    vi: "/năm",
  },
  perEvent: {
    en: "/event",
    ar: "/حدث",
    eu: "/ekitaldi",
    bn: "/ইভেন্ট",
    bg: "/събитие",
    ca: "/esdeveniment",
    zh: "/场",
    hr: "/događaj",
    cs: "/akce",
    da: "/event",
    nl: "/evenement",
    et: "/üritus",
    tl: "/event",
    fi: "/tapahtuma",
    fr: "/événement",
    de: "/Event",
    el: "/εκδήλωση",
    he: "/אירוע",
    hi: "/इवेंट",
    hu: "/esemény",
    id: "/acara",
    it: "/evento",
    ja: "/イベント",
    ko: "/행사",
    lv: "/pasākums",
    lt: "/renginys",
    ms: "/acara",
    no: "/arrangement",
    fa: "/رویداد",
    pl: "/wydarzenie",
    pt: "/evento",
    ro: "/eveniment",
    ru: "/событие",
    sr: "/догађај",
    sk: "/podujatie",
    sl: "/dogodek",
    es: "/evento",
    sw: "/tukio",
    sv: "/evenemang",
    ta: "/நிகழ்வு",
    th: "/งาน",
    tr: "/etkinlik",
    uk: "/подія",
    ur: "/تقریب",
    vi: "/sự kiện",
  },
  // ── Cookie banner + preferences dialog ──────────────────────────────────────
  // English is the guaranteed fallback; the common site languages are covered
  // explicitly. Locales without an entry fall back to English via t().
  cookieNotice: {
    en: "We use privacy-friendly analytics to understand how visitors use this site. Accept to help us with anonymous, cookie-based insights, or dismiss to keep things anonymous.",
    es: "Usamos analíticas respetuosas con la privacidad para entender cómo se usa este sitio. Acepta para ayudarnos con datos anónimos basados en cookies, o descarta para mantener todo anónimo.",
    ca: "Fem servir analítiques respectuoses amb la privadesa per entendre com s'utilitza aquest lloc. Accepta per ajudar-nos amb dades anònimes basades en galetes, o descarta per mantenir-ho tot anònim.",
    fr: "Nous utilisons des analyses respectueuses de la vie privée pour comprendre comment les visiteurs utilisent ce site. Acceptez pour nous aider avec des données anonymes basées sur les cookies, ou refusez pour rester anonyme.",
    de: "Wir verwenden datenschutzfreundliche Analysen, um zu verstehen, wie Besucher diese Website nutzen. Akzeptieren Sie, um uns mit anonymen, cookiebasierten Einblicken zu helfen, oder lehnen Sie ab, um anonym zu bleiben.",
    it: "Utilizziamo analisi rispettose della privacy per capire come i visitatori usano questo sito. Accetta per aiutarci con dati anonimi basati sui cookie, o rifiuta per restare anonimo.",
    pt: "Usamos análises que respeitam a privacidade para entender como os visitantes usam este site. Aceite para nos ajudar com dados anônimos baseados em cookies, ou dispense para manter tudo anônimo.",
    nl: "We gebruiken privacyvriendelijke analyses om te begrijpen hoe bezoekers deze site gebruiken. Accepteer om ons te helpen met anonieme, cookiegebaseerde inzichten, of sluit om anoniem te blijven.",
  },
  cookieAccept: {
    en: "Accept",
    es: "Aceptar",
    ca: "Accepta",
    fr: "Accepter",
    de: "Akzeptieren",
    it: "Accetta",
    pt: "Aceitar",
    nl: "Accepteren",
  },
  cookieDismiss: {
    en: "Dismiss",
    es: "Descartar",
    ca: "Descarta",
    fr: "Refuser",
    de: "Ablehnen",
    it: "Rifiuta",
    pt: "Dispensar",
    nl: "Sluiten",
  },
  cookieManage: {
    en: "Manage Cookies",
    es: "Gestionar cookies",
    ca: "Gestiona les galetes",
    fr: "Gérer les cookies",
    de: "Cookies verwalten",
    it: "Gestisci i cookie",
    pt: "Gerenciar cookies",
    nl: "Cookies beheren",
  },
  cookiePreferences: {
    en: "Cookie Preferences",
    es: "Preferencias de cookies",
    ca: "Preferències de galetes",
    fr: "Préférences de cookies",
    de: "Cookie-Einstellungen",
    it: "Preferenze cookie",
    pt: "Preferências de cookies",
    nl: "Cookievoorkeuren",
  },
  cookieEssential: {
    en: "Essential",
    es: "Esenciales",
    ca: "Essencials",
    fr: "Essentiels",
    de: "Notwendig",
    it: "Essenziali",
    pt: "Essenciais",
    nl: "Essentieel",
  },
  cookieEssentialDesc: {
    en: "Required for the website to function. Cannot be disabled.",
    es: "Necesarias para que el sitio funcione. No se pueden desactivar.",
    ca: "Necessàries perquè el lloc funcioni. No es poden desactivar.",
    fr: "Nécessaires au fonctionnement du site. Ne peuvent pas être désactivés.",
    de: "Erforderlich für die Funktion der Website. Kann nicht deaktiviert werden.",
    it: "Necessari al funzionamento del sito. Non possono essere disattivati.",
    pt: "Necessárias para o site funcionar. Não podem ser desativadas.",
    nl: "Vereist voor de werking van de website. Kan niet worden uitgeschakeld.",
  },
  cookieAnalytics: {
    en: "Analytics",
    es: "Analíticas",
    ca: "Analítiques",
    fr: "Analytique",
    de: "Analyse",
    it: "Analisi",
    pt: "Análises",
    nl: "Analyse",
  },
  cookieAnalyticsDesc: {
    en: "Help us understand how visitors interact with our website.",
    es: "Nos ayudan a entender cómo interactúan los visitantes con nuestro sitio.",
    ca: "Ens ajuden a entendre com interactuen els visitants amb el nostre lloc.",
    fr: "Nous aident à comprendre comment les visiteurs interagissent avec notre site.",
    de: "Helfen uns zu verstehen, wie Besucher mit unserer Website interagieren.",
    it: "Ci aiutano a capire come i visitatori interagiscono con il nostro sito.",
    pt: "Ajudam-nos a entender como os visitantes interagem com o nosso site.",
    nl: "Helpen ons te begrijpen hoe bezoekers met onze website omgaan.",
  },
  cookieCancel: {
    en: "Cancel",
    es: "Cancelar",
    ca: "Cancel·la",
    fr: "Annuler",
    de: "Abbrechen",
    it: "Annulla",
    pt: "Cancelar",
    nl: "Annuleren",
  },
  cookieSave: {
    en: "Save Preferences",
    es: "Guardar preferencias",
    ca: "Desa les preferències",
    fr: "Enregistrer les préférences",
    de: "Einstellungen speichern",
    it: "Salva preferenze",
    pt: "Salvar preferências",
    nl: "Voorkeuren opslaan",
  },
  cookiePolicy: {
    en: "Privacy Policy",
    es: "Política de privacidad",
    ca: "Política de privadesa",
    fr: "Politique de confidentialité",
    de: "Datenschutzerklärung",
    it: "Informativa sulla privacy",
    pt: "Política de privacidade",
    nl: "Privacybeleid",
  },
};

/**
 * Translate a built-in UI string to `lang`, falling back to English when the
 * language (or that key for the language) has no entry. `lang` may be a full
 * locale like "pt-BR" — the base subtag ("pt") is tried too.
 */
export function t(key: UiStringKey, lang: string | undefined): string {
  const table = UI_STRINGS[key];
  if (!lang) return table.en;
  const exact = table[lang];
  if (exact) return exact;
  const base = lang.split("-")[0];
  const baseMatch = base ? table[base] : undefined;
  if (baseMatch) return baseMatch;
  return table.en;
}
