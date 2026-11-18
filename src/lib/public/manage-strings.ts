/**
 * @file manage-strings.ts
 * @description Built-in translations of the `/manage` (organizer) screens, in
 * the same shape and with the same fallback as ./ui-strings.ts: keyed by string
 * key, then ISO 639-1 language code; `tm()` falls back to English when a
 * language (or a key for it) is missing, so any site language is safe. Kept in
 * its own module so the organizer screens' ~100 strings do not bloat the
 * strings every public page ships. `{name}` placeholders are filled from `vars`.
 *
 * Covers en, es and ca; add a language by adding its code to the keys below.
 * The friendly error texts (`err*`) are chosen by ./manage-errors.ts.
 * Export-safe.
 */
import { fillPlaceholders, pickLocalized } from "@shared/localized";

type LangTable = { en: string } & Record<string, string>;

const MANAGE_STRINGS = {
  // Shell
  manageEyebrow: { en: "Manage", es: "Gestión", ca: "Gestió" },
  // Link preview (WhatsApp, iMessage) of the /manage address: the staff app's description.
  shareDescription: {
    en: "Organizer screen: sign in and scan wristbands at the entrance.",
    es: "Pantalla de organización: inicia sesión y escanea pulseras en la entrada.",
    ca: "Pantalla d'organització: inicia la sessió i escaneja polseres a l'entrada.",
  },
  loading: { en: "Loading…", es: "Cargando…", ca: "Carregant…" },
  signOut: { en: "Sign out", es: "Cerrar sesión", ca: "Tanca la sessió" },
  signOutAs: { en: "Sign out {email}", es: "Cerrar la sesión de {email}", ca: "Tanca la sessió de {email}" },
  noBackendTitle: { en: "This app has no backend yet.", es: "Esta app aún no tiene backend.", ca: "Aquesta app encara no té backend." },
  noBackendBody: {
    en: "An admin sets it up in the editor under Admin → App backend, then publishes the app again.",
    es: "Un administrador lo configura en el editor, en Admin → App backend, y vuelve a publicar la app.",
    ca: "Un administrador ho configura a l'editor, a Admin → App backend, i torna a publicar l'app.",
  },
  // Sign-in
  signInTitle: { en: "Organizer sign-in", es: "Acceso de organizadores", ca: "Accés d'organitzadors" },
  signInIntro: { en: "We will email you a one-time code.", es: "Te enviaremos un código de un solo uso por correo.", ca: "Et enviarem un codi d'un sol ús per correu." },
  signInMemoryNote: {
    en: "For security, you stay signed in only while this page is open: after a reload or when you come back, sign in again with a new code.",
    es: "Por seguridad, la sesión solo dura mientras esta página está abierta: si la recargas o vuelves más tarde, inicia sesión de nuevo con otro código.",
    ca: "Per seguretat, la sessió només dura mentre aquesta pàgina és oberta: si la recarregues o hi tornes més tard, torna a iniciar la sessió amb un codi nou.",
  },
  email: { en: "Email", es: "Correo electrónico", ca: "Correu electrònic" },
  codeSentTo: { en: "Enter the code we sent to {email}.", es: "Introduce el código que enviamos a {email}.", ca: "Introdueix el codi que hem enviat a {email}." },
  linkInsteadOfCode: {
    en: "Got a link instead of a code? Ask a Social Dance Central admin to update the festival's Magic Link and Confirm signup email templates. The link won't sign you in here.",
    es: "¿Te ha llegado un enlace en vez de un código? Pide a un administrador de Social Dance Central que actualice las plantillas de correo Magic Link y Confirm signup del festival. El enlace no te da acceso aquí.",
    ca: "T'ha arribat un enllaç en lloc d'un codi? Demana a un administrador de Social Dance Central que actualitzi les plantilles de correu Magic Link i Confirm signup del festival. L'enllaç no et dona accés aquí.",
  },
  code: { en: "Code", es: "Código", ca: "Codi" },
  sendCode: { en: "Send code", es: "Enviar código", ca: "Envia el codi" },
  signIn: { en: "Sign in", es: "Entrar", ca: "Entra" },
  changeEmail: { en: "Change email", es: "Cambiar correo", ca: "Canvia el correu" },
  // Workspace
  sections: { en: "Manage sections", es: "Secciones de gestión", ca: "Seccions de gestió" },
  tabScan: { en: "Scan", es: "Escanear", ca: "Escaneja" },
  tabAttendees: { en: "Attendees", es: "Asistentes", ca: "Assistents" },
  tabStats: { en: "Stats", es: "Datos", ca: "Dades" },
  retry: { en: "Retry", es: "Reintentar", ca: "Reintenta" },
  // Stats tab (admin): a read-only overview of the roster, counted on the phone.
  statsTitle: { en: "Overview", es: "Resumen", ca: "Resum" },
  statsPasses: { en: "Passes", es: "Pases", ca: "Passis" },
  statsParticipants: { en: "Participants", es: "Participantes", ca: "Participants" },
  statsArtists: { en: "Artists", es: "Artistas", ca: "Artistes" },
  statsQuestDancers: { en: "Quest Dancers", es: "Quest Dancers", ca: "Quest Dancers" },
  statsNoTicket: { en: "No ticket", es: "Sin entrada", ca: "Sense entrada" },
  statsPassKinds: { en: "Pass kind", es: "Tipo de pase", ca: "Tipus de passi" },
  statsHouses: { en: "Houses", es: "Casas", ca: "Cases" },
  statsHousesFilter: { en: "Filter houses by pass", es: "Filtrar casas por pase", ca: "Filtra les cases per passi" },
  statsAll: { en: "All", es: "Todos", ca: "Tots" },
  statsNobodyHere: { en: "Nobody here", es: "Nadie aquí", ca: "Ningú aquí" },
  statsNoHouse: { en: "No house", es: "Sin casa", ca: "Sense casa" },
  statsNoEmail: { en: "No email", es: "Sin correo", ca: "Sense correu" },
  statsTotalPeople: { en: "Total people", es: "Total de personas", ca: "Total de persones" },
  statsRoles: { en: "Dance role", es: "Rol de baile", ca: "Rol de ball" },
  statsRoleRotation: { en: "Role rotation", es: "Rol rotativo", ca: "Rol rotatiu" },
  statsRoleLeader: { en: "Leaders", es: "Líderes", ca: "Líders" },
  statsRoleFollower: { en: "Followers", es: "Seguidores", ca: "Seguidors" },
  statsRoleOther: { en: "Other", es: "Otros", ca: "Altres" },
  statsRoleUnset: { en: "Not set", es: "Sin asignar", ca: "Sense assignar" },
  statsApp: { en: "App & check-in", es: "App y acceso", ca: "App i accés" },
  statsLinked: { en: "App account linked", es: "Cuenta de la app vinculada", ca: "Compte de l'app vinculat" },
  statsCheckedIn: { en: "Checked in", es: "Han accedido", ca: "Han accedit" },
  statsProfilePublic: { en: "Public profile", es: "Perfil público", ca: "Perfil públic" },
  statsOf: { en: "of {total}", es: "de {total}", ca: "de {total}" },
  noAttendeesYet: {
    en: "No attendees yet. If you expected some, check that {email} is listed as an organizer.",
    es: "Aún no hay asistentes. Si esperabas verlos, comprueba que {email} figure como organizador.",
    ca: "Encara no hi ha assistents. Si els esperaves, comprova que {email} figuri com a organitzador.",
  },
  // Scan
  startCamera: { en: "Start camera", es: "Activar la cámara", ca: "Activa la càmera" },
  pointAtQr: {
    en: "Point it at the QR code on the wristband, the app pass or the ticket.",
    es: "Apúntala al código QR de la pulsera, del pase de la app o de la entrada.",
    ca: "Apunta-la al codi QR de la polsera, del passi de l'app o de l'entrada.",
  },
  manualPlaceholder: { en: "Or type a wristband or ticket code", es: "O escribe un código de pulsera o de entrada", ca: "O escriu un codi de polsera o d'entrada" },
  wristbandCode: { en: "Wristband code", es: "Código de la pulsera", ca: "Codi de la polsera" },
  lookUp: { en: "Look up", es: "Buscar", ca: "Cerca" },
  notWristband: { en: "Not a wristband or ticket code", es: "No es un código de pulsera ni de entrada", ca: "No és un codi de polsera ni d'entrada" },
  alreadyIn: { en: "Already in: {name}", es: "Ya ha entrado: {name}", ca: "Ja ha entrat: {name}" },
  alreadyInBand: {
    en: "Wears wristband {id} since {time}. This ticket was used.",
    es: "Lleva la pulsera {id} desde las {time}. Esta entrada ya se usó.",
    ca: "Porta la polsera {id} des de les {time}. Aquesta entrada ja s'ha fet servir.",
  },
  openPerson: { en: "Open {name}", es: "Abrir a {name}", ca: "Obre {name}" },
  // Sync (slow internet at the door)
  syncedAt: { en: "List updated at {time}", es: "Lista actualizada a las {time}", ca: "Llista actualitzada a les {time}" },
  syncSending: { en: "Sending changes: {n}", es: "Subiendo cambios: {n}", ca: "Pujant canvis: {n}" },
  syncWaiting: {
    en: "Not sent yet, trying again. Changes waiting: {n}",
    es: "Aún sin subir, reintentando. Cambios esperando: {n}",
    ca: "Encara sense pujar, tornant-ho a provar. Canvis en espera: {n}",
  },
  syncStale: {
    en: "Could not update. Working with the list from {time}",
    es: "No se pudo actualizar. Trabajando con la lista de las {time}",
    ca: "No s'ha pogut actualitzar. Treballant amb la llista de les {time}",
  },
  failedAssign: {
    en: "Not saved: wristband {id} for {name}",
    es: "No se guardó: pulsera {id} para {name}",
    ca: "No s'ha desat: polsera {id} per a {name}",
  },
  failedAward: { en: "Not saved: {points} points for {name}", es: "No se guardó: {points} puntos para {name}", ca: "No s'ha desat: {points} punts per a {name}" },
  failedUnaward: { en: "Not saved: undoing an award", es: "No se guardó: deshacer unos puntos", ca: "No s'ha desat: desfer uns punts" },
  confirmSignOutPending: {
    en: "{n} changes are not sent yet. Signing out deletes them from this phone. Sign out anyway?",
    es: "Hay {n} cambios sin subir. Si cierras sesión se borran de este móvil. ¿Cerrar sesión igualmente?",
    ca: "Hi ha {n} canvis sense pujar. Si tanques la sessió s'esborren d'aquest mòbil. Vols tancar-la igualment?",
  },
  ticketCancelled: { en: "Ticket {ticket} is cancelled", es: "La entrada {ticket} está cancelada", ca: "L'entrada {ticket} està cancel·lada" },
  passNotFound: { en: "No one on the list has pass {ref}", es: "Nadie de la lista tiene el pase {ref}", ca: "Ningú de la llista té el passi {ref}" },
  wristbandAttached: { en: "Wristband attached", es: "Pulsera asignada", ca: "Polsera assignada" },
  wristbandAlreadyAttached: { en: "Wristband already attached", es: "Pulsera ya asignada", ca: "Polsera ja assignada" },
  ticketNumber: { en: "Ticket {ticket}", es: "Entrada {ticket}", ca: "Entrada {ticket}" },
  newWristband: { en: "New wristband {id}", es: "Pulsera nueva {id}", ca: "Polsera nova {id}" },
  unregisteredWarning: {
    en: "This code isn't from any of your printed batches. Check the wristband before attaching it.",
    es: "Este código no es de ninguno de tus lotes impresos. Revisa la pulsera antes de asignarla.",
    ca: "Aquest codi no és de cap dels teus lots impresos. Revisa la polsera abans d'assignar-la.",
  },
  whoWearing: { en: "Who is wearing it?", es: "¿Quién la lleva?", ca: "Qui la porta?" },
  close: { en: "Close", es: "Cerrar", ca: "Tanca" },
  findAttendeePlaceholder: { en: "Name, ticket, email or code", es: "Nombre, entrada, correo o código", ca: "Nom, entrada, correu o codi" },
  findAttendee: { en: "Find attendee", es: "Buscar asistente", ca: "Cerca un assistent" },
  hasWristband: { en: "has {id}", es: "tiene {id}", ca: "té {id}" },
  attach: { en: "Attach", es: "Asignar", ca: "Assigna" },
  noTicket: { en: "No ticket", es: "Sin entrada", ca: "Sense entrada" },
  noMatchingAttendee: { en: "No matching attendee.", es: "Ningún asistente coincide.", ca: "Cap assistent coincideix." },
  newAttendee: { en: "New attendee", es: "Asistente nuevo", ca: "Assistent nou" },
  name: { en: "Name", es: "Nombre", ca: "Nom" },
  ticketId: { en: "Ticket id", es: "Id de entrada", ca: "Id d'entrada" },
  ticketIdOptional: { en: "Ticket id (optional)", es: "Id de entrada (opcional)", ca: "Id d'entrada (opcional)" },
  addAndAttach: { en: "Add and attach", es: "Añadir y asignar", ca: "Afegeix i assigna" },
  back: { en: "Back", es: "Volver", ca: "Enrere" },
  // Camera
  camera: { en: "Camera", es: "Cámara", ca: "Càmera" },
  startingCamera: { en: "Starting camera…", es: "Iniciando la cámara…", ca: "Iniciant la càmera…" },
  tryAgain: { en: "Try again", es: "Reintentar", ca: "Torna-ho a provar" },
  torchOn: { en: "Turn the torch on", es: "Encender la linterna", ca: "Encén la llanterna" },
  torchOff: { en: "Turn the torch off", es: "Apagar la linterna", ca: "Apaga la llanterna" },
  fastScan: { en: "Fast scan", es: "Escaneo rápido", ca: "Escaneig ràpid" },
  scanEngine: { en: "Scan", es: "Escaneo", ca: "Escaneig" },
  cameraDenied: {
    en: "Camera access was refused. Allow the camera for this site and try again.",
    es: "Se ha rechazado el acceso a la cámara. Permite la cámara para este sitio y vuelve a intentarlo.",
    ca: "S'ha rebutjat l'accés a la càmera. Permet la càmera per a aquest lloc i torna-ho a provar.",
  },
  cameraNotFound: { en: "No camera was found on this device.", es: "No se ha encontrado ninguna cámara en este dispositivo.", ca: "No s'ha trobat cap càmera en aquest dispositiu." },
  cameraInUse: {
    en: "The camera is busy in another app. Close it and try again.",
    es: "La cámara está ocupada en otra app. Ciérrala y vuelve a intentarlo.",
    ca: "La càmera està ocupada en una altra app. Tanca-la i torna-ho a provar.",
  },
  cameraUnsupported: {
    en: "This browser cannot use the camera. Open the app in Safari or Chrome.",
    es: "Este navegador no puede usar la cámara. Abre la app en Safari o Chrome.",
    ca: "Aquest navegador no pot fer servir la càmera. Obre l'app a Safari o Chrome.",
  },
  cameraFailed: { en: "The camera could not be started.", es: "No se ha podido iniciar la cámara.", ca: "No s'ha pogut iniciar la càmera." },
  // Attendees
  searchAttendeesPlaceholder: {
    en: "Search name, ticket, email, code, wristband",
    es: "Buscar nombre, entrada, correo, código, pulsera",
    ca: "Cerca nom, entrada, correu, codi, polsera",
  },
  searchAttendees: { en: "Search attendees", es: "Buscar asistentes", ca: "Cerca assistents" },
  reloadAttendees: { en: "Reload attendees", es: "Recargar asistentes", ca: "Recarrega els assistents" },
  add: { en: "Add", es: "Añadir", ca: "Afegeix" },
  attendeeCount: {
    en: "{count} attendees · {withBand} with a wristband",
    es: "{count} asistentes · {withBand} con pulsera",
    ca: "{count} assistents · {withBand} amb polsera",
  },
  noWristband: { en: "no wristband", es: "sin pulsera", ca: "sense polsera" },
  noAttendeesMatch: { en: "No attendees match.", es: "Ningún asistente coincide.", ca: "Cap assistent coincideix." },
  // Attendee form
  editAttendee: { en: "Edit attendee", es: "Editar asistente", ca: "Edita l'assistent" },
  instagram: { en: "Instagram", es: "Instagram", ca: "Instagram" },
  instagramPlaceholder: { en: "handle without @", es: "usuario sin @", ca: "usuari sense @" },
  // Artist link box on the public profile (schema 26): shown only for an Artist ticket.
  artistWebsite: { en: "Website (artist)", es: "Web (artista)", ca: "Web (artista)" },
  artistWebsitePlaceholder: { en: "https://…", es: "https://…", ca: "https://…" },
  artistLinkImage: { en: "Link image (artist)", es: "Imagen del enlace (artista)", ca: "Imatge de l'enllaç (artista)" },
  artistLinkImagePlaceholder: { en: "https://… .jpg", es: "https://… .jpg", ca: "https://… .jpg" },
  artistLinkHint: {
    en: "On the public profile, this image becomes a button that opens the website. Both must be set (https).",
    es: "En el perfil público, esta imagen se convierte en un botón que abre la web. Hay que rellenar ambos (https).",
    ca: "Al perfil públic, aquesta imatge es converteix en un botó que obre la web. Cal omplir-ne tots dos (https).",
  },
  notes: { en: "Notes (organizers only)", es: "Notas (solo organizadores)", ca: "Notes (només organitzadors)" },
  profilePublic: {
    en: "Profile: Public — the attendee made it public (the wristband link shows their name and links).",
    es: "Perfil: Público — el asistente lo ha hecho público (el enlace de la pulsera muestra su nombre y sus enlaces).",
    ca: "Perfil: Públic — l'assistent l'ha fet públic (l'enllaç de la polsera mostra el seu nom i els seus enllaços).",
  },
  profilePrivate: {
    en: "Profile: Private — the attendee can make it public once attendee sign-in is available.",
    es: "Perfil: Privado — el asistente podrá hacerlo público cuando esté disponible el acceso de asistentes.",
    ca: "Perfil: Privat — l'assistent el podrà fer públic quan estigui disponible l'accés d'assistents.",
  },
  save: { en: "Save", es: "Guardar", ca: "Desa" },
  cancel: { en: "Cancel", es: "Cancelar", ca: "Cancel·la" },
  delete: { en: "Delete", es: "Eliminar", ca: "Elimina" },
  confirmDelete: { en: "Delete {name}?", es: "¿Eliminar a {name}?", ca: "Vols eliminar {name}?" },
  // One person: tickets, account, wristband (schema 14)
  personCode: { en: "Code {ref}", es: "Código {ref}", ca: "Codi {ref}" },
  kindTicket: { en: "Ticket holder", es: "Con entrada", ca: "Amb entrada" },
  kindGuest: { en: "Guest", es: "Invitado", ca: "Convidat" },
  kindDoor: { en: "Paid at the door", es: "Pagó en la puerta", ca: "Ha pagat a la porta" },
  kindManual: { en: "Added by hand", es: "Añadido a mano", ca: "Afegit a mà" },
  checkedIn: { en: "Checked in", es: "Ha entrado", ca: "Ha entrat" },
  notCheckedIn: { en: "Not checked in", es: "No ha entrado", ca: "No ha entrat" },
  accountLinked: { en: "App account linked", es: "Cuenta de la app vinculada", ca: "Compte de l'app vinculat" },
  noAccount: { en: "No app account", es: "Sin cuenta de la app", ca: "Sense compte de l'app" },
  givenToField: { en: "Ticket given to (email)", es: "Entrada dada a (email)", ca: "Entrada donada a (correu)" },
  givenTo: { en: "Ticket given to {email}", es: "Entrada dada a {email}", ca: "Entrada donada a {email}" },
  giveTicketAdd: { en: "Add their email", es: "Añadir su correo", ca: "Afegeix el seu correu" },
  giveTicketChange: { en: "Change their email", es: "Cambiar su correo", ca: "Canvia el seu correu" },
  giveTicketHint: {
    en: "A friend bought this ticket? Type the email they will sign in to the app with.",
    es: "¿Un amigo compró esta entrada? Escribe el correo con el que entrará en la app.",
    ca: "Un amic ha comprat aquesta entrada? Escriu el correu amb què entrarà a l'app.",
  },
  // A person with no email on file (e.g. a quest dancer or artist): any staff can add one so they can link the app.
  addEmail: { en: "Add email", es: "Añadir correo", ca: "Afegeix correu" },
  addEmailHint: {
    en: "No email on file. Type one so they can sign in to the app and get their pass.",
    es: "No hay correo guardado. Escribe uno para que pueda entrar en la app y tener su pase.",
    ca: "No hi ha cap correu desat. Escriu-ne un perquè pugui entrar a l'app i tenir el seu passi.",
  },
  unlinkAccount: { en: "Unlink app account", es: "Desvincular la cuenta de la app", ca: "Desvincula el compte de l'app" },
  confirmUnlink: {
    en: "Unlink {name}'s app account? Their email won't link to this person again by itself.",
    es: "¿Desvincular la cuenta de la app de {name}? Su email no se volverá a vincular solo a esta persona.",
    ca: "Vols desvincular el compte de l'app de {name}? El seu correu no es tornarà a vincular sol a aquesta persona.",
  },
  tickets: { en: "Tickets", es: "Entradas", ca: "Entrades" },
  noTickets: { en: "No tickets.", es: "Sin entradas.", ca: "Sense entrades." },
  ticketVoid: { en: "cancelled", es: "cancelada", ca: "cancel·lada" },
  ticketMissing: { en: "not in the latest list", es: "no está en la última lista", ca: "no és a l'última llista" },
  wristband: { en: "Wristband", es: "Pulsera", ca: "Polsera" },
  attachWristband: { en: "Attach a wristband", es: "Asignar una pulsera", ca: "Assigna una polsera" },
  replaceWristband: { en: "Replace the wristband", es: "Cambiar la pulsera", ca: "Canvia la polsera" },
  replaceWhy: { en: "Why is it replaced?", es: "¿Por qué se cambia?", ca: "Per què es canvia?" },
  replaceLost: { en: "Lost", es: "Perdida", ca: "Perduda" },
  replaceDamaged: { en: "Damaged", es: "Dañada", ca: "Malmesa" },
  replaceSwap: { en: "Swap (keep the old one usable)", es: "Cambio (la antigua sigue valiendo)", ca: "Canvi (l'antiga continua valent)" },
  replaceBlocksNote: {
    en: "A lost or damaged wristband is blocked: it can never be attached again.",
    es: "Una pulsera perdida o dañada queda bloqueada: no se puede volver a asignar.",
    ca: "Una polsera perduda o malmesa queda bloquejada: no es pot tornar a assignar.",
  },
  scanForPerson: { en: "Scan the wristband for {name}", es: "Escanea la pulsera de {name}", ca: "Escaneja la polsera de {name}" },
  // Admin preview of a person's public profile (what the wristband QR shows).
  previewProfile: { en: "Preview public profile", es: "Ver perfil público", ca: "Mostra el perfil públic" },
  hideProfilePreview: { en: "Hide profile preview", es: "Ocultar el perfil público", ca: "Amaga el perfil públic" },
  previewPrivateNote: {
    en: "Private — only you see this preview; it is not on the wristband link until the attendee makes it public.",
    es: "Privado — solo tú ves esta vista previa; no está en el enlace de la pulsera hasta que el asistente lo haga público.",
    ca: "Privat — només tu veus aquesta vista prèvia; no és a l'enllaç de la polsera fins que l'assistent el faci públic.",
  },
  editDetails: { en: "Edit details", es: "Editar datos", ca: "Edita les dades" },
  blockedWristband: { en: "Blocked wristband {id}", es: "Pulsera bloqueada {id}", ca: "Polsera bloquejada {id}" },
  blockedLost: { en: "Reported lost", es: "Marcada como perdida", ca: "Marcada com a perduda" },
  blockedDamaged: { en: "Reported damaged", es: "Marcada como dañada", ca: "Marcada com a malmesa" },
  blockedVoid: { en: "Voided", es: "Anulada", ca: "Anul·lada" },
  blockedWasWornBy: { en: "It was worn by {name}.", es: "La llevaba {name}.", ca: "La portava {name}." },
  blockedUseAnother: { en: "Don't let it in. Give a new wristband at the desk.", es: "No la dejes pasar. Da una pulsera nueva en el mostrador.", ca: "No la deixis passar. Dona una polsera nova al taulell." },
  // Pass kinds, teams, roles (schema 15)
  bandForKind: { en: "This wristband is for {kind}.", es: "Esta pulsera es para {kind}.", ca: "Aquesta polsera és per a {kind}." },
  kindMismatch: {
    en: "{name} has {kinds}. Attach it anyway?",
    es: "{name} tiene {kinds}. ¿La asignas igualmente?",
    ca: "{name} té {kinds}. L'assignes igualment?",
  },
  attachAnyway: { en: "Attach anyway", es: "Asignar igualmente", ca: "Assigna igualment" },
  team: { en: "Team", es: "Equipo", ca: "Equip" },
  noTeam: { en: "No team", es: "Sin equipo", ca: "Sense equip" },
  pass: { en: "Pass", es: "Pase", ca: "Passi" },
  noPass: { en: "No pass", es: "Sin pase", ca: "Sense passi" },
  teamName: { en: "Team {team}", es: "Equipo {team}", ca: "Equip {team}" },
  danceRole: { en: "Dance role", es: "Rol de baile", ca: "Rol de ball" },
  withoutTeam: { en: "No team yet ({count})", es: "Sin equipo aún ({count})", ca: "Encara sense equip ({count})" },
  showEveryone: { en: "Show everyone", es: "Mostrar a todos", ca: "Mostra tothom" },
  // Personal points (schema 16)
  pointsTitle: { en: "Points", es: "Puntos", ca: "Punts" },
  points: { en: "points", es: "puntos", ca: "punts" },
  pointsAdd: { en: "Add {count} points", es: "Sumar {count} puntos", ca: "Suma {count} punts" },
  pointsTake: { en: "Take {count} points", es: "Restar {count} puntos", ca: "Resta {count} punts" },
  pointsReason: { en: "Reason (optional)", es: "Motivo (opcional)", ca: "Motiu (opcional)" },
  pointsRecent: { en: "Latest points", es: "Últimos puntos", ca: "Últims punts" },
  pointsUndo: { en: "Undo", es: "Deshacer", ca: "Desfés" },
  // The festival team: admin, door and score (schema 21; door was "staff" in schema 16)
  tabTeam: { en: "Team", es: "Equipo", ca: "Equip" },
  roleAdmin: { en: "Admin", es: "Admin", ca: "Admin" },
  roleDoor: { en: "Door", es: "Puerta", ca: "Porta" },
  roleScore: { en: "Score", es: "Puntos", ca: "Punts" },
  roleAdminHint: {
    en: "Everything: lists, points, special events, edits, team.",
    es: "Todo: listas, puntos, eventos especiales, cambios, equipo.",
    ca: "Tot: llistes, punts, esdeveniments especials, canvis, equip.",
  },
  roleDoorHint: {
    en: "The entrance: scan, look people up, attach wristbands.",
    es: "La entrada: escanear, buscar personas, asignar pulseras.",
    ca: "L'entrada: escanejar, cercar persones, assignar polseres.",
  },
  roleScoreHint: {
    en: "Only the points scanner in the rooms. No lists.",
    es: "Solo el escáner de puntos en las salas. Sin listas.",
    ca: "Només l'escàner de punts a les sales. Sense llistes.",
  },
  viewAs: { en: "View as", es: "Ver como", ca: "Veure com a" },
  viewAsHint: {
    en: "You see what a {role} team member sees. Switch back to Admin for everything.",
    es: "Ves lo mismo que alguien del equipo de {role}. Vuelve a Admin para verlo todo.",
    ca: "Veus el mateix que algú de l'equip de {role}. Torna a Admin per veure-ho tot.",
  },
  // The points scanner (schema 21)
  tabPoints: { en: "Points", es: "Puntos", ca: "Punts" },
  scoreWhere: { en: "Where are you scoring?", es: "¿Dónde das puntos?", ca: "On dones punts?" },
  scoreNoRooms: {
    en: "The schedule has no classes with a day and a time yet.",
    es: "El horario aún no tiene clases con día y hora.",
    ca: "L'horari encara no té classes amb dia i hora.",
  },
  scoreNowIn: { en: "Now: {title}", es: "Ahora: {title}", ca: "Ara: {title}" },
  scoreRoomClosed: { en: "No points to award in this room right now.", es: "Ahora no hay puntos que dar en esta sala.", ca: "Ara no hi ha punts per donar en aquesta sala." },
  scoreNextClass: { en: "Next: {title} · from {when}", es: "Siguiente: {title} · desde {when}", ca: "Següent: {title} · des de {when}" },
  scoreWindow: { en: "points from {from} to {to}", es: "puntos de {from} a {to}", ca: "punts de {from} a {to}" },
  scoreClosed: { en: "{name}: outside this class's scanning time", es: "{name}: fuera del horario de escaneo de esta clase", ca: "{name}: fora de l'horari d'escaneig d'aquesta classe" },
  scoreSpecialEvent: { en: "Special event", es: "Evento especial", ca: "Esdeveniment especial" },
  scoreSpecialEventHint: { en: "Battles and other events (admins only).", es: "Batallas y otros eventos (solo admins).", ca: "Batalles i altres esdeveniments (només admins)." },
  scorePickEvent: { en: "Which event?", es: "¿Qué evento?", ca: "Quin esdeveniment?" },
  scoreNoEvents: { en: "No special events yet. Add one in Points settings.", es: "Aún no hay eventos especiales. Añade uno en Ajustes de puntos.", ca: "Encara no hi ha esdeveniments especials. Afegeix-ne un a Ajustos de punts." },
  scoreChange: { en: "Change", es: "Cambiar", ca: "Canvia" },
  scorePerScan: { en: "+{points} points per person", es: "+{points} puntos por persona", ca: "+{points} punts per persona" },
  scoreOncePerEvent: { en: "Once per person.", es: "Una vez por persona.", ca: "Un cop per persona." },
  scoreManual: { en: "Or type the wristband or desk code", es: "O escribe el código de la pulsera o del mostrador", ca: "O escriu el codi de la polsera o del taulell" },
  scoreScored: { en: "+{points} for {name}", es: "+{points} para {name}", ca: "+{points} per a {name}" },
  scoreTotal: { en: "{total} points in total", es: "{total} puntos en total", ca: "{total} punts en total" },
  scoreAlready: { en: "{name} already scored here", es: "{name} ya tiene estos puntos", ca: "{name} ja té aquests punts" },
  scoreBusy: { en: "{name} already scored in {room} at this time", es: "{name} ya sumó puntos en {room} a esta hora", ca: "{name} ja va sumar punts a {room} a aquesta hora" },
  scoreUnknown: { en: "No one wears this code.", es: "Nadie lleva este código.", ca: "Ningú no porta aquest codi." },
  scoreBlocked: { en: "This wristband was reported lost or damaged.", es: "Esta pulsera se marcó como perdida o dañada.", ca: "Aquesta polsera es va marcar com a perduda o malmesa." },
  scoreNotACode: { en: "That is not a wristband or a pass.", es: "Eso no es una pulsera ni un pase.", ca: "Això no és una polsera ni una passi." },
  scoreSending: { en: "Kept on this phone, sending…", es: "Guardado en este móvil, enviando…", ca: "Desat en aquest mòbil, enviant…" },
  scoreFailed: { en: "Not saved", es: "No se guardó", ca: "No s'ha desat" },
  scoreRecent: { en: "Latest scans", es: "Últimos escaneos", ca: "Últims escanejos" },
  scoreSettings: { en: "Points settings", es: "Ajustes de puntos", ca: "Ajustos de punts" },
  classPoints: { en: "Points per class", es: "Puntos por clase", ca: "Punts per classe" },
  scoreEvents: { en: "Special events", es: "Eventos especiales", ca: "Esdeveniments especials" },
  eventName: { en: "Event name", es: "Nombre del evento", ca: "Nom de l'esdeveniment" },
  eventPoints: { en: "Points", es: "Puntos", ca: "Punts" },
  eventAdd: { en: "Add event", es: "Añadir evento", ca: "Afegeix l'esdeveniment" },
  eventRemove: { en: "Remove {name}", es: "Quitar {name}", ca: "Treu {name}" },
  teamAdd: { en: "Add to the team", es: "Añadir al equipo", ca: "Afegeix a l'equip" },
  teamRemove: { en: "Remove {email}", es: "Quitar a {email}", ca: "Treu {email}" },
  teamRoleOf: { en: "Role of {email}", es: "Rol de {email}", ca: "Rol de {email}" },
  teamYou: { en: "you", es: "tú", ca: "tu" },
  // Friendly errors (see manage-errors.ts)
  errDetails: { en: "Technical details", es: "Detalles técnicos", ca: "Detalls tècnics" },
  errUnknown: { en: "Something went wrong. Try again.", es: "Algo ha fallado. Inténtalo de nuevo.", ca: "Alguna cosa ha fallat. Torna-ho a provar." },
  errNetwork: {
    en: "No connection. Check the wifi or mobile data and try again.",
    es: "Sin conexión. Revisa el wifi o los datos móviles y vuelve a intentarlo.",
    ca: "Sense connexió. Revisa el wifi o les dades mòbils i torna-ho a provar.",
  },
  errBusy: {
    en: "The server is busy or took too long to answer. Try again in a moment.",
    es: "El servidor está ocupado o ha tardado demasiado en responder. Inténtalo de nuevo en un momento.",
    ca: "El servidor està ocupat o ha tardat massa a respondre. Torna-ho a provar d'aquí a un moment.",
  },
  errServer: {
    en: "The server had a problem. Try again in a moment.",
    es: "El servidor ha tenido un problema. Inténtalo de nuevo en un momento.",
    ca: "El servidor ha tingut un problema. Torna-ho a provar d'aquí a un moment.",
  },
  errSession: { en: "Your session has ended. Sign in again.", es: "Tu sesión ha terminado. Vuelve a entrar.", ca: "La teva sessió ha acabat. Torna a entrar." },
  errForbidden: {
    en: "This email is not an organizer of this app.",
    es: "Este correo no es organizador de esta app.",
    ca: "Aquest correu no és organitzador d'aquesta app.",
  },
  errRate: {
    en: "Too many attempts. Wait a moment and try again.",
    es: "Demasiados intentos. Espera un momento y vuelve a intentarlo.",
    ca: "Massa intents. Espera un moment i torna-ho a provar.",
  },
  errLimit: {
    en: "The limit for this list has been reached. Remove something before adding more.",
    es: "Se ha alcanzado el límite de esta lista. Elimina algo antes de añadir más.",
    ca: "S'ha assolit el límit d'aquesta llista. Elimina alguna cosa abans d'afegir-ne més.",
  },
  errBadEmail: { en: "Enter a valid email address.", es: "Introduce un correo electrónico válido.", ca: "Introdueix un correu electrònic vàlid." },
  errCodeRequired: { en: "Enter the code from the email.", es: "Introduce el código del correo.", ca: "Introdueix el codi del correu." },
  errCodeWrong: {
    en: "That code is wrong or has expired. Request a new one.",
    es: "Ese código es incorrecto o ha caducado. Pide uno nuevo.",
    ca: "Aquest codi és incorrecte o ha caducat. Demana'n un de nou.",
  },
  errBadWristband: {
    en: "That wristband code is not valid. Check it and try again.",
    es: "Ese código de pulsera no es válido. Revísalo y vuelve a intentarlo.",
    ca: "Aquest codi de polsera no és vàlid. Revisa'l i torna-ho a provar.",
  },
  errWristbandTaken: {
    en: "This wristband is already attached to another attendee.",
    es: "Esta pulsera ya está asignada a otro asistente.",
    ca: "Aquesta polsera ja està assignada a un altre assistent.",
  },
  errWristbandTakenBy: {
    en: "This wristband is already attached to {owner}.",
    es: "Esta pulsera ya está asignada a {owner}.",
    ca: "Aquesta polsera ja està assignada a {owner}.",
  },
  errTicketTaken: {
    en: "Another attendee already has that ticket id.",
    es: "Otro asistente ya tiene ese id de entrada.",
    ca: "Un altre assistent ja té aquest id d'entrada.",
  },
  errDuplicate: { en: "That value is already in use.", es: "Ese valor ya está en uso.", ca: "Aquest valor ja està en ús." },
  errInvalidEmail: {
    en: "That email address is not valid.",
    es: "Ese correo electrónico no es válido.",
    ca: "Aquest correu electrònic no és vàlid.",
  },
  errInvalidInstagram: {
    en: "The Instagram handle is not valid: use up to 30 letters, numbers, dots or underscores, without @.",
    es: "El usuario de Instagram no es válido: usa hasta 30 letras, números, puntos o guiones bajos, sin @.",
    ca: "L'usuari d'Instagram no és vàlid: fes servir fins a 30 lletres, nombres, punts o guions baixos, sense @.",
  },
  errInvalidName: {
    en: "The name is empty or too long (up to 120 characters).",
    es: "El nombre está vacío o es demasiado largo (hasta 120 caracteres).",
    ca: "El nom és buit o massa llarg (fins a 120 caràcters).",
  },
  errInvalidTicket: {
    en: "The ticket id is too long (up to 64 characters).",
    es: "El id de entrada es demasiado largo (hasta 64 caracteres).",
    ca: "L'id d'entrada és massa llarg (fins a 64 caràcters).",
  },
  errInvalidNotes: {
    en: "The notes are too long (up to 2000 characters).",
    es: "Las notas son demasiado largas (hasta 2000 caracteres).",
    ca: "Les notes són massa llargues (fins a 2000 caràcters).",
  },
  errInvalid: {
    en: "One of the values is not valid. Check the fields and try again.",
    es: "Alguno de los valores no es válido. Revisa los campos y vuelve a intentarlo.",
    ca: "Algun dels valors no és vàlid. Revisa els camps i torna-ho a provar.",
  },
  errWristbandBlocked: {
    en: "This wristband was reported lost or damaged, so it is blocked. Use another wristband.",
    es: "Esta pulsera se ha marcado como perdida o dañada y está bloqueada. Usa otra pulsera.",
    ca: "Aquesta polsera s'ha marcat com a perduda o malmesa i està bloquejada. Fes servir una altra polsera.",
  },
  errLastAdmin: {
    en: "The team needs at least one admin. Make someone else an admin first.",
    es: "El equipo necesita al menos un admin. Haz admin a otra persona primero.",
    ca: "L'equip necessita almenys un admin. Fes admin una altra persona primer.",
  },
  errNeedsSetup: {
    en: "The festival project needs its newest setup: an admin copies the setup SQL (Admin → App backend) and runs it again.",
    es: "El proyecto del festival necesita su última configuración: un admin copia el SQL de configuración (Admin → App backend) y lo vuelve a ejecutar.",
    ca: "El projecte del festival necessita la configuració més nova: un admin copia l'SQL de configuració (Admin → App backend) i el torna a executar.",
  },
  errAlreadyLinked: {
    en: "This person already has an app account. Ask an admin.",
    es: "Esta persona ya tiene cuenta en la app. Pide ayuda a un admin.",
    ca: "Aquesta persona ja té compte a l'app. Demana-ho a un admin.",
  },
  errTicketNotShared: {
    en: "No other ticket was bought with this ticket's email, so it stays theirs. Ask an admin.",
    es: "Con el correo de esta entrada no se compró ninguna otra, así que es suya. Pide ayuda a un admin.",
    ca: "Amb el correu d'aquesta entrada no se'n va comprar cap altra, així que és seva. Demana-ho a un admin.",
  },
  errEventExists: { en: "There is already an event with that name.", es: "Ya hay un evento con ese nombre.", ca: "Ja hi ha un esdeveniment amb aquest nom." },
  errEventHasPoints: {
    en: "This event already gave points, so it stays. Undo those points first to remove it.",
    es: "Este evento ya dio puntos, así que se queda. Deshaz esos puntos primero para quitarlo.",
    ca: "Aquest esdeveniment ja ha donat punts, així que es queda. Desfés aquests punts primer per treure'l.",
  },
  errEventGone: { en: "This event no longer exists.", es: "Este evento ya no existe.", ca: "Aquest esdeveniment ja no existeix." },
  errAttendeeGone: {
    en: "This attendee no longer exists, or you may not edit them.",
    es: "Este asistente ya no existe, o no tienes permiso para editarlo.",
    ca: "Aquest assistent ja no existeix, o no tens permís per editar-lo.",
  },
} as const satisfies Record<string, LangTable>;

export type ManageStringKey = keyof typeof MANAGE_STRINGS;

/**
 * Every key, for tests that check each language is complete.
 * @internal the key list the translation test iterates.
 */
export const MANAGE_STRING_KEYS = Object.keys(MANAGE_STRINGS) as ManageStringKey[];

/**
 * Translate a `/manage` string to `lang`, falling back to English when the
 * language (or that key for it) has no entry. A full locale such as "es-MX"
 * tries its base subtag ("es") too. `{name}` placeholders take `vars[name]`.
 */
export function tm(key: ManageStringKey, lang: string | undefined, vars?: Record<string, string | number>): string {
  const text = pickLocalized(MANAGE_STRINGS[key], lang);
  return vars ? fillPlaceholders(text, vars) : text;
}
