// app/api/eval/token/route.ts : creates a test user and returns a bearer token
import { createHash, randomBytes } from "crypto";
import { z } from "zod";
import { sql } from "@/lib/db";
import { norm } from "@/lib/rules";

const Profile = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).default([]),
  city: z.string(),
  budget: z.number().int().positive().default(500),
});

export async function POST(req: Request) {
  const parsed = Profile.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid profile" }, { status: 400 });
  const p = parsed.data;

  // The user's address is the centre of the city's restaurants.
  const [c] = await sql`select city, avg(lat) as lat, avg(lng) as lng from restaurants
    where lower(city) = lower(${p.city}) group by city`;
  if (!c) return Response.json({ error: "city not served" }, { status: 400 });

  const [user] = await sql`insert into users (diet, allergens, city, lat, lng, budget)
    values (${p.diet}, ${p.allergens.map(norm)}, ${c.city}, ${c.lat}, ${c.lng}, ${p.budget})
    returning id`;

  // Only the hash is stored, so a database leak does not reveal tokens.
  const token = randomBytes(32).toString("hex");
  const hash = createHash("sha256").update(token).digest("hex");
  await sql`insert into tokens (token_hash, user_id) values (${hash}, ${user.id})`;

  return Response.json({ token });
}
