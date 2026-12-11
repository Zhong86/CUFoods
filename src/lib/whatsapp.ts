/**
 * An Indonesian number as WhatsApp wants it: country code 62, digits only ("62812…").
 * Accepts how people type it ("0812…", "+62 812…", "62812…", "812…"); anything that
 * doesn't become a 62 mobile number is null, so a message never goes to a wrong number.
 */
export function whatsappNumber(phone: string | null | undefined): string | null {
  let digits = phone?.replace(/\D/g, "") ?? "";
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith("8")) digits = `62${digits}`;
  // 62, then a mobile number starting with 8: 10–13 digits after the 62
  return /^628\d{8,12}$/.test(digits) ? digits : null;
}

/** wa.me link for an Indonesian number ("0812…" or "+62 812…"), or null if unusable. */
export function whatsappUrl(phone: string | null | undefined, text?: string): string | null {
  const digits = whatsappNumber(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
