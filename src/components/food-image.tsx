import clsx from "clsx";

// soft, flat colors for items without a photo; the same name always gets the same one
const COLORS = ["bg-orange-100", "bg-amber-100", "bg-rose-100", "bg-lime-100", "bg-sky-100", "bg-violet-100"];

// FNV-1a: spreads similar names over the colors evenly
function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  // mix the high bits into the low ones, which pick the color
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Shows the uploaded photo, or a plain color block until tenants upload one. */
export function FoodImage({
  src,
  name,
  className,
  fit = "cover",
}: {
  src: string | null;
  name: string;
  className?: string;
  /** "contain" shows the whole image (e.g. a QR code that must not be cropped) */
  fit?: "cover" | "contain";
}) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={name}
        className={clsx(fit === "contain" ? "bg-white object-contain" : "object-cover", className)}
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={name}
      className={clsx(COLORS[hash(name) % COLORS.length], className)}
    />
  );
}
