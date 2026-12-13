/**
 * Canonical design system token palettes (light & dark).
 * Used as single source of truth for WCAG AA contrast tests and runtime references.
 */

export interface ThemeTokenPalette {
  bg: string;
  surface: string;
  surface2: string;
  ink: string;
  muted: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  pTiktok: string;
  pYoutube: string;
  pInstagram: string;
  ok: string;
  warn: string;
  err: string;
  info: string;
}

export const LIGHT_TOKENS: ThemeTokenPalette = {
  bg: "#f7f9fa",
  surface: "#ffffff",
  surface2: "#ecf0f2",
  ink: "#1b2a31",
  muted: "#556870",
  accent: "#0d7480",
  accentInk: "#ffffff",
  accentSoft: "#e1f0f2",
  pTiktok: "#0b62a8",
  pYoutube: "#c0262d",
  pInstagram: "#b8470a",
  ok: "#0f7a4d",
  warn: "#9a5b00",
  err: "#b3202f",
  info: "#0b62a8",
};

export const DARK_TOKENS: ThemeTokenPalette = {
  bg: "#0f1417",
  surface: "#161d21",
  surface2: "#1d262b",
  ink: "#e8eef0",
  muted: "#9bacb3",
  accent: "#3fb6c4",
  accentInk: "#0f1417",
  accentSoft: "#1c3338",
  pTiktok: "#5aa9ee",
  pYoutube: "#f0777c",
  pInstagram: "#f2955a",
  ok: "#4cc38a",
  warn: "#e5a63c",
  err: "#f0707c",
  info: "#5aa9ee",
};
