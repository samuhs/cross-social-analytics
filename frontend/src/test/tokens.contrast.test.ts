import { describe, expect, it } from "vitest";

import { DARK_TOKENS, LIGHT_TOKENS, type ThemeTokenPalette } from "../ds/tokens";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const [rRaw, gRaw, bRaw] = hexToRgb(hex);
  const toLin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLin(rRaw) + 0.7152 * toLin(gRaw) + 0.0722 * toLin(bRaw);
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function verifyThemeContrast(name: string, t: ThemeTokenPalette) {
  const pairs: { label: string; fg: string; bg: string; min: number }[] = [
    { label: "ink on bg", fg: t.ink, bg: t.bg, min: 4.5 },
    { label: "ink on surface", fg: t.ink, bg: t.surface, min: 4.5 },
    { label: "ink on surface2", fg: t.ink, bg: t.surface2, min: 4.5 },
    { label: "muted on bg", fg: t.muted, bg: t.bg, min: 4.5 },
    { label: "muted on surface", fg: t.muted, bg: t.surface, min: 4.5 },
    { label: "muted on surface2", fg: t.muted, bg: t.surface2, min: 4.5 },
    { label: "accent on surface", fg: t.accent, bg: t.surface, min: 4.5 },
    { label: "accent on bg", fg: t.accent, bg: t.bg, min: 4.5 },
    { label: "accent on accentSoft", fg: t.accent, bg: t.accentSoft, min: 4.5 },
    { label: "accentInk on accent", fg: t.accentInk, bg: t.accent, min: 4.5 },
    { label: "pTiktok on surface", fg: t.pTiktok, bg: t.surface, min: 4.5 },
    { label: "pYoutube on surface", fg: t.pYoutube, bg: t.surface, min: 4.5 },
    { label: "pInstagram on surface", fg: t.pInstagram, bg: t.surface, min: 4.5 },
    { label: "ok on surface", fg: t.ok, bg: t.surface, min: 4.5 },
    { label: "warn on surface", fg: t.warn, bg: t.surface, min: 4.5 },
    { label: "err on surface", fg: t.err, bg: t.surface, min: 4.5 },
    { label: "info on surface", fg: t.info, bg: t.surface, min: 4.5 },
  ];

  for (const pair of pairs) {
    const ratio = contrastRatio(pair.fg, pair.bg);
    expect(
      ratio,
      `[${name}] ${pair.label} (${pair.fg} on ${pair.bg}) ratio=${ratio.toFixed(2)} < ${pair.min}`,
    ).toBeGreaterThanOrEqual(pair.min);
  }
}

describe("design system WCAG AA contrast compliance", () => {
  it("meets >= 4.5:1 contrast for all light theme text/surface pairs", () => {
    verifyThemeContrast("light", LIGHT_TOKENS);
  });

  it("meets >= 4.5:1 contrast for all dark theme text/surface pairs", () => {
    verifyThemeContrast("dark", DARK_TOKENS);
  });
});
