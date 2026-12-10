"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SpotlightTour, type TourStep } from "../spotlight-tour";

const STEPS: TourStep[] = [
  {
    title: "Selamat datang di CU Foods 👋",
    body: "Ini dasbor tokomu. Yuk, kenalan sebentar dengan cara kerjanya. Hanya butuh satu menit.",
  },
  {
    target: "status",
    title: "Status toko",
    body: "Toko baru ditinjau admin dulu. Selama belum disetujui atau sedang tutup, mahasiswa belum bisa memesan. Ketuk kartu ini untuk ke Pengaturan.",
  },
  {
    target: "income",
    title: "Pendapatan hari ini",
    body: "Total dari pesanan hari ini, dipisah antara yang sudah selesai dan yang masih berjalan.",
  },
  {
    target: "orders",
    title: "Pesanan masuk",
    body: "Pesanan baru muncul di sini sendiri, dikelompokkan per jam ambil. Terima sebelum batas waktunya, atau pesanan batal otomatis. Lalu perbarui statusnya sampai selesai.",
  },
  {
    target: "nav-menu",
    title: "Menu",
    body: "Tambah makanan, harga dan fotonya di sini. Mulai dari sini dulu supaya ada yang bisa dipesan.",
  },
  {
    target: "nav-history",
    title: "Riwayat",
    body: "Lihat pesanan hari-hari sebelumnya, pendapatan dan menu terlarismu.",
  },
  {
    target: "nav-settings",
    title: "Pengaturan",
    body: "Atur jam buka, hari tutup, batas pesanan per slot, cara pesanan diterima, serta QRIS/rekening untuk pembayaran.",
  },
  {
    title: "Siap jualan! 🎉",
    body: "Biarkan dasbor terbuka saat jualan: ada bunyi dan pemberitahuan setiap pesanan baru masuk, dan pesanan juga dikirim ke WhatsApp tokomu. Panduan ini bisa dibuka lagi dari tombol info di atas.",
  },
];

const doneKey = (tenantId: string) => `cufoods:tenant-tour-done:${tenantId}`;

function wasDone(tenantId: string) {
  try {
    return localStorage.getItem(doneKey(tenantId)) === "1";
  } catch {
    return true; // no storage: don't pop up on every visit
  }
}

/**
 * A walkthrough of the dashboard. Starts on the tenant's first visit to it (once per
 * browser), or whenever `replay` (the Info button links to /dashboard?tour=1).
 */
export function TenantTour({ tenantId, replay }: { tenantId: string; replay: boolean }) {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);
  const open = !dismissed && (replay || !wasDone(tenantId));

  return (
    <SpotlightTour
      steps={STEPS}
      open={open}
      onFinish={() => {
        setDismissed(true);
        try {
          localStorage.setItem(doneKey(tenantId), "1");
        } catch {}
        if (replay) router.replace("/dashboard", { scroll: false });
      }}
    />
  );
}
