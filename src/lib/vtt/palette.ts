import type { Pen, Theme, TokenColor } from "./types";

/** Canvas paints. Mirrors the @theme tokens in styles.css. */
export const UI = {
  walnut: "#14110e",
  bark: "#221c16",
  parchment: "#f4ecdc",
  mist: "#cbbba6",
  ink: "#1a140f",
  ember: "#e08a3c",
  moss: "#7ea56a",
  blood: "#d15a42",
  gold: "#e6c27a",
  fog: "rgba(8, 6, 4, 0.93)",
  fogVeil: "rgba(8, 6, 4, 0.5)",
} as const;

export const TOKEN_FILL: Record<TokenColor, string> = {
  copper: "#c4784a",
  moss: "#5f8f56",
  tide: "#4f86a0",
  wine: "#8d4458",
  gold: "#d7b15e",
  slate: "#6d7380",
  rose: "#c4747a",
  ash: "#a89880",
};

export const PEN_COLOR: Record<Pen, string> = {
  chalk: "#f4ecdc",
  ember: "#e08a3c",
  moss: "#7ea56a",
  blood: "#d15a42",
  tide: "#7eb6cc",
};

export const SWATCH_CLASS: Record<TokenColor, string> = {
  copper: "bg-token-copper",
  moss: "bg-token-moss",
  tide: "bg-token-tide",
  wine: "bg-token-wine",
  gold: "bg-token-gold",
  slate: "bg-token-slate",
  rose: "bg-token-rose",
  ash: "bg-token-ash",
};

export function gridInk(theme: Theme): string {
  if (theme === "parchment" || theme === "temple" || theme === "snow") return "rgba(28, 20, 12, 0.28)";
  if (theme === "wild" || theme === "shore") return "rgba(244, 236, 220, 0.16)";
  return "rgba(244, 236, 220, 0.22)";
}
