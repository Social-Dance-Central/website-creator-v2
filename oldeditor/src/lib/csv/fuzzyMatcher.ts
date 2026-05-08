/**
 * @file fuzzyMatcher.ts
 * @description Fuzzy matching utilities using Levenshtein distance
 */

import { VALID_TYPES, VALID_LAYOUTS } from "./types";

/**
 * Calculate Levenshtein distance between two strings for fuzzy matching
 */
export function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

/**
 * Find the closest valid type using fuzzy matching
 */
export function findClosestType(invalidType: string): string | null {
  let closestMatch: string | null = null;
  let minDistance = Infinity;
  const maxDistance = 3; // Only suggest if within 3 edits

  for (const validType of VALID_TYPES) {
    const distance = levenshteinDistance(invalidType.toLowerCase(), validType);
    if (distance < minDistance && distance <= maxDistance) {
      minDistance = distance;
      closestMatch = validType;
    }
  }

  return closestMatch;
}

/**
 * Find the closest valid layout using fuzzy matching
 */
export function findClosestLayout(invalidLayout: string): string | null {
  let closestMatch: string | null = null;
  let minDistance = Infinity;
  const maxDistance = 3;

  for (const validLayout of VALID_LAYOUTS) {
    const distance = levenshteinDistance(invalidLayout.toLowerCase(), validLayout);
    if (distance < minDistance && distance <= maxDistance) {
      minDistance = distance;
      closestMatch = validLayout;
    }
  }

  return closestMatch;
}
