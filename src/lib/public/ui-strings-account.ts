/**
 * @file ui-strings-account.ts
 * @description Built-in translations for the Accounts plugin's attendee screens
 * (components/public/account/): the account button on the app home, the sign-in
 * sheet (email → emailed code or link → display name for a new account), the
 * signed-in view and the sign-out confirmation. Merged into the table behind
 * `t()` / `tf()` in ./ui-strings.ts — use those, not this table.
 *
 * Covers en, es, ca, fr, de, it, pt, nl like ./ui-strings-app.ts; every other
 * language falls back to English. `{name}`-style placeholders are filled by `tf()`.
 */

export const ACCOUNT_UI_STRINGS = {
  accountButton: {
    en: "Sign in", es: "Iniciar sesión", ca: "Inicia la sessió", fr: "Se connecter",
    de: "Anmelden", it: "Accedi", pt: "Iniciar sessão", nl: "Inloggen",
  },
  accountButtonSignedIn: {
    en: "Your account ({name})", es: "Tu cuenta ({name})", ca: "El teu compte ({name})", fr: "Votre compte ({name})",
    de: "Dein Konto ({name})", it: "Il tuo account ({name})", pt: "A sua conta ({name})", nl: "Je account ({name})",
  },
  accountSignInTitle: {
    en: "Sign in", es: "Inicia sesión", ca: "Inicia la sessió", fr: "Connexion",
    de: "Anmelden", it: "Accedi", pt: "Iniciar sessão", nl: "Inloggen",
  },
  accountSignInBody: {
    en: "Keep your schedule and notifications on every phone you use.",
    es: "Conserva tu horario y tus notificaciones en todos los móviles que uses.",
    ca: "Conserva el teu horari i les notificacions a tots els mòbils que facis servir.",
    fr: "Gardez votre programme et vos notifications sur tous vos téléphones.",
    de: "Behalte deinen Zeitplan und deine Benachrichtigungen auf jedem Handy, das du nutzt.",
    it: "Tieni il tuo programma e le notifiche su ogni telefono che usi.",
    pt: "Mantenha o seu horário e as notificações em todos os telemóveis que usar.",
    nl: "Houd je schema en meldingen op elke telefoon die je gebruikt.",
  },
  accountEmailLabel: {
    en: "Email", es: "Correo electrónico", ca: "Correu electrònic", fr: "E-mail", de: "E-Mail", it: "Email", pt: "E-mail", nl: "E-mail",
  },
  accountSendCode: {
    en: "Email me a code", es: "Envíame un código", ca: "Envia'm un codi", fr: "M'envoyer un code",
    de: "Code per E-Mail senden", it: "Inviami un codice", pt: "Enviar-me um código", nl: "Stuur me een code",
  },
  accountSending: {
    en: "Sending…", es: "Enviando…", ca: "Enviant…", fr: "Envoi…", de: "Wird gesendet…", it: "Invio…", pt: "A enviar…", nl: "Versturen…",
  },
  accountNewHere: {
    en: "New here? The same email creates your account.",
    es: "¿Es tu primera vez? El mismo correo crea tu cuenta.",
    ca: "És la primera vegada? El mateix correu crea el teu compte.",
    fr: "Première fois ? Le même e-mail crée votre compte.",
    de: "Neu hier? Dieselbe E-Mail legt dein Konto an.",
    it: "Prima volta? La stessa email crea il tuo account.",
    pt: "É a primeira vez? O mesmo e-mail cria a sua conta.",
    nl: "Nieuw hier? Met dezelfde e-mail maak je je account aan.",
  },
  accountCodeTitle: {
    en: "Check your email", es: "Revisa tu correo", ca: "Revisa el teu correu", fr: "Consultez vos e-mails",
    de: "Sieh in deine E-Mails", it: "Controlla la tua email", pt: "Verifique o seu e-mail", nl: "Check je e-mail",
  },
  accountCodeBody: {
    en: "We sent a code and a link to {email}. Enter the code here, or open the link on this phone.",
    es: "Hemos enviado un código y un enlace a {email}. Escribe el código aquí o abre el enlace en este móvil.",
    ca: "Hem enviat un codi i un enllaç a {email}. Escriu el codi aquí o obre l'enllaç en aquest mòbil.",
    fr: "Nous avons envoyé un code et un lien à {email}. Saisissez le code ici ou ouvrez le lien sur ce téléphone.",
    de: "Wir haben einen Code und einen Link an {email} geschickt. Gib den Code hier ein oder öffne den Link auf diesem Handy.",
    it: "Abbiamo inviato un codice e un link a {email}. Inserisci il codice qui o apri il link su questo telefono.",
    pt: "Enviámos um código e uma ligação para {email}. Introduza o código aqui ou abra a ligação neste telemóvel.",
    nl: "We hebben een code en een link naar {email} gestuurd. Vul de code hier in of open de link op deze telefoon.",
  },
  accountCodeLabel: {
    en: "Code", es: "Código", ca: "Codi", fr: "Code", de: "Code", it: "Codice", pt: "Código", nl: "Code",
  },
  accountVerify: {
    en: "Sign in", es: "Entrar", ca: "Entra", fr: "Se connecter", de: "Anmelden", it: "Accedi", pt: "Entrar", nl: "Inloggen",
  },
  accountVerifying: {
    en: "Signing in…", es: "Entrando…", ca: "Entrant…", fr: "Connexion…", de: "Anmeldung…", it: "Accesso…", pt: "A entrar…", nl: "Inloggen…",
  },
  accountOtherEmail: {
    en: "Use another email", es: "Usar otro correo", ca: "Fes servir un altre correu", fr: "Utiliser un autre e-mail",
    de: "Andere E-Mail verwenden", it: "Usa un'altra email", pt: "Usar outro e-mail", nl: "Ander e-mailadres gebruiken",
  },
  accountResend: {
    en: "Send a new code", es: "Enviar un código nuevo", ca: "Envia un codi nou", fr: "Envoyer un nouveau code",
    de: "Neuen Code senden", it: "Invia un nuovo codice", pt: "Enviar um código novo", nl: "Nieuwe code sturen",
  },
  accountResent: {
    en: "New code sent.", es: "Código nuevo enviado.", ca: "Codi nou enviat.", fr: "Nouveau code envoyé.",
    de: "Neuer Code gesendet.", it: "Nuovo codice inviato.", pt: "Código novo enviado.", nl: "Nieuwe code verstuurd.",
  },
  accountNameTitle: {
    en: "What's your name?", es: "¿Cómo te llamas?", ca: "Com et dius?", fr: "Comment vous appelez-vous ?",
    de: "Wie heißt du?", it: "Come ti chiami?", pt: "Como se chama?", nl: "Hoe heet je?",
  },
  accountNameBody: {
    en: "Your name is shown on your account. You can change it later.",
    es: "Tu nombre aparece en tu cuenta. Puedes cambiarlo más tarde.",
    ca: "El teu nom apareix al teu compte. El pots canviar més endavant.",
    fr: "Votre nom apparaît sur votre compte. Vous pourrez le modifier plus tard.",
    de: "Dein Name steht in deinem Konto. Du kannst ihn später ändern.",
    it: "Il tuo nome appare nel tuo account. Puoi cambiarlo in seguito.",
    pt: "O seu nome aparece na sua conta. Pode alterá-lo mais tarde.",
    nl: "Je naam staat in je account. Je kunt hem later wijzigen.",
  },
  accountNameLabel: {
    en: "Your name", es: "Tu nombre", ca: "El teu nom", fr: "Votre nom", de: "Dein Name", it: "Il tuo nome", pt: "O seu nome", nl: "Je naam",
  },
  accountSave: {
    en: "Save", es: "Guardar", ca: "Desa", fr: "Enregistrer", de: "Speichern", it: "Salva", pt: "Guardar", nl: "Opslaan",
  },
  accountSaving: {
    en: "Saving…", es: "Guardando…", ca: "Desant…", fr: "Enregistrement…", de: "Wird gespeichert…", it: "Salvataggio…", pt: "A guardar…", nl: "Opslaan…",
  },
  accountTitle: {
    en: "Your account", es: "Tu cuenta", ca: "El teu compte", fr: "Votre compte", de: "Dein Konto", it: "Il tuo account", pt: "A sua conta", nl: "Je account",
  },
  accountFollowsYou: {
    en: "Your schedule and notifications follow you to every phone where you sign in.",
    es: "Tu horario y tus notificaciones te siguen a cada móvil donde inicies sesión.",
    ca: "El teu horari i les notificacions et segueixen a cada mòbil on iniciïs la sessió.",
    fr: "Votre programme et vos notifications vous suivent sur chaque téléphone où vous vous connectez.",
    de: "Dein Zeitplan und deine Benachrichtigungen folgen dir auf jedes Handy, auf dem du dich anmeldest.",
    it: "Il tuo programma e le notifiche ti seguono su ogni telefono in cui accedi.",
    pt: "O seu horário e as notificações acompanham-no em cada telemóvel onde iniciar sessão.",
    nl: "Je schema en meldingen gaan mee naar elke telefoon waarop je inlogt.",
  },
  accountDevices: {
    en: "Devices with notifications: {count}", es: "Dispositivos con notificaciones: {count}",
    ca: "Dispositius amb notificacions: {count}", fr: "Appareils avec notifications : {count}",
    de: "Geräte mit Benachrichtigungen: {count}", it: "Dispositivi con notifiche: {count}",
    pt: "Dispositivos com notificações: {count}", nl: "Apparaten met meldingen: {count}",
  },
  accountChangeName: {
    en: "Change name", es: "Cambiar nombre", ca: "Canvia el nom", fr: "Modifier le nom",
    de: "Namen ändern", it: "Cambia nome", pt: "Alterar nome", nl: "Naam wijzigen",
  },
  accountSignOut: {
    en: "Sign out", es: "Cerrar sesión", ca: "Tanca la sessió", fr: "Se déconnecter",
    de: "Abmelden", it: "Esci", pt: "Terminar sessão", nl: "Uitloggen",
  },
  accountSignOutTitle: {
    en: "Sign out of this phone?", es: "¿Cerrar sesión en este móvil?", ca: "Vols tancar la sessió en aquest mòbil?",
    fr: "Se déconnecter de ce téléphone ?", de: "Auf diesem Handy abmelden?", it: "Uscire su questo telefono?",
    pt: "Terminar sessão neste telemóvel?", nl: "Uitloggen op deze telefoon?",
  },
  accountSignOutBody: {
    en: "Your saved schedule is removed from this phone. It stays in your account, and this phone keeps getting festival announcements.",
    es: "Tu horario guardado se borra de este móvil. Sigue en tu cuenta, y este móvil seguirá recibiendo los avisos del festival.",
    ca: "El teu horari desat s'esborra d'aquest mòbil. Continua al teu compte, i aquest mòbil continuarà rebent els avisos del festival.",
    fr: "Votre programme enregistré est retiré de ce téléphone. Il reste dans votre compte, et ce téléphone continue de recevoir les annonces du festival.",
    de: "Dein gespeicherter Zeitplan wird von diesem Handy entfernt. Er bleibt in deinem Konto, und dieses Handy bekommt weiter die Ankündigungen des Festivals.",
    it: "Il tuo programma salvato viene rimosso da questo telefono. Resta nel tuo account, e questo telefono continua a ricevere gli annunci del festival.",
    pt: "O seu horário guardado é removido deste telemóvel. Continua na sua conta, e este telemóvel continua a receber os avisos do festival.",
    nl: "Je opgeslagen schema wordt van deze telefoon verwijderd. Het blijft in je account, en deze telefoon blijft aankondigingen van het festival ontvangen.",
  },
  accountCancel: {
    en: "Cancel", es: "Cancelar", ca: "Cancel·la", fr: "Annuler", de: "Abbrechen", it: "Annulla", pt: "Cancelar", nl: "Annuleren",
  },
  accountClose: {
    en: "Close", es: "Cerrar", ca: "Tanca", fr: "Fermer", de: "Schließen", it: "Chiudi", pt: "Fechar", nl: "Sluiten",
  },
  accountInstalledHint: {
    en: "Using the app on your home screen? It keeps its own sign-in: open it and sign in there with a new code.",
    es: "¿Usas la app desde la pantalla de inicio? Tiene su propia sesión: ábrela e inicia sesión allí con un código nuevo.",
    ca: "Fas servir l'app des de la pantalla d'inici? Té la seva pròpia sessió: obre-la i inicia-hi la sessió amb un codi nou.",
    fr: "Vous utilisez l'app depuis l'écran d'accueil ? Elle a sa propre connexion : ouvrez-la et connectez-vous avec un nouveau code.",
    de: "Nutzt du die App vom Home-Bildschirm? Sie hat eine eigene Anmeldung: Öffne sie und melde dich dort mit einem neuen Code an.",
    it: "Usi l'app dalla schermata Home? Ha un accesso tutto suo: aprila e accedi lì con un nuovo codice.",
    pt: "Usa a app a partir do ecrã principal? Tem a sua própria sessão: abra-a e inicie sessão lá com um código novo.",
    nl: "Gebruik je de app vanaf je beginscherm? Die heeft een eigen login: open hem en log daar in met een nieuwe code.",
  },
  accountLinkConfirm: {
    en: "Sign in to this app as {email}?",
    es: "¿Iniciar sesión en esta app como {email}?",
    ca: "Vols iniciar la sessió en aquesta app com a {email}?",
    fr: "Se connecter à cette app en tant que {email} ?",
    de: "In dieser App als {email} anmelden?",
    it: "Accedere a questa app come {email}?",
    pt: "Iniciar sessão nesta app como {email}?",
    nl: "Inloggen in deze app als {email}?",
  },
  accountLinkUnrequested: {
    en: "This sign-in link was not requested in this app on this phone. Only continue if you asked for it yourself. You will see the account's email after signing in.",
    es: "Este enlace de inicio de sesión no se pidió desde esta app en este móvil. Continúa solo si lo pediste tú. Verás el correo de la cuenta después de entrar.",
    ca: "Aquest enllaç d'inici de sessió no s'ha demanat des d'aquesta app en aquest mòbil. Continua només si l'has demanat tu. Veuràs el correu del compte després d'entrar.",
    fr: "Ce lien de connexion n'a pas été demandé depuis cette app sur ce téléphone. Continuez seulement si vous l'avez demandé vous-même. L'e-mail du compte s'affichera après la connexion.",
    de: "Dieser Anmeldelink wurde nicht in dieser App auf diesem Handy angefordert. Fahre nur fort, wenn du ihn selbst angefordert hast. Die E-Mail des Kontos siehst du nach der Anmeldung.",
    it: "Questo link di accesso non è stato richiesto da questa app su questo telefono. Continua solo se l'hai richiesto tu. Vedrai l'email dell'account dopo l'accesso.",
    pt: "Esta ligação de início de sessão não foi pedida nesta app neste telemóvel. Continue apenas se a pediu. Verá o e-mail da conta depois de entrar.",
    nl: "Deze inloglink is niet in deze app op deze telefoon aangevraagd. Ga alleen verder als je hem zelf hebt aangevraagd. Je ziet het e-mailadres van het account na het inloggen.",
  },
  accountLinkSwitch: {
    en: "You are signed in as {email}. To use this link, sign out first: your saved schedule is removed from this phone.",
    es: "Has iniciado sesión como {email}. Para usar este enlace, primero cierra la sesión: tu horario guardado se borra de este móvil.",
    ca: "Has iniciat la sessió com a {email}. Per fer servir aquest enllaç, primer tanca la sessió: el teu horari desat s'esborra d'aquest mòbil.",
    fr: "Vous êtes connecté en tant que {email}. Pour utiliser ce lien, déconnectez-vous d'abord : votre programme enregistré est retiré de ce téléphone.",
    de: "Du bist als {email} angemeldet. Um diesen Link zu nutzen, melde dich zuerst ab: Dein gespeicherter Zeitplan wird von diesem Handy entfernt.",
    it: "Hai effettuato l'accesso come {email}. Per usare questo link, esci prima: il tuo programma salvato viene rimosso da questo telefono.",
    pt: "Tem sessão iniciada como {email}. Para usar esta ligação, termine primeiro a sessão: o seu horário guardado é removido deste telemóvel.",
    nl: "Je bent ingelogd als {email}. Log eerst uit om deze link te gebruiken: je opgeslagen schema wordt van deze telefoon verwijderd.",
  },
  accountLinkSwitchButton: {
    en: "Sign out and continue", es: "Cerrar sesión y continuar", ca: "Tanca la sessió i continua", fr: "Se déconnecter et continuer",
    de: "Abmelden und fortfahren", it: "Esci e continua", pt: "Terminar sessão e continuar", nl: "Uitloggen en doorgaan",
  },
  accountErrLinkOther: {
    en: "This link is for another email address than the one you entered here. You were not signed in.",
    es: "Este enlace es de otra dirección de correo distinta de la que escribiste aquí. No se ha iniciado la sesión.",
    ca: "Aquest enllaç és d'una altra adreça de correu diferent de la que has escrit aquí. No s'ha iniciat la sessió.",
    fr: "Ce lien correspond à une autre adresse e-mail que celle saisie ici. Vous n'avez pas été connecté.",
    de: "Dieser Link gehört zu einer anderen E-Mail-Adresse als der, die du hier eingegeben hast. Du wurdest nicht angemeldet.",
    it: "Questo link è per un indirizzo email diverso da quello inserito qui. Non hai effettuato l'accesso.",
    pt: "Esta ligação é de outro endereço de e-mail diferente do que introduziu aqui. A sessão não foi iniciada.",
    nl: "Deze link hoort bij een ander e-mailadres dan het adres dat je hier hebt ingevuld. Je bent niet ingelogd.",
  },
  accountErrOrganizer: {
    en: "This address is an organizer address: use another email for the app. You were not signed in.",
    es: "Esta dirección es de un organizador: usa otro correo para la app. No se ha iniciado la sesión.",
    ca: "Aquesta adreça és d'un organitzador: fes servir un altre correu per a l'app. No s'ha iniciat la sessió.",
    fr: "Cette adresse est celle d'un organisateur : utilisez une autre adresse e-mail pour l'app. Vous n'avez pas été connecté.",
    de: "Diese Adresse gehört einem Veranstalter: Nutze für die App eine andere E-Mail-Adresse. Du wurdest nicht angemeldet.",
    it: "Questo indirizzo è di un organizzatore: usa un'altra email per l'app. Non hai effettuato l'accesso.",
    pt: "Este endereço é de um organizador: use outro e-mail para a app. A sessão não foi iniciada.",
    nl: "Dit is een organisatoradres: gebruik een ander e-mailadres voor de app. Je bent niet ingelogd.",
  },
  accountErrOrganizerSignedOut: {
    en: "This email is now an organizer address, so it was signed out of the app on this phone. Sign in with another email to keep your schedule here.",
    es: "Este correo ahora es de un organizador, así que se ha cerrado su sesión en la app de este móvil. Inicia sesión con otro correo para conservar aquí tu horario.",
    ca: "Aquest correu ara és d'un organitzador, així que s'ha tancat la seva sessió a l'app d'aquest mòbil. Inicia la sessió amb un altre correu per conservar-hi el teu horari.",
    fr: "Cette adresse est désormais celle d'un organisateur : elle a donc été déconnectée de l'app sur ce téléphone. Connectez-vous avec une autre adresse e-mail pour garder votre programme ici.",
    de: "Diese E-Mail-Adresse gehört jetzt einem Veranstalter, deshalb wurde sie auf diesem Handy von der App abgemeldet. Melde dich mit einer anderen E-Mail-Adresse an, um deinen Zeitplan hier zu behalten.",
    it: "Questa email ora è di un organizzatore, quindi è stata disconnessa dall'app su questo telefono. Accedi con un'altra email per tenere qui il tuo programma.",
    pt: "Este e-mail é agora de um organizador, por isso a sessão foi terminada na app deste telemóvel. Inicie sessão com outro e-mail para manter aqui o seu horário.",
    nl: "Dit e-mailadres is nu een organisatoradres, daarom is het op deze telefoon uit de app uitgelogd. Log in met een ander e-mailadres om je schema hier te bewaren.",
  },
  accountErrCheckFailed: {
    en: "We couldn't finish signing you in, and that code or link can't be used again. Send yourself a new code.",
    es: "No hemos podido terminar de iniciar tu sesión y ese código o enlace ya no sirve. Envíate un código nuevo.",
    ca: "No hem pogut acabar d'iniciar la teva sessió i aquest codi o enllaç ja no serveix. Envia't un codi nou.",
    fr: "Nous n'avons pas pu terminer votre connexion et ce code ou ce lien ne peut plus servir. Envoyez-vous un nouveau code.",
    de: "Wir konnten deine Anmeldung nicht abschließen, und dieser Code oder Link ist nicht mehr gültig. Schick dir einen neuen Code.",
    it: "Non siamo riusciti a completare l'accesso e quel codice o link non si può più usare. Inviati un nuovo codice.",
    pt: "Não foi possível concluir o início de sessão e esse código ou ligação já não pode ser usado. Envie a si mesmo um novo código.",
    nl: "We konden je niet helemaal inloggen en die code of link werkt niet meer. Stuur jezelf een nieuwe code.",
  },
  accountErrBadEmail: {
    en: "Enter a valid email address.", es: "Escribe un correo electrónico válido.", ca: "Escriu un correu electrònic vàlid.",
    fr: "Saisissez une adresse e-mail valide.", de: "Gib eine gültige E-Mail-Adresse ein.", it: "Inserisci un indirizzo email valido.",
    pt: "Introduza um endereço de e-mail válido.", nl: "Vul een geldig e-mailadres in.",
  },
  accountErrCode: {
    en: "That code is wrong or has expired. Check the email or send a new code.",
    es: "Ese código no es correcto o ha caducado. Revisa el correo o pide un código nuevo.",
    ca: "Aquest codi no és correcte o ha caducat. Revisa el correu o demana un codi nou.",
    fr: "Ce code est incorrect ou a expiré. Vérifiez l'e-mail ou demandez un nouveau code.",
    de: "Der Code ist falsch oder abgelaufen. Prüfe die E-Mail oder fordere einen neuen Code an.",
    it: "Il codice è errato o scaduto. Controlla l'email o richiedi un nuovo codice.",
    pt: "Esse código está errado ou expirou. Verifique o e-mail ou peça um código novo.",
    nl: "Die code klopt niet of is verlopen. Check de e-mail of vraag een nieuwe code aan.",
  },
  accountErrLink: {
    en: "This sign-in link has expired or was already used. Send yourself a new code.",
    es: "Este enlace ha caducado o ya se ha usado. Pide un código nuevo.",
    ca: "Aquest enllaç ha caducat o ja s'ha fet servir. Demana un codi nou.",
    fr: "Ce lien a expiré ou a déjà été utilisé. Demandez un nouveau code.",
    de: "Dieser Link ist abgelaufen oder wurde schon benutzt. Fordere einen neuen Code an.",
    it: "Questo link è scaduto o è già stato usato. Richiedi un nuovo codice.",
    pt: "Esta ligação expirou ou já foi usada. Peça um código novo.",
    nl: "Deze link is verlopen of al gebruikt. Vraag een nieuwe code aan.",
  },
  accountErrRate: {
    en: "Too many attempts. Wait a minute and try again.", es: "Demasiados intentos. Espera un minuto y vuelve a probar.",
    ca: "Massa intents. Espera un minut i torna-ho a provar.", fr: "Trop de tentatives. Attendez une minute et réessayez.",
    de: "Zu viele Versuche. Warte eine Minute und versuche es erneut.", it: "Troppi tentativi. Aspetta un minuto e riprova.",
    pt: "Demasiadas tentativas. Aguarde um minuto e tente de novo.", nl: "Te veel pogingen. Wacht een minuut en probeer het opnieuw.",
  },
  accountErrNetwork: {
    en: "No connection. Try again when you're online.", es: "Sin conexión. Vuelve a probar cuando tengas internet.",
    ca: "Sense connexió. Torna-ho a provar quan tinguis internet.", fr: "Pas de connexion. Réessayez une fois en ligne.",
    de: "Keine Verbindung. Versuche es erneut, wenn du online bist.", it: "Nessuna connessione. Riprova quando sei online.",
    pt: "Sem ligação. Tente de novo quando estiver online.", nl: "Geen verbinding. Probeer het opnieuw zodra je online bent.",
  },
  accountErrName: {
    en: "Enter your name.", es: "Escribe tu nombre.", ca: "Escriu el teu nom.", fr: "Saisissez votre nom.",
    de: "Gib deinen Namen ein.", it: "Inserisci il tuo nome.", pt: "Introduza o seu nome.", nl: "Vul je naam in.",
  },
  accountErrFailed: {
    en: "Something went wrong. Try again.", es: "Algo ha fallado. Vuelve a probar.", ca: "Alguna cosa ha fallat. Torna-ho a provar.",
    fr: "Une erreur s'est produite. Réessayez.", de: "Etwas ist schiefgelaufen. Versuche es erneut.", it: "Qualcosa è andato storto. Riprova.",
    pt: "Algo correu mal. Tente de novo.", nl: "Er ging iets mis. Probeer het opnieuw.",
  },
  // The festival pass (schema 14): the person the account is linked to.
  passTitle: {
    en: "Your festival pass", es: "Tu pase del festival", ca: "El teu passi del festival", fr: "Votre pass du festival",
    de: "Dein Festivalpass", it: "Il tuo pass del festival", pt: "O seu passe do festival", nl: "Je festivalpas",
  },
  passCode: {
    en: "Code {ref}", es: "Código {ref}", ca: "Codi {ref}", fr: "Code {ref}",
    de: "Code {ref}", it: "Codice {ref}", pt: "Código {ref}", nl: "Code {ref}",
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
} satisfies Record<string, { en: string } & Record<string, string>>;

export type AccountUiStringKey = keyof typeof ACCOUNT_UI_STRINGS;
