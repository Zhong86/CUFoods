export const MENU_BUCKET = "menu-images";
/** private: a student's payment proofs under "<order id>/", readable by them and the shop */
export const PROOF_BUCKET = "payment-proofs";

/** Public URL prefix of a tenant's folder; item photos must live under it. */
export function tenantImagePrefix(tenantId: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${MENU_BUCKET}/${tenantId}/`;
}

/** "https://…/public/menu-images/<tenant>/<file>" -> "<tenant>/<file>", or null if not ours. */
export function storagePathFromUrl(url: string | null): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${MENU_BUCKET}/`;
  const i = url.indexOf(marker);
  return i === -1 ? null : url.slice(i + marker.length);
}
