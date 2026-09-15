import { describe, it, expect } from "vitest";
import { buildBlogPostTitle } from "@/lib/public/blog-post-title";

describe("buildBlogPostTitle", () => {
  it("uses seo_title verbatim when set (no brand suffix)", () => {
    expect(
      buildBlogPostTitle(
        { seo_title: "Suelo pélvico posparto: guía", title: "Long article title" },
        { business_name: "Clínica Ando", title: "Long site title" },
      ),
    ).toBe("Suelo pélvico posparto: guía");
  });

  it("appends business_name when seo_title is unset", () => {
    expect(
      buildBlogPostTitle(
        { title: "Hello World" },
        { business_name: "Clínica Ando", title: "Long site title" },
      ),
    ).toBe("Hello World | Clínica Ando");
  });

  it("falls back to the site title when business_name is empty", () => {
    expect(
      buildBlogPostTitle({ title: "Hello World" }, { business_name: "", title: "Home Title" }),
    ).toBe("Hello World | Home Title");
  });

  it("emits the post title alone when there is no brand at all", () => {
    expect(buildBlogPostTitle({ title: "Hello World" }, {})).toBe("Hello World");
  });

  it("treats an empty-string seo_title as unset (falls back to post title + brand)", () => {
    expect(
      buildBlogPostTitle({ seo_title: "", title: "Hello World" }, { business_name: "Clínica Ando" }),
    ).toBe("Hello World | Clínica Ando");
  });
});
