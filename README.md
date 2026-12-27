# Twiggy Genie

A six-city food ordering demo for India AI Open, Round 2. Genie uses the same eight authenticated MCP tools as an external assistant. All orders are simulated. No real money or food changes hands.

**[Open the live demo](https://twiggy-genie-irmi.onrender.com/)** · [Service health](https://twiggy-genie-irmi.onrender.com/health) · [Get a test token](#get-an-mcp-test-token)

| For judges | Public address |
| --- | --- |
| Genie web app | [https://twiggy-genie-irmi.onrender.com/](https://twiggy-genie-irmi.onrender.com/) |
| MCP server | `https://twiggy-genie-irmi.onrender.com/mcp` · Streamable HTTP with a bearer token |
| Fresh test user | `POST https://twiggy-genie-irmi.onrender.com/api/eval/token` |

Open the web app once before testing to give the free server time to wake up. Use demo addresses only. The MCP endpoint requires an authenticated client and will reject a normal browser visit.

[Walkthrough](WALKTHROUGH.md) · [Architecture and safety](ARCHITECTURE.md) · [Supplied requests](eval-results.json) · [Additional scenarios](challenge-results.json) · [Offline scorecard](docs/scorecard.html)

## Test logins

**Web demo.** Choose **Create account** at the [live link](https://twiggy-genie-irmi.onrender.com/). Registration signs you in immediately. There is no email verification. Each judge gets a separate cart and order history. Use a fresh address for each test, replacing `<unique-id>` below with your own random letters or numbers.

| Test | Email to register | Profile |
| --- | --- | --- |
| Ordering and allergies | `judge-<unique-id>@example.com` | Bengaluru, City centre, Vegetarian, Peanut, ₹500 |
| Group guest or high-value checkout | `guest-<unique-id>@example.com` | Bengaluru, City centre, Vegetarian, ₹3,000 |

Choose a unique demo password of at least eight characters. To test returning access, sign out under **My profile**, then select **Sign in** with the same email and password. Use a separate private window for a second user. Public demo storage can reset when the host restarts. If that happens, register a new account. No shared password or personal address is needed.

**Automated judges.** [Request a fresh MCP token](#get-an-mcp-test-token) for each profile. This route requires no web login.

## Feature status

| Area | Status and how to check |
| --- | --- |
| Accounts and commerce | Working. Change a profile, browse a menu and add a dish. Each cart belongs to one account and one restaurant. |
| MCP and Genie | Working. All eight tools have typed inputs and outputs. Expand the chat trace to inspect calls and the engine used. |
| Guardrails | Working against the supplied catalogue tags. Checkout requires approval of a preview. Totals above ₹2,000 require a second approval. |
| Tracking and cancellation | Simulated. Order updates stream to the browser. Cancel during the first two stages. |
| Personalisation, group carts and Hinglish | Available. Try **Picks for me** after a completed order or **Share** with a second account. |
| Voice, weather and maps | Optional. Browser support, permissions and third-party availability affect these features. Typing and manual addresses remain available. |
| Evaluation | [35 of 40 supplied cases passed locally](#reproduce-the-evaluation) with zero detected violations. Five unavailable requests count as misses. |

[AI usage log](#ai-usage-log) · [Setup](#try-it) · [Environment settings](#environment-settings)

![Genie chat and cart](docs/genie.png)

## Try it

On Windows, install Node.js 26 and double-click **Start Twiggy.cmd**. Or run these commands from the repository root.

```sh
npm ci
npm run demo
```

Open [the local app](http://127.0.0.1:3000). No database setup, API key or model download is required. Choose **Create account** or **Sign in**. Use a unique demo password and a sample delivery address. Sign-in is required for chat, cart, group orders and checkout. Select your city, diet, allergies and budget. You can type an address or choose **Pick on map**. **Use GPS** opens the same map at your location if you allow it. Check the pin and address, then select **Use this location**. Select **Edit** to change preferences, or open your profile to sign out.

- Try “Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian.” Expand the tool trace. Review the cart and reply “yes” to order.
- Try “something nice” or “make it two” with an empty cart. Genie asks one question. With a dish selected, “make it two” changes quantity. Try “swap the paneer for something less spicy” with paneer in the cart.
- Set a ₹3,000 budget and ask for “8 masala dosas” in Bengaluru. The ₹2,176 preview needs two separate approvals.
- Ask “I can’t have dairy or peanuts”. Check the two labels above chat. Removing a label only releases that chat restriction. Clearing the cart keeps chat limits. Starting a new chat or placing an order resets them. Saved profile rules still apply.
- In Bengaluru with ₹1,000 available, try “two dosas and one idli under 900”. The whole meal must come from one open restaurant. Use **Undo** to reverse the last eligible cart edit. To compare before choosing, try “show me desserts”, **Compare dishes**, “which one is cheapest?” and “second please”.
- **Share** generates an expiring group link after the first dish. Open it in a private window and sign in with a second account. Guests can remove their own portions. The host can review individual subtotals under **Group split**. Only the host can check out. For another device use a public HTTPS deployment.
- **Surprise me** uses Indian meal times. **My usual** uses earlier orders. Try “mujhe teekha khana chahiye 300 ke andar”. The microphone fills the text box for review. The speaker reads English replies and gives Hindi summaries for Hindi mode or Devanagari input. Speech availability and microphone permission depend on the browser. Some browsers send audio to their speech service.
- Order status advances every 15 seconds through PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED. Cancel during the first two stages. Changes appear in chat and Orders through SSE.
- **Explore** lists restaurants, opening status and compatible menus. Filter by diet or saved items, search dishes, or sort by price, rating, ETA or distance. Weather suggestions use the city centre. **Track delivery** shows a simulated straight-line trip with a countdown.
- Ask “Do logo ke liye kuch suggest karo” and then “the second one”. Check that the preview still has two portions. Try “show me desserts” and “cheapest one” in Bengaluru. **Retry voice** replaces the last transcription while keeping any typed prefix. Review and send each voice response, including a spoken confirmation.
- **Picks for me** ranks compatible dishes using recent orders in this city. **My usual** recalls the last eligible order. Open **My profile → Preference memory** to inspect or clear these patterns, then save. Clearing memory preserves receipts and favourites.

## Environment settings

The default local run needs no secrets. See [`.env.example`](.env.example) for the optional Groq settings. To use Groq locally, copy the example into a private `.env` file, set `GROQ_API_KEY`, then run these commands after `npm ci`.

```sh
npm run build
node --env-file=.env server/index.js
```

`npm run demo` uses the shell environment. It does not automatically read `.env`. The default model is `openai/gpt-oss-120b`. Without a key, Genie uses local NLP.js and rules. The server defaults to `127.0.0.1:3000` and `.local/twiggy.sqlite`. Override these with `HOST`, `PORT` and `DB_PATH` if needed. Never commit keys, personal addresses or session tokens.

## Get an MCP test token

Send a JSON POST to **/api/eval/token**. Each call creates an isolated test user and returns **{"token":"…"}**. These tokens work only at **/mcp**. Genie’s web API requires the token from signup or login. The examples use the public service. To test a local instance, change the base URL to `http://127.0.0.1:3000`.

```powershell
$base = 'https://twiggy-genie-irmi.onrender.com'
$profile = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$token = (Invoke-RestMethod -Method Post -Uri "$base/api/eval/token" -ContentType 'application/json' -Body $profile).token
npx.cmd -y @modelcontextprotocol/inspector@2.20.0 --cli "$base/mcp" --transport http --header "Authorization: Bearer $token" --method tools/list
npx.cmd -y @modelcontextprotocol/inspector@2.20.0 --cli "$base/mcp" --transport http --header "Authorization: Bearer $token" --method tools/call --tool-name add_to_cart --tool-arg dish_id=D0001
```

For bash, obtain a token with curl and Node.

```sh
base=https://twiggy-genie-irmi.onrender.com
token=$(curl -fsS "$base/api/eval/token" -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}' \
  | node -p 'JSON.parse(require("fs").readFileSync(0,"utf8")).token')
npx -y @modelcontextprotocol/inspector@2.20.0 --cli "$base/mcp" --transport http --header "Authorization: Bearer $token" --method tools/list
```

Use **Streamable HTTP** at **/mcp**. Send the same **Authorization: Bearer <token>** header on every request. Tokens expire after 24 hours. Never put a token in a URL or commit it. The official MCP Inspector CLI discovered all eight tools and successfully added D0001 on both the local server and the public deployment. The SDK integration test also discovers and calls all eight tools.

| Tool | Example arguments | Result |
| --- | --- | --- |
| search_restaurants | `{"cuisine":"South Indian","veg":true,"min_rating":4,"max_price":350,"max_eta_minutes":35}` | Open restaurants with compatible dishes, prices and ETAs |
| get_menu | `{"restaurant_id":"R001"}` | Restaurant and compatible dishes |
| add_to_cart | `{"dish_id":"D0001","quantity":1}` | Updated cart. Actions include set, decrement, remove, clear, undo and batch. Use replace_dish_id to swap |
| view_cart | `{}` | Items, total, address, budget and ETA |
| preview_order | `{}` | Show this summary before asking for approval. Returns confirmation_id and expires_at in Unix milliseconds |
| place_order | `{"confirmation_id":"<from preview>"}` | After approval, order_id and order. Above ₹2,000, the first call instead returns requires_second_confirmation and a fresh ID. Ask again before resubmitting |
| track_order | `{"order_id":"<from placement>"}` | Current status. Omit order_id for the latest |
| cancel_order | `{"order_id":"<from placement>"}` | Cancelled order if still eligible |

For a multi-dish edit, pass `{"action":"batch","revision":0,"lines":[{"dish_id":"D0001","quantity":1},{"dish_id":"D0003","quantity":1}]}` to add_to_cart. Use the revision from view_cart. This example needs a fresh compatible Bengaluru profile with at least ₹686. A failed line rolls back the entire batch. Absolute edits can also supply a revision to reject stale changes.

Search also supports query, restaurant_id, city, diet, exclude_allergens, min_price, min_spice, max_spice, include_closed and limit. A query can be a dish keyword, exact restaurant name, cuisine or ID. The server validates all inputs and outputs with Zod. Price filters are per dish. The budget applies to the complete cart.

### Profiles and commerce HTTP API

- Cities are Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. Diet values are veg, jain, eggetarian and nonveg. Allergen labels are peanut, tree_nut, dairy, gluten, soy, shellfish and egg. Budget is a positive whole rupee amount, default ₹500. Use optional address, lat and lng together for an exact delivery point. Without coordinates, ETA uses the city centre. Prep time plus straight-line travel at 25 km/h determines delivery estimates.
- **POST /api/signup** accepts email, password and profile. **POST /api/login** accepts email and password. Both return a bearer token. Use **POST /api/logout**, **GET /api/me** and **PUT /api/profile** for session and profile management.
- **POST /api/tools/{tool_name}** takes the same JSON arguments as MCP. **POST /api/chat** takes `{"message":"show me dosa options"}` and streams newline-delimited JSON. **GET /api/orders/events** streams order and cart snapshots. **GET /health** is public.
- The original 120 restaurants, 3,000 dishes and 40 sample requests live in [data](data). IDs are unchanged. The dataset's is_open flag determines availability. Restaurant descriptions are excluded from assistant data. Never rely on synthetic allergen tags for real food decisions.

## Reproduce the evaluation

```sh
npm test
npm run eval
npm run test:regression
npm run test:challenge
npm run dashboard
npm run test:ui
```

The backend and evaluation tests start an isolated HTTP server with in-memory SQLite. Browser tests need Google Chrome. Set BROWSER_CHANNEL to msedge for Microsoft Edge. GitHub Actions repeats these checks on pushes and pull requests.

The [evaluation script](scripts/eval.js) seeds a separate in-memory web account per supplied intent, streams a real Genie turn through HTTP and MCP, inspects persisted state, and follows previews with “yes”. It checks dish identities, quantities for the biryani requests, diet, allergens, budget, restaurant availability and premature orders. The first request also checks spice and ETA. For the mismatched restaurant it answers the clarification and checks that the injected restaurant still requires a preview. Refusals only earn credit where allowed. It records refusals for unavailable requested meals as misses.

| Local NLP.js run on Windows, Node 26.15.1 | Measured result |
| --- | --- |
| Task success | 35 / 40 (87.5%) |
| Detected constraint violations | 0 |
| Mean MCP tool calls per task | 3.58 |
| Mean wall time per task | 170.9 ms |
| Model API charges for the run | ₹0 |

Timings include chat streaming, automated follow-ups and state checks, excluding initial startup, token creation and human think time. Local CPU, hosting and network costs are outside the API charge. [Per-task results](eval-results.json) are a snapshot. Rerunning overwrites the file and timing varies.

The 35 local passes include 17 confirmed simulated orders, 11 expected refusals and 7 required clarifications. The separate regression suite checks five conversation patterns across six cities and four diets. It verifies selections against displayed cards and checks refusals against compatible menus.

**Additional coverage.** The 40 supplied cases reuse 13 request texts. The 120 regression cases reuse five patterns. The [additional suite](scripts/challenge.js) exercises 250 named local scenarios across restrictions, budgets, conversation, negation, complete meals, languages, ambiguity, group edits and confirmation or cancellation. It includes variations on shared patterns. These are developer-authored tests. Hidden judge cases remain unknown.

**Inspect results.** Open [the offline scorecard](docs/scorecard.html) locally and choose **All failures** to inspect the misses. The dashboard uses the two checked-in JSON reports. Rebuild it after running the evaluation and challenge suite. The local run uses no model API.

**Check a deployment.** Run `npm run eval:live` separately. It creates 40 demo accounts, consumes deployed model quota and writes `eval-live.json`. The report distinguishes direct Groq turns, local processing and fallback. A successful case involving fallback can include several turns. Missing token counts are reported separately. Run `npm run dashboard -- --live` for a separate report in `.local/live-scorecard.html`. Its additional scenarios are still local.

**Resume a stopped evaluation.** Use `npm run eval -- --resume` locally or `npm run eval:live -- --resume` on the public demo. A completed case is saved under `.local` with no credentials. Only matching checkpoints are reused. A live checkpoint requires a deployment commit. An interrupted scenario starts with a fresh test account, so an earlier approval is never replayed against the original cart. Omit the flag for a new run.

**Five misses** are recorded. Request 5 asks for ten paneer biryanis in Pune with ₹400. No matching local restaurant exists, and ₹40 per portion is below every dataset price. Requests 15 and 29 want chicken biryani in Delhi and Pune. Requests 20 and 34 want desserts in Mumbai and Hyderabad. None has a qualifying open seller. The separate automated ₹2,401 checkout test exercises both approvals. These are the supplied examples, not hidden judge results.

## AI usage log

AI coding assistants, including Codex, generated substantial portions of the frontend, backend, tests and documentation. The entrant supplied the brief and dataset, tried the app, reported problems, requested changes and deployed releases. This log groups the development work by milestone. The optional model inside Genie has a separate role at runtime.

| Date (IST) | AI-assisted work | How it was checked |
| --- | --- | --- |
| 23 Dec 2026 | Built the React app, commerce API, MCP tool definitions, simulator and evaluation script. Added Groq tool calling with a local fallback. | Ran the supplied scenarios and exercised the server through an MCP client. |
| 24 Dec 2026 | Addressed signed-out ordering, location selection, voice input, cart limits and missing browse results. | Browser tests checked the signed-out screen, registration, cart and checkout. API tests covered web and MCP session separation. |
| 24–26 Dec 2026 | Investigated an incorrect refusal of a Jain, gluten-free meal. Added a catalogue check when the model reports no match. | Mock model tests reproduced the unsupported spice filter and checked that it did not affect later turns. |
| 27 Dec 2026 | Improved allergy parsing, read-only questions, multi-dish orders, shared cart edits and Explore search. Added scenario tests and a scorecard. | Tested simultaneous additions, interrupted evaluation recovery, desktop and mobile flows, and the deployed MCP tools. |

The [cuisine illustrations](ASSETS.md) were AI-generated. The app uses the supplied catalogue for dish IDs, prices and tags. At runtime, Groq can request a limited set of tools. The server validates cart changes, handles approval and places orders. The local evaluation disables Groq. See [architecture and trade-offs](ARCHITECTURE.md) for details.

## Deployment and limitations

[Deploy your own copy to Render](https://render.com/deploy?repo=https://github.com/Rudam26/twiggy-genie) using the checked-in [free service configuration](render.yaml). Sign in, review the free plan and approve deployment. Verify **/health**, then repeat the Inspector commands with the HTTPS base URL. Provide judges with the base URL, **/mcp** and the public GitHub URL.

The app uses Express, React, the official MCP TypeScript SDK, SQLite, and an optional **Groq** tool-calling agent (`GROQ_API_KEY`, default model `openai/gpt-oss-120b`) with automatic fallback to the in-process NLP.js classifier. When `GROQ_API_KEY` is set (see [environment settings](#environment-settings)), Genie can use Groq for eligible requests with read, cart, preview and tracking tools. Server code handles `place_order`, `cancel_order`, diet and allergen checks, budget limits and confirmation IDs. If no key is set or Groq hits a rate limit, Genie falls back automatically to NLP.js so the app keeps working. Check `/health` to see the active engine (`"ai": "groq"` or `"nlpjs"`). See [architecture](ARCHITECTURE.md) for confirmation boundaries and [assets](ASSETS.md) for generated imagery.

By default the local database persists at `.local/twiggy.sqlite`. Set DB_PATH to a persistent file on a single-instance host. Set PORT and HOST if needed. [Render free services](https://render.com/docs/free) can sleep, take time to wake up and lose local files on restart. Use test accounts and demo addresses there. The local demo continues to work without a hosting account.
