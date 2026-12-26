# Your judging walkthrough

## The idea in one sentence

“I built a food ordering app where the assistant finds a meal, the server checks the rules and the customer decides whether to order.”

## Three-minute demo

Use a fresh Bengaluru account with Vegetarian, a ₹3,000 profile budget, a demo address and no saved allergies. The example prices below came from the local run with the supplied catalogue. If the live ranking differs, use the prices and names on screen.

1. **0–35 seconds.** Say “I can’t have peanuts, dairy or soy”. Point out three chat labels. Ask “show me Chinese options” and “order veg Manchurian”. The local run found no eligible match. Show the empty cart and the excluded tags. Explain that the sample menu cannot establish real-world allergy safety.
2. **35–75 seconds.** Start **New chat** to remove the temporary restrictions. Ask “show me desserts”. Expand **Compare dishes** and ask “which one is cheapest?” The local run showed Fruit Custard for ₹100 and kept the cart empty. Say “second please” and then “I changed my mind, don’t order that”. Show the unchanged quantity and absence of an order.
3. **75–115 seconds.** Say “clear cart”, then “order two dosas and one idli under 900”. Point out the two quantities, one restaurant, ₹816 total and ₹84 remaining. Expand the tool trace to show the searches and one batch edit. Say “undo” to remove the entire meal.
4. **115–150 seconds.** Start **New chat** to reset the ₹900 limit. Ask for “8 masala dosas”. The ₹2,176 preview needs two approvals. The first “yes” produces a second question. The next “yes” creates one simulated order. Open **Orders** to show progress.
5. **150–180 seconds.** Open the [local scorecard](docs/scorecard.html). Select **All failures** and explain one unavailable meal. Show the difference between the supplied evaluation and the extra tests. If the model was rate limited, expand a turn and identify the fallback from its trace.

### Optional group and voice demonstration

With one dish in the cart, choose **Share**. Open the link with another signed-in demo account. Add a portion while the host taps **+**. Check that both increments appear. Show **Group split**, remove a guest portion from the guest device and ask the host to review again. A previous checkout approval cannot place the changed cart.

With an empty cart, enable spoken replies and choose **हिं**. Try “दो डोसे”. Check the transcription before sending. The spoken preview includes the price and ETA. If speech recognition is unavailable, type the same text. A transcribed “हाँ” still needs **Send**.

## Mock interview

Answer each question out loud in 30 seconds before reading the checkpoint. Give yourself one point for the mechanism and one for the supporting example.

1. **What work does the model actually do?** Explain how a request reaches a filtered search through MCP. Show an engine label. Groq handles eligible turns when configured. NLP.js and parsing rules handle local requests. Only the server can use a pending approval to place an order in Genie.
2. **What stops an invented dish or a conflicting allergen?** Show the menu IDs and the server checks at edit and checkout. Mention one limitation, such as an unsupported ingredient or a missing catalogue tag.
3. **What happens if a friend adds food while I confirm?** Explain the transaction, cart revision and expiring one-use confirmation. In the host/guest test, starting with one portion and adding two ends at three. A stale absolute update is rejected.
4. **What happens when only the first dish fits?** Describe the common restaurant search and combined budget. The rollback test forces the second line to exceed the budget and checks that the cart and previous approval survive.
5. **What did the original tests miss?** Contrast “cheapest one” with “which one is cheapest?” One selects a displayed card and the other gives information. Explain how the test checks the cart as well as the answer.
6. **Why should I trust 35 out of 40?** Break it into 17 confirmed orders, 11 expected refusals and seven required clarifications. Show the five declines. The 40 examples have 13 unique texts. The 250 extra scenarios are developer-written and use local processing. Hidden judging performance is unknown.

## If the judges ask

**How do you know the assistant remembers the options?** In Bengaluru, ask “show me desserts”. Note the lowest price in the cards and say “cheapest one”. The server resolves that reference using the IDs it actually showed. Start another example with an empty cart and ask “Do logo ke liye kuch suggest karo”. Select the second option and check both portions and their combined cost.

**What happens when the model is wrong?** A public test returned “no matching restaurants” for Jain, gluten-free food in Delhi even though matching dishes existed. Genie now checks a no-match reply against the filtered menu. The evaluation labels these recoveries separately from successful Groq turns. The local 35 passes include 17 orders, 11 expected refusals and 7 clarifications.

**What is MCP?** It is a common way for assistants to discover and use functions. Our server lists eight functions with instructions about what each accepts and returns. Genie and the external Inspector use the same endpoint.

**Why keep the confirmation in code?** An assistant can misunderstand a message. The server creates a one-time code for a specific user and a specific version of their cart. The code expires in five minutes. Changing even one quantity invalidates it. The server also checks for an extra approval above ₹2,000.

**When do you ask instead of acting?** With no dish in the cart, “make it two” is missing the item. Genie asks which one. Once the cart has a single dish, Genie knows what “it” refers to and can update the quantity within budget. Showing a preview still comes before checkout.

**Where is the AI?** When configured, the app can use Groq’s GPT-OSS 120B for conversational requests. It can search and update a cart. The server handles confirmation, cancellation and common edits like “make it two”. A smaller NLP.js classifier takes over if Groq is unavailable or rate limited.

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
- Run **npm.cmd test**, **npm.cmd run eval**, **npm.cmd run test:challenge** and **npm.cmd run dashboard** from the project folder. Timings vary by machine.
- Share the public app URL and its **/mcp** endpoint with judges. A localhost link only works on your computer.
