import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto max-w-md p-8 text-center">
      <p className="font-display text-5xl text-brand-500">404</p>
      <h1 className="mt-2 text-xl font-semibold">Halaman tidak ditemukan</h1>
      <p className="mt-1 text-sm text-muted">Mungkin tokonya sudah tutup atau link-nya salah.</p>
      <Link href="/" className="mt-5 inline-block text-brand-600 hover:underline">
        Kembali ke beranda
      </Link>
    </div>
  );
}
