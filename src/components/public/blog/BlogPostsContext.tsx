import { createContext, useContext } from "react";
import type { BlogPost } from "@/types";

// IO stays at the boundary: the editor/hosted page load posts; exports bundle them.
// null means no source was supplied (legacy inline section posts remain usable).
const BlogPostsContext = createContext<BlogPost[] | null>(null);
export const BlogPostsProvider = BlogPostsContext.Provider;

export function useBlogPosts(): BlogPost[] | null {
  return useContext(BlogPostsContext);
}
