import { describe, expect, it } from "vitest";
import {
  draftEditState,
  fieldsByTarget,
  shapeDraftEdit,
  splitByPublish,
  type DraftEdit,
} from "@/lib/editor/seo/draft-edits";
import type { Page } from "@/types";

const row = {
  id: "e1",
  batch_id: "b1",
  target: "page.seo_description",
  before_value: "Old",
  after_value: "New",
  reason: "Clearer",
  edited_at: "2026-12-09T10:00:00Z",
  undone_at: null,
};

const edit = (overrides: Partial<DraftEdit> = {}): DraftEdit => ({ ...(shapeDraftEdit(row) as DraftEdit), ...overrides });

describe("shapeDraftEdit", () => {
  it("reads a page_draft_edits row", () => {
    expect(shapeDraftEdit(row)).toEqual({
      id: "e1", batchId: "b1", target: "page.seo_description", before: "Old", after: "New",
      reason: "Clearer", editedAt: "2026-12-09T10:00:00Z", undoneAt: null,
    });
  });

  it.each([null, "x", { ...row, id: 1 }, { ...row, after_value: undefined }])("refuses %j", (value) => {
    expect(shapeDraftEdit(value)).toBeNull();
  });
});

describe("splitByPublish", () => {
  const page = { id: "p", owner_id: "o", seo_description: "New", title: "Second headline", sections: [] } as unknown as Page;
  const fields = fieldsByTarget(page);
  const ids = (edits: DraftEdit[]) => edits.map((e) => e.id);

  it("reviews only what was changed after the last publish", () => {
    const edits = [edit({ id: "new", editedAt: "2026-12-09T12:00:00Z" }), edit({ id: "online", target: "page.title", editedAt: "2026-12-09T09:00:00Z" })];
    const split = splitByPublish(edits, "2026-12-09T10:00:00+00:00", fields);
    expect([ids(split.toReview), ids(split.history)]).toEqual([["new"], ["online"]]);
  });

  it("reviews everything on a website that was never published", () => {
    expect(ids(splitByPublish([edit()], null, fields).toReview)).toEqual(["e1"]);
  });

  it("shows one row per field: the one the field still holds, so undoing it brings the earlier one back", () => {
    const first = edit({ id: "first", target: "page.title", before: "Own headline", after: "First headline" });
    const second = edit({ id: "second", target: "page.title", before: "First headline", after: "Second headline" });
    expect(ids(splitByPublish([second, first], null, fields).toReview)).toEqual(["second"]);

    const undone = fieldsByTarget({ ...page, title: "First headline" } as Page);
    expect(ids(splitByPublish([{ ...second, undoneAt: "2026-12-09T11:00:00Z" }, first], null, undone).toReview)).toEqual(["first"]);
  });
});

describe("draftEditState", () => {
  const page = { id: "p", owner_id: "o", seo_description: "New", sections: [] } as unknown as Page;
  const fields = fieldsByTarget(page);

  it("is undoable while the field still holds Claude's text", () => {
    expect(draftEditState(edit(), fields).kind).toBe("undoable");
  });

  it("is changed-since once someone edited the field again or it is gone", () => {
    expect(draftEditState(edit({ after: "Something else" }), fields).kind).toBe("changed-since");
    expect(draftEditState(edit({ target: "section:gone.label" }), fields).kind).toBe("changed-since");
  });

  it("is undone once marked and the field no longer holds Claude's text", () => {
    expect(draftEditState(edit({ undoneAt: "2026-12-09T11:00:00Z", after: "Something else" }), fields).kind).toBe("undone");
  });

  it("can be undone again when the editor's own Undo brought Claude's text back", () => {
    const back = edit({ undoneAt: "2026-12-09T11:00:00Z" });
    expect(draftEditState(back, fields).kind).toBe("undoable");
  });
});
