/**
 * @file ui-strings-pass.ts
 * @description Built-in translations of the festival pass in the account sheet
 * (components/public/account/FestivalPass.tsx, festival schema 14). Kept apart from
 * ./ui-strings.ts (whose table every public page preloads) because the pass only
 * renders inside the lazily loaded app chrome: its strings load with it. Same shape and
 * fallback as ./ui-strings.ts: en, es, ca, fr, de, it, pt, nl; any other language
 * falls back to English; `{name}` placeholders are filled from `vars`. Export-safe.
 */
import { fillPlaceholders, pickLocalized } from "@shared/localized";

const PASS_STRINGS = {
  passTitle: {
    en: "Your festival pass", es: "Tu pase del festival", ca: "El teu passi del festival", fr: "Votre pass du festival",
    de: "Dein Festivalpass", it: "Il tuo pass del festival", pt: "O seu passe do festival", nl: "Je festivalpas",
  },
  passCode: {
    en: "Code {ref}", es: "Código {ref}", ca: "Codi {ref}", fr: "Code {ref}",
    de: "Code {ref}", it: "Codice {ref}", pt: "Código {ref}", nl: "Code {ref}",
  },
  passTeam: {
    en: "Team {team}", es: "Equipo {team}", ca: "Equip {team}", fr: "Équipe {team}",
    de: "Team {team}", it: "Squadra {team}", pt: "Equipa {team}", nl: "Team {team}",
  },
  passCancelled: {
    en: "cancelled", es: "cancelada", ca: "cancel·lada", fr: "annulé",
    de: "storniert", it: "annullato", pt: "cancelado", nl: "geannuleerd",
  },
  passWristband: {
    en: "Wristband {id}", es: "Pulsera {id}", ca: "Polsera {id}", fr: "Bracelet {id}",
    de: "Armband {id}", it: "Braccialetto {id}", pt: "Pulseira {id}", nl: "Polsbandje {id}",
  },
  passNoWristband: {
    en: "Pick up your wristband at the entrance.", es: "Recoge tu pulsera en la entrada.", ca: "Recull la teva polsera a l'entrada.",
    fr: "Récupérez votre bracelet à l'entrée.", de: "Hol dein Armband am Eingang ab.", it: "Ritira il braccialetto all'ingresso.",
    pt: "Levante a sua pulseira à entrada.", nl: "Haal je polsbandje op bij de ingang.",
  },
  passFoundByEmail: {
    en: "We found your ticket with your email.", es: "Hemos encontrado tu entrada con tu correo.", ca: "Hem trobat la teva entrada amb el teu correu.",
    fr: "Nous avons trouvé votre billet grâce à votre e-mail.", de: "Wir haben dein Ticket über deine E-Mail gefunden.",
    it: "Abbiamo trovato il tuo biglietto con la tua email.", pt: "Encontrámos o seu bilhete com o seu email.", nl: "We hebben je ticket gevonden via je e-mail.",
  },
  passNotMe: {
    en: "This isn't me", es: "No soy yo", ca: "No sóc jo", fr: "Ce n'est pas moi",
    de: "Das bin ich nicht", it: "Non sono io", pt: "Não sou eu", nl: "Dit ben ik niet",
  },
  passChooseTitle: {
    en: "Which ticket is yours?", es: "¿Cuál es tu entrada?", ca: "Quina és la teva entrada?", fr: "Quel billet est le vôtre ?",
    de: "Welches Ticket ist deins?", it: "Qual è il tuo biglietto?", pt: "Qual é o seu bilhete?", nl: "Welk ticket is van jou?",
  },
  passChooseBody: {
    en: "These tickets were bought with your email. Choose the one in your name.",
    es: "Estas entradas se compraron con tu correo. Elige la que está a tu nombre.",
    ca: "Aquestes entrades es van comprar amb el teu correu. Tria la que és a nom teu.",
    fr: "Ces billets ont été achetés avec votre e-mail. Choisissez celui à votre nom.",
    de: "Diese Tickets wurden mit deiner E-Mail gekauft. Wähle das auf deinen Namen.",
    it: "Questi biglietti sono stati acquistati con la tua email. Scegli quello a tuo nome.",
    pt: "Estes bilhetes foram comprados com o seu email. Escolha o que está em seu nome.",
    nl: "Deze tickets zijn met je e-mail gekocht. Kies het ticket op jouw naam.",
  },
  passNone: {
    en: "We didn't find a ticket for {email}. If your ticket is under another email, ask at the entrance or the info desk.",
    es: "No hemos encontrado ninguna entrada para {email}. Si tu entrada está a nombre de otro correo, pregunta en la entrada o en el punto de información.",
    ca: "No hem trobat cap entrada per a {email}. Si la teva entrada és a nom d'un altre correu, pregunta a l'entrada o al punt d'informació.",
    fr: "Nous n'avons trouvé aucun billet pour {email}. Si votre billet est à une autre adresse, demandez à l'entrée ou à l'accueil.",
    de: "Wir haben kein Ticket für {email} gefunden. Läuft dein Ticket auf eine andere E-Mail, frag am Eingang oder an der Info.",
    it: "Non abbiamo trovato biglietti per {email}. Se il tuo biglietto è a un'altra email, chiedi all'ingresso o all'info point.",
    pt: "Não encontrámos nenhum bilhete para {email}. Se o seu bilhete está noutro email, pergunte à entrada ou no balcão de informações.",
    nl: "We hebben geen ticket gevonden voor {email}. Staat je ticket op een ander e-mailadres, vraag het dan bij de ingang of de infobalie.",
  },
  passLoading: {
    en: "Looking for your ticket…", es: "Buscando tu entrada…", ca: "Buscant la teva entrada…", fr: "Recherche de votre billet…",
    de: "Wir suchen dein Ticket…", it: "Cerchiamo il tuo biglietto…", pt: "A procurar o seu bilhete…", nl: "We zoeken je ticket…",
  },
  passError: {
    en: "Couldn't load your festival pass. Try again later.", es: "No se ha podido cargar tu pase. Vuelve a probar más tarde.",
    ca: "No s'ha pogut carregar el teu passi. Torna-ho a provar més tard.", fr: "Impossible de charger votre pass. Réessayez plus tard.",
    de: "Dein Pass konnte nicht geladen werden. Versuche es später erneut.", it: "Impossibile caricare il tuo pass. Riprova più tardi.",
    pt: "Não foi possível carregar o seu passe. Tente mais tarde.", nl: "Je pas kon niet worden geladen. Probeer het later opnieuw.",
  },
} as const satisfies Record<string, { en: string } & Record<string, string>>;

export type PassStringKey = keyof typeof PASS_STRINGS;

/**
 * Every key, for the test that checks each language is complete.
 * @internal the key list the translation test iterates.
 */
export const PASS_STRING_KEYS = Object.keys(PASS_STRINGS) as PassStringKey[];

/** Translate a pass string to `lang` (English fallback; "es-MX" tries "es"); `{name}` takes `vars[name]`. */
export function tp(key: PassStringKey, lang: string | undefined, vars?: Record<string, string | number>): string {
  const text = pickLocalized(PASS_STRINGS[key], lang);
  return vars ? fillPlaceholders(text, vars) : text;
}
