/**
 * The Schedule tab's structure + teams group bodies (Days, Rooms, Categories, Levels, Teams):
 * each edit must reach the panel's `update` as ONE whole-list patch with the right shape
 * (add with a fresh palette colour, patch-by-index, delete-by-index, cascading removals,
 * reorder). `update` is the seam; the groups themselves are the real components.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CategoriesGroupBody, DaysGroupBody, LevelsGroupBody, RoomsGroupBody } from "../ScheduleStructureGroups";
import { TeamsGroupBody } from "../ScheduleTeamsGroup";
import { SCHEDULE_PALETTE, readScheduleContent } from "@/lib/editor/schedule-editing";
import { OrganizerApiError } from "@/lib/public/organizer-api";

vi.mock("@/components/editor/shared/ColorPickerPopover", () => ({ ColorPickerPopover: () => null }));
// The upload widget talks to storage; the group only cares about its label/value/onChange contract.
vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label, value, onChange }: { label: string; value: string; onChange: (url: string) => void }) => (
    <button type="button" data-value={value} onClick={() => { onChange(`https://img.test/${label}.png`); }}>
      {`upload ${label}`}
    </button>
  ),
}));

const update = vi.fn();
beforeEach(() => {
  update.mockReset();
});

function content(raw: Record<string, unknown>) {
  return readScheduleContent(raw);
}

const SESSIONS = [
  { id: "s1", dayId: "fri", title: "A", levelId: "lv1", teamId: "t1" },
  { id: "s2", dayId: "sat", title: "B", levelId: "lv2", teamId: "t2" },
];

describe("DaysGroupBody", () => {
  const days = [{ id: "fri", label: "Friday", date: "2026-11-27" }, { id: "sat", label: "Saturday", date: "" }];

  it("adds an empty day with a fresh id", async () => {
    render(<DaysGroupBody content={content({ days })} update={update} />);
    await userEvent.click(screen.getByRole("button", { name: /Add day/ }));
    const patch = update.mock.calls[0]?.[0] as { days: { id: string; label: string; date: string }[] };
    expect(patch.days).toHaveLength(3);
    expect(patch.days.slice(0, 2)).toEqual(days);
    expect(patch.days[2]).toMatchObject({ label: "", date: "" });
    expect(patch.days[2]?.id).toBeTruthy();
  });

  it("renames a day without touching the other", () => {
    render(<DaysGroupBody content={content({ days })} update={update} />);
    fireEvent.change(screen.getByLabelText("Day 2 name"), { target: { value: "Sat night" } });
    expect(update).toHaveBeenLastCalledWith({ days: [days[0], { ...days[1], label: "Sat night" }] });
  });

  it("deleting a day also deletes its sessions", async () => {
    render(<DaysGroupBody content={content({ days, sessions: SESSIONS })} update={update} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove Friday" }));
    expect(update).toHaveBeenCalledWith({ days: [days[1]], sessions: [SESSIONS[1]] });
  });

  it("falls back to numbered labels for unnamed days and shows the empty state", () => {
    const { rerender } = render(<DaysGroupBody content={content({ days: [{ id: "x", label: "", date: "" }] })} update={update} />);
    expect(screen.getByRole("button", { name: "Remove Day 1" })).toBeInTheDocument();
    rerender(<DaysGroupBody content={content({})} update={update} />);
    expect(screen.getByText("No days yet")).toBeInTheDocument();
  });
});

describe("RoomsGroupBody", () => {
  const rooms = [{ id: "r1", name: "Main" }, { id: "r2", name: "Studio" }];

  it("adds a numbered room, renames and removes by index", async () => {
    render(<RoomsGroupBody content={content({ rooms })} update={update} />);
    await userEvent.click(screen.getByRole("button", { name: /Add room/ }));
    const added = (update.mock.calls[0]?.[0] as { rooms: { id: string; name: string }[] }).rooms[2];
    expect(added?.name).toBe("Room 3");

    fireEvent.change(screen.getByLabelText("Room 1 name"), { target: { value: "Ballroom" } });
    expect(update).toHaveBeenLastCalledWith({ rooms: [{ id: "r1", name: "Ballroom" }, rooms[1]] });

    await userEvent.click(screen.getByRole("button", { name: "Remove Studio" }));
    expect(update).toHaveBeenLastCalledWith({ rooms: [rooms[0]] });
  });
});

describe("CategoriesGroupBody", () => {
  const categories = [{ id: "c1", label: "Workshop", color: SCHEDULE_PALETTE[0] }, { id: "c2", label: "Party", color: SCHEDULE_PALETTE[1] }];

  it("adds a category with the next unused palette colour", async () => {
    render(<CategoriesGroupBody content={content({ categories })} update={update} />);
    await userEvent.click(screen.getByRole("button", { name: /Add category/ }));
    const patch = update.mock.calls[0]?.[0] as { categories: { color: string }[] };
    expect(patch.categories[2]?.color).toBe(SCHEDULE_PALETTE[2]);
  });

  it("toggles legend visibility and renames", async () => {
    render(<CategoriesGroupBody content={content({ categories })} update={update} />);
    const toggles = screen.getAllByRole("switch");
    expect(toggles[0]).toBeChecked();
    await userEvent.click(toggles[0] as HTMLElement);
    expect(update).toHaveBeenLastCalledWith({ categories: [{ ...categories[0], hideInLegend: true }, categories[1]] });

    fireEvent.change(screen.getByLabelText("Category 2 name"), { target: { value: "Social" } });
    expect(update).toHaveBeenLastCalledWith({ categories: [categories[0], { ...categories[1], label: "Social" }] });
  });

  it("shows a hidden-in-legend category as switched off", () => {
    render(<CategoriesGroupBody content={content({ categories: [{ ...categories[0], hideInLegend: true }] })} update={update} />);
    expect(screen.getByRole("switch")).not.toBeChecked();
  });

  it("reorders via Alt+ArrowDown on a row", () => {
    render(<CategoriesGroupBody content={content({ categories })} update={update} />);
    const row = screen.getByLabelText("Category 1 name").closest("li") as HTMLElement;
    fireEvent.keyDown(row, { key: "ArrowDown", altKey: true });
    expect(update).toHaveBeenLastCalledWith({ categories: [categories[1], categories[0]] });
  });
});

describe("LevelsGroupBody", () => {
  const levels = [{ id: "lv1", label: "Open", color: SCHEDULE_PALETTE[0] }, { id: "lv2", label: "Advanced", color: SCHEDULE_PALETTE[1] }];
  const categories = [{ id: "c1", label: "Workshop", color: SCHEDULE_PALETTE[2] }];

  it("picks a colour unused by both categories and levels for a new level", async () => {
    render(<LevelsGroupBody content={content({ levels, categories })} update={update} />);
    await userEvent.click(screen.getByRole("button", { name: /Add level/ }));
    const patch = update.mock.calls[0]?.[0] as { levels: { color: string }[] };
    expect(patch.levels[2]?.color).toBe(SCHEDULE_PALETTE[3]);
  });

  it("deleting a level keeps its sessions but unlinks them", async () => {
    render(<LevelsGroupBody content={content({ levels, sessions: SESSIONS })} update={update} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove Open" }));
    expect(update).toHaveBeenCalledWith({
      levels: [levels[1]],
      sessions: [{ ...SESSIONS[0], levelId: "" }, SESSIONS[1]],
    });
  });

  it("renames a level", () => {
    render(<LevelsGroupBody content={content({ levels })} update={update} />);
    fireEvent.change(screen.getByLabelText("Level 1 name"), { target: { value: "Beginner" } });
    expect(update).toHaveBeenLastCalledWith({ levels: [{ ...levels[0], label: "Beginner" }, levels[1]] });
  });
});

describe("TeamsGroupBody", () => {
  const teams = [
    { id: "t1", name: "Red", color: SCHEDULE_PALETTE[0], points: 12 },
    { id: "t2", name: "Blue", color: SCHEDULE_PALETTE[1] },
  ];
  const publish = vi.fn();
  const scores = (status: string, extra: object = {}) => ({ state: { status, ...extra }, publish }) as never;

  function renderTeams(raw: Record<string, unknown> = {}, state = scores("idle"), withTeams = teams) {
    return render(<TeamsGroupBody content={content({ teams: withTeams, sessions: SESSIONS })} raw={raw} pageId="p1" update={update} scores={state} />);
  }

  beforeEach(() => {
    publish.mockReset();
  });

  it("adds a team with the next palette colour", async () => {
    renderTeams();
    await userEvent.click(screen.getByRole("button", { name: /Add team/ }));
    const patch = update.mock.calls[0]?.[0] as { teams: { name: string; color: string }[] };
    expect(patch.teams[2]).toMatchObject({ name: "", color: SCHEDULE_PALETTE[2] });
  });

  it("bounds the points input like the live scoreboard (±1e9)", () => {
    renderTeams();
    const points = screen.getByLabelText("Team 1 points");
    expect(points).toHaveAttribute("min", "-1000000000");
    expect(points).toHaveAttribute("max", "1000000000");
  });

  it("edits points as a number, falling back to 0 for an unparsable value", () => {
    renderTeams();
    const points = screen.getByLabelText("Team 1 points");
    fireEvent.change(points, { target: { value: "30" } });
    expect(update).toHaveBeenLastCalledWith({ teams: [{ ...teams[0], points: 30 }, teams[1]] });
    fireEvent.change(points, { target: { value: "" } });
    expect(update).toHaveBeenLastCalledWith({ teams: [{ ...teams[0], points: 0 }, teams[1]] });
  });

  it("shows existing points and blank when a team has none", () => {
    renderTeams();
    expect(screen.getByLabelText("Team 1 points")).toHaveValue(12);
    expect(screen.getByLabelText("Team 2 points")).toHaveValue(null);
  });

  it("deleting a team unlinks its sessions", async () => {
    renderTeams();
    await userEvent.click(screen.getByRole("button", { name: "Remove Red" }));
    expect(update).toHaveBeenCalledWith({
      teams: [teams[1]],
      sessions: [{ ...SESSIONS[0], teamId: "" }, SESSIONS[1]],
    });
  });

  it("writes uploaded artwork back onto the right team", async () => {
    renderTeams();
    await userEvent.click(screen.getAllByRole("button", { name: "upload Emblem" })[1] as HTMLElement);
    expect(update).toHaveBeenLastCalledWith({ teams: [teams[0], { ...teams[1], emblem: "https://img.test/Emblem.png" }] });
  });

  it("points to the Highlight section for the logo under the points", () => {
    const { unmount } = renderTeams();
    expect(screen.queryByRole("button", { name: "upload Competition logo" })).not.toBeInTheDocument();
    expect(screen.getByText(/add a Highlight section in the Sections tab/)).toBeInTheDocument();
    unmount();

    renderTeams({ competition_logo: "https://img.test/logo.png" });
    expect(screen.getByText(/now lives in a Highlight section/)).toBeInTheDocument();
  });

  it("publishes the current teams, and reflects the sending / sent states", async () => {
    const { unmount } = renderTeams();
    await userEvent.click(screen.getByRole("button", { name: "Publish scores" }));
    expect(publish).toHaveBeenCalledTimes(1);
    expect((publish.mock.calls[0]?.[0] as { id: string }[]).map((t) => t.id)).toEqual(["t1", "t2"]);
    unmount();

    const sending = renderTeams({}, scores("sending"));
    const button = screen.getByRole("button", { name: "Publishing scores…" });
    expect(button).toBeDisabled();
    sending.unmount();

    renderTeams({}, scores("sent", { at: new Date(2026, 10, 2, 9, 5) }));
    expect(screen.getByText(/Scores sent at/)).toBeInTheDocument();
  });

  describe("private WhatsApp groups (festival schema 24)", () => {
    const session = { accessToken: "t", refreshToken: "r", expiresAt: 9e9, email: "org@fest.test" };
    function groupsApi(saved: { team_id: string; url: string }[] = []) {
      const rows = [...saved];
      return {
        session,
        teamGroups: vi.fn(() => Promise.resolve([...rows])),
        setTeamGroup: vi.fn((team: { id: string }, url: string) => {
          rows.splice(0, rows.length, ...rows.filter((r) => r.team_id !== team.id));
          if (url.trim()) rows.push({ team_id: team.id, url: url.trim() });
          return Promise.resolve();
        }),
      };
    }
    const signedIn = (api: ReturnType<typeof groupsApi>) => ({ state: { status: "idle" }, publish, api, session, needsSignIn: false, destination: "backend" }) as never;

    it("shows each team's saved link and saves a change to the festival project, never into the page", async () => {
      const api = groupsApi([{ team_id: "t1", url: "https://chat.whatsapp.com/AbCdEfGhIj123" }]);
      renderTeams({}, signedIn(api));
      const red = await screen.findByLabelText("Team 1 WhatsApp group");
      expect(red).toHaveValue("https://chat.whatsapp.com/AbCdEfGhIj123");
      const blue = screen.getByLabelText("Team 2 WhatsApp group");
      await userEvent.type(blue, "https://chat.whatsapp.com/ZyXwVuTsRq987");
      const saves = screen.getAllByRole("button", { name: "Save" });
      expect(saves[0]).toBeDisabled();
      await userEvent.click(saves[1] as HTMLElement);
      expect(api.setTeamGroup).toHaveBeenCalledWith({ id: "t2", names: ["Blue"] }, "https://chat.whatsapp.com/ZyXwVuTsRq987");
      await waitFor(() => { expect(screen.getAllByRole("button", { name: "Save" })[1]).toBeDisabled(); });
      expect(update).not.toHaveBeenCalled();
    });

    it("says why a link is refused", async () => {
      const api = groupsApi();
      api.setTeamGroup.mockRejectedValueOnce(new OrganizerApiError("invalid", 400, "bad_group_link", "22023", "bad_group_link"));
      renderTeams({}, signedIn(api));
      await userEvent.type(await screen.findByLabelText("Team 1 WhatsApp group"), "https://example.com/x");
      await userEvent.click(screen.getAllByRole("button", { name: "Save" })[0] as HTMLElement);
      expect(await screen.findByText(/isn't a WhatsApp group invite/)).toBeInTheDocument();
    });

    it("asks for the latest setup on an older project, and shows no field while signed out", async () => {
      const api = groupsApi();
      api.teamGroups.mockRejectedValueOnce(new OrganizerApiError("invalid", 404, "needs setup", "PGRST202", "needs_setup"));
      const { unmount } = renderTeams({}, signedIn(api));
      expect(await screen.findByText(/To give each team a private WhatsApp group/)).toBeInTheDocument();
      expect(screen.queryByLabelText("Team 1 WhatsApp group")).not.toBeInTheDocument();
      unmount();

      renderTeams();
      expect(screen.queryByLabelText("Team 1 WhatsApp group")).not.toBeInTheDocument();
    });
  });

  it("hides the publish button when there are no teams", () => {
    renderTeams({}, scores("idle"), []);
    expect(screen.queryByRole("button", { name: "Publish scores" })).not.toBeInTheDocument();
    expect(screen.getByText("No teams yet")).toBeInTheDocument();
  });
});
