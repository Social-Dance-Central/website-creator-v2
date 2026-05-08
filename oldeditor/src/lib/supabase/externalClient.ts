/**
 * External Supabase Client
 * 
 * Uses VITE env vars with fallback to hardcoded external Supabase instance.
 * This ensures we never use Lovable Cloud's auto-generated credentials.
 */

import { createClient } from '@supabase/supabase-js';

// Fallback to external Supabase if env vars not defined
const EXTERNAL_SUPABASE_URL = 'https://kgwgrwccacnalruiimge.supabase.co';
const EXTERNAL_SUPABASE_ANON_KEY = 'sb_publishable_U4EMFHQckTg0eQsoAyv47w_p0p_XFFY';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || EXTERNAL_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || EXTERNAL_SUPABASE_ANON_KEY;

if (!import.meta.env.VITE_SUPABASE_URL) {
  console.warn('⚠️ Using fallback Supabase URL. Set VITE_SUPABASE_URL in .env for production.');
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
  }
});

// Export constants for server-side or other uses
export const SUPABASE_URL = supabaseUrl;
export const SUPABASE_ANON_KEY = supabaseKey;
