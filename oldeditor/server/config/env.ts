/**
 * @file server/config/env.ts
 * @description Centralized environment configuration for the server.
 * Single source of truth for Supabase credentials, email config, etc.
 */

// Supabase credentials — env vars with fallback to external instance
const FALLBACK_SUPABASE_URL = 'https://kgwgrwccacnalruiimge.supabase.co';
const FALLBACK_SUPABASE_ANON_KEY = 'sb_publishable_U4EMFHQckTg0eQsoAyv47w_p0p_XFFY';

export const SUPABASE_URL = process.env.VITE_SUPABASE_URL || FALLBACK_SUPABASE_URL;
export const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || FALLBACK_SUPABASE_ANON_KEY;

export const isUsingFallbackSupabase = !process.env.VITE_SUPABASE_URL;

// Email configuration
export const DEFAULT_FROM_EMAIL = "noreply@socialdancecentral.com";
export const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || DEFAULT_FROM_EMAIL;

// Cloudflare R2 configuration (unified media storage)
export const R2_ENDPOINT = process.env.R2_ENDPOINT || "";
export const R2_ACCESS_KEY = process.env.R2_ACCESS_KEY || "";
export const R2_SECRET_KEY = process.env.R2_SECRET_KEY || "";
export const R2_BUCKET = process.env.R2_BUCKET || "sdc-media";
export const R2_PUBLIC_URL = process.env.R2_PUBLIC_URL || ""; // e.g. https://media.socialdancecentral.com
export const R2_CONFIGURED = !!(R2_ENDPOINT && R2_ACCESS_KEY && R2_SECRET_KEY && R2_PUBLIC_URL);
