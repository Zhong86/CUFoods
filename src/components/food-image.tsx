import clsx from "clsx";

const EMOJI: [RegExp, string][] = [
  [/burger/i, "🍔"],
  [/sushi|salmon/i, "🍣"],
  [/ramen|mie|noodle/i, "🍜"],
  [/taco|burrito|nacho|taqueria/i, "🌮"],
  [/pasta|spaghetti|penne|lasagna/i, "🍝"],
  [/steak/i, "🥩"],
  [/bread|croissant|naan/i, "🥐"],
  [/muffin|cake|tiramisu|bake/i, "🧁"],
  [/coffee|latte/i, "☕"],
  [/tea|teh/i, "🧋"],
  [/curry|biryani|butter chicken/i, "🍛"],
  [/paella|seafood/i, "🥘"],
  [/soto|soup/i, "🍲"],
  [/potato/i, "🥔"],
  [/ayam|chicken/i, "🍗"],
  [/nasi|rice/i, "🍚"],
];

const GRADIENTS = [
  "from-orange-200 to-amber-400",
  "from-rose-200 to-orange-300",
  "from-amber-100 to-yellow-300",
  "from-lime-100 to-emerald-300",
  "from-sky-100 to-indigo-200",
  "from-red-200 to-rose-400",
];

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

/** Shows the uploaded photo, or a themed placeholder until tenants upload one. */
export function FoodImage({
  src,
  name,
  className,
  emojiClassName = "text-5xl",
  fit = "cover",
}: {
  src: string | null;
  name: string;
  className?: string;
  emojiClassName?: string;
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
  const emoji = EMOJI.find(([re]) => re.test(name))?.[1] ?? "🍽️";
  return (
    <div
      role="img"
      aria-label={name}
      className={clsx(
        "flex items-center justify-center bg-gradient-to-br",
        GRADIENTS[hash(name) % GRADIENTS.length],
        className,
      )}
    >
      <span className={clsx("drop-shadow-sm", emojiClassName)}>{emoji}</span>
    </div>
  );
}
