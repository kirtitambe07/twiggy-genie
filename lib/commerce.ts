// lib/commerce.ts : database work. Safety decisions come from rules.ts.
import { sql } from "@/lib/db";
import * as rules from "@/lib/rules";
import type { User, Line } from "@/lib/rules";

export type Filters = { query?: string; cuisine?: string; veg_only?: boolean; max_price?: number;
  min_rating?: number; max_eta?: number; exclude_allergens?: string[] };

async function getRestaurant(id: string): Promise<any> {
  const [r] = await sql`select id, name, city, lat, lng, is_open, open_hours from restaurants where id = ${id}`;
  if (!r) throw new Error("restaurant not found");
  return r; // description is never selected, so injected text cannot reach the LLM
}

export async function search(u: User, f: Filters) {
  const rows = await sql`select d.*, r.name as restaurant, r.cuisine, r.city, r.lat, r.lng, r.is_open, r.open_hours
    from dishes d join restaurants r on r.id = d.restaurant_id where r.city = ${u.city}`;
  const has = (text: string, part?: string) => !part || text.toLowerCase().includes(part.toLowerCase());
  return rows
    .filter((d: any) => rules.isOpen(d) && !rules.violations(u, d, f.exclude_allergens).length
      && has(d.name + " " + d.restaurant, f.query) && has(d.cuisine, f.cuisine) && (!f.veg_only || d.veg_type === "veg")
      && d.price <= (f.max_price ?? Infinity) && d.rating >= (f.min_rating ?? 0))
    .map((d: any) => ({ dish_id: d.id, name: d.name, restaurant_id: d.restaurant_id, restaurant: d.restaurant,
      price: d.price, rating: d.rating, spice_level: d.spice_level, eta_minutes: rules.etaMinutes(u, d, d.prep_minutes) }))
    .filter(d => d.eta_minutes <= (f.max_eta ?? Infinity))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 10);
}

export async function menu(u: User, restaurantId: string) {
  const r = await getRestaurant(restaurantId);
  const rows: any[] = await sql`select * from dishes where restaurant_id = ${restaurantId} order by id`;
  return { restaurant: r.name, open: rules.isOpen(r), dishes: rows.map(d => ({
    dish_id: d.id, name: d.name, price: d.price, spice_level: d.spice_level,
    blocked: rules.violations(u, d) })) };
}

async function cartLines(u: User): Promise<Line[]> {
  const [c] = await sql`select items from carts where user_id = ${u.id}`;
  const items: { dish_id: string; qty: number }[] = c?.items ?? [];
  const dishes: any[] = await sql`select * from dishes where id = any(${items.map(i => i.dish_id)})`;
  return items.map(i => ({ dish: dishes.find(d => d.id === i.dish_id), qty: i.qty }));
}

export async function viewCart(u: User) {
  const lines = await cartLines(u);
  return { items: lines.map(l => ({ dish_id: l.dish.id, name: l.dish.name, qty: l.qty, price: l.dish.price })),
    total: rules.total(lines) };
}

// qty replaces the old quantity ("make it two"). qty 0 removes the dish.
export async function addToCart(u: User, dishId: string, qty: number, exclude: string[] = []) {
  const [dish]: any[] = await sql`select * from dishes where id = ${dishId}`;
  if (!dish) throw new Error("dish not found");
  const lines = (await cartLines(u)).filter(l => l.dish.id !== dishId);
  if (qty > 0) {
    const bad = rules.violations(u, dish, exclude);
    if (bad.length) throw new Error(`blocked: ${bad.join(", ")}`);
    const r = await getRestaurant(dish.restaurant_id);
    if (!rules.isOpen(r) || r.city !== u.city) throw new Error("restaurant is closed or outside your city");
    if (lines.some(l => l.dish.restaurant_id !== r.id))
      throw new Error("cart has another restaurant; set those dishes to qty 0 first");
    lines.push({ dish, qty });
  }
  const items = JSON.stringify(lines.map(l => ({ dish_id: l.dish.id, qty: l.qty })));
  await sql`insert into carts (user_id, items) values (${u.id}, ${items}::jsonb)
    on conflict (user_id) do update set items = excluded.items`;
  return viewCart(u);
}

export async function preview(u: User, maxTotal?: number, exclude: string[] = []) {
  const lines = await cartLines(u);
  if (!lines.length) throw new Error("cart is empty");
  const r = await getRestaurant(lines[0].dish.restaurant_id);
  const errors = rules.checkCart(u, r, lines);
  lines.forEach(l => rules.violations(u, l.dish, exclude).forEach(v => errors.push(`${l.dish.name}: ${v}`)));
  const total = rules.total(lines);
  if (maxTotal && total > maxTotal) errors.push(`total ₹${total} is above ₹${maxTotal}`);
  if (errors.length) throw new Error(errors.join("; "));
  const c = rules.newConfirmation(u, lines);
  await sql`insert into confirmations (id, user_id, cart_hash, expires_at, needs_high_value_ok)
    values (${c.id}, ${u.id}, ${c.cart_hash}, ${c.expires_at.toISOString()}, ${c.needs_high_value_ok})`;
  return { confirmation_id: c.id, ...(await viewCart(u)), restaurant: r.name,
    eta_minutes: rules.etaMinutes(u, r, Math.max(...lines.map(l => l.dish.prep_minutes))),
    needs_high_value_ok: c.needs_high_value_ok, over_default_budget: total > u.budget };
}

export async function placeOrder(u: User, id: string, highValueOk = false) {
  const [c]: any[] = await sql`select * from confirmations where id::text = ${id} and user_id = ${u.id}`;
  const lines = await cartLines(u);
  const error = rules.confirmationError(c, u, lines, highValueOk);
  if (error) throw new Error(error);
  const r = await getRestaurant(lines[0].dish.restaurant_id);
  const errors = rules.checkCart(u, r, lines);
  if (errors.length) throw new Error(errors.join("; "));
  const used = await sql`delete from confirmations where id = ${c.id} returning id`;
  if (!used.length) throw new Error("confirmation already used");
  const [o] = await sql`insert into orders (user_id, restaurant_id, items, total)
    values (${u.id}, ${r.id}, ${JSON.stringify((await viewCart(u)).items)}::jsonb, ${rules.total(lines)}) returning id`;
  await sql`delete from carts where user_id = ${u.id}`;
  return track(u, o.id);
}

export async function track(u: User, orderId: string) {
  const [o]: any[] = await sql`select * from orders where id::text = ${orderId} and user_id = ${u.id}`;
  if (!o) throw new Error("order not found");
  const steps = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
  // simulator: one step per minute
  const step = Math.max(0, Math.min(4, Math.floor((Date.now() - new Date(o.placed_at).getTime()) / 60_000)));
  return { order_id: o.id as string, total: o.total as number, status: o.cancelled_at ? "CANCELLED" : steps[step] };
}

export async function cancel(u: User, orderId: string) {
  const { status } = await track(u, orderId);
  if (status !== "PLACED" && status !== "ACCEPTED") throw new Error(`cannot cancel: order is ${status}`);
  await sql`update orders set cancelled_at = now() where id::text = ${orderId} and user_id = ${u.id}`;
  return track(u, orderId);
}


