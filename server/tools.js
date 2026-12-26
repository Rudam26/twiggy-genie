import { z } from 'zod'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { atomic, user, diet, allergens, Problem } from './db.js'
import * as commerce from './commerce.js'

const str = z.string(),
  num = z.number(),
  bool = z.boolean(),
  integer = z.int().nonnegative()
const restaurantId = str.regex(/^R\d{3}$/),
  dishId = str.regex(/^D\d{4}$/)
const restaurant = z.object({
  id: restaurantId,
  name: str,
  cuisine: str,
  city: str,
  lat: num,
  lng: num,
  rating: num,
  price_band: integer,
  is_open: bool,
  open_hours: str,
})
const dish = z.object({
  id: dishId,
  name: str,
  restaurant_id: restaurantId,
  price: integer,
  allergens: z.array(allergens),
  veg_type: z.enum(['nonveg', 'egg', 'veg']),
  jain_friendly: bool,
  rating: num,
  spice_level: integer,
  prep_minutes: integer,
  eta_minutes: integer,
})
const cart = z.object({
  revision: integer,
  restaurant: restaurant.nullable(),
  items: z.array(dish.extend({ quantity: integer })),
  total: integer,
  budget: integer,
  eta_minutes: integer,
  address: str,
  city: str,
})
const preview = cart.extend({
  confirmation_id: str,
  expires_at: integer,
  requires_double_confirmation: bool,
})
const order = cart.extend({
  order_id: str,
  status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
  created_at: integer,
})
const filters = {
  query: str.max(100).optional().describe('Dish, restaurant name, cuisine or ID'),
  diet: diet.optional(),
  veg: bool.optional(),
  exclude_allergens: z.array(allergens).optional(),
  min_price: integer.optional(),
  max_price: integer.optional(),
  max_eta_minutes: integer.optional(),
  min_spice: integer.max(5).optional(),
  max_spice: integer.max(5).optional(),
}
function tool(description, input, output, run) {
  return { description, inputSchema: z.strictObject(input), outputSchema: output, run }
}
export const tools = {
  search_restaurants: tool(
    'Search open restaurants in the delivery city. Matches respect profile, price per dish and ETA in minutes. Each result includes up to three matching dishes.',
    {
      ...filters,
      city: str.optional(),
      restaurant_id: restaurantId.optional(),
      cuisine: str.max(64).optional(),
      min_rating: num.min(0).max(5).optional(),
      sort_by: z.enum(['price', 'eta_minutes', 'rating']).optional(),
      include_closed: bool.optional(),
      limit: integer.min(1).max(20).optional(),
    },
    z.object({
      restaurants: z.array(
        restaurant.extend({ min_price: integer, eta_minutes: integer, matches: z.array(dish) }),
      ),
    }),
    commerce.search,
  ),
  get_menu: tool(
    'List compatible dishes for one local restaurant. Closed restaurants cannot take orders.',
    { restaurant_id: restaurantId, ...filters },
    z.object({ restaurant, dishes: z.array(dish) }),
    commerce.menu,
  ),
  add_to_cart: tool(
    'Add, decrement, set, remove, clear or undo. A batch adds all lines atomically. Use replace_dish_id to swap. Edits invalidate approval.',
    {
      dish_id: dishId.optional().describe('Required except for clear, undo and batch'),
      quantity: integer.max(50).default(1),
      action: z
        .enum(['add', 'set', 'remove', 'clear', 'decrement', 'batch', 'undo'])
        .default('add'),
      revision: integer.optional(),
      lines: z
        .array(z.strictObject({ dish_id: dishId, quantity: z.int().min(1).max(50) }))
        .min(1)
        .max(8)
        .optional(),
      replace_dish_id: dishId.optional(),
    },
    cart,
    commerce.edit,
  ),
  view_cart: tool('Read this user’s cart, total in INR, budget and ETA.', {}, cart, commerce.cart),
  preview_order: tool(
    'Show this summary to the customer and wait for an explicit yes. The single-use confirmation expires in five minutes.',
    {},
    preview,
    (u) => commerce.preview(u),
  ),
  place_order: tool(
    'Only after explicit approval, redeem a preview ID. If requires_second_confirmation is true, ask again and wait for another yes before redeeming the new ID.',
    { confirmation_id: str.min(1).max(128) },
    preview.partial().extend({
      requires_second_confirmation: bool,
      message: str.optional(),
      order_id: str.optional(),
      status: str.optional(),
      order: order.optional(),
    }),
    commerce.place,
  ),
  track_order: tool(
    'Track an order. Omit ID to see your most recent order.',
    { order_id: str.optional() },
    order,
    commerce.track,
  ),
  cancel_order: tool(
    'Cancel your placed or accepted order by ID.',
    { order_id: str.min(1) },
    order,
    commerce.cancel,
  ),
}
export function execute(id, name, args) {
  if (!Object.hasOwn(tools, name)) throw new Problem('Unknown tool.', 404)
  const def = tools[name]
  const input = def.inputSchema.parse(args)
  if (
    name === 'add_to_cart' &&
    !['clear', 'batch', 'undo'].includes(input.action) &&
    !input.dish_id
  )
    throw new Problem('dish_id is required.')
  return atomic(() => def.outputSchema.parse(def.run(user(id), input)))
}
export async function mcp(req, res) {
  const server = new McpServer({ name: 'twiggy', version: '1.0.0' })
  for (const [name, { description, inputSchema, outputSchema }] of Object.entries(tools)) {
    server.registerTool(name, { description, inputSchema, outputSchema }, async (args) => {
      try {
        const data = execute(req.uid, name, args)
        return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data }
      } catch (err) {
        if (!(err instanceof Problem)) console.error(err)
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: err instanceof Problem ? err.message : 'Tool could not complete.',
            },
          ],
        }
      }
    })
  }
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  res.on('close', () => server.close().catch(() => {}))
  await server.connect(transport)
  await transport.handleRequest(req, res, req.body)
}
export async function connect(base, token) {
  const client = new Client({ name: 'genie', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', base), {
      requestInit: { headers: { Authorization: 'Bearer ' + token } },
    }),
  )
  return client
}
