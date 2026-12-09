/**
 * @file ui-strings-classes.ts
 * @description Built-in translations of the Weekly classes section. Kept OUT of the shared
 * table behind ./ui-strings.ts on purpose: that table ships in every site's startup bundle,
 * while these load with the section's own chunk. Read them through `clt()`.
 *
 * Covers en, es, ca, fr, de, it, pt, nl like ./ui-strings-store.ts; every other language
 * falls back to English.
 */
import { pickLocalized } from "@shared/localized";

const CLASS_UI_STRINGS = {
  style: { en: "Style", es: "Estilo", ca: "Estil", fr: "Style", de: "Stil", it: "Stile", pt: "Estilo", nl: "Stijl" },
  level: { en: "Level", es: "Nivel", ca: "Nivell", fr: "Niveau", de: "Niveau", it: "Livello", pt: "Nível", nl: "Niveau" },
  day: { en: "Day", es: "Día", ca: "Dia", fr: "Jour", de: "Tag", it: "Giorno", pt: "Dia", nl: "Dag" },
  location: { en: "Location", es: "Lugar", ca: "Lloc", fr: "Lieu", de: "Ort", it: "Luogo", pt: "Local", nl: "Locatie" },
  teacher: { en: "Teacher", es: "Profesor/a", ca: "Professor/a", fr: "Professeur", de: "Lehrkraft", it: "Insegnante", pt: "Professor/a", nl: "Docent" },
  type: { en: "Type", es: "Tipo", ca: "Tipus", fr: "Type", de: "Art", it: "Tipo", pt: "Tipo", nl: "Type" },
  all: { en: "All", es: "Todos", ca: "Tots", fr: "Tous", de: "Alle", it: "Tutti", pt: "Todos", nl: "Alle" },
  clear: {
    en: "Clear filters", es: "Quitar filtros", ca: "Treu els filtres", fr: "Effacer les filtres",
    de: "Filter löschen", it: "Rimuovi i filtri", pt: "Limpar filtros", nl: "Filters wissen",
  },
  weekOf: {
    en: "Week of {date}", es: "Semana del {date}", ca: "Setmana del {date}", fr: "Semaine du {date}",
    de: "Woche ab {date}", it: "Settimana del {date}", pt: "Semana de {date}", nl: "Week van {date}",
  },
  previousWeek: {
    en: "Previous week", es: "Semana anterior", ca: "Setmana anterior", fr: "Semaine précédente",
    de: "Vorige Woche", it: "Settimana precedente", pt: "Semana anterior", nl: "Vorige week",
  },
  nextWeek: {
    en: "Next week", es: "Semana siguiente", ca: "Setmana següent", fr: "Semaine suivante",
    de: "Nächste Woche", it: "Settimana successiva", pt: "Semana seguinte", nl: "Volgende week",
  },
  book: { en: "Book", es: "Reservar", ca: "Reserva", fr: "Réserver", de: "Buchen", it: "Prenota", pt: "Reservar", nl: "Boeken" },
  cancelled: { en: "Cancelled", es: "Cancelada", ca: "Cancel·lada", fr: "Annulé", de: "Fällt aus", it: "Annullata", pt: "Cancelada", nl: "Geannuleerd" },
  loading: {
    en: "Loading classes…", es: "Cargando las clases…", ca: "Carregant les classes…", fr: "Chargement des cours…",
    de: "Kurse werden geladen…", it: "Caricamento dei corsi…", pt: "A carregar as aulas…", nl: "Lessen laden…",
  },
  noClasses: {
    en: "No classes this week.", es: "No hay clases esta semana.", ca: "No hi ha classes aquesta setmana.", fr: "Aucun cours cette semaine.",
    de: "Keine Kurse in dieser Woche.", it: "Nessun corso questa settimana.", pt: "Não há aulas esta semana.", nl: "Geen lessen deze week.",
  },
  noMatch: {
    en: "No classes match these filters.", es: "Ninguna clase coincide con estos filtros.", ca: "Cap classe coincideix amb aquests filtres.", fr: "Aucun cours ne correspond à ces filtres.",
    de: "Keine Kurse für diese Filter.", it: "Nessun corso corrisponde a questi filtri.", pt: "Nenhuma aula corresponde a estes filtros.", nl: "Geen lessen met deze filters.",
  },
  loadError: {
    en: "The timetable could not be loaded.", es: "No se ha podido cargar el horario.", ca: "No s'ha pogut carregar l'horari.", fr: "Le planning n'a pas pu être chargé.",
    de: "Der Stundenplan konnte nicht geladen werden.", it: "Impossibile caricare l'orario.", pt: "Não foi possível carregar o horário.", nl: "Het rooster kon niet worden geladen.",
  },
  openSchedule: {
    en: "See the timetable on Bueno", es: "Ver el horario en Bueno", ca: "Mira l'horari a Bueno", fr: "Voir le planning sur Bueno",
    de: "Stundenplan auf Bueno ansehen", it: "Vedi l'orario su Bueno", pt: "Ver o horário no Bueno", nl: "Bekijk het rooster op Bueno",
  },
  setUp: {
    en: "The timetable will appear here.", es: "El horario aparecerá aquí.", ca: "L'horari apareixerà aquí.", fr: "Le planning apparaîtra ici.",
    de: "Der Stundenplan erscheint hier.", it: "L'orario apparirà qui.", pt: "O horário aparecerá aqui.", nl: "Het rooster verschijnt hier.",
  },
  COURSE: { en: "Course", es: "Curso", ca: "Curs", fr: "Cours", de: "Kurs", it: "Corso", pt: "Curso", nl: "Cursus" },
  TRY_OUT: { en: "Try-out", es: "Clase de prueba", ca: "Classe de prova", fr: "Cours d'essai", de: "Probestunde", it: "Lezione di prova", pt: "Aula experimental", nl: "Proefles" },
  BOOT_CAMP: { en: "Bootcamp", es: "Bootcamp", ca: "Bootcamp", fr: "Stage intensif", de: "Bootcamp", it: "Bootcamp", pt: "Bootcamp", nl: "Bootcamp" },
  EVENT: { en: "Event", es: "Evento", ca: "Esdeveniment", fr: "Événement", de: "Event", it: "Evento", pt: "Evento", nl: "Evenement" },
} as const;

/** A Weekly classes string in the page language (English fallback). */
export function clt(key: keyof typeof CLASS_UI_STRINGS, lang: string | undefined): string {
  return pickLocalized(CLASS_UI_STRINGS[key], lang);
}

/** A class type for display: Bueno's codes translated, the editor's own words as typed. */
export function classTypeLabel(type: string, lang: string | undefined): string {
  return type === "COURSE" || type === "TRY_OUT" || type === "BOOT_CAMP" || type === "EVENT" ? clt(type, lang) : type;
}
