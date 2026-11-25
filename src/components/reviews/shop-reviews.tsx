import { Star } from "lucide-react";
import type { ShopReview } from "@/lib/catalog";

const dateFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "numeric",
  month: "short",
});

/** Rating summary and the latest reviews, shown under a shop's menu. */
export function ShopReviews({
  rating,
  count,
  reviews,
}: {
  rating: number;
  count: number;
  reviews: ShopReview[];
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline gap-2">
        <h2 className="font-display text-2xl">Ulasan</h2>
        {count > 0 ? (
          <span className="inline-flex items-center gap-1 text-sm">
            <Star className="size-4 fill-brand-500 text-brand-500" />
            <b>{rating.toFixed(1)}</b>
            <span className="text-muted">dari {count} ulasan</span>
          </span>
        ) : (
          <span className="text-sm text-muted">Belum ada ulasan</span>
        )}
      </div>

      {reviews.length === 0 ? (
        <p className="card p-5 text-sm text-muted">
          Jadilah yang pertama memberi ulasan setelah pesananmu selesai.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {reviews.map((r, i) => (
            <li key={i} className="card space-y-1 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold">{r.reviewer_name ?? "Mahasiswa"}</span>
                <span className="text-xs text-muted">{dateFormat.format(new Date(r.created_at))}</span>
              </div>
              <div className="flex" aria-label={`${r.rating} dari 5 bintang`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={n <= r.rating ? "size-4 fill-brand-500 text-brand-500" : "size-4 text-zinc-200"}
                  />
                ))}
              </div>
              {r.comment && <p className="text-sm">{r.comment}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
