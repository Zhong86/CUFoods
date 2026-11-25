import { MapPin, MessageCircle, Navigation } from "lucide-react";
import clsx from "clsx";
import type { StudentOrder } from "@/lib/orders";
import { googleMapsUrl } from "@/lib/geocode";
import { whatsappUrl } from "@/lib/whatsapp";

/**
 * Where and how to get the food: the order number to say at the counter, the pickup
 * spot with directions, and the shop's WhatsApp. Shown on active orders.
 */
export function PickupInfo({ order }: { order: StudentOrder }) {
  const shop = order.tenant;
  if (!shop) return null;
  const ready = order.status === "ready";
  const delivery = order.fulfillment === "delivery";
  const chat = whatsappUrl(
    shop.contact_phone,
    `Halo ${shop.name}, saya mau tanya soal pesanan #${order.order_no}.`,
  );
  const where = [shop.location, shop.address].filter(Boolean).join(" · ");

  return (
    <div
      className={clsx(
        "flex gap-3 rounded-xl p-3",
        ready ? "bg-green-600 text-white" : "bg-surface",
      )}
    >
      <div
        className={clsx(
          "grid size-16 shrink-0 place-items-center rounded-xl text-center",
          ready ? "bg-white text-green-700" : "bg-white text-ink shadow-sm",
        )}
      >
        <span>
          <span className="block text-[10px] font-medium uppercase opacity-70">Nomor</span>
          <span className="block text-2xl leading-none font-bold">#{order.order_no}</span>
        </span>
      </div>
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <p className="font-semibold">
          {ready
            ? delivery
              ? "Pesananmu sedang diantar!"
              : "Siap diambil! Sebutkan nomormu di konter."
            : delivery
              ? "Akan diantar ke lokasimu."
              : "Tunjukkan nomor ini saat mengambil."}
        </p>
        {!delivery && where && (
          <p className={clsx("flex gap-1", ready ? "text-white/90" : "text-muted")}>
            <MapPin className="mt-0.5 size-3.5 shrink-0" />
            <span className="line-clamp-2">{where}</span>
          </p>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          {!delivery && shop.latitude != null && shop.longitude != null && (
            <a
              href={googleMapsUrl(shop.latitude, shop.longitude)}
              target="_blank"
              rel="noreferrer"
              className={clsx(
                "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium",
                ready ? "bg-white/20 hover:bg-white/30" : "border border-line bg-white hover:border-brand-500",
              )}
            >
              <Navigation className="size-3.5" /> Petunjuk arah
            </a>
          )}
          {chat && (
            <a
              href={chat}
              target="_blank"
              rel="noreferrer"
              className={clsx(
                "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium",
                ready ? "bg-white/20 hover:bg-white/30" : "border border-line bg-white text-green-700 hover:border-green-600",
              )}
            >
              <MessageCircle className="size-3.5" /> Chat toko
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
