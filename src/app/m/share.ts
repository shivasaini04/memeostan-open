// Shared by the share page and the preview images.

export const SITE_URL = (process.env.MEMEOSTAN_PUBLIC_URL || "https://memeostan.xyz").replace(/\/+$/, "");
export const SITE_HOST = SITE_URL.replace(/^https?:\/\//, "");

export const INK = "#17131f";
export const PAPER = "#f6f1e4";
export const GUILTY = "#c8102e";
export const COMPLIED = "#0b6e4f";

export function clamp(text: string, max: number): string {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : chars.join("");
}
