const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

export function formatPrice(amount: number): string {
  return rupiah.format(amount);
}

export function priceRange(prices: number[]): string {
  if (prices.length === 0) return "Menu segera hadir";
  const k = (n: number) => `${Math.round(n / 1000)}k`;
  return `Rp ${k(Math.min(...prices))} – ${k(Math.max(...prices))}`;
}
