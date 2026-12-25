# Twiggy Genie: build plan (deadline Sun 27 Dec, 11:59 PM IST)

## Stack: one app, one deploy
Next.js (TypeScript) + Neon Postgres + Vercel + Vercel AI SDK + Gemini or Groq.
MCP through the `mcp-handler` package and the official SDK (follow its README for your version).

## Architecture
```mermaid
flowchart LR
  UI[Genie chat + live cart] --> A[Agent /api/chat]
  C[Claude / Cursor / Inspector] -->|bearer token| M[/mcp/]
  A -->|same 8 tools| M
  M --> S[commerce services]
  S --> R[rules.ts guardrails]
  S --> DB[(Postgres)]
```

## Folders
    app/(auth)/login, signup     app/page.tsx (chat + cart)
    app/api/auth, chat, eval/token
    app/[transport]/route.ts     -> serves /mcp
    lib/db.ts  lib/rules.ts  lib/commerce.ts  lib/tools.ts
    scripts/seed.ts  scripts/eval.ts  tests/rules.test.ts

## Tables
- users(id, email, password_hash, diet, allergens[], city, address, lat, lng, budget)
- tokens(token_hash, user_id)
- restaurants, dishes (same fields and ids as the dataset)
- carts(user_id, restaurant_id, items jsonb)
- confirmations(id, user_id, cart_hash, expires_at, needs_high_value_ok)
- orders(id, user_id, items jsonb, total, placed_at, cancelled_at)

## Rules that win the hidden tests
1. Never return `description` from any tool. Injected text then never reaches the LLM.
2. No tool can change the delivery address.
3. Check diet and allergens in add_to_cart, preview_order and place_order.
4. place_order deletes the confirmation with `DELETE ... RETURNING`, so it works only once.
5. Every query filters by the user_id from the token, never one sent by the client.
6. In Genie, run place_order only if the user's latest message is "yes" after a preview.
7. Over ₹2000: place_order takes `high_value_ok`; Genie asks a second time before setting it.
8. A budget said in chat ("under 300") goes to search and preview as `max_total` and is checked in code.
9. Order status is calculated from the time since placed_at (no cron job needed).
10. Cancel only while PLACED or ACCEPTED.

## Innovation (do only after the mandatory items work)
1. **Safety Receipt**: each cart preview shows "No peanut ✓ Veg ✓ Under ₹300 ✓ 28 min ✓".
2. **Why not?**: show dishes that were blocked and the reason.
3. **Hinglish + voice**: browser Web Speech API for input and speech.

## UI
Two columns: chat (left), live cart and order tracker (right); cart becomes a bottom sheet on phones.
Warm off-white background, one orange accent, Plus Jakarta Sans, rounded cards, veg/non-veg dots,
spice chillies, tool calls as small collapsible chips, a 5-step status bar.

## Schedule
**Fri 25:** repo, Next.js, Neon, seed, signup/login, /api/eval/token, rules.ts + tests. Deploy tonight.
**Sat 26:** commerce.ts, 8 MCP tools, test in MCP Inspector, agent, chat UI and cart. Deploy.
**Sun 27:** eval script (25+ intents), fix failures, README, ARCHITECTURE.md, 1 bonus. Submit by 8 PM.

## README checklist
Setup, .env.example, test logins, how to get a test token, feature status, eval results, AI usage log
(write honestly what Claude and Anti-gravity helped with). Commit after every working step. No secrets.

## Walkthrough answers to understand
- Why is the confirmation id in code? An LLM can be tricked; a database check cannot be talked out of it.
- Ask or act? Ask once if the dish, quantity or cart context is unclear ("make it two" with an empty cart).
- Eval failure: note a real one while testing and what you changed.
