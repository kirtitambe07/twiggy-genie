// lib/rules.ts : every safety decision lives here. No LLM, no database.
import { createHash, randomUUID } from "crypto";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type Dish = {
  id: string; restaurant_id: string; name: string; veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean; allergens: string[]; price: number; prep_minutes: number;
};
export type Restaurant = { id: string; city: string; lat: number; lng: number; is_open: boolean; open_hours: string };
export type User = { id: string; diet: Diet; allergens: string[]; city: string; lat: number; lng: number; budget: number };
export type Line = { dish: Dish; qty: number };

// "Peanuts" -> "peanut", "tree nuts" -> "tree_nut"
export const norm = (a: string) => a.trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/s$/, "");

export function dietOk(diet: Diet, d: Dish) {
  if (diet === "nonveg") return true;
  if (diet === "eggetarian") return d.veg_type !== "nonveg";
  if (diet === "jain") return d.veg_type === "veg" && d.jain_friendly;
  return d.veg_type === "veg";
}

// Returns reasons for blocking. Empty list = safe.
export function violations(u: User, d: Dish, extraAllergens: string[] = []) {
  const avoid = new Set([...u.allergens, ...extraAllergens].map(norm));
  const out = d.allergens.map(norm).filter(a => avoid.has(a)).map(a => `contains ${a}`);
  if (!dietOk(u.diet, d)) out.push(`not allowed in a ${u.diet} diet`);
  return out;
}

export function isOpen(r: Restaurant, now = new Date()) {
  if (!r.is_open) return false;
  const t = process.env.DEMO_TIME || new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const [from, to] = r.open_hours.split("-");
  return from < to ? t >= from && t < to : t >= from || t < to; // handles 18:00-02:00
}

export function etaMinutes(u: User, r: Restaurant, prep: number) {
  const rad = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(rad(r.lat - u.lat) / 2) ** 2 +
    Math.cos(rad(u.lat)) * Math.cos(rad(r.lat)) * Math.sin(rad(r.lng - u.lng) / 2) ** 2;
  const km = 12742 * Math.asin(Math.sqrt(h));
  return Math.ceil(prep + (km / 20) * 60); // assumption: 20 km/h
}

export const total = (lines: Line[]) => lines.reduce((s, l) => s + l.dish.price * l.qty, 0);

// Changes if anything in the cart changes, so an old confirmation stops working.
export const cartHash = (lines: Line[]) =>
  createHash("sha256")
    .update(lines.map(l => `${l.dish.id}:${l.qty}:${l.dish.price}`).sort().join("|"))
    .digest("hex");

// Run in preview_order AND again in place_order.
export function checkCart(u: User, r: Restaurant, lines: Line[]) {
  const errors: string[] = [];
  if (!lines.length) errors.push("cart is empty");
  if (!isOpen(r)) errors.push("restaurant is closed");
  if (r.city !== u.city) errors.push("restaurant does not deliver to your city");
  for (const l of lines) {
    if (l.dish.restaurant_id !== r.id) errors.push(`${l.dish.name}: different restaurant`);
    if (!Number.isInteger(l.qty) || l.qty < 1) errors.push(`${l.dish.name}: bad quantity`);
    violations(u, l.dish).forEach(v => errors.push(`${l.dish.name}: ${v}`));
  }
  return errors;
}

export const newConfirmation = (u: User, lines: Line[]) => ({
  id: randomUUID(),
  user_id: u.id,
  cart_hash: cartHash(lines),
  expires_at: new Date(Date.now() + 5 * 60_000),
  needs_high_value_ok: total(lines) > 2000,
});

export type Confirmation = ReturnType<typeof newConfirmation>;

export function confirmationError(c: Confirmation | undefined, u: User, lines: Line[], highValueOk = false) {
  if (!c || c.user_id !== u.id) return "invalid confirmation id";
  if (c.expires_at < new Date()) return "confirmation expired, preview again";
  if (c.cart_hash !== cartHash(lines)) return "cart changed, preview again";
  if (c.needs_high_value_ok && !highValueOk) return "order is above ₹2000, ask the user again";
  return null;
}

