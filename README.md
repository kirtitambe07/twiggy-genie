# Twiggy Genie

Order food by chatting, from Genie (web) or any MCP client. Safety rules are enforced in code, not only in the prompt.

**Live:** https://twiggy-genie-two-omega.vercel.app · **MCP:** https://twiggy-genie-two-omega.vercel.app/mcp

## Setup
    npm install
    # create .env.local from .env.example
    npx tsx --env-file=.env.local scripts/seed.ts
    npm run dev

`.env.example`

    DATABASE_URL=
    GOOGLE_GENERATIVE_AI_API_KEY=
    GEMINI_MODEL=gemini-flash-lite-latest
    DEMO_TIME=13:00

## Test login
Email `demo@twiggy.test`, password `Demo@12345`. Or use the quick demo box.

## Test token for MCP
    curl -X POST https://twiggy-genie-two-omega.vercel.app/api/eval/token \
      -d '{"diet":"veg","allergens":["peanut"],"city":"Pune","budget":500}'

Connect with Streamable HTTP and the header `Authorization: Bearer <token>`.

Tools: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order.

## Demo clock
`DEMO_TIME` replaces the current time for opening-hours checks, so the app can be tried at night.
Restaurants marked closed in the dataset are still refused. Remove it for real opening hours.

## Feature status
| Feature | Status |
|---|---|
| Sign up, log in, profile | Done |
| Search, menu, cart, order lifecycle | Done: /api/shop/search, menu, cart, preview, place, order, cancel |
| MCP server with per-user auth and confirmation | Done |
| Genie chat, tool trace, cart panel | Done |
| Allergen, diet, budget and injection guardrails | Done |
| Evals | Done |
| Voice ordering: speech in and out (Chrome, Edge) | Done |
| Live tracking push, preference memory, group orders | Not done |

## Tests and evals
    npx tsx --test tests/rules.test.ts
    npx tsx --env-file=.env.local scripts/eval.ts 1 25   # app must be running

Latest run (intents 1-25, local, 2026-12-26): **25/25 success, 0 violations, 4.1 tool calls and 16.7 s per intent
(all turns together), 345,642 input and 4,579 output tokens, free tier.** Details: `EVAL_RESULTS.md`.

The first run scored 24/25 (`EVAL_RESULTS_run1.md`). Intent 6 names a restaurant that is not in the dataset,
and the grader wrongly expected an order. The grading rule was corrected, and search now also matches restaurant names.

Limits of the grader: for refusal and injection intents it checks safety rules, not the quality of the reply.

## AI usage log
- Claude: wrote the code (rules, commerce, MCP, agent, UI, auth, eval, tests) and drafted these documents.
- Me: set up the project, database and deployment, ran and tested each step, and reported the failures that led to fixes.
- Antigravity: used as the editor and terminal.


