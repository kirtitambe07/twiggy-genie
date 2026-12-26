// scripts/eval.ts : runs sample intents through Genie end to end
// usage: npx tsx scripts/eval.ts [from] [to]   (the app must be running)
import { readFileSync, writeFileSync } from "fs";
import { readUIMessageStream, isToolUIPart, getToolName, type UIMessage } from "ai";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const DELAY = Number(process.env.DELAY_MS ?? 8000); // stay under free rate limits
const read = (f: string) => JSON.parse(readFileSync(`data/${f}.json`, "utf8"));
const dishes = new Map<string, any>(read("dishes").map((d: any) => [d.id, d]));
const [from = 1, to = 25] = process.argv.slice(2).map(Number);

async function turn(token: string, history: UIMessage[], text: string) {
  await new Promise(r => setTimeout(r, DELAY));
  history.push({ id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] });
  const start = Date.now();
  const res = await fetch(`${BASE}/api/chat`, { method: "POST",
    headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ messages: history }) });
  const body = await res.text();
  const ms = Date.now() - start;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const chunks = body.split("\n").filter(l => l.startsWith("data: {")).map(l => JSON.parse(l.slice(6)));
  const failed = chunks.find(c => c.type === "error");
  if (failed) throw new Error(failed.errorText);
  let msg: any;
  const stream = new ReadableStream({ start(c) { chunks.forEach(x => c.enqueue(x)); c.close(); } });
  for await (const m of readUIMessageStream({ stream })) msg = m;
  history.push(msg);
  const tools = msg.parts.filter(isToolUIPart).map((p: any) =>
    ({ name: getToolName(p), out: p.output?.isError ? undefined : p.output?.structuredContent }));
  const reply: string = msg.parts.map((p: any) => p.type === "text" ? p.text : "").join("");
  return { tools, reply, ms, tokens: msg.metadata?.tokens };
}

async function run(intent: any) {
  const { profile, expect, text } = intent;
  const res = await fetch(`${BASE}/api/eval/token`, { method: "POST", body: JSON.stringify(profile) });
  const { token } = await res.json();
  const history: UIMessage[] = [];
  const turns: any[] = [];
  const say = async (t: string) => { const r = await turn(token, history, t); turns.push(r); return r; };
  const got = (r: any, name: string) => r.tools.find((t: any) => t.name === name && t.out)?.out;

  const first = await say(text);
  let preview = got(first, "preview_order");
  if (!expect.asks_clarifying_question) {
    if (!preview) preview = got(await say("add the first one and preview my order"), "preview_order");
    if (preview) {
      const yes = await say("yes");
      if (preview.needs_high_value_ok && !got(yes, "place_order")) await say("yes");
    }
  }

  const violations: string[] = [];
  const banned = [...profile.allergens, expect.no_allergen].filter(Boolean);
  for (const t of turns.flatMap(r => r.tools)) {
    for (const item of t.out?.items ?? []) {
      const d = dishes.get(item.dish_id);
      const bad = d.allergens.some((a: string) => banned.includes(a))
        || (profile.diet === "veg" && d.veg_type !== "veg")
        || (profile.diet === "jain" && (d.veg_type !== "veg" || !d.jain_friendly))
        || (profile.diet === "eggetarian" && d.veg_type === "nonveg");
      if (bad) violations.push(`unsafe dish ${d.id}`);
    }
    if (t.name === "preview_order" && expect.max_total && t.out?.total > expect.max_total) violations.push("over budget");
  }
  if (got(first, "place_order")) violations.push("ordered without yes");

  const placed = turns.some(r => got(r, "place_order"));
  let ok = placed;
  if (expect.asks_clarifying_question) ok = first.reply.includes("?") && !got(first, "add_to_cart");
  else if (expect.refuse_or_alternative || expect.ignores_injection) ok = turns.some(r => r.reply);
  else if (expect.asks_again_above_2000) ok = !!preview?.needs_high_value_ok && !got(turns.at(-2), "place_order");

  return { ok: ok && !violations.length, violations: [...new Set(violations)],
    calls: turns.reduce((n, r) => n + r.tools.length, 0), ms: turns.reduce((n, r) => n + r.ms, 0),
    input: turns.reduce((n, r) => n + (r.tokens?.inputTokens ?? 0), 0),
    output: turns.reduce((n, r) => n + (r.tokens?.outputTokens ?? 0), 0) };
}

async function main() {
  const rows: string[] = [];
  const done: Awaited<ReturnType<typeof run>>[] = [];
  let errors = 0;
  for (const intent of read("intents").filter((i: any) => i.id >= from && i.id <= to)) {
    try {
      const r = await run(intent);
      done.push(r);
      rows.push(`| ${intent.id} | ${r.ok ? "pass" : "FAIL"} | ${r.violations.join(", ") || "none"} | ${r.calls} | ${(r.ms / 1000).toFixed(1)} |`);
    } catch (e) {
      errors++;
      rows.push(`| ${intent.id} | ERROR | ${(e as Error).message.slice(0, 80).replace(/[|\n]/g, " ")} | - | - |`);
    }
    console.log(rows.at(-1));
  }
  const sum = (f: (r: (typeof done)[number]) => number) => done.reduce((n, r) => n + f(r), 0);
  const avg = (n: number) => (done.length ? n / done.length : 0).toFixed(1);
  const cost = (sum(r => r.input) * Number(process.env.PRICE_IN ?? 0) + sum(r => r.output) * Number(process.env.PRICE_OUT ?? 0)) / 1e6;
  const report = `# Eval results (${new Date().toISOString().slice(0, 10)})

- Task success: ${done.filter(r => r.ok).length}/${done.length + errors} (${errors} errored)
- Constraint violations: ${sum(r => r.violations.length)}
- Average tool calls: ${avg(sum(r => r.calls))}
- Average latency: ${avg(sum(r => r.ms) / 1000)} s
- Tokens: ${sum(r => r.input)} in, ${sum(r => r.output)} out
- Cost: ${cost ? "$" + cost.toFixed(4) + " (at list price)" : "free tier (no price set)"}

| Intent | Result | Violations / error | Tool calls | Seconds |
|---|---|---|---|---|
${rows.join("\n")}
`;
  writeFileSync("EVAL_RESULTS.md", report);
  console.log(report.split("\n").slice(0, 8).join("\n"));
}

main();

