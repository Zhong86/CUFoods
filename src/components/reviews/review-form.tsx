"use client";

import { useState, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";
import { submitReview } from "@/app/orders/review-actions";
import { StarInput } from "./star-input";

/** "Beri rating" box on a completed order; shows the saved review once given. */
export function ReviewForm({
  orderId,
  shopName,
  existing,
}: {
  orderId: string;
  shopName: string;
  existing: { rating: number; comment: string | null } | null;
}) {
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [comment, setComment] = useState(existing?.comment ?? "");
  const [editing, setEditing] = useState(!existing);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!editing && existing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface p-2 text-sm">
        <span className="flex items-center gap-1.5 text-green-800">
          <CheckCircle2 className="size-4" /> Kamu memberi {existing.rating}★
          {existing.comment && <span className="text-muted">· “{existing.comment}”</span>}
        </span>
        <button type="button" onClick={() => setEditing(true)} className="text-xs text-brand-600 hover:underline">
          Ubah ulasan
        </button>
      </div>
    );
  }

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await submitReview(orderId, rating, comment);
      if (result.error) setError(result.error);
      else setEditing(false);
    });
  }

  return (
    <div className="space-y-2 rounded-xl border border-brand-200 bg-brand-50/50 p-3">
      <p className="text-sm font-medium">Bagaimana makanan dari {shopName}?</p>
      <StarInput value={rating} onChange={setRating} />
      {rating > 0 && (
        <>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Ceritakan pengalamanmu (opsional)"
            className="input text-sm"
          />
          {error && <p className="text-xs text-red-600">{error}</p>}
          <button
            type="button"
            disabled={pending}
            onClick={save}
            className="rounded-lg bg-brand-500 px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:bg-brand-300"
          >
            {pending ? "Menyimpan…" : "Kirim ulasan"}
          </button>
        </>
      )}
    </div>
  );
}
