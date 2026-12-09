import { describe, expect, it } from "vitest";
import {
  draftEditState,
  fieldsByTarget,
  groupDraftEdits,
  shapeDraftEdit,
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

describe("groupDraftEdits", () => {
  it("groups by call, newest call first, keeping each call's order", () => {
    const groups = groupDraftEdits([
      edit({ id: "1", batchId: "new" }), edit({ id: "2", batchId: "new" }), edit({ id: "3", batchId: "old" }),
    ]);
    expect(groups.map((g) => [g.batchId, g.edits.map((e) => e.id)])).toEqual([["new", ["1", "2"]], ["old", ["3"]]]);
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
