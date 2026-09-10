import { queryClient } from "@/lib/query-client";
import { useAuthStore } from "@/store/auth-store";
import { fetchPage, fetchBlogPosts, listMyPages } from "@/lib/supabase/queries";

export function editorQueryKey(...parts: string[]) {
  return ["editor", useAuthStore.getState().user?.id ?? "anonymous", ...parts];
}

export function fetchEditorPage(pageId: string) {
  return queryClient.fetchQuery({ queryKey: editorQueryKey("page", pageId), queryFn: () => fetchPage(pageId), staleTime: 30_000 });
}
export function fetchEditorPosts(pageId: string) {
  return queryClient.fetchQuery({ queryKey: editorQueryKey("blog", pageId), queryFn: () => fetchBlogPosts(pageId), staleTime: 30_000 });
}
export async function fetchEditorPages(refresh = false) {
  const admin = useAuthStore.getState().isAdmin;
  const queryKey = editorQueryKey("pages", String(admin));
  if (refresh) await queryClient.invalidateQueries({ queryKey });
  return queryClient.fetchQuery({ queryKey, queryFn: () => listMyPages(admin), staleTime: 30_000 });
}
export function invalidateEditorData() {
  return queryClient.invalidateQueries({ queryKey: editorQueryKey() });
}
