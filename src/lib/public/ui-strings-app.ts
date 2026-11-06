/**
 * @file ui-strings-app.ts
 * @description Built-in translations for the festival-app chrome: the Schedule
 * section (filters, day tabs, cards, popup, my-schedule list, tutorial, share
 * dialog, the text burned into the story image), the scoreboard, the Teams and
 * Session-list empty states and the app header. Merged into the table behind
 * `t()` / `tf()` in ./ui-strings.ts — use those, not this table.
 *
 * Covers en, es, ca, fr, de, it, pt, nl (the languages the notification strings
 * cover); every other language falls back to English like the rest of ui-strings.
 * `{name}`-style placeholders are filled by `tf()`.
 */
import { DEFAULT_ALL_ROOMS_LABELS } from "@shared/session-reminders";

export const APP_UI_STRINGS = {
  // --- Schedule: filters, day tabs, empty states ---
  scheduleDayTabs: {
    en: "Festival day", es: "Día del festival", ca: "Dia del festival", fr: "Jour du festival",
    de: "Festivaltag", it: "Giorno del festival", pt: "Dia do festival", nl: "Festivaldag",
  },
  scheduleLevel: {
    en: "Level", es: "Nivel", ca: "Nivell", fr: "Niveau", de: "Level", it: "Livello", pt: "Nível", nl: "Niveau",
  },
  scheduleCategory: {
    en: "Category", es: "Categoría", ca: "Categoria", fr: "Catégorie", de: "Kategorie", it: "Categoria", pt: "Categoria", nl: "Categorie",
  },
  scheduleAllLevels: {
    en: "All levels", es: "Todos los niveles", ca: "Tots els nivells", fr: "Tous les niveaux",
    de: "Alle Level", it: "Tutti i livelli", pt: "Todos os níveis", nl: "Alle niveaus",
  },
  scheduleAllCategories: {
    en: "All categories", es: "Todas las categorías", ca: "Totes les categories", fr: "Toutes les catégories",
    de: "Alle Kategorien", it: "Tutte le categorie", pt: "Todas as categorias", nl: "Alle categorieën",
  },
  scheduleNoSessionsDay: {
    en: "No sessions on {day} yet.", es: "Aún no hay sesiones para {day}.", ca: "Encara no hi ha sessions per a {day}.",
    fr: "Pas encore de séances pour {day}.", de: "Noch keine Sessions für {day}.", it: "Ancora nessuna sessione per {day}.",
    pt: "Ainda não há sessões para {day}.", nl: "Nog geen sessies voor {day}.",
  },
  scheduleNoMatchTitle: {
    en: "No sessions match your filters", es: "Ninguna sesión coincide con tus filtros", ca: "Cap sessió coincideix amb els filtres",
    fr: "Aucune séance ne correspond à vos filtres", de: "Keine Sessions passen zu deinen Filtern", it: "Nessuna sessione corrisponde ai filtri",
    pt: "Nenhuma sessão corresponde aos filtros", nl: "Geen sessies voldoen aan je filters",
  },
  scheduleNoMatchHint: {
    en: "Try another level or category", es: "Prueba con otro nivel o categoría", ca: "Prova un altre nivell o categoria",
    fr: "Essayez un autre niveau ou une autre catégorie", de: "Probiere ein anderes Level oder eine andere Kategorie",
    it: "Prova un altro livello o un'altra categoria", pt: "Tente outro nível ou outra categoria", nl: "Probeer een ander niveau of een andere categorie",
  },
  scheduleEmpty: {
    en: "No schedule added yet", es: "Aún no se ha añadido ningún horario", ca: "Encara no s'ha afegit cap horari",
    fr: "Aucun programme ajouté pour le moment", de: "Noch kein Programm hinzugefügt", it: "Nessun programma aggiunto per ora",
    pt: "Nenhuma programação adicionada ainda", nl: "Nog geen programma toegevoegd",
  },

  // The stock label of an all-rooms session when the organiser sets none. One table with
  // the reminder plan (server/shared/session-reminders.ts), so a push reads like the app.
  scheduleAllRooms: DEFAULT_ALL_ROOMS_LABELS as { en: string } & Record<string, string>,

  // --- Schedule: header buttons, cards, popup ---
  scheduleShowMine: {
    en: "Show my schedule only", es: "Mostrar solo mi horario", ca: "Mostra només el meu horari", fr: "Afficher uniquement mon programme",
    de: "Nur mein Programm anzeigen", it: "Mostra solo il mio programma", pt: "Mostrar apenas a minha programação", nl: "Alleen mijn programma tonen",
  },
  scheduleBookmarkedCount: {
    en: "({count} bookmarked)", es: "({count} guardadas)", ca: "({count} desades)", fr: "({count} enregistrées)",
    de: "({count} gemerkt)", it: "({count} salvate)", pt: "({count} salvas)", nl: "({count} opgeslagen)",
  },
  scheduleEditBookmarks: {
    en: "Edit bookmarks", es: "Editar marcadores", ca: "Edita els marcadors", fr: "Modifier les favoris",
    de: "Lesezeichen bearbeiten", it: "Modifica i segnalibri", pt: "Editar marcadores", nl: "Bladwijzers bewerken",
  },
  scheduleCardWith: {
    en: "with {artists}", es: "con {artists}", ca: "amb {artists}", fr: "avec {artists}",
    de: "mit {artists}", it: "con {artists}", pt: "com {artists}", nl: "met {artists}",
  },
  scheduleCardBookmark: {
    en: "Bookmark {label}", es: "Marcar {label}", ca: "Marca {label}", fr: "Ajouter aux favoris : {label}",
    de: "Merken: {label}", it: "Salva {label}", pt: "Marcar {label}", nl: "Opslaan: {label}",
  },
  // Appended to a grid card's accessible name when the session is bookmarked (outside edit mode,
  // where aria-pressed carries the state instead).
  scheduleCardInMine: {
    en: "in my schedule", es: "en mi horario", ca: "al meu horari", fr: "dans mon programme",
    de: "in meinem Programm", it: "nel mio programma", pt: "na minha programação", nl: "in mijn programma",
  },
  scheduleEmblem: {
    en: "{team} emblem", es: "Emblema de {team}", ca: "Emblema de {team}", fr: "Emblème de {team}",
    de: "Emblem von {team}", it: "Emblema di {team}", pt: "Emblema de {team}", nl: "Embleem van {team}",
  },
  scheduleMoreDetails: {
    en: "More details coming soon.", es: "Pronto habrá más detalles.", ca: "Aviat hi haurà més detalls.", fr: "Plus de détails bientôt.",
    de: "Weitere Details folgen in Kürze.", it: "Presto altri dettagli.", pt: "Mais detalhes em breve.", nl: "Meer details volgen binnenkort.",
  },
  scheduleAdd: {
    en: "Add to my schedule", es: "Añadir a mi horario", ca: "Afegeix al meu horari", fr: "Ajouter à mon programme",
    de: "Zu meinem Programm hinzufügen", it: "Aggiungi al mio programma", pt: "Adicionar à minha programação", nl: "Aan mijn programma toevoegen",
  },
  scheduleRemove: {
    en: "Remove from my schedule", es: "Quitar de mi horario", ca: "Treu del meu horari", fr: "Retirer de mon programme",
    de: "Aus meinem Programm entfernen", it: "Rimuovi dal mio programma", pt: "Remover da minha programação", nl: "Uit mijn programma verwijderen",
  },
  scheduleShare: {
    en: "Share my schedule", es: "Compartir mi horario", ca: "Comparteix el meu horari", fr: "Partager mon programme",
    de: "Mein Programm teilen", it: "Condividi il mio programma", pt: "Compartilhar minha programação", nl: "Mijn programma delen",
  },
  scheduleMine: {
    en: "My schedule", es: "Mi horario", ca: "El meu horari", fr: "Mon programme",
    de: "Mein Programm", it: "Il mio programma", pt: "Minha programação", nl: "Mijn programma",
  },

  // --- Schedule: my-schedule list ---
  scheduleMyDay: {
    en: "My {day}", es: "Mi horario: {day}", ca: "El meu horari: {day}", fr: "Mon programme : {day}",
    de: "Mein Programm: {day}", it: "Il mio programma: {day}", pt: "Minha programação: {day}", nl: "Mijn programma: {day}",
  },
  scheduleNoBookmarks: {
    en: "No bookmarked sessions", es: "No hay sesiones guardadas", ca: "No hi ha sessions desades", fr: "Aucune séance enregistrée",
    de: "Keine gemerkten Sessions", it: "Nessuna sessione salvata", pt: "Nenhuma sessão salva", nl: "Geen opgeslagen sessies",
  },
  scheduleNoBookmarksOnDay: {
    en: "No bookmarked sessions on {day}", es: "No hay sesiones guardadas para {day}", ca: "No hi ha sessions desades per a {day}",
    fr: "Aucune séance enregistrée pour {day}", de: "Keine gemerkten Sessions für {day}", it: "Nessuna sessione salvata per {day}",
    pt: "Nenhuma sessão salva para {day}", nl: "Geen opgeslagen sessies voor {day}",
  },
  scheduleTapBefore: {
    en: "Tap", es: "Toca", ca: "Toca", fr: "Touchez", de: "Tippe auf", it: "Tocca", pt: "Toque em", nl: "Tik op",
  },
  scheduleTapAfter: {
    en: "in the header to start bookmarking", es: "en la cabecera para empezar a guardar sesiones",
    ca: "a la capçalera per començar a desar sessions", fr: "dans l'en-tête pour commencer à enregistrer des séances",
    de: "in der Kopfzeile, um Sessions zu merken", it: "nell'intestazione per iniziare a salvare le sessioni",
    pt: "no cabeçalho para começar a salvar sessões", nl: "in de kop om sessies op te slaan",
  },
  scheduleNoBookmarksYet: {
    en: "No bookmarks for {day} yet. Tap any session and choose “Add to my schedule”.",
    es: "Aún no hay sesiones guardadas para {day}. Toca una sesión y elige «Añadir a mi horario».",
    ca: "Encara no hi ha sessions desades per a {day}. Toca una sessió i tria «Afegeix al meu horari».",
    fr: "Aucune séance enregistrée pour {day}. Touchez une séance et choisissez « Ajouter à mon programme ».",
    de: "Für {day} sind noch keine Sessions gemerkt. Tippe auf eine Session und wähle „Zu meinem Programm hinzufügen“.",
    it: "Nessuna sessione salvata per {day}. Tocca una sessione e scegli «Aggiungi al mio programma».",
    pt: "Ainda não há sessões salvas para {day}. Toque em uma sessão e escolha “Adicionar à minha programação”.",
    nl: "Nog geen opgeslagen sessies voor {day}. Tik op een sessie en kies “Aan mijn programma toevoegen”.",
  },

  // --- Schedule: first-visit tutorial ---
  tutorialTitle: {
    en: "Plan your schedule!", es: "¡Planifica tu horario!", ca: "Planifica el teu horari!", fr: "Planifiez votre programme !",
    de: "Plane dein Programm!", it: "Pianifica il tuo programma!", pt: "Planeje sua programação!", nl: "Plan je programma!",
  },
  tutorialBookmarkTitle: {
    en: "Bookmark sessions", es: "Guarda sesiones", ca: "Desa sessions", fr: "Enregistrez des séances",
    de: "Sessions merken", it: "Salva le sessioni", pt: "Salve sessões", nl: "Sessies opslaan",
  },
  tutorialBookmarkHeader: {
    en: "Tap the bookmark in the header, then tap sessions to save them. You can also use “Add to my schedule” in a session.",
    es: "Toca el marcador de la cabecera y luego toca las sesiones para guardarlas. También puedes usar «Añadir a mi horario» dentro de una sesión.",
    ca: "Toca el marcador de la capçalera i després toca les sessions per desar-les. També pots fer servir «Afegeix al meu horari» dins d'una sessió.",
    fr: "Touchez le favori dans l'en-tête, puis touchez les séances pour les enregistrer. Vous pouvez aussi utiliser « Ajouter à mon programme » dans une séance.",
    de: "Tippe in der Kopfzeile auf das Lesezeichen und dann auf Sessions, um sie zu speichern. Du kannst auch „Zu meinem Programm hinzufügen“ in einer Session nutzen.",
    it: "Tocca il segnalibro nell'intestazione, poi tocca le sessioni per salvarle. Puoi anche usare «Aggiungi al mio programma» dentro una sessione.",
    pt: "Toque no marcador do cabeçalho e depois nas sessões para salvá-las. Você também pode usar “Adicionar à minha programação” dentro de uma sessão.",
    nl: "Tik op de bladwijzer in de kop en tik daarna op sessies om ze op te slaan. Je kunt ook “Aan mijn programma toevoegen” in een sessie gebruiken.",
  },
  tutorialBookmarkInline: {
    en: "Open a session and tap “Add to my schedule” to save it.",
    es: "Abre una sesión y toca «Añadir a mi horario» para guardarla.",
    ca: "Obre una sessió i toca «Afegeix al meu horari» per desar-la.",
    fr: "Ouvrez une séance et touchez « Ajouter à mon programme » pour l'enregistrer.",
    de: "Öffne eine Session und tippe auf „Zu meinem Programm hinzufügen“, um sie zu speichern.",
    it: "Apri una sessione e tocca «Aggiungi al mio programma» per salvarla.",
    pt: "Abra uma sessão e toque em “Adicionar à minha programação” para salvá-la.",
    nl: "Open een sessie en tik op “Aan mijn programma toevoegen” om hem op te slaan.",
  },
  tutorialSeeTitle: {
    en: "See only yours", es: "Ve solo las tuyas", ca: "Veu només les teves", fr: "Ne voir que les vôtres",
    de: "Nur deine ansehen", it: "Vedi solo le tue", pt: "Veja só as suas", nl: "Alleen die van jou zien",
  },
  tutorialSeeHeader: {
    en: "Tap the eye to show just your bookmarked sessions.",
    es: "Toca el ojo para ver solo tus sesiones guardadas.",
    ca: "Toca l'ull per veure només les teves sessions desades.",
    fr: "Touchez l'œil pour n'afficher que vos séances enregistrées.",
    de: "Tippe auf das Auge, um nur deine gemerkten Sessions anzuzeigen.",
    it: "Tocca l'occhio per vedere solo le sessioni salvate.",
    pt: "Toque no olho para ver apenas as suas sessões salvas.",
    nl: "Tik op het oog om alleen je opgeslagen sessies te tonen.",
  },
  tutorialSeeInline: {
    en: "Tap “My schedule” above the schedule to show just your bookmarked sessions.",
    es: "Toca «Mi horario» sobre el horario para ver solo tus sesiones guardadas.",
    ca: "Toca «El meu horari» sobre l'horari per veure només les teves sessions desades.",
    fr: "Touchez « Mon programme » au-dessus du programme pour n'afficher que vos séances enregistrées.",
    de: "Tippe über dem Programm auf „Mein Programm“, um nur deine gemerkten Sessions anzuzeigen.",
    it: "Tocca «Il mio programma» sopra il programma per vedere solo le sessioni salvate.",
    pt: "Toque em “Minha programação” acima da programação para ver apenas as sessões salvas.",
    nl: "Tik boven het programma op “Mijn programma” om alleen je opgeslagen sessies te tonen.",
  },
  tutorialShareTitle: {
    en: "Share it", es: "Compártelo", ca: "Comparteix-lo", fr: "Partagez-le", de: "Teile es", it: "Condividilo", pt: "Compartilhe", nl: "Deel het",
  },
  tutorialShareBody: {
    en: "Use “Share my schedule” to post it as an Instagram story.",
    es: "Usa «Compartir mi horario» para publicarlo como historia de Instagram.",
    ca: "Fes servir «Comparteix el meu horari» per publicar-lo com a història d'Instagram.",
    fr: "Utilisez « Partager mon programme » pour le publier en story Instagram.",
    de: "Mit „Mein Programm teilen“ postest du es als Instagram-Story.",
    it: "Usa «Condividi il mio programma» per pubblicarlo come storia di Instagram.",
    pt: "Use “Compartilhar minha programação” para publicá-la como story do Instagram.",
    nl: "Gebruik “Mijn programma delen” om het als Instagram-story te plaatsen.",
  },

  // --- Schedule: share dialog + the title burned into the story image ---
  shareNone: {
    en: "You haven't bookmarked any sessions yet. Bookmark some, then come back to share your schedule as an Instagram story image.",
    es: "Todavía no has guardado ninguna sesión. Guarda alguna y vuelve para compartir tu horario como imagen de historia de Instagram.",
    ca: "Encara no has desat cap sessió. Desa'n alguna i torna per compartir el teu horari com a imatge d'història d'Instagram.",
    fr: "Vous n'avez encore enregistré aucune séance. Enregistrez-en, puis revenez partager votre programme en image de story Instagram.",
    de: "Du hast noch keine Sessions gemerkt. Merke einige vor und komm zurück, um dein Programm als Instagram-Story-Bild zu teilen.",
    it: "Non hai ancora salvato nessuna sessione. Salvane qualcuna, poi torna per condividere il programma come immagine per le storie di Instagram.",
    pt: "Você ainda não salvou nenhuma sessão. Salve algumas e volte para compartilhar sua programação como imagem de story do Instagram.",
    nl: "Je hebt nog geen sessies opgeslagen. Sla er een paar op en kom terug om je programma als Instagram-storyafbeelding te delen.",
  },
  shareCountOne: {
    en: "1 session as an Instagram story image.", es: "1 sesión como imagen de historia de Instagram.",
    ca: "1 sessió com a imatge d'història d'Instagram.", fr: "1 séance en image de story Instagram.",
    de: "1 Session als Instagram-Story-Bild.", it: "1 sessione come immagine per le storie di Instagram.",
    pt: "1 sessão como imagem de story do Instagram.", nl: "1 sessie als Instagram-storyafbeelding.",
  },
  shareCountMany: {
    en: "{count} sessions as an Instagram story image.", es: "{count} sesiones como imagen de historia de Instagram.",
    ca: "{count} sessions com a imatge d'història d'Instagram.", fr: "{count} séances en image de story Instagram.",
    de: "{count} Sessions als Instagram-Story-Bild.", it: "{count} sessioni come immagine per le storie di Instagram.",
    pt: "{count} sessões como imagem de story do Instagram.", nl: "{count} sessies als Instagram-storyafbeelding.",
  },
  shareYourName: {
    en: "Your name", es: "Tu nombre", ca: "El teu nom", fr: "Votre nom", de: "Dein Name", it: "Il tuo nome", pt: "Seu nome", nl: "Je naam",
  },
  shareOptional: {
    en: "Optional", es: "Opcional", ca: "Opcional", fr: "Facultatif", de: "Optional", it: "Facoltativo", pt: "Opcional", nl: "Optioneel",
  },
  shareYourTeam: {
    en: "Your team", es: "Tu equipo", ca: "El teu equip", fr: "Votre équipe", de: "Dein Team", it: "La tua squadra", pt: "Sua equipe", nl: "Jouw team",
  },
  // A team with no name (the share picker's radio still needs an accessible name).
  scheduleTeamN: {
    en: "Team {n}", es: "Equipo {n}", ca: "Equip {n}", fr: "Équipe {n}", de: "Team {n}", it: "Squadra {n}", pt: "Equipe {n}", nl: "Team {n}",
  },
  shareNoTeam: {
    en: "No team", es: "Sin equipo", ca: "Sense equip", fr: "Aucune équipe", de: "Kein Team", it: "Nessuna squadra", pt: "Sem equipe", nl: "Geen team",
  },
  shareCreate: {
    en: "Create image", es: "Crear imagen", ca: "Crea la imatge", fr: "Créer l'image", de: "Bild erstellen", it: "Crea immagine", pt: "Criar imagem", nl: "Afbeelding maken",
  },
  shareCreating: {
    en: "Creating…", es: "Creando…", ca: "Creant…", fr: "Création…", de: "Wird erstellt…", it: "Creazione…", pt: "Criando…", nl: "Maken…",
  },
  shareError: {
    en: "Couldn't create the image. Please try again. ({detail})", es: "No se ha podido crear la imagen. Inténtalo de nuevo. ({detail})",
    ca: "No s'ha pogut crear la imatge. Torna-ho a provar. ({detail})", fr: "Impossible de créer l'image. Réessayez. ({detail})",
    de: "Das Bild konnte nicht erstellt werden. Bitte erneut versuchen. ({detail})", it: "Impossibile creare l'immagine. Riprova. ({detail})",
    pt: "Não foi possível criar a imagem. Tente novamente. ({detail})", nl: "De afbeelding kon niet worden gemaakt. Probeer het opnieuw. ({detail})",
  },
  shareErrorCanvas: {
    en: "this browser can't draw images", es: "este navegador no puede dibujar imágenes", ca: "aquest navegador no pot dibuixar imatges",
    fr: "ce navigateur ne peut pas dessiner d'images", de: "dieser Browser kann keine Bilder zeichnen", it: "questo browser non può disegnare immagini",
    pt: "este navegador não consegue desenhar imagens", nl: "deze browser kan geen afbeeldingen tekenen",
  },
  shareErrorEncode: {
    en: "the image could not be saved", es: "no se pudo guardar la imagen", ca: "no s'ha pogut desar la imatge",
    fr: "l'image n'a pas pu être enregistrée", de: "das Bild konnte nicht gespeichert werden", it: "non è stato possibile salvare l'immagine",
    pt: "não foi possível salvar a imagem", nl: "de afbeelding kon niet worden opgeslagen",
  },
  sharePreviewAlt: {
    en: "{title} preview", es: "Vista previa de {title}", ca: "Previsualització de {title}", fr: "Aperçu : {title}",
    de: "Vorschau: {title}", it: "Anteprima: {title}", pt: "Prévia: {title}", nl: "Voorbeeld: {title}",
  },
  shareShare: {
    en: "Share", es: "Compartir", ca: "Comparteix", fr: "Partager", de: "Teilen", it: "Condividi", pt: "Compartilhar", nl: "Delen",
  },
  shareDownload: {
    en: "Download", es: "Descargar", ca: "Descarrega", fr: "Télécharger", de: "Herunterladen", it: "Scarica", pt: "Baixar", nl: "Downloaden",
  },
  shareHintShare: {
    en: "Pick Instagram → Story in the share menu, or Save Image to keep it.",
    es: "Elige Instagram → Historia en el menú de compartir, o Guardar imagen para conservarla.",
    ca: "Tria Instagram → Història al menú de compartir, o Desa la imatge per conservar-la.",
    fr: "Choisissez Instagram → Story dans le menu de partage, ou Enregistrer l'image pour la garder.",
    de: "Wähle im Teilen-Menü Instagram → Story oder „Bild sichern“, um es zu behalten.",
    it: "Scegli Instagram → Storia nel menu di condivisione, oppure Salva immagine per conservarla.",
    pt: "Escolha Instagram → Story no menu de compartilhar, ou Salvar imagem para guardá-la.",
    nl: "Kies Instagram → Story in het deelmenu, of Bewaar afbeelding om hem te bewaren.",
  },
  shareHintDownload: {
    en: "Then add it to your Instagram story from your photos or downloads.",
    es: "Después, añádela a tu historia de Instagram desde tus fotos o descargas.",
    ca: "Després, afegeix-la a la teva història d'Instagram des de les teves fotos o descàrregues.",
    fr: "Ajoutez-la ensuite à votre story Instagram depuis vos photos ou vos téléchargements.",
    de: "Füge es danach aus deinen Fotos oder Downloads zu deiner Instagram-Story hinzu.",
    it: "Poi aggiungila alla tua storia di Instagram dalle foto o dai download.",
    pt: "Depois, adicione-a ao seu story do Instagram a partir das suas fotos ou downloads.",
    nl: "Voeg hem daarna toe aan je Instagram-story vanuit je foto's of downloads.",
  },
  // The story image's footer credit, before the Social Dance Central logo.
  storyPoweredBy: {
    en: "Powered by", es: "Con la tecnología de", ca: "Amb la tecnologia de", fr: "Propulsé par",
    de: "Powered by", it: "Realizzato con", pt: "Desenvolvido com", nl: "Mogelijk gemaakt door",
  },
  // The story image's title: "MY SCHEDULE" / "<NAME>'S SCHEDULE". The "elided" form is
  // used when the name starts with a vowel or h (Catalan and French write "d'Ana").
  storyTitleMine: {
    en: "My schedule", es: "Mi horario", ca: "El meu horari", fr: "Mon programme",
    de: "Mein Programm", it: "Il mio programma", pt: "Minha programação", nl: "Mijn programma",
  },
  storyTitleOf: {
    en: "{name}'s schedule", es: "Horario de {name}", ca: "Horari de {name}", fr: "Programme de {name}",
    de: "Programm von {name}", it: "Programma di {name}", pt: "Programação de {name}", nl: "Programma van {name}",
  },
  storyTitleOfElided: {
    en: "{name}'s schedule", es: "Horario de {name}", ca: "Horari d'{name}", fr: "Programme d'{name}",
    de: "Programm von {name}", it: "Programma di {name}", pt: "Programação de {name}", nl: "Programma van {name}",
  },
  // The word "Schedule" in the share image's title ("ANA'S SCHEDULE"); storyTitle()
  // reads it for English possessives.
  shareImageTitle: {
    en: "Schedule", es: "Horario", ca: "Horari", fr: "Programme", de: "Programm", it: "Programma", pt: "Programação", nl: "Programma",
  },

  // --- Scoreboard, Teams, Session list, app header ---
  scoreboard: {
    en: "Scoreboard", es: "Marcador", ca: "Marcador", fr: "Tableau des scores", de: "Punktetafel", it: "Classifica", pt: "Placar", nl: "Scorebord",
  },
  scoreRank: {
    en: "Rank", es: "Puesto", ca: "Lloc", fr: "Rang", de: "Platz", it: "Posizione", pt: "Posição", nl: "Positie",
  },
  scorePoints: {
    en: "Points", es: "Puntos", ca: "Punts", fr: "Points", de: "Punkte", it: "Punti", pt: "Pontos", nl: "Punten",
  },
  teamsEmpty: {
    en: "No teams added yet", es: "Aún no se ha añadido ningún equipo", ca: "Encara no s'ha afegit cap equip",
    fr: "Aucune équipe ajoutée pour le moment", de: "Noch keine Teams hinzugefügt", it: "Nessuna squadra aggiunta per ora",
    pt: "Nenhuma equipe adicionada ainda", nl: "Nog geen teams toegevoegd",
  },
  sessionListEmpty: {
    en: "No sessions listed yet", es: "Aún no hay sesiones en la lista", ca: "Encara no hi ha sessions a la llista",
    fr: "Aucune séance listée pour le moment", de: "Noch keine Sessions aufgelistet", it: "Nessuna sessione in elenco per ora",
    pt: "Nenhuma sessão listada ainda", nl: "Nog geen sessies in de lijst",
  },
  appBack: {
    en: "Back", es: "Atrás", ca: "Enrere", fr: "Retour", de: "Zurück", it: "Indietro", pt: "Voltar", nl: "Terug",
  },
  appBackHome: {
    en: "Back to home", es: "Volver al inicio", ca: "Torna a l'inici", fr: "Retour à l'accueil",
    de: "Zurück zur Startseite", it: "Torna alla home", pt: "Voltar ao início", nl: "Terug naar home",
  },
  appHome: {
    en: "Home", es: "Inicio", ca: "Inici", fr: "Accueil", de: "Startseite", it: "Home", pt: "Início", nl: "Home",
  },
  appLogo: {
    en: "Logo", es: "Logotipo", ca: "Logotip", fr: "Logo", de: "Logo", it: "Logo", pt: "Logotipo", nl: "Logo",
  },
  // --- Accessible names of the app chrome (screen readers only) ---
  appMenuLabel: {
    en: "App menu", es: "Menú de la app", ca: "Menú de l'app", fr: "Menu de l'application",
    de: "App-Menü", it: "Menu dell'app", pt: "Menu da app", nl: "App-menu",
  },
  pageMenuLabel: {
    en: "Page menu", es: "Menú de la página", ca: "Menú de la pàgina", fr: "Menu de la page",
    de: "Seitenmenü", it: "Menu della pagina", pt: "Menu da página", nl: "Paginamenu",
  },
  appShareIcon: {
    en: "Share", es: "Compartir", ca: "Comparteix", fr: "Partager", de: "Teilen", it: "Condividi", pt: "Partilhar", nl: "Delen",
  },
  // The compact footer's folded links button: its accessible name, and the visible label of the "Contact" style.
  appFooterLinks: {
    en: "Contact and social links", es: "Contacto y redes sociales", ca: "Contacte i xarxes socials", fr: "Contact et réseaux sociaux",
    de: "Kontakt und soziale Netzwerke", it: "Contatti e social", pt: "Contacto e redes sociais", nl: "Contact en sociale media",
  },
  appFooterContact: {
    en: "Contact", es: "Contacto", ca: "Contacte", fr: "Contact", de: "Kontakt", it: "Contatti", pt: "Contacto", nl: "Contact",
  },
  // A WhatsApp link that is a group invite (chat.whatsapp.com) rather than a chat with one number.
  socialWhatsAppGroup: {
    en: "WhatsApp group", es: "Grupo de WhatsApp", ca: "Grup de WhatsApp", fr: "Groupe WhatsApp",
    de: "WhatsApp-Gruppe", it: "Gruppo WhatsApp", pt: "Grupo do WhatsApp", nl: "WhatsApp-groep",
  },
  // The only social platform whose name is a word rather than a brand (the others are brand names).
  socialEmail: {
    en: "Email", es: "Correo electrónico", ca: "Correu electrònic", fr: "E-mail", de: "E-Mail", it: "Email", pt: "E-mail", nl: "E-mail",
  },
} satisfies Record<string, { en: string } & Record<string, string>>;

export type AppUiStringKey = keyof typeof APP_UI_STRINGS;
