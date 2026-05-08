/**
 * @file StructuredData.tsx
 * @description SEO structured data components for JSON-LD injection
 * Used in exported sites for FAQPage and other schemas
 */

import { useEffect } from "react";
import type { Section } from "@/types/page";

/**
 * Strip HTML tags and decode entities for JSON-LD text content
 */
function stripHtmlTags(html: string): string {
  if (!html) return "";
  
  // Replace common HTML entities
  let text = html
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
  
  // Strip HTML tags
  text = text.replace(/<[^>]*>/g, "");
  
  // Normalize whitespace
  text = text.replace(/\s+/g, " ").trim();
  
  return text;
}

interface FAQItem {
  title?: string;
  content?: string;
  question?: string;
  answer?: string;
}

interface FAQPageJsonLdProps {
  /** Sections to extract FAQ items from (info sections) */
  sections: Section[];
  /** Script element ID for cleanup */
  scriptId?: string;
}

/**
 * Extract FAQ items from info sections
 * Info sections have items with title/content fields that map to question/answer
 */
function extractFAQItems(sections: Section[]): Array<{ question: string; answer: string }> {
  const faqItems: Array<{ question: string; answer: string }> = [];
  
  for (const section of sections) {
    // Only process visible info sections
    if (section.show === false || section.type !== "info") continue;
    
    const items = (section.content?.items || []) as FAQItem[];
    
    for (const item of items) {
      // Support both title/content and question/answer field names
      const question = stripHtmlTags(item.question || item.title || "");
      const answer = stripHtmlTags(item.answer || item.content || "");
      
      // Only include items with both question and answer
      if (question && answer) {
        faqItems.push({ question, answer });
      }
    }
  }
  
  return faqItems;
}

/**
 * FAQPage JSON-LD component
 * Injects FAQPage structured data for info sections
 * 
 * Usage:
 * <FAQPageJsonLd sections={pageData.sections || []} />
 */
export function FAQPageJsonLd({ sections, scriptId = "faq-jsonld" }: FAQPageJsonLdProps) {
  useEffect(() => {
    const faqItems = extractFAQItems(sections);
    
    // Don't inject if no FAQ items
    if (faqItems.length === 0) return;
    
    const faqSchema = {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqItems.map(item => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.answer,
        },
      })),
    };
    
    // Create script element
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = scriptId;
    script.textContent = JSON.stringify(faqSchema);
    
    // Remove any existing script with same ID
    const existing = document.getElementById(scriptId);
    if (existing) existing.remove();
    
    document.head.appendChild(script);
    
    return () => {
      const el = document.getElementById(scriptId);
      if (el) el.remove();
    };
  }, [sections, scriptId]);
  
  return null;
}

interface BreadcrumbItem {
  name: string;
  url: string;
}

interface BreadcrumbJsonLdProps {
  /** Breadcrumb items in order */
  items: BreadcrumbItem[];
  /** Script element ID for cleanup */
  scriptId?: string;
}

/**
 * BreadcrumbList JSON-LD component
 * Injects breadcrumb structured data for navigation hierarchy
 * 
 * Usage:
 * <BreadcrumbJsonLd items={[{ name: "Home", url: "/" }, { name: "About", url: "/about" }]} />
 */
export function BreadcrumbJsonLd({ items, scriptId = "breadcrumb-jsonld" }: BreadcrumbJsonLdProps) {
  useEffect(() => {
    if (items.length === 0) return;
    
    const breadcrumbSchema = {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: items.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: item.url,
      })),
    };
    
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = scriptId;
    script.textContent = JSON.stringify(breadcrumbSchema);
    
    const existing = document.getElementById(scriptId);
    if (existing) existing.remove();
    
    document.head.appendChild(script);
    
    return () => {
      const el = document.getElementById(scriptId);
      if (el) el.remove();
    };
  }, [items, scriptId]);
  
  return null;
}
