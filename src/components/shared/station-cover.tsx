import { cn } from "@/lib/utils";

/**
 * A station's cover, drawn rather than photographed. Stations don't upload a
 * photo yet, and a stock picture would pretend to show a place it doesn't,
 * so each station gets a water-blue tile with its initials. The palette is
 * picked from the station's slug, so a station always looks the same.
 */
const PALETTES = [
  "from-[var(--brand-bright)] via-[var(--brand)] to-[var(--brand-deep)]",
  "from-[var(--aqua)] via-[var(--aqua-deep)] to-[var(--brand-deep)]",
  "from-[var(--brand)] via-[var(--footer-top)] to-[var(--footer-bottom)]",
  "from-[var(--aqua-bright)] via-[var(--brand-bright)] to-[var(--brand)]",
] as const;

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

/** Up to two letters: the first letters of the first two words, ignoring filler words. */
export function stationInitials(name: string): string {
  const words = name
    .split(/[\s-]+/)
    .filter((w) => /^[A-Za-z0-9]/.test(w) && !/^(the|and|&|of)$/i.test(w));
  const letters = words.slice(0, 2).map((w) => w[0]!.toUpperCase());
  return letters.join("") || "M";
}

export function StationCover({
  name,
  slug,
  className,
  size = "card",
  muted = false,
}: {
  name: string;
  slug: string;
  className?: string;
  /** "card" for list tiles, "banner" for the station page header, "thumb" for small squares. */
  size?: "card" | "banner" | "thumb";
  /** Closed stations: softer and greyer, still readable. */
  muted?: boolean;
}) {
  const palette = PALETTES[hash(slug || name) % PALETTES.length];
  return (
    <span
      aria-hidden
      className={cn(
        "absolute inset-0 flex items-center justify-center overflow-hidden bg-gradient-to-br text-white",
        palette,
        muted && "saturate-[0.35]",
        className
      )}
    >
      {/* Soft light and two wave lines: a water cue without a photo. */}
      <span className="absolute -right-1/4 -top-1/3 size-[90%] rounded-full bg-white/15 blur-2xl" />
      {size !== "thumb" && (
        <svg
          className="absolute inset-x-0 bottom-0 h-1/2 w-full text-white"
          viewBox="0 0 400 100"
          preserveAspectRatio="none"
          fill="none"
        >
          <path d="M0 60 C 60 40, 120 80, 200 58 S 340 36, 400 56 V100 H0Z" fill="currentColor" fillOpacity="0.08" />
          <path d="M0 78 C 70 62, 140 96, 220 76 S 350 60, 400 74 V100 H0Z" fill="currentColor" fillOpacity="0.1" />
        </svg>
      )}
      <span
        className={cn(
          "relative font-display font-bold tracking-tight drop-shadow-sm",
          size === "thumb" && "text-base",
          size === "card" && "text-[clamp(2rem,6vw,3rem)]",
          size === "banner" && "text-5xl lg:text-6xl"
        )}
      >
        {stationInitials(name)}
      </span>
    </span>
  );
}
