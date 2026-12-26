"use client";
import { useState } from "react";
import Auth from "./Auth";
import Voice from "./Voice";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart, getToolName } from "ai";

const box = "rounded-2xl border border-orange-100 bg-white p-4 shadow-sm";
const field = "w-full rounded-xl border border-orange-200 bg-white px-3 py-2 outline-orange-500";
const button = "rounded-xl bg-orange-500 px-4 py-2 font-semibold text-white disabled:opacity-50";

export default function Home() {
  const [token, setToken] = useState("");
  return (
    <main className="min-h-screen bg-orange-50 p-4 text-stone-900">
      <h1 className="mx-auto mb-4 max-w-5xl text-2xl font-bold">Twiggy <span className="text-orange-500">Genie</span></h1>
      {token ? <Chat token={token} /> : <><Auth onToken={setToken} /><Start onToken={setToken} /></>}
    </main>
  );
}

function Start({ onToken }: { onToken: (t: string) => void }) {
  const [p, setP] = useState({ diet: "veg", allergens: "", city: "Pune", budget: "500" });
  const [error, setError] = useState("");
  async function start() {
    const res = await fetch("/api/eval/token", { method: "POST", body: JSON.stringify({ ...p,
      allergens: p.allergens.split(",").map(a => a.trim()).filter(Boolean), budget: Number(p.budget) }) });
    const data = await res.json();
    if (res.ok) onToken(data.token); else setError(data.error);
  }
  const set = (key: string) => (e: { target: { value: string } }) => setP({ ...p, [key]: e.target.value });
  return (
    <div className={`${box} mx-auto max-w-sm space-y-3`}>
      <p className="font-semibold">Try the demo: tell Genie about you</p>
      <select aria-label="Diet" className={field} value={p.diet} onChange={set("diet")}>
        {["veg", "jain", "eggetarian", "nonveg"].map(d => <option key={d}>{d}</option>)}
      </select>
      <select aria-label="City" className={field} value={p.city} onChange={set("city")}>
        {["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"].map(c => <option key={c}>{c}</option>)}
      </select>
      <input className={field} placeholder="Allergies, e.g. peanut, dairy" value={p.allergens} onChange={set("allergens")} />
      <input aria-label="Budget" className={field} type="number" value={p.budget} onChange={set("budget")} />
      <button className={`${button} w-full`} onClick={start}>Start ordering</button>
      {error && <p className="text-red-600">{error}</p>}
    </div>
  );
}

function Chat({ token }: { token: string }) {
  const [text, setText] = useState("");
  const [transport] = useState(() => new DefaultChatTransport({ headers: { Authorization: `Bearer ${token}` } }));
  const { messages, sendMessage, status, error } = useChat({ transport });
  const busy = status === "submitted" || status === "streaming";

  // The cart panel shows the latest tool results.
  let cart: any, order: any;
  for (const m of messages) for (const p of m.parts) {
    if (!isToolUIPart(p) || p.state !== "output-available") continue;
    const data = (p.output as any)?.structuredContent;
    if (data?.items) cart = data;
    if (data?.order_id) { order = data; cart = undefined; }
  }
  const send = (t: string) => { if (t.trim() && !busy) { sendMessage({ text: t }); setText(""); } };

  return (
    <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-[1fr_20rem]">
      <section className={`${box} flex h-[75vh] flex-col`}>
        <div className="flex-1 space-y-3 overflow-y-auto">
          {!messages.length && <p className="text-stone-500">Try: “something spicy under ₹300 in 30 minutes”</p>}
          {messages.map(m => (
            <div key={m.id} className={m.role === "user" ? "text-right" : ""}>
              {m.parts.map((p, i) => p.type === "text" ? (
                <p key={i} className={`my-1 inline-block whitespace-pre-wrap rounded-2xl px-4 py-2 text-left ${m.role === "user" ? "bg-orange-500 text-white" : "bg-stone-100"}`}>{p.text}</p>
              ) : isToolUIPart(p) ? (
                <details key={i} className="my-1 text-xs text-stone-500">
                  <summary>🔧 {getToolName(p)} {p.state === "output-available" ? "✓" : "…"}</summary>
                  <pre className="max-h-40 overflow-auto">{JSON.stringify(p.input)}</pre>
                </details>
              ) : null)}
            </div>
          ))}
          {error && <p className="text-red-600">Something went wrong. Please try again.</p>}
        </div>
        <div className="mt-3 flex gap-2">
          <input className={field} value={text} placeholder="What are you craving?"
            onChange={e => setText(e.target.value)} onKeyDown={e => e.key === "Enter" && send(text)} />
          <button className={button} disabled={busy} onClick={() => send(text)}>Send</button><Voice onText={send} disabled={busy} reply={busy || messages.at(-1)?.role !== "assistant" ? "" : messages.at(-1)!.parts.map(p => p.type === "text" ? p.text : "").join("")} />
        </div>
      </section>
      <aside className={`${box} h-fit space-y-2`}>
        <h2 className="font-bold">Your cart</h2>
        {!cart?.items.length && <p className="text-sm text-stone-500">Nothing here yet.</p>}
        {cart?.items.map((i: any) => (
          <p key={i.dish_id} className="flex justify-between gap-2 text-sm"><span>{i.qty} × {i.name}</span><span>₹{i.price * i.qty}</span></p>
        ))}
        {!!cart?.items.length && <p className="flex justify-between border-t pt-2 font-semibold"><span>Total</span><span>₹{cart.total}</span></p>}
        {cart?.confirmation_id && (
          <>
            <p className="rounded-xl bg-green-50 p-2 text-sm text-green-800">🛡 Safety receipt: diet ✓ allergens ✓ restaurant open ✓ {cart.eta_minutes} min</p>
            <button className={`${button} w-full`} disabled={busy} onClick={() => send("yes")}>Yes, place order</button>
          </>
        )}
        {order && <p className="rounded-xl bg-orange-100 p-2 text-sm">Order ₹{order.total}: <b>{order.status}</b></p>}
      </aside>
    </div>
  );
}


