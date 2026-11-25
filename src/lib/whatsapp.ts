/** wa.me link for an Indonesian number ("0812…" or "+62 812…"), or null if unusable. */
export function whatsappUrl(phone: string | null | undefined, text?: string): string | null {
  const digits = phone?.replace(/\D/g, "").replace(/^0/, "62") ?? "";
  if (digits.length < 9) return null;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
