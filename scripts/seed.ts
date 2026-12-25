// scripts/seed.ts : creates the tables and loads the dataset
import { neon } from "@neondatabase/serverless";
import { readFileSync } from "fs";

const sql = neon(process.env.DATABASE_URL!);
const load = (name: string) => readFileSync(`data/${name}.json`, "utf8");

const tables = [
  `create table if not exists restaurants (
    id text primary key, name text, city text, cuisine text, description text,
    lat float8, lng float8, rating float8, open_hours text, is_open boolean, price_band int)`,
  `create table if not exists dishes (
    id text primary key, restaurant_id text references restaurants(id), name text,
    veg_type text, jain_friendly boolean, spice_level int, allergens text[],
    price int, prep_minutes int, rating float8)`,
  `create table if not exists users (
    id uuid primary key default gen_random_uuid(), email text unique, password_hash text,
    diet text not null, allergens text[] not null default '{}', city text not null,
    address text, lat float8, lng float8, budget int not null default 500)`,
  `create table if not exists tokens (
    token_hash text primary key, user_id uuid references users(id) on delete cascade)`,
  `create table if not exists carts (
    user_id uuid primary key references users(id) on delete cascade,
    restaurant_id text, items jsonb not null default '[]')`,
  `create table if not exists confirmations (
    id uuid primary key, user_id uuid references users(id) on delete cascade,
    cart_hash text, expires_at timestamptz, needs_high_value_ok boolean)`,
  `create table if not exists orders (
    id uuid primary key default gen_random_uuid(), user_id uuid references users(id) on delete cascade,
    restaurant_id text, items jsonb, total int,
    placed_at timestamptz default now(), cancelled_at timestamptz)`,
];

async function main() {
  for (const t of tables) await sql.query(t);

  // Insert a whole JSON file in one query. Running again skips existing rows.
  for (const name of ["restaurants", "dishes"]) {
    await sql.query(
      `insert into ${name} select * from jsonb_populate_recordset(null::${name}, $1::jsonb)
       on conflict (id) do nothing`,
      [load(name)]
    );
    const [row] = await sql.query(`select count(*) from ${name}`);
    console.log(name, row.count);
  }
}

main();
