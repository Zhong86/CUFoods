import Image from "next/image";
import Link from "next/link";
import { Mail, MapPin } from "lucide-react";

const SUPPORT_EMAILS = ["berlvinzhong@student.ciputra.ac.id", "msebastian09@student.ciputra.ac.id"];

const LINKS = [
  { href: "/", label: "Makanan" },
  { href: "/orders", label: "Pesanan saya" },
  { href: "/signup", label: "Daftar sebagai tenant" },
];

export function Footer() {
  return (
    <footer className="bg-ink text-sm text-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-[2fr_1fr_1fr]">
        <div className="space-y-3">
          <Link href="/" className="flex items-center gap-2">
            {/* the mark is navy like the footer, so it sits on a light badge */}
            <span className="grid size-10 place-items-center rounded-xl bg-white">
              <Image src="/logo-mark.png" alt="" width={28} height={28} />
            </span>
            <span className="font-display text-xl">CU Foods</span>
          </Link>
          <p className="max-w-xs text-white/65">
            Pesan makanan dari tenant kampus, siap tepat di jam yang kamu pilih. Tanpa antre.
          </p>
          <p className="flex items-center gap-1.5 text-white/65">
            <MapPin className="size-4 shrink-0" />
            Universitas Ciputra Surabaya
          </p>
        </div>

        <div>
          <h2 className="font-semibold">Jelajahi</h2>
          <ul className="mt-3 space-y-2 text-white/65">
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="hover:text-brand-300">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className="font-semibold">Bantuan</h2>
          <ul className="mt-3 space-y-2 text-white/65">
            {SUPPORT_EMAILS.map((email) => (
              <li key={email}>
                <a href={`mailto:${email}`} className="inline-flex max-w-full items-center gap-1.5 hover:text-brand-300">
                  <Mail className="size-4 shrink-0" />
                  {/* long addresses wrap at any character on narrow phones */}
                  <span className="break-all">{email}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <p className="mx-auto max-w-6xl px-4 py-4 text-xs text-white/65">
          © CU Foods. Pembayaran langsung ke tenant.
        </p>
      </div>
    </footer>
  );
}
