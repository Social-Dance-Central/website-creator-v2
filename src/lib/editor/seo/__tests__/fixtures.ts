/**
 * Shared fixtures for the Search & AI visibility tests: a made-up dance school ("Estudio
 * Ritmo", on the reserved `.example` domain) and a made-up answer about it. Nothing here
 * describes a real business or a real search result.
 */
import type { Page } from "@/types";
import { REPORT_SCHEMA_ID, type VisibilityReport } from "../visibility-report";

export const SITE = "https://www.estudioritmo.example";
export const DOMAIN = "estudioritmo.example";
export const NAME = "Estudio Ritmo";

export const DESCRIPTION =
  "Clases de salsa y bachata en Valencia para todos los niveles, en grupos reducidos y con profesores titulados. Primera clase gratis.";

export function makeSitePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Clases de salsa y bachata en Valencia",
    tagline: "Aprende a bailar desde cero con grupos reducidos.",
    default_language: "es",
    enabled_languages: ["es"],
    canonical_url: SITE,
    business_name: NAME,
    business_phone: "+34 600 000 000",
    business_address: "Calle Mayor 1",
    business_locality: "Valencia",
    seo_title: "Estudio Ritmo · Clases de baile en Valencia",
    seo_description: DESCRIPTION,
    focus_keyword: "clases de salsa",
    seo_keywords: "clases de bachata, academia de baile",
    sections: [
      {
        id: "s-about",
        type: "about",
        label: "Quiénes somos",
        show: true,
        sort_order: 0,
        layout: "card",
        content: { text: "<p>Somos una escuela pequeña.</p><p>Abrimos en 2015.</p>", alignment: "center" },
      },
      {
        id: "s-faq",
        type: "info",
        label: "Preguntas frecuentes",
        show: true,
        sort_order: 1,
        layout: "card",
        content: {
          items: [
            { title: "¿Necesito pareja?", content: "<p>No, rotamos en clase.</p>" },
            { title: "¿Hay clase de prueba?", content: "<p>Sí, la primera es gratis.</p>" },
            { title: "¿Dónde estáis?", content: "<p>En Calle Mayor 1.</p>" },
          ],
        },
      },
      {
        id: "s-photo",
        type: "image",
        label: "",
        show: true,
        sort_order: 2,
        layout: "card",
        content: { image: "https://cdn.example/sala.jpg" },
      },
      {
        id: "s-prices",
        type: "pricing",
        label: "Precios",
        show: true,
        sort_order: 3,
        layout: "card",
        navigation_mode: "page",
        page_slug: "precios",
        content: { tiers: [{ name: "Mensual", price: 40, features: ["Dos clases por semana"] }] },
      },
      {
        id: "s-draft",
        type: "about",
        label: "Borrador",
        show: false,
        sort_order: 4,
        layout: "card",
        navigation_mode: "page",
        page_slug: "borrador",
        content: { text: "Sin publicar" },
      },
    ],
    ...overrides,
  } as unknown as Page;
}

export function makeReport(overrides: Partial<VisibilityReport> = {}): VisibilityReport {
  return {
    schema: REPORT_SCHEMA_ID,
    site: SITE,
    checked_at: "2026-12-06",
    index: {
      results: [`${SITE}/`, `https://${DOMAIN}/precios`],
      newest_fetched_at: "2026-11-20T10:00:00Z",
    },
    queries: [
      {
        query: "Estudio Ritmo Valencia",
        results: ["https://directorio.example/estudio-ritmo", `${SITE}/`],
        about_us: [1],
      },
      {
        query: "clases de salsa Valencia",
        results: [
          "https://otraescuela.example/salsa",
          "https://directorio.example/valencia/salsa",
          "https://directorio.example/estudio-ritmo",
        ],
        about_us: [3],
      },
      {
        query: "clases de bachata Valencia",
        results: ["https://otraescuela.example/bachata", "https://bailes.example/"],
        about_us: [],
      },
    ],
    agent_view: { fetched: true, words: 180, missing: ["precios", "horario"] },
    crawlers: { checked: true, blocked: ["GPTBot", "ClaudeBot"] },
    changes: [
      {
        target: "page.title",
        value: "Estudio Ritmo: clases de salsa y bachata en Valencia",
        reason: "El título no nombra la escuela.",
      },
      { target: "section:s-about.label", value: "La escuela", reason: "Más claro." },
      { target: "manual", title: "Completar la ficha en el directorio", reason: "Es lo que encuentra un asistente." },
    ],
    summary: "La escuela aparece por su nombre, pero no por lo que enseña.",
    ...overrides,
  };
}

/** The answer as Claude would write it: a few sentences, then the JSON in a fenced block. */
export function asAnswer(report: unknown): string {
  return `La escuela aparece por su nombre.\n\n\`\`\`json\n${JSON.stringify(report, null, 2)}\n\`\`\``;
}
