// Stand-in data for the mock UI until pages read from Supabase.
import type { MenuItem, Tenant } from "./types";
import { dailySlots } from "./scheduling";

const base = {
  owner_id: "mock-owner",
  description: null,
  image_url: null,
  location: "Food Court, Ciputra University",
  open_time: "08:00",
  close_time: "17:00",
  slot_interval_minutes: 30,
  slot_quota: 10,
  lead_time_minutes: 30,
  delivery_fee: 5000,
  is_active: true,
  is_approved: true,
} satisfies Partial<Tenant>;

export const tenants: Tenant[] = [
  {
    ...base,
    id: "t1",
    slug: "local-bites-bistro",
    name: "Local Bites Bistro",
    cuisine: "Local Cuisine",
    description: "Home-style Indonesian plates, cooked fresh every cycle.",
    rating: 4.7,
    review_count: 312,
    offers_dine_in: true,
    offers_pickup: true,
    offers_delivery: true,
  },
  {
    ...base,
    id: "t2",
    slug: "pasta-villa",
    name: "Pasta Villa",
    cuisine: "Italian",
    rating: 4.8,
    review_count: 198,
    slot_interval_minutes: 15,
    slot_quota: 6,
    offers_dine_in: true,
    offers_pickup: true,
    offers_delivery: false,
  },
  {
    ...base,
    id: "t3",
    slug: "spice-route",
    name: "Spice Route",
    cuisine: "Indian Spices",
    rating: 4.5,
    review_count: 121,
    offers_dine_in: false,
    offers_pickup: true,
    offers_delivery: true,
  },
  {
    ...base,
    id: "t4",
    slug: "steak-house",
    name: "Steak House",
    cuisine: "Classic American",
    rating: 4.9,
    review_count: 87,
    slot_interval_minutes: 60,
    slot_quota: 4,
    open_time: "10:00",
    close_time: "20:00",
    offers_dine_in: true,
    offers_pickup: false,
    offers_delivery: false,
  },
  {
    ...base,
    id: "t5",
    slug: "bake-shop",
    name: "Bake Shop",
    cuisine: "Bakery & Coffee",
    rating: 4.6,
    review_count: 254,
    open_time: "07:00",
    close_time: "15:00",
    offers_dine_in: false,
    offers_pickup: true,
    offers_delivery: true,
  },
  {
    ...base,
    id: "t6",
    slug: "sushi-wave",
    name: "Sushi Wave",
    cuisine: "Japanese",
    rating: 4.8,
    review_count: 176,
    offers_dine_in: true,
    offers_pickup: true,
    offers_delivery: true,
  },
  {
    ...base,
    id: "t7",
    slug: "taqueria-el-sol",
    name: "Taqueria El Sol",
    cuisine: "Mexican",
    rating: 4.4,
    review_count: 93,
    offers_dine_in: false,
    offers_pickup: true,
    offers_delivery: false,
  },
  {
    ...base,
    id: "t8",
    slug: "warung-nusantara",
    name: "Warung Nusantara",
    cuisine: "Indonesian",
    rating: 4.7,
    review_count: 402,
    slot_quota: 15,
    offers_dine_in: true,
    offers_pickup: true,
    offers_delivery: true,
  },
];

const menuByTenant: Record<string, [string, string, number][]> = {
  t1: [
    ["Seafood Paella", "Saffron rice with prawns, squid and mussels", 45000],
    ["Artisanal Bread", "Sourdough loaf with garlic butter", 18000],
    ["Vegetable Curry", "Coconut curry with seasonal vegetables and rice", 28000],
    ["Gourmet Burger", "Beef patty, cheddar, caramelised onion", 42000],
    ["Nasi Goreng Spesial", "Fried rice, fried egg, chicken satay", 30000],
    ["Iced Lemon Tea", "Freshly brewed, lightly sweetened", 10000],
  ],
  t2: [
    ["Spaghetti Carbonara", "Egg yolk, pecorino, smoked beef", 38000],
    ["Penne Arrabbiata", "Spicy tomato sauce, basil", 32000],
    ["Lasagna", "Beef ragù, béchamel, mozzarella", 45000],
    ["Tiramisu", "Espresso-soaked ladyfingers", 25000],
  ],
  t3: [
    ["Butter Chicken", "Creamy tomato curry with basmati rice", 40000],
    ["Chicken Biryani", "Fragrant layered rice", 38000],
    ["Garlic Naan", "Fresh from the tandoor", 12000],
  ],
  t4: [
    ["Sirloin Steak", "200g, black pepper sauce, fries", 85000],
    ["Chicken Steak", "Grilled thigh, mushroom sauce", 45000],
    ["Mashed Potato", "Buttery side", 15000],
  ],
  t5: [
    ["Blueberry Muffin", "Baked this morning", 15000],
    ["Croissant", "Butter croissant", 18000],
    ["Iced Coffee Latte", "Double shot", 22000],
    ["Chocolate Cake", "Slice", 25000],
  ],
  t6: [
    ["Salmon Sushi Roll", "8 pcs", 42000],
    ["Chicken Teriyaki Rice Bowl", "With miso soup", 35000],
    ["Ramen Shoyu", "Soy broth, chashu, egg", 40000],
  ],
  t7: [
    ["Chicken Tacos", "3 pcs, salsa verde", 32000],
    ["Beef Burrito", "Rice, beans, cheese", 38000],
    ["Nachos", "Cheese sauce, jalapeño", 25000],
  ],
  t8: [
    ["Nasi Ayam Geprek", "Smashed fried chicken, sambal", 22000],
    ["Mie Goreng Jawa", "Javanese fried noodles", 20000],
    ["Soto Ayam", "Turmeric chicken soup with rice", 22000],
    ["Es Teh Manis", "Sweet iced tea", 5000],
  ],
};

export const menuItems: MenuItem[] = Object.entries(menuByTenant).flatMap(([tenantId, items]) =>
  items.map(([name, description, price], i) => ({
    id: `${tenantId}-m${i + 1}`,
    tenant_id: tenantId,
    name,
    description,
    price,
    image_url: null,
    is_available: true,
  })),
);

export function getTenant(slug: string) {
  return tenants.find((t) => t.slug === slug);
}

export function getMenu(tenantId: string) {
  return menuItems.filter((m) => m.tenant_id === tenantId);
}

/** Fake but stable booking counts so some slots render as full. */
export function mockBookings(tenant: Tenant): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const minutes of dailySlots(tenant)) {
    const seed = (minutes * 7 + tenant.id.charCodeAt(1) * 13) % 11;
    // lunch rush fills up
    const rush = minutes >= 11 * 60 + 30 && minutes <= 12 * 60 + 30;
    counts[minutes] = rush ? tenant.slot_quota : Math.min(seed, tenant.slot_quota);
  }
  return counts;
}
