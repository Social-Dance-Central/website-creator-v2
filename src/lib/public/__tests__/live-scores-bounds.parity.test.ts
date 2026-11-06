/**
 * The live-score bounds (team id length, points range, most teams per publish) are written in places that
 * cannot import each other: the editor's organizer client (`LIVE_SCORE_*` in organizer-api.ts), the
 * festival project's `publish_live_scores()` (schema 13) and the column CHECKs of schema 1
 * (supabase-app/migrations), and the editor server's media-CDN route (server/web/routes/live-scores.ts).
 * A one-sided change would make "Publish scores" succeed on one destination and fail on the other
 * (SEC-APP-10), so this reads the real files and pins them together.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LIVE_SCORE_POINTS_MAX, LIVE_SCORE_TEAM_ID_MAX, LIVE_SCORE_TEAMS_MAX } from "../organizer-api";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("live score bounds parity", () => {
  it("publish_live_scores() uses the client's numbers", () => {
    const sql = read("supabase-app/migrations/0013_publish_live_scores.sql");
    expect(Number(/max_teams constant int := (\d+);/.exec(sql)?.[1])).toBe(LIVE_SCORE_TEAMS_MAX);
    expect(Number(/max_team_id constant int := (\d+);/.exec(sql)?.[1])).toBe(LIVE_SCORE_TEAM_ID_MAX);
    expect(Number(/max_points constant numeric := (\d+);/.exec(sql)?.[1])).toBe(LIVE_SCORE_POINTS_MAX);
  });

  it("the live_scores CHECKs of schema 1 are the same bounds", () => {
    const sql = read("supabase-app/migrations/0001_init.sql");
    expect(sql).toContain(`team_id text primary key check (char_length(team_id) between 1 and ${String(LIVE_SCORE_TEAM_ID_MAX)})`);
    expect(sql).toContain(`points numeric not null check (points between -${String(LIVE_SCORE_POINTS_MAX)} and ${String(LIVE_SCORE_POINTS_MAX)})`);
  });

  it("the media-CDN route refuses the same scoreboards", () => {
    const route = read("server/web/routes/live-scores.ts");
    expect(route).toContain(`.refine((points) => Object.keys(points).length <= ${String(LIVE_SCORE_TEAMS_MAX)}, "Too many teams")`);
    expect(route).toContain(`z.record(z.string().min(1).max(${String(LIVE_SCORE_TEAM_ID_MAX)}), z.number().min(-1e9).max(1e9))`);
    expect(1e9).toBe(LIVE_SCORE_POINTS_MAX);
  });
});
