import { describe, expect, it } from "vitest";
import { holdsKeyword, scoreSeo, type SeoScoreInput } from "../seo-score.js";

const perfect: SeoScoreInput = {
  title: "Clases de salsa y bachata en Valencia | Estudio Ritmo",
  description: "Clases de salsa en Valencia para empezar de cero, con grupos pequeños y profesores que bailan cada semana. Ven a probar una clase sin compromiso.",
  headline: "Estudio Ritmo",
  tagline: "Tu escuela de salsa en Valencia, con clases todos los días",
  focusKeyword: "clases de salsa Valencia",
  hasHeroImage: true,
  heroImageAlt: "Una clase de salsa",
  hasLogo: true,
  logoAlt: "Estudio Ritmo",
  hasShareImage: true,
  hasFavicon: true,
  hasSiteAddress: true,
  indexable: true,
  hasShareText: true,
};
const check = (input: Partial<SeoScoreInput>, id: string) => scoreSeo({ ...perfect, ...input }).checks.find((entry) => entry.id === id);

describe("holdsKeyword", () => {
  it("wants every word of the keyword that carries meaning, in any order and accent-blind", () => {
    expect(holdsKeyword("Aprende bachata en MADRID: clases diarias", "clases de bachata Madrid")).toBe(true);
    expect(holdsKeyword("Clinica dental", "clínica dental")).toBe(true);
    expect(holdsKeyword("Clases de bachata", "clases de bachata Madrid")).toBe(false);
  });

  it("matches whole words, and nothing while there is no keyword", () => {
    expect(holdsKeyword("Salsateca", "salsa")).toBe(false);
    expect(holdsKeyword("Clases", "  ")).toBe(false);
    expect(holdsKeyword("DJ en casa", "dj")).toBe(true);
  });
});

describe("scoreSeo", () => {
  it("adds up to 100 when every check passes, 25 in each category", () => {
    const score = scoreSeo(perfect);
    expect(score.checks.filter((entry) => entry.status !== "pass")).toEqual([]);
    expect(score.total).toBe(100);
    expect(score.breakdown).toEqual({ title: 25, description: 25, content: 25, technical: 25 });
    expect(score.checks.reduce((sum, entry) => sum + entry.max, 0)).toBe(100);
  });

  it("gives part of the points for a title or description that is there but not the right length", () => {
    expect([0, 10, 40, 50, 60, 61].map((n) => check({ title: "x".repeat(n) }, "title-length")?.points)).toEqual([0, 5, 10, 15, 15, 10]);
    expect([0, 10, 80, 120, 160, 161].map((n) => check({ description: "x".repeat(n) }, "description-length")?.points)).toEqual([0, 5, 10, 15, 15, 10]);
  });

  it("asks for alt text only where there is a picture", () => {
    expect(check({ heroImageAlt: "" }, "hero-alt")?.status).toBe("warning");
    expect(check({ heroImageAlt: "", hasHeroImage: false }, "hero-alt")?.status).toBe("pass");
    expect(check({ logoAlt: "", hasLogo: false }, "logo-alt")?.status).toBe("pass");
  });

  it("holds the keyword checks open, not failed, until a keyword is chosen", () => {
    expect(check({ focusKeyword: "" }, "title-keyword")).toMatchObject({ points: 0, status: "warning" });
    expect(check({ title: "Estudio Ritmo" }, "title-keyword")).toMatchObject({ points: 0, status: "fail" });
  });

  it("finds the keyword on the page in the headline or in the line under it", () => {
    expect(check({ headline: "Clases de salsa en Valencia", tagline: "Baila con nosotros" }, "visible-keyword")?.status).toBe("pass");
    expect(check({ headline: "Estudio Ritmo", tagline: "Baila con nosotros" }, "visible-keyword")).toMatchObject({ points: 0, status: "fail" });
  });
});
