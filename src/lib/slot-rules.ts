// Messages for the guard triggers in supabase/migrations/*_slot_quotas_and_guards.sql.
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
    default:
      return message;
  }
}
