// Messages for the guard triggers in supabase/migrations/*_slot_quotas_and_guards.sql
// and *_pre_orders.sql.
// The database raises "<CODE>:<details>"; anything else falls through unchanged.
const OPTION_LABEL: Record<string, string> = {
  dine_in: "makan di tempat",
  pickup: "ambil sendiri",
  delivery: "diantar",
};

export function translateGuardError(message: string): string {
  const colon = message.indexOf(":");
  const code = colon === -1 ? message : message.slice(0, colon);
  const [first, second] = message.slice(colon + 1).split(" ");
  switch (code) {
    case "OPTION_IN_USE":
      return `Pilihan "${OPTION_LABEL[first] ?? first}" belum bisa dimatikan: masih ada ${second} pesanan yang memakainya dan belum selesai. Selesaikan atau batalkan dulu.`;
    case "SLOT_IN_USE":
      return `Jadwal ini belum bisa disimpan: ada pesanan yang belum selesai untuk pukul ${first} yang tidak masuk jadwal baru.`;
    case "QUOTA_BELOW_BOOKED":
      return `Slot ${first} sudah dipesan ${second} kali, jadi batasnya tidak bisa kurang dari ${second}.`;
    case "PO_IN_USE":
      return `Tanggal atau jam ambil PO belum bisa diubah: masih ada ${second} pesanan untuk ${first} yang belum selesai.`;
    case "STOCK_BELOW_SOLD":
      return `Sudah terjual ${first} porsi, jadi total stok tidak bisa kurang dari ${first}.`;
    default:
      return message;
  }
}
