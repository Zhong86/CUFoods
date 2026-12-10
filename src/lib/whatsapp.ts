/** An Indonesian number ("0812…" or "+62 812…") as WhatsApp wants it ("62812…"), or null. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  const digits = phone?.replace(/\D/g, "").replace(/^0/, "62") ?? "";
  return digits.length >= 9 ? digits : null;
}

/** wa.me link for an Indonesian number ("0812…" or "+62 812…"), or null if unusable. */
export function whatsappUrl(phone: string | null | undefined, text?: string): string | null {
  const digits = whatsappNumber(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
