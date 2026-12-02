"use client";

import { useRef, useState } from "react";
import clsx from "clsx";
import { ImagePlus, Loader2, Upload, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { resizeImage } from "@/lib/resize-image";
import { MENU_BUCKET } from "@/lib/storage";
import { FoodImage } from "../food-image";

const MAX_INPUT_BYTES = 15 * 1024 * 1024;

/**
 * Uploads straight from the browser to the tenant's storage folder (RLS allows only
 * the owner), then submits the public URL with the form as `image_url`.
 */
export function ImageUpload({
  tenantId,
  name,
  initialUrl,
  qr = false,
}: {
  tenantId: string;
  name: string;
  initialUrl: string | null;
  /** a QR code: shown whole in a square, kept sharp enough to scan */
  qr?: boolean;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setError(null);
    if (!file.type.startsWith("image/")) return setError("Pilih file gambar.");
    if (file.size > MAX_INPUT_BYTES) return setError("Foto terlalu besar (maks. 15 MB).");

    setBusy(true);
    try {
      const blob = qr ? await resizeImage(file, 1000, 0.95) : await resizeImage(file);
      const ext = blob.type === "image/webp" ? "webp" : "jpg";
      const path = `${tenantId}/${crypto.randomUUID()}.${ext}`;
      const supabase = createClient();
      const { error: uploadError } = await supabase.storage
        .from(MENU_BUCKET)
        .upload(path, blob, { contentType: blob.type, cacheControl: "31536000" });
      if (uploadError) throw uploadError;
      setUrl(supabase.storage.from(MENU_BUCKET).getPublicUrl(path).data.publicUrl);
    } catch {
      setError("Gagal mengunggah. Coba lagi.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div>
      <input type="hidden" name="image_url" value={url ?? ""} />
      <div className="relative">
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className={clsx(
            "group relative block w-full overflow-hidden rounded-xl border border-dashed",
            qr ? "aspect-square" : "aspect-[4/3]",
            url ? "border-line" : "border-zinc-300 bg-zinc-100 hover:border-brand-500 hover:bg-zinc-50",
          )}
        >
          {url ? (
            <>
              <FoodImage src={url} name={name || "photo"} className="size-full" fit={qr ? "contain" : "cover"} />
              <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/0 text-sm font-medium text-white opacity-0 transition group-hover:bg-black/40 group-hover:opacity-100">
                <ImagePlus className="size-6" />
                Ganti foto
              </span>
            </>
          ) : (
            // empty: a plain gray box that says what to do, so it reads as an upload spot
            <span className="flex size-full flex-col items-center justify-center gap-2 text-zinc-500 group-hover:text-brand-600">
              <span className="grid size-11 place-items-center rounded-full bg-white shadow-sm">
                <Upload className="size-5" />
              </span>
              <span className="text-sm font-semibold">{qr ? "Upload gambar QRIS" : "Upload foto"}</span>
              <span className="text-xs text-zinc-400">JPG, PNG atau WebP</span>
            </span>
          )}
          {busy && (
            <span className="absolute inset-0 grid place-items-center bg-white/70">
              <Loader2 className="size-6 animate-spin text-brand-600" />
            </span>
          )}
        </button>
        {url && !busy && (
          <button
            type="button"
            aria-label="Hapus foto"
            onClick={() => setUrl(null)}
            className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-white/90 shadow hover:bg-white"
          >
            <X className="size-4" />
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
      />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
