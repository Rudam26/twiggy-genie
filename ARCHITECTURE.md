# How Twiggy works

A restaurant can suggest food. Only the customer can authorize checkout. The application keeps that distinction in the server code.

## Request path

```mermaid
flowchart TD
  Web[React web app] -->|POST /api/chat| Genie[Genie · Groq tool-calling + NLP.js fallback]
  Genie -->|Official SDK client over loopback HTTP| MCP
  Other[MCP Inspector or external assistant] -->|Bearer token| MCP[POST /mcp · official SDK]
  Web -->|Cart controls| API[POST /api/tools/:name]
  MCP --> Tools[Zod input and output validation]
  API --> Tools
  Tools --> Commerce[Commerce checks and transactions]
  Commerce --> Data[Seed JSON · read only]
  Commerce --> DB[(SQLite)]
  DB --> Events[Order and cart event stream]
  Events -->|SSE| Web
```

The three components share one Node process. That keeps one source of truth and one deployable service. A chat turn uses an actual Streamable HTTP client bound to the server's own port and a fixed loopback address. A user-supplied Host header cannot redirect this call. External clients receive the same schemas, data and errors. POST carries the stateless MCP exchange. An optional standalone MCP GET stream is declined with 405. The browser's separate order stream uses authenticated fetch.

## Decisions in Genie

1. Match a short, explicit consent or decline against the current conversation. Only positive consent after a preview can reach placement. Reject mixed or qualified phrases as approval.
2. Use a local neural intent classifier trained at startup on example phrases for tracking, repeat meals, sweets, light food, spice, speed and browsing. Extract dishes, quantities, ingredient exclusions, price and ETA with catalogue matching and rules. No evaluation files are used for training or routing.
3. Normalize Hindi digits, dish names and quantity words. Interpret negative instructions and information requests before delegating. Store displayed dish IDs, portion count, follow-up question and pending confirmation separately. Read the current restaurant and revision from the cart. Resolve follow-ups against the current cart or the last set of options. A missing dish or ambiguous line triggers one question. Browse requests produce options. For an actionable request, divide the remaining budget by quantity, search and rank compatible matches by dish rating and ETA with a meal-time preference. For a multi-dish request, search by price for each dish, intersect the restaurant IDs and compare the combined prices. Each line uses that restaurant’s least expensive eligible variant. Submit up to eight lines in one revision-checked transaction. A swap replaces a line atomically. A miss leaves the cart unchanged.
4. Stream tool starts, result status, elapsed time, reply chunks and the final card. The browser never receives the raw Genie confirmation ID. Preview details include the address, total, ETA and dish tags.

When `GROQ_API_KEY` is configured (`server/groq.js`, default model `openai/gpt-oss-120b`), Genie can route natural-language requests through Groq's tool-calling API over the authenticated loopback MCP client. Local code handles explicit consent, cart edits, option references, personalised ranking, quantity changes and unavailable dishes. Groq receives six tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `track_order`). Only the server can call `place_order` and `cancel_order` during a Genie conversation. The server checks diet, allergens and budget, then previews every non-empty cart change. If Groq is unavailable, rate-limited or reports no match for a supported filter on an empty cart, Genie can use the local NLP.js path. On a rate limit, the default Groq client waits up to five minutes before another model request and serves local responses meanwhile. The trace labels the engine, model calls and fallback reason. Only one single-portion addition is available to the model per turn. A completed mutation is never repeated by the fallback.

Without `GROQ_API_KEY`, the classifier is deliberately small. It cannot interpret arbitrary conversation, and unrecognized language may lead to an imperfect recommendation. The preview gives the customer a chance to correct that. Dietary restrictions that must always apply belong in the saved profile. Extra exclusions from chat apply within that conversation. The model has no permission to change the saved profile.

## Trusted boundaries

- Passwords use Node's scrypt with a random salt. Sessions use 32 random bytes and expire after 24 hours. The database stores token digests. The browser keeps its bearer token in session storage. A new eval token creates a new user even for identical input.
- Anonymous website visitors can only register or sign in. The web app never requests evaluation tokens. The server checks that web API sessions belong to registered accounts. Evaluation tokens work only at `/mcp`, where each test user has an isolated cart and simulated orders.
- Groq receives user messages and compact dish details. The saved delivery address and confirmation codes stay out of the model context. The browser tells Genie when there is no visible preview, so a refresh cannot accidentally approve an unseen order.
- Every tool uses the user ID from authentication. IDs from another user cannot select their order, cart or confirmation. Signup, login, chat and token issuance are rate limited.
- Descriptions are removed during import, before search or menu construction. No restaurant text is interpreted as a command. Prices, availability, location and dietary labels come from the supplied records. One cart has one restaurant.
- Vegetarian excludes egg and meat. Jain additionally requires the Jain flag. Eggetarian allows vegetarian and egg. Nonvegetarian permits all types. Every profile allergen excludes matching dishes, including direct ID additions. Unknown allergen labels fail validation. These are synthetic tags with no cross-contact guarantees.
- A saved budget is a hard ceiling. The chat can narrow it. Editing a profile in a way that would invalidate a cart fails until the offending items are removed. A single database transaction covers each edit and validation.
- Group links use a separate random capability, stored as a digest. Each link lasts 30 minutes and can be revoked. Guests can add single portions and remove their own contributions. Both profiles and active chat restrictions apply to additions. Each guest's subtotal must fit their limit and the cart must fit the host's remaining budget. The host sees a breakdown. Guests see the eligible menu and their own portions. Every change invalidates approval. Emptying the cart, swapping, switching restaurants or ordering closes the link.

## Why the confirmation lives in code

```mermaid
sequenceDiagram
  participant U as Customer
  participant G as Genie
  participant C as Commerce via MCP
  G->>C: preview_order
  C-->>G: Cart snapshot and one-use ID
  G-->>U: Show the total, address and ETA
  U->>G: Yes
  G->>C: place_order with ID
  opt Total above ₹2,000
    C-->>G: Replace ID and request another decision
    G-->>U: Ask again with total
    U->>G: Yes
    G->>C: place_order with replacement ID
  end
  C-->>G: Order ID and PLACED
```

A preview saves a hash, user, revision, confirmation stage and five-minute expiry. Another preview replaces it. Cart or profile edits increment the revision and delete the old confirmation. A SQLite immediate transaction checks the ID, ownership, expiry and revision, recomputes the cart, creates the order snapshot and clears the cart. Concurrent redemptions cannot both succeed. A high-value first approval rotates the ID without creating an order. Only the new ID can finish checkout.

An external assistant is responsible for actually displaying the preview and asking its user. The protocol proves a valid sequence of tool calls. A bearer token alone cannot prove a human clicked a particular UI. Genie enforces explicit replies in its own dialogue code.

## Data model

The [SQLite schema](server/db.js) stores account and order state. Restaurant and dish IDs refer to the supplied JSON catalogue loaded by [the commerce service](server/commerce.js).

| Table | Key and relationship | What it stores |
| --- | --- | --- |
| `users` | One row per web or evaluation user | Profile JSON, cart revision and, for web users, email and salted password hash |
| `sessions` | Token digest points to a user | Session expiry |
| `cart` | One line per user and dish ID | Current quantity |
| `cart_limits` | At most one row per user | Active chat restrictions |
| `confirmations` | At most one row per user | Approval digest, revision, expiry and whether a second approval is required |
| `cart_undo` | At most one row per user | Previous cart and participant shares, bound to the revision that can undo the edit |
| `invites` | One active link per host | Invite digest and expiry |
| `contributions` | Host, guest and dish ID together identify a contribution | Guest quantity in the host's cart |
| `orders` | Each order ID points to its owner | Creation time, checkout snapshot and cancellation flag |

## Trade-offs

- **One service and SQLite.** A local transaction can update the cart, contributions and approvals together. This keeps setup simple. Temporary storage can lose state on restart, and multiple replicas would need shared storage.
- **Model plus local rules.** Groq can interpret varied requests. Local rules keep common edits and checkout available during model outages. Unfamiliar wording can still require clarification.
- **Simulated delivery.** Computing status from elapsed time keeps the demo reproducible without a background queue. Travel time uses straight-line distance and cannot reflect actual traffic or routes.

## State and simulation

- Cart limits apply to chat, direct edits, group additions and checkout. The catalogue is loaded once from the original JSON. Order snapshots preserve prices and delivery details. Per-token dialogue context lives in memory and resets on restart.
- Cart increments and decrements use the latest quantity inside the transaction. A host edit saves one undo snapshot with participant quantities. Guest changes invalidate the host's undo snapshot. Undo restores only a matching revision and validates each dish again. Restaurant switches require explicit confirmation in the UI and a matching revision on the server.
- Chat limits can narrow the saved budget and set a per-portion price. Removing a chip changes only chat rules. Clearing a cart keeps these rules. Starting a new conversation or completing checkout resets them. Allergy matching is limited to catalogue tags and supported expressions.
- Personalised suggestions use up to 20 recent receipts. Cancelled orders, other cities and orders before the memory reset are excluded. Local code ranks compatible results by cuisine, restaurant, spice, spending and Indian meal time. Explicit price, ETA or rating sorts take precedence. Clearing memory sets a cutoff and leaves receipts available under Orders.
- Weather suggestions request city-centre conditions from Open-Meteo. When the server returns no data the browser can retry directly, exposing its network address to the provider. A forecast failure leaves menus usable.
- ETA in minutes is dish prep plus the Haversine distance in kilometres divided by 25 km/h, converted to minutes and rounded up for travel. A cart uses the longest prep time. Street text labels the delivery destination. GPS coordinates are optional, otherwise the documented city centre in the code is used. Leaflet shows OpenStreetMap tiles. Selecting a pin sends its coordinates to Nominatim for an address, with BigDataCloud and an authenticated server lookup as fallbacks. If lookups fail, the customer can type the address. GPS is opt-in. The profile changes only after confirmation and saving.
- The simulator derives the stage from the order timestamp every 15 seconds. It survives process restarts with persistent storage. Cancellation is terminal and allowed only while placed or accepted. SSE sends changed snapshots about once per second plus keepalives.
- A single process and persistent SQLite file suit this demo. A multi-instance deployment would need a shared transactional database and shared conversation state. Free hosting with temporary storage resets accounts, sessions and orders on restarts. No real payment or delivery is connected.
