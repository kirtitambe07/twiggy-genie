// Commerce API over HTTP. Same logic and safety rules as the MCP tools.
import { createHash } from "crypto";
import { z } from "zod";
import { sql } from "@/lib/db";
import * as shop from "@/lib/commerce";
import type { User } from "@/lib/rules";

type Ctx = { params: Promise<{ action: string }> };

const num = z.coerce.number().optional();
const allergens = z.array(z.string()).optional();
const Search = z.object({ query: z.string().optional(), cuisine: z.string().optional(),
  veg_only: z.stringbool().optional(), max_price: num, min_rating: num, max_eta: num });
const Item = z.object({ dish_id: z.string(), qty: z.number().int().min(0).max(50), exclude_allergens: allergens });
const Preview = z.object({ max_total: z.number().optional(), exclude_allergens: allergens });
const Place = z.object({ confirmation_id: z.string(), high_value_ok: z.boolean().optional() });
const Order = z.object({ order_id: z.string() });

// The user always comes from the bearer token.
async function userFrom(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return undefined;
  const hash = createHash("sha256").update(token).digest("hex");
  const [u] = await sql`select u.* from users u join tokens t on t.user_id = u.id where t.token_hash = ${hash}`;
  return u as User | undefined;
}

async function handle(req: Request, run: (u: User) => Promise<unknown>) {
  const user = await userFrom(req);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    return Response.json(await run(user));
  } catch (e) {
    const error = e instanceof z.ZodError ? "invalid input" : (e as Error).message;
    return Response.json({ error }, { status: 400 });
  }
}

export async function GET(req: Request, { params }: Ctx) {
  const { action } = await params;
  const q = Object.fromEntries(new URL(req.url).searchParams);
  return handle(req, async u => {
    if (action === "search") return shop.search(u, Search.parse(q));
    if (action === "menu") return shop.menu(u, z.string().parse(q.restaurant_id));
    if (action === "cart") return shop.viewCart(u);
    if (action === "order") return shop.track(u, Order.parse(q).order_id);
    throw new Error("unknown action");
  });
}

export async function POST(req: Request, { params }: Ctx) {
  const { action } = await params;
  const body = await req.json().catch(() => ({}));
  return handle(req, async u => {
    if (action === "cart") {
      const i = Item.parse(body);
      return shop.addToCart(u, i.dish_id, i.qty, i.exclude_allergens);
    }
    if (action === "preview") {
      const p = Preview.parse(body);
      return shop.preview(u, p.max_total, p.exclude_allergens);
    }
    if (action === "place") {
      const p = Place.parse(body);
      return shop.placeOrder(u, p.confirmation_id, p.high_value_ok);
    }
    if (action === "cancel") return shop.cancel(u, Order.parse(body).order_id);
    throw new Error("unknown action");
  });
}
