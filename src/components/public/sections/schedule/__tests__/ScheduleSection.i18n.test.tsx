/**
 * The Schedule section's built-in chrome is written in the page language
 * (PublicLanguageContext → ui-strings): Spanish and German here, English staying as
 * it was in ScheduleSection.test.tsx.
 */
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import ScheduleSection from "../ScheduleSection";
import ScheduleTutorial from "../ScheduleTutorial";
import { PublicLanguageProvider } from "@/components/public/PublicLanguageContext";
import { scheduleBookmarksKey } from "@/hooks/public/use-schedule-bookmarks";
import { ALL_ROOMS, toSchedule } from "@/lib/public/schedule";

const schedule = toSchedule({
  days: [
    { id: "fri", label: "Viernes", date: "2026-11-27" },
    { id: "sat", label: "Sábado", date: "2026-11-28" },
  ],
  rooms: [{ id: "r1", name: "Sala 1" }, { id: "r2", name: "Sala 2" }],
  categories: [{ id: "ws", label: "Taller", color: "#4B36A0" }],
  levels: [{ id: "open", label: "Abierto", color: "#15803D" }],
  sessions: [
    { id: "sat-a", dayId: "sat", title: "Musicalidad", artists: "Jaden", start: "10:00", end: "11:00", roomId: "r1", categoryId: "ws", levelId: "open" },
    { id: "sat-b", dayId: "sat", title: "Giros", artists: "Lisa", start: "10:00", end: "11:00", roomId: "r2", categoryId: "ws" },
    { id: "fri-x", dayId: "fri", title: "Fiesta", start: "22:00", roomId: ALL_ROOMS },
  ],
});

const inLang = (lang: string, node: ReactNode) => <PublicLanguageProvider value={lang}>{node}</PublicLanguageProvider>;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 28, 12));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("ScheduleSection in Spanish", () => {
  it("translates the tabs, the buttons, the filters and the cards' names", () => {
    render(inLang("es", <ScheduleSection schedule={schedule} sectionId="s1" />));
    expect(screen.getByRole("tablist", { name: "Día del festival" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compartir mi horario" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Mi horario/ })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Nivel: Todos los niveles" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Categoría: Todas las categorías" })).toBeInTheDocument();
    // Title, "con <artists>", time, room, level and category.
    expect(screen.getByRole("button", { name: "Musicalidad, con Jaden, 10:00-11:00, Sala 1, Abierto, Taller" })).toBeInTheDocument();
    // None of the English chrome is left.
    expect(screen.queryByText(/My schedule|Share my schedule/)).not.toBeInTheDocument();
  });

  it("translates the filter empty state and the empty day", async () => {
    const user = userEvent.setup();
    render(inLang("es", <ScheduleSection schedule={{ ...schedule, sessions: schedule.sessions.filter((s) => s.dayId === "sat") }} sectionId="s1" />));
    await user.click(screen.getByRole("tab", { name: /^Viernes/ }));
    expect(screen.getByText("Aún no hay sesiones para Viernes.")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Sábado/ }));
    act(() => { screen.getByRole("combobox", { name: /^Nivel/ }).focus(); });
    await user.keyboard("{ArrowDown}");
    await user.click(screen.getByRole("option", { name: "Abierto" }));
    // Both Saturday sessions: one has the level, the other not — filtering to a level hides the latter only.
    expect(screen.queryByRole("button", { name: /Giros/ })).not.toBeInTheDocument();
  });

  it("translates the popup", async () => {
    const user = userEvent.setup();
    render(inLang("es", <div data-theme-root><ScheduleSection schedule={schedule} sectionId="s1" /></div>));
    await user.click(screen.getByRole("button", { name: /Musicalidad/ }));
    const dialog = await screen.findByRole("dialog");
    // A session with no description shows nothing — no "coming soon" placeholder.
    expect(within(dialog).queryByText("Pronto habrá más detalles.")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Añadir a mi horario" }));
    expect(within(dialog).getByRole("button", { name: "Quitar de mi horario" })).toBeInTheDocument();
  });

  it("translates my schedule: the heading, the counted button and the empty states", async () => {
    localStorage.setItem(scheduleBookmarksKey("s1"), JSON.stringify(["sat-b"]));
    const user = userEvent.setup();
    render(inLang("es", <ScheduleSection schedule={schedule} sectionId="s1" />));
    await user.click(screen.getByRole("button", { name: /^Mi horario/ }));
    expect(screen.getByRole("heading", { name: "Mi horario: Sábado" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /^Viernes/ }));
    expect(screen.getByText(/Aún no hay sesiones guardadas para Viernes\. Toca una sesión y elige «Añadir a mi horario»\./)).toBeInTheDocument();
  });

  it("translates the share dialog", async () => {
    const user = userEvent.setup();
    render(inLang("es", <div data-theme-root><ScheduleSection schedule={{ ...schedule, teams: [{ id: "t1", name: "Rojo", fullName: "Equipo Rojo", color: "#f00" } as never] }} sectionId="s1" /></div>));
    await user.click(screen.getByRole("button", { name: "Compartir mi horario" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Todavía no has guardado ninguna sesión/)).toBeInTheDocument();
    expect(within(dialog).getByText("Tu nombre")).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText("Opcional")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Crear imagen" })).toBeDisabled();
    expect(within(dialog).getByRole("radiogroup", { name: "Tu equipo" })).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: "Sin equipo" })).toBeInTheDocument();
  });
});

describe("ScheduleSection in German", () => {
  it("translates the chrome", () => {
    render(inLang("de", <ScheduleSection schedule={schedule} sectionId="s1" />));
    expect(screen.getByRole("tablist", { name: "Festivaltag" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mein Programm teilen" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Level: Alle Level" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Kategorie: Alle Kategorien" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Musicalidad, mit Jaden, 10:00-11:00, Sala 1, Abierto, Taller" })).toBeInTheDocument();
  });
});

describe("ScheduleTutorial in other languages", () => {
  it.each([
    ["es", "¡Planifica tu horario!", "Guarda sesiones", "¡Entendido!"],
    ["ca", "Planifica el teu horari!", "Desa sessions", "Entesos!"],
  ])("is written in %s", (lang, title, row, button) => {
    render(inLang(lang, <ScheduleTutorial open onClose={() => undefined} container={undefined} inHeader />));
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.getByText(row)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: button })).toBeInTheDocument();
  });
});
