// Address search via OpenStreetMap's Nominatim (free, no key). Its usage policy allows
// light use like this: one request per user action, at most ~1 per second.
const NOMINATIM = "https://nominatim.openstreetmap.org";

export interface Place {
  lat: number;
  lng: number;
  address: string;
}

export async function searchPlaces(query: string): Promise<Place[]> {
  const params = new URLSearchParams({
    q: query,
    format: "jsonv2",
    limit: "5",
    countrycodes: "id",
    "accept-language": "id",
  });
  try {
    const res = await fetch(`${NOMINATIM}/search?${params}`);
    if (!res.ok) return [];
    const rows = (await res.json()) as { lat: string; lon: string; display_name: string }[];
    return rows.map((r) => ({ lat: Number(r.lat), lng: Number(r.lon), address: r.display_name }));
  } catch {
    return [];
  }
}

export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
    format: "jsonv2",
    zoom: "18",
    "accept-language": "id",
  });
  try {
    const res = await fetch(`${NOMINATIM}/reverse?${params}`);
    if (!res.ok) return null;
    const row = (await res.json()) as { display_name?: string };
    return row.display_name ?? null;
  } catch {
    return null;
  }
}

export function googleMapsUrl(lat: number, lng: number) {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}
