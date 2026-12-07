// What students and tenants are told about order changes. Shared by the in-app alerts
// and web push: the same title and body give the same notification tag, so an event
// seen in an open tab and pushed to the browser shows up once.
import { TIME_ZONE, formatSlot, minutesInJakarta, todayInJakarta } from "./scheduling";

export interface OrderMessage {
  title: string;
  body: string;
  tone: "good" | "info" | "bad";
}

/** The fields of an order row these messages read. */
export interface OrderEvent {
  id: string;
  status: string;
  order_no?: number | null;
  fulfillment?: string;
  cancel_reason?: string | null;
  payment_method?: string;
  paid_at?: string | null;
  payment_rejected_at?: string | null;
  payment_reject_note?: string | null;
  received_at?: string | null;
  slot_at?: string;
}

/** Notification tag: one notification per event, wherever it was raised. */
export function messageTag(message: Pick<OrderMessage, "title" | "body">) {
  return `${message.title}-${message.body}`;
}

/**
 * What to tell the student when their order changes status ({where} = the pickup
 * spot), or null for nothing to say (e.g. their own cancel or receipt confirmation).
 */
export function studentMessage(e: OrderEvent, shop: string, where: string): OrderMessage | null {
  const no = e.order_no ? ` #${e.order_no}` : "";
  switch (e.status) {
    case "confirmed":
      return {
        tone: "info",
        title: `Pesanan${no} diterima`,
        body:
          e.payment_method === "qris" && !e.paid_at
            ? `${shop} sudah menerima pesananmu. Sekarang kamu bisa bayar QRIS.`
            : `${shop} sudah menerima pesananmu.`,
      };
    case "preparing":
      return { tone: "info", title: `Pesanan${no} sedang disiapkan`, body: `${shop} mulai memasak.` };
    case "ready":
      return {
        tone: "good",
        title: `Pesanan${no} siap! 🎉`,
        body:
          e.fulfillment === "delivery"
            ? `${shop} sedang mengantar pesananmu.`
            : `Ambil di ${where}. Sebutkan nomor${no}.`,
      };
    case "completed":
      // the student confirmed receipt themselves: nothing to tell them
      if (e.received_at) return null;
      return { tone: "good", title: `Pesanan${no} selesai`, body: "Selamat makan! Jangan lupa beri rating." };
    case "cancelled":
      if (e.cancel_reason === "student") return null;
      return {
        tone: "bad",
        title: `Pesanan${no} dibatalkan`,
        body:
          e.cancel_reason === "not_accepted"
            ? `${shop} tidak menerima pesanan tepat waktu.`
            : e.cancel_reason === "not_paid"
              ? "Pre-order belum dibayar dalam 30 menit."
              : `${shop} membatalkan pesananmu.`,
      };
    case "unclaimed":
      return { tone: "bad", title: `Pesanan${no} tidak diambil`, body: `Hubungi ${shop} jika ada kendala.` };
    default:
      return null;
  }
}

/** The shop rejected the student's payment proof: they need to send a proper one. */
export function paymentRejectedMessage(e: OrderEvent, shop: string): OrderMessage {
  const no = e.order_no ? ` #${e.order_no}` : "";
  const why = e.payment_reject_note ? `: ${e.payment_reject_note}` : "";
  return {
    tone: "bad",
    title: `Bukti bayar${no} ditolak`,
    body: `${shop} menolak bukti bayarmu${why}. Unggah bukti yang benar di halaman Pesanan.`,
  };
}

/** A proof was just rejected: unpaid again, with a fresh rejection time. */
export function justRejected(e: OrderEvent, now = Date.now()): boolean {
  return !e.paid_at && !!e.payment_rejected_at && now - Date.parse(e.payment_rejected_at) < 60_000;
}

const dayFormat = new Intl.DateTimeFormat("id-ID", { timeZone: TIME_ZONE, day: "numeric", month: "short" });

// Tenant side. Kept as one object so the in-app alerts and the push use the same words.
export const tenantMessages = {
  newOrder(orderNo: number, slotAt: string): OrderMessage {
    const at = new Date(slotAt);
    const slot = formatSlot(minutesInJakarta(at));
    const when = todayInJakarta(at) === todayInJakarta() ? `pukul ${slot}` : `${dayFormat.format(at)} ${slot}`;
    return {
      tone: "info",
      title: `Pesanan baru #${orderNo}`,
      body: `Untuk ${when}. Terima dalam 15 menit sebelum slot.`,
    };
  },
  paid: (orderNo: number): OrderMessage => ({
    tone: "good",
    title: `Bukti bayar masuk #${orderNo}`,
    body: "Cek buktinya di Dasbor dan cocokkan dengan mutasi rekening/e-wallet.",
  }),
  received: (orderNo: number): OrderMessage => ({
    tone: "good",
    title: `Pesanan #${orderNo} sudah diterima`,
    body: "Pelanggan mengonfirmasi pesanannya sampai.",
  }),
  issue: (orderNo: number): OrderMessage => ({
    tone: "bad",
    title: `Laporan untuk #${orderNo}`,
    body: "Pelanggan melaporkan masalah. Cek di Dasbor.",
  }),
  studentCancelled: (orderNo: number): OrderMessage => ({
    tone: "bad",
    title: `Pesanan #${orderNo} dibatalkan`,
    body: "Pelanggan membatalkan pesanannya. Slotnya kembali kosong.",
  }),
  autoCancelled: (orderNo: number): OrderMessage => ({
    tone: "bad",
    title: `Pesanan #${orderNo} batal otomatis`,
    body: "Tidak diterima sebelum batas waktu.",
  }),
};
