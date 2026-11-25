import L from "leaflet";

export const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

// A teardrop pin drawn with inline CSS: Leaflet's default icon uses image files that
// bundlers don't serve, and inline styles don't depend on any stylesheet loading.
const PIN_STYLE = [
  "width:28px",
  "height:28px",
  "border-radius:50% 50% 50% 0",
  "background:#ef7d22", // --color-brand-500
  "border:3px solid white",
  "box-shadow:0 2px 6px rgb(0 0 0 / 0.35)",
  "transform:rotate(-45deg)",
].join(";");

export const pinIcon = L.divIcon({
  className: "",
  html: `<div style="${PIN_STYLE}"></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 28],
});

/**
 * Creates a Leaflet map with OSM tiles on `el`. Call `map.remove()` in the effect
 * cleanup: React may unmount and remount on the same element (Strict Mode, kept-alive
 * routes), and Leaflet refuses a container that still holds a map.
 */
export function createMap(el: HTMLElement, center: L.LatLngExpression, options?: L.MapOptions) {
  const map = L.map(el, { scrollWheelZoom: false, ...options }).setView(center, 17);
  L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(map);
  // Leaflet measures the container once; re-measure when layout changes it (e.g. a page
  // restored on back navigation), otherwise part of the map stays grey.
  const resize = new ResizeObserver(() => map.invalidateSize());
  resize.observe(el);
  map.on("unload", () => resize.disconnect());
  return map;
}
