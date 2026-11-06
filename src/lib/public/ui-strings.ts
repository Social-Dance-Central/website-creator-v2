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

import { ANNOUNCEMENT_KIND_LABELS } from "@shared/announcement-kinds";
import { fillPlaceholders, pickLocalized } from "@shared/localized";
import { APP_UI_STRINGS, type AppUiStringKey } from "./ui-strings-app";
import { ACCOUNT_UI_STRINGS, type AccountUiStringKey } from "./ui-strings-account";

type BaseUiStringKey =
  | "mostPopular"
  | "perMonth"
  | "perYear"
  | "perEvent"
  | "cookieNotice"
  | "cookieAcceptAll"
  | "cookieNecessaryOnly"
  | "cookieManage"
  | "cookiePreferences"
  | "cookieEssential"
  | "cookieEssentialDesc"
  | "cookieAnalytics"
  | "cookieAnalyticsDesc"
  | "cookieMarketing"
  | "cookieMarketingDesc"
  | "cookieCancel"
  | "cookieSave"
  | "cookiePolicy"
  | "blogLatestPosts"
  | "blogViewAll"
  | "blogNoPosts"
  | "installAppTitle"
  | "installAppAndroid"
  | "installAppIos"
  | "installAppButton"
  | "installAppDismiss"
  | "formSubmitAnother"
  | "formTimedOut"
  | "notifyPromptTitle"
  | "notifyPromptBody"
  | "notifyEnable"
  | "notifyEnabling"
  | "notifyEnabled"
  | "notifyDisabled"
  | "notifyBlocked"
  | "notifyFailed"
  | "notifyInstallFirst"
  | "notifyGotIt"
  | "notifyInboxTitle"
  | "notifyInboxUnread"
  | "notifyInboxNew"
  | "notifyInboxEmpty"
  | "notifyInboxLoading"
  | "notifyInboxError"
  | "notifyClose"
  | "notifyOpenLink"
  | "notifyPushOn"
  | "notifyPushOff"
  | "notifyPushOnHint"
  | "notifyPushOffHint"
  | "notifyPushUnsupported"
  | "notifyTurnOn"
  | "notifyTurnOff"
  | "notifyNewBanner"
  | "notifyReminderBanner"
  | "notifyKindInfo"
  | "notifyKindSchedule"
  | "notifyKindUrgent"
  | "chromeOpenMenu"
  | "chromeCloseMenu"
  | "chromeToggleSubmenu"
  | "chromeChangeLanguage"
  | "chromeSelectLanguage"
  | "chromeLanguageOptions"
  | "chromeCloseLanguageSwitcher"
  | "chromeCookieNotice"
  | "chromeGalleryScrollLeft"
  | "chromeGalleryScrollRight"
  | "chromeGalleryClose"
  | "chromeGalleryPrevious"
  | "chromeGalleryNext"
  | "chromeGalleryCounter"
  | "chromeClose"
  | "chromeChooseFile"
  | "chromeHome"
  | "chromeCurrentLanguage"
  | "chromeScrollNext"
  | "chromeVideo"
  | "chromeLogo"
  | "chromeHeroImage"
  | "chromeGalleryImage"
  | "chromeFormAccepted"
  | "chromeVideoMissing"
  | "chromeVideoInvalid"
  | "chromeVideoUnsupported"
  | "chromeErrorTitle"
  | "chromeErrorBody"
  | "chromeErrorRefresh";

/** Every built-in UI string key (the festival-app ones live in ./ui-strings-app.ts, the Accounts plugin's in ./ui-strings-account.ts). */
export type UiStringKey = BaseUiStringKey | AppUiStringKey | AccountUiStringKey;

/** English is always present and acts as the fallback for every key. */
type LangTable = { en: string } & Record<string, string>;

/** The base table (exported for the completeness test of its `notify*` keys). */
export const BASE_UI_STRINGS: Record<BaseUiStringKey, LangTable> = {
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
    en: "We use cookies for analytics and marketing to understand how visitors use this site and to measure our campaigns. Accept all to help us, or keep only what's necessary. You can change this anytime under “Manage Cookies”.",
    es: "Usamos cookies de analítica y marketing para entender cómo se usa este sitio y medir nuestras campañas. Acepta todo para ayudarnos, o conserva solo lo necesario. Puedes cambiarlo cuando quieras en «Gestionar cookies».",
    ca: "Fem servir galetes d'analítica i màrqueting per entendre com s'utilitza aquest lloc i mesurar les nostres campanyes. Accepta-ho tot per ajudar-nos, o conserva només el necessari. Ho pots canviar quan vulguis a «Gestiona les galetes».",
    fr: "Nous utilisons des cookies d'analyse et de marketing pour comprendre l'utilisation du site et mesurer nos campagnes. Acceptez tout pour nous aider, ou ne gardez que le nécessaire. Vous pouvez changer à tout moment via « Gérer les cookies ».",
    de: "Wir verwenden Cookies für Analyse und Marketing, um zu verstehen, wie die Website genutzt wird, und um unsere Kampagnen zu messen. Akzeptieren Sie alle, um uns zu helfen, oder behalten Sie nur das Nötige. Änderbar jederzeit unter „Cookies verwalten“.",
    it: "Usiamo cookie di analisi e marketing per capire come viene usato il sito e misurare le nostre campagne. Accetta tutto per aiutarci, o mantieni solo il necessario. Puoi modificare in qualsiasi momento da «Gestisci i cookie».",
    pt: "Usamos cookies de análise e marketing para entender como o site é usado e medir nossas campanhas. Aceite tudo para nos ajudar, ou mantenha apenas o necessário. Você pode alterar a qualquer momento em «Gerenciar cookies».",
    nl: "We gebruiken cookies voor analyse en marketing om te begrijpen hoe deze site wordt gebruikt en om onze campagnes te meten. Accepteer alles om ons te helpen, of houd alleen het noodzakelijke. Je kunt dit altijd wijzigen via “Cookies beheren”.",
  },
  cookieAcceptAll: {
    en: "Accept all",
    es: "Aceptar todo",
    ca: "Accepta-ho tot",
    fr: "Tout accepter",
    de: "Alle akzeptieren",
    it: "Accetta tutto",
    pt: "Aceitar tudo",
    nl: "Alles accepteren",
  },
  cookieNecessaryOnly: {
    en: "Necessary only",
    es: "Solo necesarias",
    ca: "Només necessàries",
    fr: "Nécessaires uniquement",
    de: "Nur notwendige",
    it: "Solo necessari",
    pt: "Apenas necessários",
    nl: "Alleen noodzakelijke",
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
  cookieMarketing: {
    en: "Marketing",
    es: "Marketing",
    ca: "Màrqueting",
    fr: "Marketing",
    de: "Marketing",
    it: "Marketing",
    pt: "Marketing",
    nl: "Marketing",
  },
  cookieMarketingDesc: {
    en: "Used for targeted advertising and measuring ad effectiveness.",
    es: "Se usan para publicidad personalizada y para medir la eficacia de los anuncios.",
    ca: "S'utilitzen per a publicitat personalitzada i per mesurar l'eficàcia dels anuncis.",
    fr: "Utilisés pour la publicité ciblée et la mesure de l'efficacité des annonces.",
    de: "Werden für zielgerichtete Werbung und die Messung der Anzeigenwirkung verwendet.",
    it: "Usati per pubblicità mirata e per misurare l'efficacia degli annunci.",
    pt: "Usados para publicidade direcionada e para medir a eficácia dos anúncios.",
    nl: "Gebruikt voor gerichte advertenties en het meten van advertentie-effectiviteit.",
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
  // Blog section (BlogSection.tsx): default title, "view all" link, empty state.
  blogLatestPosts: {
    en: "Latest Posts",
    es: "Últimas entradas",
    ca: "Darreres entrades",
    fr: "Derniers articles",
    de: "Neueste Beiträge",
    it: "Ultimi articoli",
    pt: "Últimas publicações",
    nl: "Nieuwste berichten",
  },
  blogViewAll: {
    en: "View All",
    es: "Ver todo",
    ca: "Veure-ho tot",
    fr: "Tout voir",
    de: "Alle ansehen",
    it: "Vedi tutto",
    pt: "Ver tudo",
    nl: "Alles bekijken",
  },
  blogNoPosts: {
    en: "No posts published yet.",
    es: "Todavía no hay entradas publicadas.",
    ca: "Encara no hi ha entrades publicades.",
    fr: "Aucun article publié pour le moment.",
    de: "Noch keine Beiträge veröffentlicht.",
    it: "Nessun articolo pubblicato per ora.",
    pt: "Ainda não há publicações.",
    nl: "Nog geen berichten gepubliceerd.",
  },
  // App install banner. `{name}` = the app name; `{share}` = the iOS Share icon.
  installAppTitle: {
    en: "Install {name}",
    es: "Instala {name}",
    ca: "Instal·la {name}",
    fr: "Installer {name}",
    de: "{name} installieren",
    it: "Installa {name}",
    pt: "Instale {name}",
    nl: "Installeer {name}",
  },
  installAppAndroid: {
    en: "Add the app to your home screen for quick access, even offline.",
    es: "Añade la app a tu pantalla de inicio para tenerla a mano, incluso sin conexión.",
    ca: "Afegeix l'app a la pantalla d'inici per tenir-la a mà, fins i tot sense connexió.",
    fr: "Ajoutez l'app à votre écran d'accueil pour y accéder vite, même hors ligne.",
    de: "Füge die App zu deinem Startbildschirm hinzu – schnell griffbereit, auch offline.",
    it: "Aggiungi l'app alla schermata Home per averla sempre a portata, anche offline.",
    pt: "Adicione o app à tela inicial para acesso rápido, mesmo offline.",
    nl: "Zet de app op je beginscherm voor snelle toegang, ook offline.",
  },
  installAppIos: {
    en: "Tap {share} then “Add to Home Screen”.",
    es: "Toca {share} y luego «Añadir a pantalla de inicio».",
    ca: "Toca {share} i després «Afegeix a la pantalla d'inici».",
    fr: "Touchez {share} puis « Sur l'écran d'accueil ».",
    de: "Tippe auf {share} und dann auf „Zum Home-Bildschirm“.",
    it: "Tocca {share} e poi “Aggiungi alla schermata Home”.",
    pt: "Toque em {share} e depois em “Adicionar à Tela de Início”.",
    nl: "Tik op {share} en daarna op „Zet op beginscherm”.",
  },
  installAppButton: {
    en: "Install",
    es: "Instalar",
    ca: "Instal·la",
    fr: "Installer",
    de: "Installieren",
    it: "Installa",
    pt: "Instalar",
    nl: "Installeren",
  },
  // Form section (FormSection.tsx): default label of the post-submit reset
  // button. Editors can override it per section via `resetLabel`.
  formSubmitAnother: {
    en: "Submit Another Response",
    es: "Enviar otra respuesta",
    ca: "Envia una altra resposta",
    fr: "Envoyer une autre réponse",
    de: "Weitere Antwort senden",
    it: "Invia un'altra risposta",
    pt: "Enviar outra resposta",
    nl: "Nog een antwoord versturen",
  },
  // Form section: shown when the submit request gets no answer within its deadline.
  formTimedOut: {
    en: "Sending took too long. Please check your connection and try again.",
    es: "El envío ha tardado demasiado. Comprueba tu conexión e inténtalo de nuevo.",
    ca: "L'enviament ha trigat massa. Comprova la connexió i torna-ho a provar.",
    fr: "L'envoi a pris trop de temps. Vérifiez votre connexion et réessayez.",
    de: "Das Senden hat zu lange gedauert. Bitte prüfe deine Verbindung und versuche es erneut.",
    it: "L'invio ha richiesto troppo tempo. Controlla la connessione e riprova.",
    pt: "O envio demorou demasiado. Verifique a sua ligação e tente novamente.",
    nl: "Verzenden duurde te lang. Controleer je verbinding en probeer het opnieuw.",
  },
  installAppDismiss: {
    en: "Not now",
    es: "Ahora no",
    ca: "Ara no",
    fr: "Pas maintenant",
    de: "Nicht jetzt",
    it: "Non ora",
    pt: "Agora não",
    nl: "Niet nu",
  },

  // Notifications plugin (AppNotifications.tsx): first-visit banner, the bell on the
  // app home and the popup an announcement opens.
  notifyPromptTitle: {
    en: "Stay updated!",
    es: "¡Mantente al día!",
    ca: "Estigues al dia!",
    fr: "Restez informé !",
    de: "Bleib auf dem Laufenden!",
    it: "Resta aggiornato!",
    pt: "Fique por dentro!",
    nl: "Blijf op de hoogte!",
  },
  notifyPromptBody: {
    en: "Get festival reminders and announcements.",
    es: "Recibe avisos y recordatorios del festival.",
    ca: "Rep avisos i recordatoris del festival.",
    fr: "Recevez les rappels et annonces du festival.",
    de: "Erhalte Erinnerungen und Ankündigungen zum Festival.",
    it: "Ricevi promemoria e annunci del festival.",
    pt: "Receba lembretes e avisos do festival.",
    nl: "Ontvang herinneringen en aankondigingen van het festival.",
  },
  notifyEnable: {
    en: "Enable",
    es: "Activar",
    ca: "Activa",
    fr: "Activer",
    de: "Aktivieren",
    it: "Attiva",
    pt: "Ativar",
    nl: "Inschakelen",
  },
  notifyEnabling: {
    en: "Enabling…",
    es: "Activando…",
    ca: "Activant…",
    fr: "Activation…",
    de: "Wird aktiviert…",
    it: "Attivazione…",
    pt: "Ativando…",
    nl: "Inschakelen…",
  },
  notifyEnabled: {
    en: "Notifications enabled. You'll receive festival updates.",
    es: "Notificaciones activadas. Recibirás las novedades del festival.",
    ca: "Notificacions activades. Rebràs les novetats del festival.",
    fr: "Notifications activées. Vous recevrez les nouvelles du festival.",
    de: "Benachrichtigungen aktiviert. Du erhältst Festival-Updates.",
    it: "Notifiche attivate. Riceverai le novità del festival.",
    pt: "Notificações ativadas. Você receberá as novidades do festival.",
    nl: "Meldingen ingeschakeld. Je ontvangt festivalupdates.",
  },
  notifyDisabled: {
    en: "Notifications disabled.",
    es: "Notificaciones desactivadas.",
    ca: "Notificacions desactivades.",
    fr: "Notifications désactivées.",
    de: "Benachrichtigungen deaktiviert.",
    it: "Notifiche disattivate.",
    pt: "Notificações desativadas.",
    nl: "Meldingen uitgeschakeld.",
  },
  notifyBlocked: {
    en: "Notifications are blocked. Allow them in your browser settings.",
    es: "Las notificaciones están bloqueadas. Permítelas en los ajustes del navegador.",
    ca: "Les notificacions estan bloquejades. Permet-les a la configuració del navegador.",
    fr: "Les notifications sont bloquées. Autorisez-les dans les réglages du navigateur.",
    de: "Benachrichtigungen sind blockiert. Erlaube sie in den Browser-Einstellungen.",
    it: "Le notifiche sono bloccate. Consentile nelle impostazioni del browser.",
    pt: "As notificações estão bloqueadas. Permita-as nas configurações do navegador.",
    nl: "Meldingen zijn geblokkeerd. Sta ze toe in je browserinstellingen.",
  },
  notifyFailed: {
    en: "Couldn't enable notifications. Please try again.",
    es: "No se han podido activar las notificaciones. Inténtalo de nuevo.",
    ca: "No s'han pogut activar les notificacions. Torna-ho a provar.",
    fr: "Impossible d'activer les notifications. Réessayez.",
    de: "Benachrichtigungen konnten nicht aktiviert werden. Bitte erneut versuchen.",
    it: "Impossibile attivare le notifiche. Riprova.",
    pt: "Não foi possível ativar as notificações. Tente novamente.",
    nl: "Meldingen konden niet worden ingeschakeld. Probeer het opnieuw.",
  },
  notifyInstallFirst: {
    en: "On iPhone, add the app to your Home Screen first (Share → Add to Home Screen), then turn on notifications from there.",
    es: "En iPhone, añade primero la app a la pantalla de inicio (Compartir → Añadir a pantalla de inicio) y activa las notificaciones desde ahí.",
    ca: "A l'iPhone, afegeix primer l'app a la pantalla d'inici (Compartir → Afegeix a la pantalla d'inici) i activa-hi les notificacions.",
    fr: "Sur iPhone, ajoutez d'abord l'app à l'écran d'accueil (Partager → Sur l'écran d'accueil), puis activez les notifications depuis là.",
    de: "Auf dem iPhone zuerst die App zum Home-Bildschirm hinzufügen (Teilen → Zum Home-Bildschirm) und dort die Benachrichtigungen einschalten.",
    it: "Su iPhone aggiungi prima l'app alla schermata Home (Condividi → Aggiungi alla schermata Home), poi attiva le notifiche da lì.",
    pt: "No iPhone, adicione primeiro o app à Tela de Início (Compartilhar → Adicionar à Tela de Início) e ative as notificações a partir dali.",
    nl: "Zet op een iPhone eerst de app op je beginscherm (Deel → Zet op beginscherm) en schakel daar de meldingen in.",
  },
  notifyGotIt: {
    en: "Got it!",
    es: "¡Entendido!",
    ca: "Entesos!",
    fr: "Compris !",
    de: "Alles klar!",
    it: "Capito!",
    pt: "Entendi!",
    nl: "Begrepen!",
  },

  // The announcements inbox the bell opens (AnnouncementInbox.tsx), its push row, the
  // unread banner and the in-app session reminder (InAppBanners.tsx).
  notifyInboxTitle: {
    en: "Announcements",
    es: "Avisos",
    ca: "Avisos",
    fr: "Annonces",
    de: "Ankündigungen",
    it: "Annunci",
    pt: "Avisos",
    nl: "Aankondigingen",
  },
  notifyInboxUnread: {
    en: "Announcements, {count} new",
    es: "Avisos, {count} nuevos",
    ca: "Avisos, {count} nous",
    fr: "Annonces, {count} nouvelles",
    de: "Ankündigungen, {count} neu",
    it: "Annunci, {count} nuovi",
    pt: "Avisos, {count} novos",
    nl: "Aankondigingen, {count} nieuw",
  },
  notifyInboxNew: {
    en: "New",
    es: "Nuevo",
    ca: "Nou",
    fr: "Nouveau",
    de: "Neu",
    it: "Nuovo",
    pt: "Novo",
    nl: "Nieuw",
  },
  notifyInboxEmpty: {
    en: "No announcements yet. They will appear here.",
    es: "Aún no hay avisos. Aparecerán aquí.",
    ca: "Encara no hi ha avisos. Apareixeran aquí.",
    fr: "Pas encore d'annonces. Elles apparaîtront ici.",
    de: "Noch keine Ankündigungen. Sie erscheinen hier.",
    it: "Ancora nessun annuncio. Compariranno qui.",
    pt: "Ainda não há avisos. Eles aparecerão aqui.",
    nl: "Nog geen aankondigingen. Ze verschijnen hier.",
  },
  notifyInboxLoading: {
    en: "Loading announcements…",
    es: "Cargando avisos…",
    ca: "Carregant avisos…",
    fr: "Chargement des annonces…",
    de: "Ankündigungen werden geladen…",
    it: "Caricamento degli annunci…",
    pt: "Carregando avisos…",
    nl: "Aankondigingen laden…",
  },
  notifyInboxError: {
    en: "Couldn't load the announcements. Check your connection; the app tries again shortly.",
    es: "No se han podido cargar los avisos. Revisa la conexión; la app lo volverá a intentar en breve.",
    ca: "No s'han pogut carregar els avisos. Revisa la connexió; l'app ho tornarà a provar aviat.",
    fr: "Impossible de charger les annonces. Vérifiez votre connexion ; l'app réessaiera bientôt.",
    de: "Die Ankündigungen konnten nicht geladen werden. Prüfe deine Verbindung; die App versucht es gleich erneut.",
    it: "Impossibile caricare gli annunci. Controlla la connessione; l'app riproverà a breve.",
    pt: "Não foi possível carregar os avisos. Verifique a conexão; o app tentará novamente em breve.",
    nl: "De aankondigingen konden niet worden geladen. Controleer je verbinding; de app probeert het zo opnieuw.",
  },
  notifyClose: {
    en: "Close",
    es: "Cerrar",
    ca: "Tanca",
    fr: "Fermer",
    de: "Schließen",
    it: "Chiudi",
    pt: "Fechar",
    nl: "Sluiten",
  },
  notifyOpenLink: {
    en: "Open",
    es: "Abrir",
    ca: "Obre",
    fr: "Ouvrir",
    de: "Öffnen",
    it: "Apri",
    pt: "Abrir",
    nl: "Openen",
  },
  notifyPushOn: {
    en: "Notifications are on",
    es: "Las notificaciones están activadas",
    ca: "Les notificacions estan activades",
    fr: "Les notifications sont activées",
    de: "Benachrichtigungen sind an",
    it: "Le notifiche sono attive",
    pt: "As notificações estão ativadas",
    nl: "Meldingen staan aan",
  },
  notifyPushOff: {
    en: "Notifications are off",
    es: "Las notificaciones están desactivadas",
    ca: "Les notificacions estan desactivades",
    fr: "Les notifications sont désactivées",
    de: "Benachrichtigungen sind aus",
    it: "Le notifiche sono disattivate",
    pt: "As notificações estão desativadas",
    nl: "Meldingen staan uit",
  },
  notifyPushOnHint: {
    en: "This phone gets announcements and reminders, even with the app closed.",
    es: "Este móvil recibe avisos y recordatorios, incluso con la app cerrada.",
    ca: "Aquest mòbil rep avisos i recordatoris, fins i tot amb l'app tancada.",
    fr: "Ce téléphone reçoit les annonces et les rappels, même app fermée.",
    de: "Dieses Handy bekommt Ankündigungen und Erinnerungen, auch wenn die App geschlossen ist.",
    it: "Questo telefono riceve annunci e promemoria, anche con l'app chiusa.",
    pt: "Este celular recebe avisos e lembretes, mesmo com o app fechado.",
    nl: "Deze telefoon krijgt aankondigingen en herinneringen, ook als de app dicht is.",
  },
  notifyPushOffHint: {
    en: "Turn them on to get announcements and reminders when the app is closed. New announcements always appear here.",
    es: "Actívalas para recibir avisos y recordatorios con la app cerrada. Los avisos nuevos siempre aparecen aquí.",
    ca: "Activa-les per rebre avisos i recordatoris amb l'app tancada. Els avisos nous sempre apareixen aquí.",
    fr: "Activez-les pour recevoir annonces et rappels app fermée. Les nouvelles annonces apparaissent toujours ici.",
    de: "Schalte sie ein, um Ankündigungen und Erinnerungen bei geschlossener App zu bekommen. Neue Ankündigungen erscheinen immer hier.",
    it: "Attivale per ricevere annunci e promemoria con l'app chiusa. I nuovi annunci compaiono sempre qui.",
    pt: "Ative-as para receber avisos e lembretes com o app fechado. Os avisos novos sempre aparecem aqui.",
    nl: "Zet ze aan om aankondigingen en herinneringen te krijgen als de app dicht is. Nieuwe aankondigingen verschijnen altijd hier.",
  },
  notifyPushUnsupported: {
    en: "This browser can't show notifications. New announcements always appear here.",
    es: "Este navegador no puede mostrar notificaciones. Los avisos nuevos siempre aparecen aquí.",
    ca: "Aquest navegador no pot mostrar notificacions. Els avisos nous sempre apareixen aquí.",
    fr: "Ce navigateur ne peut pas afficher de notifications. Les nouvelles annonces apparaissent toujours ici.",
    de: "Dieser Browser kann keine Benachrichtigungen anzeigen. Neue Ankündigungen erscheinen immer hier.",
    it: "Questo browser non può mostrare notifiche. I nuovi annunci compaiono sempre qui.",
    pt: "Este navegador não pode mostrar notificações. Os avisos novos sempre aparecem aqui.",
    nl: "Deze browser kan geen meldingen tonen. Nieuwe aankondigingen verschijnen altijd hier.",
  },
  notifyTurnOn: {
    en: "Turn on",
    es: "Activar",
    ca: "Activa",
    fr: "Activer",
    de: "Einschalten",
    it: "Attiva",
    pt: "Ativar",
    nl: "Aanzetten",
  },
  notifyTurnOff: {
    en: "Turn off",
    es: "Desactivar",
    ca: "Desactiva",
    fr: "Désactiver",
    de: "Ausschalten",
    it: "Disattiva",
    pt: "Desativar",
    nl: "Uitzetten",
  },
  notifyNewBanner: {
    en: "New announcement",
    es: "Nuevo aviso",
    ca: "Nou avís",
    fr: "Nouvelle annonce",
    de: "Neue Ankündigung",
    it: "Nuovo annuncio",
    pt: "Novo aviso",
    nl: "Nieuwe aankondiging",
  },
  notifyReminderBanner: {
    en: "Starting soon",
    es: "Empieza pronto",
    ca: "Comença aviat",
    fr: "Bientôt",
    de: "Beginnt gleich",
    it: "Sta per iniziare",
    pt: "Começa em breve",
    nl: "Begint zo",
  },
  // The announcement types: one table with the push title prefix (@shared/announcement-kinds).
  notifyKindInfo: ANNOUNCEMENT_KIND_LABELS.info,
  notifyKindSchedule: ANNOUNCEMENT_KIND_LABELS.schedule,
  notifyKindUrgent: ANNOUNCEMENT_KIND_LABELS.urgent,
  // Site-chrome accessible names (menu, language switcher, cookie banner, gallery): the
  // same eight languages as the app chrome next to them (APP-CONSIST-16).
  chromeOpenMenu: {
    en: "Open menu",
    es: "Abrir menú",
    ca: "Obre el menú",
    fr: "Ouvrir le menu",
    de: "Menü öffnen",
    it: "Apri il menu",
    pt: "Abrir menu",
    nl: "Menu openen",
  },
  chromeCloseMenu: {
    en: "Close menu",
    es: "Cerrar menú",
    ca: "Tanca el menú",
    fr: "Fermer le menu",
    de: "Menü schließen",
    it: "Chiudi il menu",
    pt: "Fechar menu",
    nl: "Menu sluiten",
  },
  chromeToggleSubmenu: {
    en: "Toggle {label} submenu",
    es: "Mostrar u ocultar el submenú de {label}",
    ca: "Mostra o amaga el submenú de {label}",
    fr: "Afficher ou masquer le sous-menu {label}",
    de: "Untermenü {label} ein- oder ausblenden",
    it: "Mostra o nascondi il sottomenu {label}",
    pt: "Mostrar ou ocultar o submenu {label}",
    nl: "Submenu {label} tonen of verbergen",
  },
  chromeChangeLanguage: {
    en: "Change language",
    es: "Cambiar idioma",
    ca: "Canvia l'idioma",
    fr: "Changer de langue",
    de: "Sprache ändern",
    it: "Cambia lingua",
    pt: "Mudar idioma",
    nl: "Taal wijzigen",
  },
  chromeSelectLanguage: {
    en: "Select language",
    es: "Seleccionar idioma",
    ca: "Selecciona l'idioma",
    fr: "Choisir la langue",
    de: "Sprache auswählen",
    it: "Seleziona la lingua",
    pt: "Selecionar idioma",
    nl: "Taal kiezen",
  },
  chromeLanguageOptions: {
    en: "Language options",
    es: "Opciones de idioma",
    ca: "Opcions d'idioma",
    fr: "Options de langue",
    de: "Sprachoptionen",
    it: "Opzioni della lingua",
    pt: "Opções de idioma",
    nl: "Taalopties",
  },
  chromeCloseLanguageSwitcher: {
    en: "Close language switcher",
    es: "Cerrar el selector de idioma",
    ca: "Tanca el selector d'idioma",
    fr: "Fermer le sélecteur de langue",
    de: "Sprachauswahl schließen",
    it: "Chiudi il selettore della lingua",
    pt: "Fechar o seletor de idioma",
    nl: "Taalkeuze sluiten",
  },
  chromeCookieNotice: {
    en: "Cookie notice",
    es: "Aviso de cookies",
    ca: "Avís de galetes",
    fr: "Avis sur les cookies",
    de: "Cookie-Hinweis",
    it: "Informativa sui cookie",
    pt: "Aviso de cookies",
    nl: "Cookiemelding",
  },
  chromeGalleryScrollLeft: {
    en: "Scroll left",
    es: "Desplazar a la izquierda",
    ca: "Desplaça a l'esquerra",
    fr: "Défiler vers la gauche",
    de: "Nach links scrollen",
    it: "Scorri a sinistra",
    pt: "Rolar para a esquerda",
    nl: "Naar links scrollen",
  },
  chromeGalleryScrollRight: {
    en: "Scroll right",
    es: "Desplazar a la derecha",
    ca: "Desplaça a la dreta",
    fr: "Défiler vers la droite",
    de: "Nach rechts scrollen",
    it: "Scorri a destra",
    pt: "Rolar para a direita",
    nl: "Naar rechts scrollen",
  },
  chromeGalleryClose: {
    en: "Close lightbox",
    es: "Cerrar la imagen ampliada",
    ca: "Tanca la imatge ampliada",
    fr: "Fermer la visionneuse",
    de: "Bildansicht schließen",
    it: "Chiudi la visualizzazione",
    pt: "Fechar a visualização",
    nl: "Weergave sluiten",
  },
  chromeGalleryPrevious: {
    en: "Previous image",
    es: "Imagen anterior",
    ca: "Imatge anterior",
    fr: "Image précédente",
    de: "Vorheriges Bild",
    it: "Immagine precedente",
    pt: "Imagem anterior",
    nl: "Vorige afbeelding",
  },
  chromeGalleryNext: {
    en: "Next image",
    es: "Imagen siguiente",
    ca: "Imatge següent",
    fr: "Image suivante",
    de: "Nächstes Bild",
    it: "Immagine successiva",
    pt: "Próxima imagem",
    nl: "Volgende afbeelding",
  },
  // The lightbox's position, e.g. "3 of 12".
  chromeGalleryCounter: {
    en: "{current} of {total}",
    es: "{current} de {total}",
    ca: "{current} de {total}",
    fr: "{current} sur {total}",
    de: "{current} von {total}",
    it: "{current} di {total}",
    pt: "{current} de {total}",
    nl: "{current} van {total}",
  },
  // The close button of the site's dialogs (session, share, tutorial, cookie preferences).
  chromeClose: {
    en: "Close",
    es: "Cerrar",
    ca: "Tanca",
    fr: "Fermer",
    de: "Schließen",
    it: "Chiudi",
    pt: "Fechar",
    nl: "Sluiten",
  },
  // A form's file field before a file is picked.
  chromeChooseFile: {
    en: "Choose file",
    es: "Elegir archivo",
    ca: "Tria un fitxer",
    fr: "Choisir un fichier",
    de: "Datei auswählen",
    it: "Scegli file",
    pt: "Escolher arquivo",
    nl: "Bestand kiezen",
  },
  // The navbar's optional Home link when the page sets no label of its own.
  chromeHome: {
    en: "Home",
    es: "Inicio",
    ca: "Inici",
    fr: "Accueil",
    de: "Startseite",
    it: "Home",
    pt: "Início",
    nl: "Home",
  },
  // The compact language switcher's tooltip.
  chromeCurrentLanguage: {
    en: "Current: {language}. Click to change.",
    es: "Actual: {language}. Haz clic para cambiar.",
    ca: "Actual: {language}. Fes clic per canviar-lo.",
    fr: "Actuelle : {language}. Cliquez pour changer.",
    de: "Aktuell: {language}. Zum Ändern klicken.",
    it: "Attuale: {language}. Fai clic per cambiare.",
    pt: "Atual: {language}. Clique para mudar.",
    nl: "Huidig: {language}. Klik om te wijzigen.",
  },
  // The hero's scroll-down button.
  chromeScrollNext: {
    en: "Scroll to next section",
    es: "Ir a la siguiente sección",
    ca: "Vés a la secció següent",
    fr: "Aller à la section suivante",
    de: "Zum nächsten Abschnitt",
    it: "Vai alla sezione successiva",
    pt: "Ir para a próxima seção",
    nl: "Naar de volgende sectie",
  },
  // A video embed's frame title when the section has none.
  chromeVideo: {
    en: "Video",
    es: "Vídeo",
    ca: "Vídeo",
    fr: "Vidéo",
    de: "Video",
    it: "Video",
    pt: "Vídeo",
    nl: "Video",
  },
  // The site logo's alt text when the page sets none.
  chromeLogo: {
    en: "Logo",
    es: "Logotipo",
    ca: "Logotip",
    fr: "Logo",
    de: "Logo",
    it: "Logo",
    pt: "Logotipo",
    nl: "Logo",
  },
  // The hero image's alt text when the page has no title.
  chromeHeroImage: {
    en: "Hero",
    es: "Imagen principal",
    ca: "Imatge principal",
    fr: "Image principale",
    de: "Titelbild",
    it: "Immagine principale",
    pt: "Imagem principal",
    nl: "Hoofdafbeelding",
  },
  // A gallery image's alt text when the author set none ("Gallery image 3").
  chromeGalleryImage: {
    en: "Gallery image {n}",
    es: "Imagen {n} de la galería",
    ca: "Imatge {n} de la galeria",
    fr: "Image {n} de la galerie",
    de: "Galeriebild {n}",
    it: "Immagine {n} della galleria",
    pt: "Imagem {n} da galeria",
    nl: "Galerijafbeelding {n}",
  },
  // Under a form's file field: the file types it takes.
  chromeFormAccepted: {
    en: "Accepted: {types}",
    es: "Formatos admitidos: {types}",
    ca: "Formats admesos: {types}",
    fr: "Formats acceptés : {types}",
    de: "Erlaubte Formate: {types}",
    it: "Formati accettati: {types}",
    pt: "Formatos aceitos: {types}",
    nl: "Toegestaan: {types}",
  },
  // A video section without a video, or with a link it cannot play.
  chromeVideoMissing: {
    en: "No video added yet",
    es: "Aún no hay ningún vídeo",
    ca: "Encara no hi ha cap vídeo",
    fr: "Aucune vidéo pour l'instant",
    de: "Noch kein Video hinzugefügt",
    it: "Nessun video ancora",
    pt: "Ainda não há vídeo",
    nl: "Nog geen video toegevoegd",
  },
  chromeVideoInvalid: {
    en: "Invalid video URL",
    es: "Enlace de vídeo no válido",
    ca: "Enllaç de vídeo no vàlid",
    fr: "Lien vidéo non valide",
    de: "Ungültiger Video-Link",
    it: "Link del video non valido",
    pt: "Link de vídeo inválido",
    nl: "Ongeldige videolink",
  },
  // Inside an uploaded video's <video> tag, for browsers that cannot play it.
  chromeVideoUnsupported: {
    en: "Your browser does not support the video tag.",
    es: "Tu navegador no puede reproducir este vídeo.",
    ca: "El teu navegador no pot reproduir aquest vídeo.",
    fr: "Votre navigateur ne peut pas lire cette vidéo.",
    de: "Dein Browser kann dieses Video nicht abspielen.",
    it: "Il tuo browser non può riprodurre questo video.",
    pt: "Seu navegador não consegue reproduzir este vídeo.",
    nl: "Je browser kan deze video niet afspelen.",
  },
  // The exported site's last-resort error screen (scaffold.ts ErrorBoundary).
  chromeErrorTitle: {
    en: "Something went wrong",
    es: "Algo ha ido mal",
    ca: "Alguna cosa ha anat malament",
    fr: "Un problème est survenu",
    de: "Etwas ist schiefgelaufen",
    it: "Si è verificato un problema",
    pt: "Algo deu errado",
    nl: "Er is iets misgegaan",
  },
  chromeErrorBody: {
    en: "Please refresh the page to try again.",
    es: "Actualiza la página para volver a intentarlo.",
    ca: "Actualitza la pàgina per tornar-ho a provar.",
    fr: "Actualisez la page pour réessayer.",
    de: "Bitte lade die Seite neu, um es noch einmal zu versuchen.",
    it: "Aggiorna la pagina per riprovare.",
    pt: "Atualize a página para tentar novamente.",
    nl: "Vernieuw de pagina om het opnieuw te proberen.",
  },
  chromeErrorRefresh: {
    en: "Refresh",
    es: "Actualizar",
    ca: "Actualitza",
    fr: "Actualiser",
    de: "Neu laden",
    it: "Aggiorna",
    pt: "Atualizar",
    nl: "Vernieuwen",
  },
};

const UI_STRINGS: Record<UiStringKey, LangTable> = { ...BASE_UI_STRINGS, ...APP_UI_STRINGS, ...ACCOUNT_UI_STRINGS };

/**
 * Translate a built-in UI string to `lang`, falling back to English when the
 * language (or that key for the language) has no entry. `lang` may be a full
 * locale like "pt-BR" — the base subtag ("pt") is tried too.
 */
export function t(key: UiStringKey, lang: string | undefined): string {
  return pickLocalized(UI_STRINGS[key], lang);
}

/**
 * `t()` for strings with `{placeholder}`s: each is replaced by the matching
 * `vars` entry (a placeholder without one is left as written).
 */
export function tf(key: UiStringKey, lang: string | undefined, vars: Record<string, string | number>): string {
  return fillPlaceholders(t(key, lang), vars);
}
