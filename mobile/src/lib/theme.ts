/**
 * MajiFlow colours, taken from the website's palette (src/app/globals.css)
 * so the app and the site read as one brand. Layout and components are the
 * app's own; only the palette and type scale are shared.
 */
export const colors = {
  brand: "#0057e6",
  brandDeep: "#003fa8",
  brandSoft: "#e6f0ff",
  brandBright: "#2e8cff",
  aqua: "#00c2d6",
  aquaSoft: "#dff6fa",
  aquaDeep: "#0097a8",
  ink: "#0b2545",
  muted: "#5a7391",
  border: "#dce8f5",
  surface: "#ffffff",
  surface2: "#f4f9fe",
  surface3: "#e7f0fa",
  success: "#15803d",
  successSoft: "#dcfce7",
  warning: "#b45309",
  warningSoft: "#fef3c7",
  danger: "#b91c1c",
  dangerSoft: "#fee2e2",
  pinClosed: "#94a3b8",
} as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const type = {
  title: { fontSize: 24, fontWeight: "800" as const, letterSpacing: -0.3, color: colors.ink },
  heading: { fontSize: 17, fontWeight: "800" as const, color: colors.ink },
  body: { fontSize: 15, fontWeight: "500" as const, color: colors.ink },
  bodyStrong: { fontSize: 15, fontWeight: "700" as const, color: colors.ink },
  small: { fontSize: 13, fontWeight: "500" as const, color: colors.muted },
  tiny: { fontSize: 11, fontWeight: "700" as const, color: colors.muted },
};
