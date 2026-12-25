// app/mcp/route.ts : the MCP server at /mcp
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { createHash } from "crypto";
import { z } from "zod";
import { sql } from "@/lib/db";
import * as shop from "@/lib/commerce";
import type { User } from "@/lib/rules";

const s = z.string(), n = z.number(), allergens = z.array(s).optional();
const item = z.object({ dish_id: s, name: s, qty: n, price: n });
const cart = { items: z.array(item), total: n };
const order = { order_id: s, total: n, status: s };

const handler = createMcpHandler(server => {
  function tool<I extends z.ZodRawShape>(name: string, description: string, input: I,
    output: z.ZodRawShape, run: (u: User, a: z.infer<z.ZodObject<I>>) => Promise<object>) {
    server.registerTool(name, { description, inputSchema: z.object(input), outputSchema: z.object(output) },
      (async (args: any, ctx: any) => {
        try {
          const u = ctx.http?.authInfo?.extra?.user as User; // always from the token
          const data = (await run(u, args)) as Record<string, unknown>;
          return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data };
        } catch (e) {
          return { content: [{ type: "text" as const, text: (e as Error).message }], isError: true };
        }
      }) as any);
  }

  tool("search_restaurants", "Find safe dishes from open restaurants in the user's city",
    { query: s.optional(), cuisine: s.optional(), veg_only: z.boolean().optional(), max_price: n.optional(),
      min_rating: n.optional(), max_eta: n.optional(), exclude_allergens: allergens },
    { results: z.array(z.object({ dish_id: s, name: s, restaurant_id: s, restaurant: s, price: n,
      rating: n, spice_level: n, eta_minutes: n })) },
    async (u, a) => ({ results: await shop.search(u, a) }));
  tool("get_menu", "Menu of one restaurant. 'blocked' lists why a dish is unsafe for this user",
    { restaurant_id: s },
    { restaurant: s, open: z.boolean(), dishes: z.array(z.object({ dish_id: s, name: s, price: n,
      spice_level: n, blocked: z.array(s) })) },
    (u, a) => shop.menu(u, a.restaurant_id));
  tool("add_to_cart", "Set the quantity of a dish (0 removes it)",
    { dish_id: s, qty: n.int().min(0).max(50).default(1), exclude_allergens: allergens }, cart,
    (u, a) => shop.addToCart(u, a.dish_id, a.qty, a.exclude_allergens));
  tool("view_cart", "Show the cart", {}, cart, u => shop.viewCart(u));
  tool("preview_order", "Check the cart and get a confirmation id. Show this to the user and wait for yes",
    { max_total: n.optional(), exclude_allergens: allergens },
    { ...cart, confirmation_id: s, restaurant: s, eta_minutes: n, needs_high_value_ok: z.boolean(),
      over_default_budget: z.boolean() },
    (u, a) => shop.preview(u, a.max_total, a.exclude_allergens));
  tool("place_order", "Place the previewed order, only after the user says yes. Set high_value_ok only after asking again about orders above ₹2000",
    { confirmation_id: s, high_value_ok: z.boolean().optional() }, order,
    (u, a) => shop.placeOrder(u, a.confirmation_id, a.high_value_ok));
  tool("track_order", "Order status", { order_id: s }, order, (u, a) => shop.track(u, a.order_id));
  tool("cancel_order", "Cancel an order that is not yet being prepared", { order_id: s }, order,
    (u, a) => shop.cancel(u, a.order_id));
});

const auth = withMcpAuth(handler, async (_req, token) => {
  if (!token) return undefined;
  const hash = createHash("sha256").update(token).digest("hex");
  const [user] = await sql`select u.* from users u join tokens t on t.user_id = u.id where t.token_hash = ${hash}`;
  return user ? { token, clientId: user.id, scopes: [], extra: { user } } : undefined;
}, { required: true });

export { auth as GET, auth as POST, auth as DELETE };
