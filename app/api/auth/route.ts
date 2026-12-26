// app/api/auth/route.ts : sign up and log in
import { createHash, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { sql } from "@/lib/db";
import { norm } from "@/lib/rules";

const Login = z.object({ email: z.email().toLowerCase(), password: z.string().min(8).max(72) });
const Signup = Login.extend({
  address: z.string().min(5), city: z.string(), diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()), budget: z.number().int().positive(),
});
const fail = (error: string, status = 400) => Response.json({ error }, { status });

async function issueToken(userId: string) {
  const token = randomBytes(32).toString("hex");
  const hash = createHash("sha256").update(token).digest("hex");
  await sql`insert into tokens (token_hash, user_id) values (${hash}, ${userId})`;
  return Response.json({ token });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (body?.mode === "login") {
    const p = Login.safeParse(body);
    if (!p.success) return fail("wrong email or password", 401);
    const [u] = await sql`select id, password_hash from users where email = ${p.data.email}`;
    const ok = u && (await bcrypt.compare(p.data.password, u.password_hash));
    return ok ? issueToken(u.id) : fail("wrong email or password", 401);
  }
  const p = Signup.safeParse(body);
  if (!p.success) return fail("check your details (password needs 8+ characters)");
  const d = p.data;
  const [c] = await sql`select city, avg(lat) as lat, avg(lng) as lng from restaurants
    where city = ${d.city} group by city`;
  if (!c) return fail("city not served");
  const [user] = await sql`insert into users (email, password_hash, address, diet, allergens, city, lat, lng, budget)
    values (${d.email}, ${await bcrypt.hash(d.password, 10)}, ${d.address}, ${d.diet}, ${d.allergens.map(norm)},
      ${c.city}, ${c.lat}, ${c.lng}, ${d.budget})
    on conflict (email) do nothing returning id`;
  return user ? issueToken(user.id) : fail("this email is already registered", 409);
}
