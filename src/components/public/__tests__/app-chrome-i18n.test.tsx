/**
 * The festival-app chrome outside the Schedule section — scoreboard, Teams and
 * Session-list empty states, the app header and the Schedule's header buttons — is
 * written in the page language (PublicLanguageContext → ui-strings). English is the
 * default and must read exactly as before.
 */
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { ReactNode } from "react";
import { AppScoreboard } from "../AppScoreboard";
import { AppHeader } from "../navigation/AppHeader";
import SessionListSection from "../sections/SessionListSection";
import TeamsSection from "../sections/TeamsSection";
import { ScheduleHeaderButtons } from "../sections/schedule/ScheduleHeaderButtons";
import { PublicLanguageProvider } from "../PublicLanguageContext";
import { toSchedule } from "@/lib/public/schedule";

const withTeams = toSchedule({
  days: [{ id: "sat", label: "Sábado" }],
  teams: [
    { id: "a", name: "Rojo", fullName: "Equipo Rojo", color: "#f00", points: 12 },
    { id: "b", name: "Azul", fullName: "Equipo Azul", color: "#00f", points: 8 },
  ],
  sessions: [],
});
const empty = toSchedule({ days: [{ id: "sat", label: "Sábado" }], sessions: [] });

const inLang = (lang: string, node: ReactNode) => <PublicLanguageProvider value={lang}>{node}</PublicLanguageProvider>;

describe("AppScoreboard", () => {
  it.each([
    ["en", "Scoreboard", "Points", "Rank"],
    ["es", "Marcador", "Puntos", "Puesto"],
    ["de", "Punktetafel", "Punkte", "Platz"],
  ])("is written in %s", (lang, label, points, rank) => {
    const { container } = render(inLang(lang, <AppScoreboard schedule={withTeams} />));
    expect(screen.getByRole("region", { name: label })).toBeInTheDocument();
    expect(screen.getAllByText(points)).toHaveLength(2);
    expect(container.querySelectorAll(".sr-only")[0]?.textContent).toBe(`${rank} `);
  });
});

describe("Teams and Session list empty states", () => {
  it.each([
    ["en", "No teams added yet", "No sessions listed yet"],
    ["es", "Aún no se ha añadido ningún equipo", "Aún no hay sesiones en la lista"],
    ["ca", "Encara no s'ha afegit cap equip", "Encara no hi ha sessions a la llista"],
  ])("are written in %s", (lang, teams, sessions) => {
    const { unmount } = render(inLang(lang, <TeamsSection schedule={empty} showSessions={false} />));
    expect(screen.getByText(teams)).toBeInTheDocument();
    unmount();
    render(inLang(lang, <SessionListSection schedule={empty} items={[]} />));
    expect(screen.getByText(sessions)).toBeInTheDocument();
  });
});

describe("AppHeader", () => {
  const header = (props: { backSlug?: string | null; title?: string } = {}) => (
    <MemoryRouter>
      <AppHeader backgroundColor="#000" textColor="#fff" {...props} />
    </MemoryRouter>
  );

  it.each([
    ["en", "Back to home", "Back", "Home"],
    ["es", "Volver al inicio", "Atrás", "Inicio"],
    ["fr", "Retour à l'accueil", "Retour", "Accueil"],
  ])("labels its links in %s", (lang, backHome, back, home) => {
    const { unmount } = render(inLang(lang, header()));
    expect(screen.getByRole("link", { name: backHome })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: home })).toBeInTheDocument();
    expect(screen.getByText(home)).toBeInTheDocument(); // the title fallback without a logo
    unmount();
    render(inLang(lang, header({ backSlug: "info" })));
    expect(screen.getByRole("link", { name: back })).toHaveAttribute("href", "/info");
  });

  it("uses a given title as is", () => {
    render(inLang("es", header({ title: "Fest" })));
    expect(screen.getByText("Fest")).toBeInTheDocument();
  });
});

describe("ScheduleHeaderButtons", () => {
  it.each([
    ["en", "Show my schedule only (3 bookmarked)", "Edit bookmarks"],
    ["es", "Mostrar solo mi horario (3 guardadas)", "Editar marcadores"],
    ["de", "Nur mein Programm anzeigen (3 gemerkt)", "Lesezeichen bearbeiten"],
  ])("are named in %s", (lang, mine, edit) => {
    render(inLang(lang, <ScheduleHeaderButtons mode="all" count={3} onToggleMine={() => undefined} onToggleEdit={() => undefined} />));
    expect(screen.getByRole("button", { name: mine })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: edit })).toBeInTheDocument();
  });

  it("keeps one Spanish label in the pressed state (aria-pressed carries it)", () => {
    const { rerender } = render(inLang("es", <ScheduleHeaderButtons mode="mine" count={0} onToggleMine={() => undefined} onToggleEdit={() => undefined} />));
    expect(screen.getByRole("button", { name: "Mostrar solo mi horario" })).toHaveAttribute("aria-pressed", "true");
    rerender(inLang("es", <ScheduleHeaderButtons mode="edit" count={0} onToggleMine={() => undefined} onToggleEdit={() => undefined} />));
    expect(screen.getByRole("button", { name: "Editar marcadores" })).toHaveAttribute("aria-pressed", "true");
  });
});
