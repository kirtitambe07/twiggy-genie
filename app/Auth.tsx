"use client";
import { useState } from "react";

const field = "w-full rounded-xl border border-orange-200 bg-white px-3 py-2 outline-orange-500";

export default function Auth({ onToken }: { onToken: (t: string) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [f, setF] = useState({ email: "", password: "", address: "", city: "Pune", diet: "veg", allergens: "", budget: "500" });
  const [error, setError] = useState("");
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function submit() {
    setError("");
    const res = await fetch("/api/auth", { method: "POST", body: JSON.stringify({ ...f, mode,
      allergens: f.allergens.split(",").map(a => a.trim()).filter(Boolean), budget: Number(f.budget) }) });
    const data = await res.json();
    if (res.ok) onToken(data.token); else setError(data.error);
  }

  return (
    <div className="mx-auto mb-4 max-w-sm space-y-3 rounded-2xl border border-orange-100 bg-white p-4 shadow-sm">
      <p className="font-semibold">{mode === "login" ? "Log in" : "Create your account"}</p>
      <input className={field} type="email" placeholder="Email" value={f.email} onChange={set("email")} />
      <input className={field} type="password" placeholder="Password (8+ characters)" value={f.password} onChange={set("password")} />
      {mode === "signup" && <>
        <input className={field} placeholder="Delivery address" value={f.address} onChange={set("address")} />
        <select aria-label="City" className={field} value={f.city} onChange={set("city")}>
          {["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"].map(c => <option key={c}>{c}</option>)}
        </select>
        <select aria-label="Diet" className={field} value={f.diet} onChange={set("diet")}>
          {["veg", "jain", "eggetarian", "nonveg"].map(d => <option key={d}>{d}</option>)}
        </select>
        <input className={field} placeholder="Allergies, e.g. peanut, dairy" value={f.allergens} onChange={set("allergens")} />
        <input aria-label="Budget" className={field} type="number" value={f.budget} onChange={set("budget")} />
      </>}
      <button className="w-full rounded-xl bg-orange-500 px-4 py-2 font-semibold text-white" onClick={submit}>
        {mode === "login" ? "Log in" : "Sign up"}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="text-sm text-orange-600 underline" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
        {mode === "login" ? "New here? Sign up" : "Have an account? Log in"}
      </button>
    </div>
  );
}
