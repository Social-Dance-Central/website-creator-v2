/**
 * @file released-blog-posts.ts
 * @description Scheduled blog posts on the exported site, once their time has come.
 *
 * A post published with a future date is SCHEDULED: the export keeps it OUT of the site's
 * bundle (its text must not be readable before then) and bakes it into server.js instead. From
 * its `published_at` on, server.js serves it: its prerendered page at /blog/<slug>, the post
 * itself from {@link RELEASED_BLOG_ENDPOINT}, and its sitemap.xml / llms.txt entries. So a
 * scheduled post goes live with no republish and no database.
 *
 * This module is the site side: one shared list of the released posts, merged into the bundled
 * ones by {@link useSiteBlogPosts} (App's BlogPostsProvider), so the /blog index, the post page
 * and every Blog section see them.
 *  - The released list is fetched once per page load, only when the build has scheduled posts.
 *  - A released post's own prerendered page carries the post as JSON in
 *    `<script id="sdc-released-blog">`, read before hydration so the first client render matches
 *    the prerendered HTML.
 *  - The prerender sets the list per route ({@link setReleasedBlogPosts}) so a scheduled post's
 *    page renders it; every other route renders without it (nothing leaks into them).
 */

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { BlogPost } from "@/types";
import { compareBlogPostsNewestFirst } from "@/lib/public/blog-posts";

/** server.js route: the scheduled posts whose time has come, newest first. */
export const RELEASED_BLOG_ENDPOINT = "/api/blog/released";
/** Id of the JSON `<script>` a released post's prerendered page carries. */
export const RELEASED_BLOG_SCRIPT_ID = "sdc-released-blog";

let released: readonly BlogPost[] = [];
let readPage = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function isPost(value: unknown): value is BlogPost {
  return typeof value === "object" && value !== null && typeof (value as { slug?: unknown }).slug === "string";
}

function parsePosts(value: unknown): BlogPost[] {
  return Array.isArray(value) ? value.filter(isPost) : [];
}

function readPagePosts(): BlogPost[] {
  if (typeof document === "undefined") return [];
  const text = document.getElementById(RELEASED_BLOG_SCRIPT_ID)?.textContent;
  if (!text) return [];
  try {
    return parsePosts(JSON.parse(text));
  } catch {
    return [];
  }
}

function snapshot(): readonly BlogPost[] {
  if (!readPage) {
    readPage = true;
    released = readPagePosts();
  }
  return released;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Replace the released list (the prerender sets it per route; tests reset it). */
export function setReleasedBlogPosts(posts: readonly BlogPost[]): void {
  readPage = true;
  released = posts;
  for (const listener of listeners) listener();
}

/** `extra` posts added to `posts` (a slug already there is not repeated), newest first. */
export function mergeBlogPosts<T extends BlogPost>(posts: readonly T[], extra: readonly T[]): T[] {
  const slugs = new Set(posts.map((post) => post.slug));
  return [...posts, ...extra.filter((post) => !slugs.has(post.slug))].sort(compareBlogPostsNewestFirst);
}

/**
 * Fetch the released posts once per page load (a failed request is tried again on the next
 * call). Never throws: without them the site shows the bundled posts.
 */
export function loadReleasedBlogPosts(fetchImpl: typeof fetch = fetch): Promise<void> {
  loading ??= fetchImpl(RELEASED_BLOG_ENDPOINT, { cache: "no-store", headers: { Accept: "application/json" } })
    .then((response) => (response.ok ? response.json() : null))
    .then((body: unknown) => {
      const fetched = parsePosts(body);
      if (fetched.length > 0) setReleasedBlogPosts(mergeBlogPosts(snapshot(), fetched));
    })
    .catch(() => {
      loading = null;
    });
  return loading;
}

/**
 * The site's posts: the bundled `posts` plus every scheduled post already released.
 * `hasScheduled` (baked per build) turns the fetch on; without scheduled posts this is `posts`.
 */
export function useSiteBlogPosts(posts: BlogPost[], hasScheduled: boolean): BlogPost[] {
  const extra = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    if (hasScheduled) void loadReleasedBlogPosts();
  }, [hasScheduled]);
  return useMemo(() => (extra.length > 0 ? mergeBlogPosts(posts, extra) : posts), [posts, extra]);
}

/** @internal Test hook: forget the page's posts and any fetch. */
export function resetReleasedBlogPostsForTests(): void {
  released = [];
  readPage = false;
  loading = null;
  listeners.clear();
}
