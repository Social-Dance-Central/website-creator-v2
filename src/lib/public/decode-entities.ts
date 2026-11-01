/**
 * @file decode-entities.ts
 * @description Public-site entry point for `decodeEntities` (captions and alt text imported from the
 * v1 editor, which stored them HTML-escaped). The implementation lives in `@shared/plain-text`: the
 * one decoder, which decodes `&amp;` last so "&amp;lt;" stays the literal text "&lt;".
 */
export { decodeEntities } from "@shared/plain-text";
