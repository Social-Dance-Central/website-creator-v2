import { z } from "zod";
import { getServiceRoleClient } from "./supabase.js";
import { getLogger } from "../../shared/logger.js";

const formFieldSchema = z.object({
  id: z.string(),
  label: z.string(),
  type: z.string(),
  required: z.boolean().optional(),
});

const storedFormSchema = z.object({
  notificationEmail: z.union([z.string().email(), z.literal("")]).optional(),
  emailSubject: z.string().max(200).optional(),
  formTitle: z.string().max(200).optional(),
  fields: z.array(formFieldSchema).max(100).optional(),
});

export type FormField = z.infer<typeof formFieldSchema>;

/** Resolve notification settings for a visible form on its published page. */
export async function loadPublishedFormConfig(pageId: string, sectionId: string) {
  const supabase = getServiceRoleClient();
  const { data, error } = await supabase
    .from("sections")
    .select("content, pages_v2!inner(id)")
    .eq("id", sectionId)
    .eq("page_id", pageId)
    .eq("type", "form")
    .eq("visible", true)
    .eq("pages_v2.status", "published")
    .abortSignal(AbortSignal.timeout(10_000))
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  // A malformed stored config (most reachably a legacy non-email
  // notificationEmail) must never 500 the whole /submit-form endpoint. Degrade
  // like a missing form instead: the caller's `if (!config)` branch already
  // responds 404 "Form not available" — the least-surprising outcome for a
  // form that cannot be delivered.
  const parsed = storedFormSchema.safeParse(data.content);
  if (!parsed.success) {
    getLogger().warn(
      { pageId, sectionId, issues: parsed.error.issues },
      "stored form config failed validation; treating form as unavailable",
    );
    return null;
  }
  return parsed.data;
}
