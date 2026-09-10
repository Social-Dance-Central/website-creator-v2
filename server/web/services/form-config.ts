import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { env } from "../config/env.js";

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
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");

  const supabase = createClient(url, key);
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
  return data ? storedFormSchema.parse(data.content) : null;
}
