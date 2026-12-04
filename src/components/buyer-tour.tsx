"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SpotlightTour, type TourStep } from "./spotlight-tour";

const DONE_KEY = "cufoods:buyer-tour-done";
const START_EVENT = "cufoods:buyer-tour";

/** Opens the walkthrough from anywhere (the Info button, the account menu). */
export function startBuyerTour() {
  window.dispatchEvent(new Event(START_EVENT));
}

function steps(signedIn: boolean): TourStep[] {
  return [
    {
      title: "Selamat datang di CU Foods 👋",
      body: "Pesan makanan dari tenant kampus dan ambil tepat di jam yang kamu pilih, tanpa antre. Yuk, lihat caranya sebentar.",
    },
    {
      target: "search",
      title: "Cari makanan",
      body: "Cari menu atau tenant, batasi harga, lalu urutkan sesuai seleramu.",
    },
    {
      target: "options",
      title: "Pilih cara makan",
      body: "Ambil sendiri, diantar, atau makan di tempat. Setiap tenant menyediakan pilihan yang berbeda.",
    },
    {
      target: "tenant",
      title: "Pilih tenant",
      body: "Lihat jam buka dan slot berikutnya. Buka tenantnya untuk memilih menu dan jam siap.",
    },
    {
      target: "slots",
      title: "Siap tepat waktu",
      body: "Setiap tenant punya slot, misalnya tiap 30 menit. Makananmu siap di jam slot yang kamu pilih. Slot yang sudah penuh tidak bisa dipilih.",
    },
    {
      target: "cart",
      title: "Keranjang",
      body: "Menu yang kamu pilih masuk ke sini. Satu pesanan untuk satu tenant.",
    },
    {
      target: "nav-orders",
      title: "Pesanan saya",
      body: "Pantau status pesananmu, bayar tunai, QRIS atau transfer setelah tenant menerimanya, dan lihat riwayatmu.",
    },
    {
      title: "Siap pesan! 🎉",
      body: signedIn
        ? "Panduan ini bisa dibuka lagi dari tombol info di atas. Punya usaha makanan? Daftar sebagai tenant, lalu admin akan menyetujui tokomu."
        : "Masuk atau daftar dulu untuk memesan. Panduan ini bisa dibuka lagi dari tombol info. Punya usaha makanan? Daftar sebagai tenant.",
    },
  ];
}

function wasDone() {
  try {
    return localStorage.getItem(DONE_KEY) === "1";
  } catch {
    return true; // no storage: don't pop up on every visit
  }
}

/**
 * Walkthrough of the home page for buyers: starts on the first visit to it (once per
 * browser) and whenever startBuyerTour() is called, going to the home page first.
 */
export function BuyerTour({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  // first visit: only when the visit begins on the home page. Nothing renders until the
  // tour opens, so reading storage here can't cause a hydration mismatch.
  const [wanted, setWanted] = useState(
    () => typeof window !== "undefined" && window.location.pathname === "/" && !wasDone(),
  );
  const [open, setOpen] = useState(false);
  const tourSteps = useMemo(() => steps(signedIn), [signedIn]);

  useEffect(() => {
    const start = () => {
      setWanted(true);
      if (window.location.pathname !== "/") router.push("/");
    };
    window.addEventListener(START_EVENT, start);
    return () => window.removeEventListener(START_EVENT, start);
  }, [router]);

  // the home page's parts may still be streaming in; wait briefly for them
  useEffect(() => {
    if (!wanted || pathname !== "/") return;
    let frame = 0;
    const until = performance.now() + 2000;
    const check = () => {
      if (document.querySelector('main [data-tour="search"]') || performance.now() > until) setOpen(true);
      else frame = requestAnimationFrame(check);
    };
    check();
    return () => cancelAnimationFrame(frame);
  }, [wanted, pathname]);

  return (
    <SpotlightTour
      steps={tourSteps}
      open={open}
      onFinish={() => {
        setOpen(false);
        setWanted(false);
        try {
          localStorage.setItem(DONE_KEY, "1");
        } catch {}
      }}
    />
  );
}
