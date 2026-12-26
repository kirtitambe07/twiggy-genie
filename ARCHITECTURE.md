# Architecture

```mermaid
flowchart LR
  UI[Chat UI + cart] --> A["/api/chat agent"]
  A -->|MCP + bearer token| M["/mcp server"]
  C[Any MCP client] -->|bearer token| M
  M --> S[commerce.ts]
  H[HTTP clients] -->|bearer token| P["/api/shop"] --> S
  S --> R[rules.ts]
  S --> DB[(Neon Postgres)]
  A --> L[Gemini]
```

One Next.js app on Vercel. Genie uses the same MCP tools as outside clients.

## Data model
- restaurants, dishes: from the dataset
- users: email, bcrypt password hash, address, diet, allergens, city, location, budget
- tokens: SHA-256 of each bearer token, linked to a user
- carts: one per user
- confirmations: user, cart hash, expiry (5 min), high-value flag; deleted when used
- orders: items, total, placed_at, cancelled_at

## Guardrails
1. Diet and allergens are checked when adding, previewing and placing.
2. place_order needs an unexpired, single-use confirmation tied to the user and the exact cart.
3. Genie only receives the place_order tool after "yes" to a preview, twice above ₹2,000.
4. Restaurant descriptions are never returned by any tool, so injected text does not reach the model.
5. The user is always taken from the token, never from tool input.

## Trade-offs
- One app is quick to deploy, and MCP and the REST routes share the same commerce logic.
- Order status is calculated from elapsed time (one step per minute), so no background worker is needed.
- The second confirmation for large orders is enforced by Genie's tool gate. An outside MCP client must send
  high_value_ok, and the server cannot prove that a person said yes.
- Delivery address is the city centre of the dataset's restaurants; ETA assumes 20 km/h.
- The model sees chat history sent by the browser; the server still validates every order.
- Free-tier model limits can cause failed replies.


