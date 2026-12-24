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
3. Resolve follow-ups against the current cart or the last set of options. A missing dish or ambiguous line triggers one question. Browse requests produce options. For an actionable request, divide the remaining budget by quantity, search and rank compatible matches by dish rating and ETA with a meal-time preference. A swap replaces a line atomically. A miss leaves the cart unchanged.
4. Stream tool starts, result status, elapsed time, reply chunks and the final card. The browser never receives the raw Genie confirmation ID. Preview details include the address, total, ETA and dish tags.

When `GROQ_API_KEY` is configured (`server/groq.js`, default model `openai/gpt-oss-120b`), natural-language turns outside explicit yes/no/cancel/usual/preview and standard cart edit commands route through Groq's OpenAI-compatible tool-calling API over the same authenticated loopback MCP client. The LLM only receives the six safe tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `track_order`); `place_order` and `cancel_order` are never exposed to it. Server code also wraps every tool call to enforce ephemeral chat diet, allergen, and budget restrictions, auto-previews non-empty cart mutations before returning, and falls back to the local NLP.js classifier if Groq is unavailable or rate-limited (without double-mutating a cart if a mutation already ran).

Without `GROQ_API_KEY`, the classifier is deliberately small. It cannot interpret arbitrary conversation, and unrecognized language may lead to an imperfect recommendation. The preview gives the customer a chance to correct that. Dietary restrictions that must always apply belong in the saved profile. Extra exclusions from chat apply within that conversation. The model has no permission to change the saved profile.

## Trusted boundaries

- Passwords use Node's scrypt with a random salt. Sessions use 32 random bytes and expire after 24 hours. The database stores token digests. The browser keeps its bearer token in session storage. A new eval token creates a new user even for identical input.
- Anonymous website visitors can only register or sign in. The web app never requests evaluation tokens. The server checks that web API sessions belong to registered accounts. Evaluation tokens work only at `/mcp`, where each test user has an isolated cart and simulated orders.
- Groq receives user messages and compact dish details. The saved delivery address and confirmation codes stay out of the model context. The browser tells Genie when there is no visible preview, so a refresh cannot accidentally approve an unseen order.
- Every tool uses the user ID from authentication. IDs from another user cannot select their order, cart or confirmation. Signup, login, chat and token issuance are rate limited.
- Descriptions are removed during import, before search or menu construction. No restaurant text is interpreted as a command. Prices, availability, location and dietary labels come from the supplied records. One cart has one restaurant.
- Vegetarian excludes egg and meat. Jain additionally requires the Jain flag. Eggetarian allows vegetarian and egg. Nonvegetarian permits all types. Every profile allergen excludes matching dishes, including direct ID additions. Unknown allergen labels fail validation. These are synthetic tags with no cross-contact guarantees.
- A saved budget is a hard ceiling. The chat can narrow it. Editing a profile in a way that would invalidate a cart fails until the offending items are removed. A single database transaction covers each edit and validation.
- Group links use a separate random capability, stored as a digest. Each link is valid for 30 minutes, can be revoked and permits only compatible single-portion additions to the host's restaurant. Both users' saved dietary restrictions apply. The host's budget and cart revision still apply. Emptying, swapping or ordering closes the link. Participants see the restaurant and available dishes, never the host's address, session or confirmation.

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

## State and simulation

- SQLite tables are users, sessions, cart, confirmations, orders and invites. The catalogue is loaded once from the original JSON. Order snapshots preserve prices and delivery details. Per-token dialogue context lives in memory and resets on restart.
- ETA in minutes is dish prep plus the Haversine distance in kilometres divided by 25 km/h, converted to minutes and rounded up for travel. A cart uses the longest prep time. Street text labels the delivery destination. GPS coordinates are optional, otherwise the documented city centre in the code is used. Leaflet shows OpenStreetMap tiles. Selecting a pin sends its coordinates to Nominatim for an address, with BigDataCloud and an authenticated server lookup as fallbacks. If lookups fail, the customer can type the address. GPS is opt-in. The profile changes only after confirmation and saving.
- The simulator derives the stage from the order timestamp every 15 seconds. It survives process restarts with persistent storage. Cancellation is terminal and allowed only while placed or accepted. SSE sends changed snapshots about once per second plus keepalives.
- A single process and persistent SQLite file suit this demo. A multi-instance deployment would need a shared transactional database and shared conversation state. Free hosting with temporary storage resets accounts, sessions and orders on restarts. No real payment or delivery is connected.
