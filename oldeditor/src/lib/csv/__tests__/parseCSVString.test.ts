import { describe, it, expect } from 'vitest';
import { parseCSVLine, parseCSVString } from '../parseCSVString';

describe('parseCSVString', () => {
  describe('parseCSVLine', () => {
    it('splits simple comma-separated values', () => {
      expect(parseCSVLine('a,b,c')).toEqual(['a', 'b', 'c']);
    });

    it('handles quoted fields with commas', () => {
      expect(parseCSVLine('"hello, world",b')).toEqual(['hello, world', 'b']);
    });

    it('handles escaped quotes (double quotes)', () => {
      expect(parseCSVLine('"he said ""hi""",b')).toEqual(['he said "hi"', 'b']);
    });

    it('handles empty fields', () => {
      expect(parseCSVLine('a,,c')).toEqual(['a', '', 'c']);
    });

    it('handles single field', () => {
      expect(parseCSVLine('only')).toEqual(['only']);
    });

    it('handles empty string', () => {
      expect(parseCSVLine('')).toEqual(['']);
    });

    it('handles mixed quoted and unquoted', () => {
      expect(parseCSVLine('unquoted,"quoted",another')).toEqual(['unquoted', 'quoted', 'another']);
    });
  });

  describe('parseCSVString', () => {
    it('parses CSV with headers and rows', () => {
      const csv = 'type,label,content\nabout,About Us,Hello world';
      const { rows, skippedRows } = parseCSVString(csv);
      expect(rows).toHaveLength(1);
      expect(rows[0].type).toBe('about');
      expect(rows[0].label).toBe('About Us');
      expect(rows[0].content).toBe('Hello world');
      expect(skippedRows).toBe(0);
    });

    it('handles layout and extra fields', () => {
      const csv = 'type,label,layout,content,extra1,extra2,extra3\nlocation,Venue,card,My Place,123 St,NYC,US';
      const { rows } = parseCSVString(csv);
      expect(rows[0].layout).toBe('card');
      expect(rows[0].extra1).toBe('123 St');
      expect(rows[0].extra2).toBe('NYC');
      expect(rows[0].extra3).toBe('US');
    });

    it('returns empty rows for header-only CSV', () => {
      const { rows } = parseCSVString('type,label,content');
      expect(rows).toHaveLength(0);
    });

    it('returns empty rows for empty input', () => {
      const { rows } = parseCSVString('');
      expect(rows).toHaveLength(0);
    });

    it('skips blank rows', () => {
      const csv = 'type,label\nabout,Test\n\n\ngallery,Photos';
      const { rows, skippedRows } = parseCSVString(csv);
      expect(rows).toHaveLength(2);
      expect(skippedRows).toBe(2);
    });

    it('trims header names to lowercase', () => {
      const csv = ' Type , Label , Content \nabout,Test,Hello';
      const { rows } = parseCSVString(csv);
      expect(rows[0].type).toBe('about');
    });

    it('trims values', () => {
      const csv = 'type,label\n  about  ,  My Section  ';
      const { rows } = parseCSVString(csv);
      expect(rows[0].type).toBe('about');
      expect(rows[0].label).toBe('My Section');
    });

    it('lowercases type values', () => {
      const csv = 'type,label\nABOUT,Test';
      const { rows } = parseCSVString(csv);
      expect(rows[0].type).toBe('about');
    });
  });
});
