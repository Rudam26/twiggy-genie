# Your judging walkthrough

## The idea in one sentence

“I built a food ordering app where the assistant finds a meal, the server checks the rules and the customer decides whether to order.”

## Three-minute demo

1. Open Twiggy and choose **Create account**. Set Bengaluru, a sample street address, Vegetarian, Peanut and ₹500. Use a unique demo password. These are the rules the server will enforce for you.
2. Ask **Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian.** Show the tool calls and the cart. Point out the price, spice score, delivery time and absence of a peanut tag. Nothing has been placed yet.
3. Say **make it two**. The two portions exceed your stated ₹300 limit. Show that the cart hasn't changed. Say **review my cart** and then **yes**. Order progress changes every 15 seconds. Open Orders to show the same status.
4. Start a new chat and ask **something nice**. Show the single question. Reply **something mild**. Use **Clear cart** before changing examples.
5. In preferences raise the budget to ₹3,000. Try **spicy paneer**, **make it two**, then **swap the paneer for something less spicy**. Show the new spice score. Try **Share** and open the link in a private window. Sign in with a second account, add one dish there and show the updated host cart.
6. Clear the cart and say **order 8 masala dosas** in Bengaluru with the ₹3,000 limit. Check that the preview is over ₹2,000. The first **yes** asks again. Only the second **yes** places the order. If the catalogue changes, use the Inspector example below for a known ₹2,401 total.

## If the judges ask

**How do you know the assistant remembers the options?** In Bengaluru, ask “show me desserts”. Note the lowest price in the cards and say “cheapest one”. The server resolves that reference using the IDs it actually showed. Start another example with an empty cart and ask “Do logo ke liye kuch suggest karo”. Select the second option and check both portions and their combined cost.

**What happens when the model is wrong?** A public test returned “no matching restaurants” for Jain, gluten-free food in Delhi even though matching dishes existed. Genie now checks a no-match reply against the filtered menu. The evaluation labels these recoveries separately from successful Groq turns. The local 35 passes include 17 orders, 11 expected refusals and 7 clarifications.

**What is MCP?** It is a common way for assistants to discover and use functions. Our server lists eight functions with instructions about what each accepts and returns. Genie and the external Inspector use the same endpoint.

**Why keep the confirmation in code?** An assistant can misunderstand a message. The server creates a one-time code for a specific user and a specific version of their cart. The code expires in five minutes. Changing even one quantity invalidates it. The server also checks for an extra approval above ₹2,000.

**When do you ask instead of acting?** With no dish in the cart, “make it two” is missing the item. Genie asks which one. Once the cart has a single dish, Genie knows what “it” refers to and can update the quantity within budget. Showing a preview still comes before checkout.

**Where is the AI?** The live app uses Groq’s GPT-OSS 120B for conversational requests. It can search and update a cart. The server handles confirmation, cancellation and common edits like “make it two”. A smaller NLP.js classifier takes over if Groq is unavailable or rate limited.

**Why does the judging token still work?** The test endpoint creates an isolated MCP user. The server requires a registered account for the website. A judge can test all eight tools without gaining access to anyone’s web cart.

**What failed, and what changed?** The first trial of the supplied spicy-food request mistook the last two letters of “that” for the word “at” in “that arrives in 30 minutes.” Genie asked about a restaurant. I fixed word boundaries, excluded minute values from restaurant matching and added a test for the complete sentence. Another test caught “Biryani Express 31” matching a request for biryani even though that restaurant sells desserts. I separated full restaurant names from dish keywords.

**Why are there misses?** The dataset has no paneer biryani in Pune and a ₹400 budget cannot cover that office request. Some other cities also lack requested dishes. I recorded five misses. An unavailable meal should stay unavailable. A separate automated test proves the second approval with seven ₹343 dosas.

**What is prompt injection?** A restaurant description might claim that the customer already approved the purchase. We drop all descriptions before sending catalogue records to any assistant. The server still verifies the confirmation independently.

## Backup demonstration

Use the PowerShell commands in the README with a fresh profile budget of 3000. In MCP Inspector call **add_to_cart** with dish_id **D0001** and quantity **7**. Call **preview_order**. Review the ₹2,401 total, then pass its confirmation_id to **place_order**. Review the second prompt and use the new confirmation_id. Try the original code again to show why it fails.

## Before you present

- Use a test address and a unique demo password. All orders are simulated.
- Open the deployed app in advance. A free host may need time to wake up. Keep the local demo ready.
- On Windows, double-click **Start Twiggy.cmd**. Leave its window open. If the app is already running, it opens directly.
- Run **npm.cmd test** and **npm.cmd run eval** from the project folder. Timings vary by machine.
- Share the public app URL and its **/mcp** endpoint with judges. A localhost link only works on your computer.
