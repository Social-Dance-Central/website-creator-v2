/**
 * @file festival-schedule.ts
 * @description A rich, Bachata Beyond-like Schedule section `content` (raw, as stored)
 * for the schedule golden/characterization tests: the app grid (`ScheduleSection`
 * through `SectionRenderer`) and the admin's poster (`schedule-poster`) are both
 * snapshotted from it, so a refactor of the shared schedule model can prove it
 * changed nothing visible. Covers: a ≤30-min stagger, overlapping staggered rows
 * chained into a block (per-room continuity), a synchronized slot that overlaps the
 * block before it, a midnight-crossing night (00:30 sorts after 22:00), a session
 * ending past the 06:00 rollover, an end ≤ start, the same time label in two rooms,
 * five parallel rooms, end gaps above the 60-min cap, tracks (including a block whose
 * first row has none), levels, categories (one without a colour → fallback colour,
 * one hidden from the legend), teams and artists with photos. Test-only data.
 */

/** Raw Schedule section content: tolerant of every shape the editor stores. */
export const FESTIVAL_SCHEDULE_CONTENT: Record<string, unknown> = {
  days: [
    { id: "fri", label: "Friday", date: "2026-11-27" },
    { id: "sat", label: "Saturday", date: "2026-11-28" },
    { id: "sun", label: "Sunday", date: "2026-11-29" },
  ],
  rooms: [
    { id: "r1", name: "Prague" },
    { id: "r2", name: "Brno" },
    { id: "r3", name: "Ostrava" },
    { id: "r4", name: "Plzen" },
    { id: "r5", name: "Olomouc" },
  ],
  categories: [
    { id: "ws", label: "Workshop", color: "#4B36A0" },
    { id: "party", label: "Party", color: "#762D76" },
    { id: "show", label: "Show" },
    { id: "ev", label: "Special Event", color: "#363E63", hideInLegend: true },
  ],
  levels: [
    { id: "open", label: "Open level", color: "#15803D" },
    { id: "inter", label: "Intermediate" },
  ],
  teams: [
    { id: "pir", name: "Piroufae", fullName: "The Piroufae Collective", color: "#1FAF7B", emblem: "https://cdn.test/pir.png", background: "https://cdn.test/pir-bg.jpg", points: 12 },
    { id: "lux", name: "Lux", color: "#E0A100", points: "7" },
  ],
  artists: [
    { id: "a-aaron", name: "Aaron", photo: "https://cdn.test/aaron.png" },
    { id: "a-diego", name: "Diego", photo: "https://cdn.test/diego.png", size: 150 },
    { id: "a-lisa", name: "Lisa", aliases: "Lisa M", photo: "https://cdn.test/lisa.png" },
  ],
  all_rooms_label: "Main Hall",
  team_glow: true,
  export_logo: "https://cdn.test/export-logo.png",
  sessions: [
    // Friday: Bachata Beyond — rooms staggered by 30 min, slots 15 min apart, then a clean break.
    { id: "boost", dayId: "fri", title: "Boost your Bachata", artists: "Aaron", start: "18:00", end: "19:00", roomId: "r2", categoryId: "ws", levelId: "open", track: "Partnerwork" },
    { id: "dance", dayId: "fri", title: "Add Dance", artists: "Diego", start: "18:30", end: "19:30", roomId: "r1", categoryId: "ws", levelId: "inter", track: "Musicality" },
    { id: "move", dayId: "fri", title: "Movement", artists: "Ale", start: "19:15", end: "20:45", roomId: "r2", categoryId: "ws", track: "Partnerwork" },
    { id: "touch", dayId: "fri", title: "Touch", artists: "Lisa M & Diego", start: "19:45", end: "20:45", roomId: "r1", categoryId: "ws", levelId: "open", track: "Musicality" },
    { id: "rumble", dayId: "fri", title: "Rumble", artists: "Mads", start: "21:00", end: "22:00", roomId: "r1", categoryId: "ws" },
    // Same time label in two rooms (no start: keeps its authored place).
    { id: "meet1", dayId: "fri", title: "Meet the artists", artists: "", timeLabel: "After class", roomId: "r1", categoryId: "ev" },
    { id: "meet2", dayId: "fri", title: "Photo corner", artists: "", timeLabel: "After class", roomId: "r2", categoryId: "ev" },
    { id: "show", dayId: "fri", title: "Gala show", artists: "All Artists", start: "22:00", end: "22:45", roomId: "all", categoryId: "show", teamId: "pir" },
    // Midnight crossing: 00:30 sorts after 23:00; the party ends past the 06:00 rollover.
    { id: "after", dayId: "fri", title: "After party", artists: "DJ Kim", start: "00:30", end: "07:00", roomId: "all", categoryId: "party" },
    { id: "party", dayId: "fri", title: "Neon Party", artists: "DJ Kim + DJ Leo", start: "23:00", end: "01:00", roomId: "r1", categoryId: "party", teamId: "lux" },
    { id: "chill", dayId: "fri", title: "Chill room", artists: "", start: "23:15", end: "00:15", roomId: "r2", categoryId: "party" },

    // Saturday: five parallel rooms; a stagger whose end gap exceeds the 60-min cap; end ≤ start.
    { id: "s1", dayId: "sat", title: "Footwork", artists: "Aaron", start: "10:00", end: "13:00", roomId: "r1", categoryId: "ws", levelId: "open", track: "Lady styling" },
    { id: "s2", dayId: "sat", title: "Spins", artists: "Lisa", start: "10:00", end: "11:00", roomId: "r2", categoryId: "ws", teamId: "pir" },
    { id: "s3", dayId: "sat", title: "Body movement", artists: "Diego", start: "10:20", end: "11:00", roomId: "r3", categoryId: "show" },
    { id: "s4", dayId: "sat", title: "Musicality", artists: "Ola & Tiago", start: "10:00", end: "11:30", roomId: "r4", categoryId: "ws", levelId: "inter" },
    { id: "s5", dayId: "sat", title: "Shines", artists: "", start: "10:00", end: "11:00", roomId: "r5", categoryId: "ws", location: "Garden" },
    { id: "backwards", dayId: "sat", title: "Typo slot", artists: "", start: "14:00", end: "13:30", roomId: "r2", categoryId: "ws" },
    { id: "same", dayId: "sat", title: "Zero length", artists: "", start: "14:00", end: "14:00", roomId: "r3" },
    { id: "lost", dayId: "sat", title: "Ghost room", artists: "", start: "15:00", end: "16:00", roomId: "gone", categoryId: "ws", teamId: "nope", levelId: "nope" },

    // Sunday: a track block whose first row has no track but a later chained row does.
    { id: "u1", dayId: "sun", title: "Warm-up", artists: "", start: "11:00", end: "12:00", roomId: "r1", categoryId: "ws" },
    { id: "u2", dayId: "sun", title: "Shadow", artists: "Lisa", start: "11:30", end: "12:30", roomId: "r2", categoryId: "ws" },
    { id: "u3", dayId: "sun", title: "Combos", artists: "Aaron", start: "11:45", end: "13:00", roomId: "r1", categoryId: "ws", track: "Advanced" },
    { id: "u4", dayId: "sun", title: "Sensual", artists: "Diego", start: "12:15", end: "13:15", roomId: "r2", categoryId: "ws", track: "Sensual" },
    { id: "u5", dayId: "sun", title: "Farewell", artists: "", start: "18:00", roomId: "all" },
  ],
};
