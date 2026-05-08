/**
 * URL utility functions for handling external and internal links
 */

/**
 * Normalize a URL by adding https:// protocol if missing.
 * Handles external URLs, internal paths, anchors, mailto, and tel links.
 */
export const normalizeUrl = (url: string): string => {
  if (!url) return '#';
  
  // Already has protocol
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  
  // Internal path
  if (url.startsWith('/')) {
    return url;
  }
  
  // Anchor link
  if (url.startsWith('#')) {
    return url;
  }
  
  // Mailto or tel
  if (url.startsWith('mailto:') || url.startsWith('tel:')) {
    return url;
  }
  
  // Looks like external URL (contains a dot) - add https://
  if (url.includes('.')) {
    return `https://${url}`;
  }
  
  // Default to treating as internal path
  return `/${url}`;
};

/**
 * Check if a URL is external (starts with http:// or https://)
 */
export const isExternalUrl = (url: string): boolean => {
  const normalized = normalizeUrl(url);
  return normalized.startsWith('http://') || normalized.startsWith('https://');
};
