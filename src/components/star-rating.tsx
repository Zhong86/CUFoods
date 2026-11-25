import { Star } from "lucide-react";

export function StarRating({ rating, count }: { rating: number; count?: number }) {
  if (!rating) {
    return <span className="text-xs font-semibold text-brand-600 uppercase">Baru</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <Star className="size-4 fill-brand-500 text-brand-500" aria-hidden />
      <span className="font-semibold">{rating.toFixed(1)}</span>
      {count !== undefined && <span className="opacity-70">({count})</span>}
    </span>
  );
}
