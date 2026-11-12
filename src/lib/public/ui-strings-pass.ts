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
  passChooseTitle: { en: "Which ticket is yours?", es: "¿Cuál es tu entrada?", ca: "Quina és la teva entrada?", fr: "Quel billet est le vôtre ?", de: "Welches Ticket ist deins?", it: "Qual è il tuo biglietto?", pt: "Qual é o seu bilhete?", nl: "Welk ticket is van jou?" },
  passCode: { en: "Code {ref}", es: "Código {ref}", ca: "Codi {ref}", fr: "Code {ref}", de: "Code {ref}", it: "Codice {ref}", pt: "Código {ref}", nl: "Code {ref}" },
  passCancelled: { en: "cancelled", es: "cancelada", ca: "cancel·lada", fr: "annulé", de: "storniert", it: "annullato", pt: "cancelado", nl: "geannuleerd" },
  passPoints: { en: "points", es: "puntos", ca: "punts", fr: "points", de: "Punkte", it: "punti", pt: "pontos", nl: "punten" },
  passPointsGreat: { en: "Great work, keep it up!", es: "¡Buen trabajo, sigue así!", ca: "Bona feina, continua així!", fr: "Bravo, continuez comme ça !", de: "Super, weiter so!", it: "Ottimo lavoro, continua così!", pt: "Bom trabalho, continue assim!", nl: "Goed bezig, ga zo door!" },
  passPointsStart: { en: "Your first points are waiting. Go for it!", es: "Tus primeros puntos te esperan. ¡A por ellos!", ca: "Els teus primers punts t'esperen. Som-hi!", fr: "Vos premiers points vous attendent. Allez-y !", de: "Deine ersten Punkte warten. Los geht's!", it: "I tuoi primi punti ti aspettano. Forza!", pt: "Os seus primeiros pontos esperam por si. Vamos lá!", nl: "Je eerste punten wachten. Ga ervoor!" },
  passTeamGroup: { en: "Your team's WhatsApp group", es: "El grupo de WhatsApp de tu equipo", ca: "El grup de WhatsApp del teu equip", fr: "Le groupe WhatsApp de ton équipe", de: "Die WhatsApp-Gruppe deines Teams", it: "Il gruppo WhatsApp della tua squadra", pt: "O grupo de WhatsApp da tua equipa", nl: "De WhatsApp-groep van je team" },
  passTeamGroupJoin: { en: "Only for your team. Join in!", es: "Solo para tu equipo. ¡Únete!", ca: "Només per al teu equip. Uneix-t'hi!", fr: "Rien que pour ton équipe. Rejoins-la !", de: "Nur für dein Team. Mach mit!", it: "Solo per la tua squadra. Unisciti!", pt: "Só para a tua equipa. Junta-te!", nl: "Alleen voor je team. Doe mee!" },
  passQrTitle: { en: "Your pass", es: "Tu pase", ca: "El teu passi", fr: "Votre pass", de: "Dein Pass", it: "Il tuo pass", pt: "O seu passe", nl: "Je pas" },
  passQrHint: { en: "Show this at the entrance.", es: "Enséñalo en la entrada.", ca: "Mostra-ho a l'entrada.", fr: "Montrez-le à l'entrée.", de: "Zeig das am Eingang.", it: "Mostralo all'ingresso.", pt: "Mostre isto à entrada.", nl: "Laat dit zien bij de ingang." },
  passShowQr: { en: "Show my pass", es: "Mostrar mi pase", ca: "Mostra el meu passi", fr: "Afficher mon pass", de: "Meinen Pass zeigen", it: "Mostra il mio pass", pt: "Mostrar o meu passe", nl: "Mijn pas tonen" },
  passWristband: { en: "Wristband {id}", es: "Pulsera {id}", ca: "Polsera {id}", fr: "Bracelet {id}", de: "Armband {id}", it: "Braccialetto {id}", pt: "Pulseira {id}", nl: "Polsbandje {id}" },
  passNoWristband: { en: "Pick up your wristband at the entrance", es: "Recoge tu pulsera en la entrada", ca: "Recull la teva polsera a l'entrada", fr: "Récupérez votre bracelet à l'entrée", de: "Hol dein Armband am Eingang ab", it: "Ritira il braccialetto all'ingresso", pt: "Levante a sua pulseira à entrada", nl: "Haal je polsbandje op bij de ingang" },
  passNoTicket: { en: "No ticket found for {email}.", es: "No hay ninguna entrada para {email}.", ca: "No hi ha cap entrada per a {email}.", fr: "Aucun billet pour {email}.", de: "Kein Ticket für {email}.", it: "Nessun biglietto per {email}.", pt: "Nenhum bilhete para {email}.", nl: "Geen ticket voor {email}." },
  passAskEntrance: { en: "Ask at the entrance.", es: "Pregunta en la entrada.", ca: "Pregunta a l'entrada.", fr: "Demandez à l'entrée.", de: "Frag am Eingang.", it: "Chiedi all'ingresso.", pt: "Pergunte à entrada.", nl: "Vraag het bij de ingang." },
  passLoading: { en: "Looking for your ticket…", es: "Buscando tu entrada…", ca: "Buscant la teva entrada…", fr: "Recherche de votre billet…", de: "Wir suchen dein Ticket…", it: "Cerchiamo il tuo biglietto…", pt: "A procurar o seu bilhete…", nl: "We zoeken je ticket…" },
  passError: { en: "Couldn't load your pass. Try again later.", es: "No se ha podido cargar tu pase. Vuelve a probar más tarde.", ca: "No s'ha pogut carregar el teu passi. Torna-ho a provar més tard.", fr: "Impossible de charger votre pass. Réessayez plus tard.", de: "Dein Pass konnte nicht geladen werden. Versuche es später erneut.", it: "Impossibile caricare il tuo pass. Riprova più tardi.", pt: "Não foi possível carregar o seu passe. Tente mais tarde.", nl: "Je pas kon niet worden geladen. Probeer het later opnieuw." },
  profileTitle: { en: "Public profile", es: "Perfil público", ca: "Perfil públic", fr: "Profil public", de: "Öffentliches Profil", it: "Profilo pubblico", pt: "Perfil público", nl: "Openbaar profiel" },
  profileHint: { en: "Shown when someone scans your wristband.", es: "Se ve cuando alguien escanea tu pulsera.", ca: "Es veu quan algú escaneja la teva polsera.", fr: "Visible quand quelqu'un scanne votre bracelet.", de: "Sichtbar, wenn jemand dein Armband scannt.", it: "Visibile quando qualcuno scansiona il tuo braccialetto.", pt: "Visível quando alguém lê a sua pulseira.", nl: "Zichtbaar als iemand je polsbandje scant." },
  profileEdit: { en: "Edit profile", es: "Editar perfil", ca: "Edita el perfil", fr: "Modifier le profil", de: "Profil bearbeiten", it: "Modifica profilo", pt: "Editar perfil", nl: "Profiel bewerken" },
  profileName: { en: "Name", es: "Nombre", ca: "Nom", fr: "Nom", de: "Name", it: "Nome", pt: "Nome", nl: "Naam" },
  profileInstagram: { en: "Instagram", es: "Instagram", ca: "Instagram", fr: "Instagram", de: "Instagram", it: "Instagram", pt: "Instagram", nl: "Instagram" },
  profileSave: { en: "Save", es: "Guardar", ca: "Desa", fr: "Enregistrer", de: "Speichern", it: "Salva", pt: "Guardar", nl: "Opslaan" },
  profileSaving: { en: "Saving…", es: "Guardando…", ca: "Desant…", fr: "Enregistrement…", de: "Wird gespeichert…", it: "Salvataggio…", pt: "A guardar…", nl: "Opslaan…" },
  profileBadInstagram: { en: "That isn't an Instagram handle.", es: "Eso no es un usuario de Instagram.", ca: "Això no és un usuari d'Instagram.", fr: "Ce n'est pas un identifiant Instagram.", de: "Das ist kein Instagram-Name.", it: "Non è un nome utente Instagram.", pt: "Isso não é um utilizador do Instagram.", nl: "Dat is geen Instagram-naam." },
  profileFailed: { en: "Couldn't save. Try again.", es: "No se ha podido guardar. Vuelve a probar.", ca: "No s'ha pogut desar. Torna-ho a provar.", fr: "Impossible d'enregistrer. Réessayez.", de: "Speichern fehlgeschlagen. Versuche es erneut.", it: "Impossibile salvare. Riprova.", pt: "Não foi possível guardar. Tente de novo.", nl: "Opslaan mislukt. Probeer het opnieuw." },
  friendsAdd: { en: "Add emails to your friends' tickets", es: "Añade los emails de las entradas de tus amigos", ca: "Afegeix els correus de les entrades dels teus amics", fr: "Ajoutez les e-mails des billets de vos amis", de: "E-Mails zu den Tickets deiner Freunde hinzufügen", it: "Aggiungi le email dei biglietti dei tuoi amici", pt: "Adicione os e-mails dos bilhetes dos seus amigos", nl: "Voeg e-mails toe aan de tickets van je vrienden" },
  friendsTitle: { en: "Your friends' tickets", es: "Las entradas de tus amigos", ca: "Les entrades dels teus amics", fr: "Les billets de vos amis", de: "Die Tickets deiner Freunde", it: "I biglietti dei tuoi amici", pt: "Os bilhetes dos seus amigos", nl: "De tickets van je vrienden" },
  friendsHint: { en: "Add each friend's email. When they sign in to the app with it, their ticket is there.", es: "Añade el email de cada amigo. Cuando entren en la app con él, tendrán su entrada.", ca: "Afegeix el correu de cada amic. Quan entrin a l'app amb ell, hi tindran la seva entrada.", fr: "Ajoutez l'e-mail de chaque ami. Quand ils se connectent à l'app avec, leur billet y est.", de: "Füge die E-Mail jedes Freundes hinzu. Wenn sie sich damit in der App anmelden, ist ihr Ticket da.", it: "Aggiungi l'email di ogni amico. Quando accedono all'app con quella, trovano il loro biglietto.", pt: "Adicione o e-mail de cada amigo. Quando entrarem na app com ele, o bilhete estará lá.", nl: "Voeg het e-mailadres van elke vriend toe. Als ze ermee inloggen in de app, staat hun ticket klaar." },
  friendsEmail: { en: "Email of {name}", es: "Email de {name}", ca: "Correu de {name}", fr: "E-mail de {name}", de: "E-Mail von {name}", it: "Email di {name}", pt: "E-mail de {name}", nl: "E-mail van {name}" },
  friendsSaved: { en: "Saved", es: "Guardado", ca: "Desat", fr: "Enregistré", de: "Gespeichert", it: "Salvato", pt: "Guardado", nl: "Opgeslagen" },
  friendsInApp: { en: "In the app", es: "En la app", ca: "A l'app", fr: "Dans l'app", de: "In der App", it: "Nell'app", pt: "Na app", nl: "In de app" },
  friendsBadEmail: { en: "That isn't an email address.", es: "Eso no es un email.", ca: "Això no és un correu.", fr: "Ce n'est pas une adresse e-mail.", de: "Das ist keine E-Mail-Adresse.", it: "Non è un indirizzo email.", pt: "Isso não é um e-mail.", nl: "Dat is geen e-mailadres." },
  friendsOwnEmail: { en: "That's your own email: use your friend's.", es: "Ese es tu email: pon el de tu amigo.", ca: "Aquest és el teu correu: posa el del teu amic.", fr: "C'est votre propre e-mail : mettez celui de votre ami.", de: "Das ist deine eigene E-Mail: nimm die deines Freundes.", it: "È la tua email: usa quella del tuo amico.", pt: "Esse é o seu e-mail: use o do seu amigo.", nl: "Dat is je eigen e-mail: gebruik die van je vriend." },
  profileBack: { en: "Back", es: "Volver", ca: "Enrere", fr: "Retour", de: "Zurück", it: "Indietro", pt: "Voltar", nl: "Terug" },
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
