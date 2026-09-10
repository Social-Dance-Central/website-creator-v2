import type { z } from "zod";
import type { pageSchema } from "@/schemas/page";
import type { blogPostSchema } from "@/schemas/blog";
import type { translationSchema } from "@/schemas/translation";

export type Page = z.infer<typeof pageSchema>;
export type BlogPost = z.infer<typeof blogPostSchema>;
export type Translation = z.infer<typeof translationSchema>;
