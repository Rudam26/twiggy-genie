import { containerBootstrap } from '@nlpjs/core'
import { Nlp } from '@nlpjs/nlp'
import { LangEn } from '@nlpjs/lang-en'
import dishes from '../data/dishes.json' with { type: 'json' }
import { places } from './commerce.js'

const container = containerBootstrap()
container.use(Nlp)
container.use(LangEn)
const model = container.get('nlp')
model.settings.autoSave = false
model.nluManager.settings.log = false
model.addLanguage('en')
// Small intent classifier. It cannot authorize checkout, cancellation or profile changes.
const samples = {
  tracking: [
    'where is my food',
    'when does it arrive',
    'check the delivery status',
    'is the rider close',
    'has my parcel left the kitchen',
    'mera khana kab aayega',
    'where is my order',
  ],
  usual: [
    'repeat my last meal',
    'reorder my usual',
    'same food as yesterday',
    'what did I eat last time',
    'my regular please',
    'kal wala khana',
  ],
  sweet: [
    'sweet tooth',
    'i would love a sweet treat',
    'something sugary',
    'meetha chahiye',
    'a sweet after dinner',
    'craving dessert',
  ],
  light: [
    'a low calorie meal',
    'something lighter',
    'healthy lunch',
    'fresh and healthy',
    'halka khana',
    'nothing too heavy',
  ],
  spicy: [
    'bring on the heat',
    'something fiery',
    'hot and spicy',
    'teekha khana',
    'make my mouth burn',
    'a spicy snack',
  ],
  quick: [
    'i am in a hurry',
    'fastest meal',
    'quick delivery',
    'as soon as possible',
    'jaldi bhejo',
    'need a quick bite',
  ],
  browse: [
    'show me options',
    'what is on the menu',
    'help me choose',
    'i want food',
    'find dinner',
    'hungry now',
    'recommend a dish',
    'get lunch',
    'nice food',
    'order a meal',
    'please send something',
  ],
}
for (const [intent, phrases] of Object.entries(samples))
  for (const phrase of phrases) model.addDocument('en', phrase, intent)
await model.train()
export async function classify(text) {
  const result = await model.process('en', text)
  return result.score >= 0.8 ? result.intent : 'None'
}
const names = [
  ...new Set(dishes.map((d) => d.name.toLowerCase().split(' (')[0])),
  'chicken biryani',
  'dum biryani',
  'fried rice',
  'hakka noodles',
  'dal',
  'chicken',
  'paneer',
  'prawn',
  'egg',
  'mutton',
  'fish',
  'dosa',
  'idli',
  'noodles',
  'salad',
  'khichdi',
  'chaat',
  'rice',
  'paratha',
  'biryani',
  'brownie',
  'vada',
  'puri',
  'sambar',
  'tikka',
  'manchurian',
  'roll',
  'chole',
  'thali',
  'upma',
  'crab',
  'rasmalai',
  'pizza',
  'burger',
  'sushi',
  'pasta',
  'momos',
  'momo',
  'fries',
  'tacos',
  'taco',
  'sandwich',
  'coffee',
].sort((a, b) => b.length - a.length)
const allergies = {
  peanut: 'peanuts?|groundnuts?|moongfali',
  tree_nut: 'tree[ _-]?nuts?|cashews?|almonds?|pistachios?',
  soy: 'soy[a]?',
  gluten: 'gluten|wheat',
  dairy: 'dairy|milk|lactose|doodh',
  egg: 'eggs?|anda',
  shellfish: 'shellfish|prawns?|shrimp|crabs?',
}
export function quantity(text) {
  const numbers = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    ek: 1,
    do: 2,
    teen: 3,
  }
  const match =
    text.match(
      /\b(?:make (?:it|that)|change (?:it )?to|for|quantity|qty|set to|order|get|add|send|want|need|give me|pack)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen)\b(?!\s*(?:min|rupee|rs\b|under|se kam))/,
    ) ||
    text.match(
      /^(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen)\b(?!\s*(?:min|rupee|rs\b|se kam|you\b))/,
    ) ||
    text.match(/\bx\s*(\d+)\b/)
  return match ? (numbers[match[1]] ?? Number(match[1])) : undefined
}
export function parse(text, intent) {
  let clean = text
    .replace(/\b(?:no|without|avoid|skip|exclude) chicken\b/g, ' ')
    .replace(/biryanis/g, 'biryani')
    .replace(/dosas/g, 'dosa')
    .replace(/idlis/g, 'idli')
    .replace(/prawns/g, 'prawn')
    .replace(/eggs/g, 'egg')
  const exclude_allergens = []
  // Expand a list like "without egg, peanut and dairy" before extracting dish names.
  const ingredient = [...Object.values(allergies), 'nuts?'].join('|')
  const list = new RegExp(
    '\\b(no|without|avoid|exclude|skip|allergic to|allergy to|bina) ((?:' +
      ingredient +
      ')(?:\\s*(?:,|and|or|&)\\s*(?:' +
      ingredient +
      '))+)\\b',
    'g',
  )
  clean = clean.replace(
    list,
    (_, prefix, items) =>
      prefix + ' ' + items.replace(/\s*(?:,|&|\band\b|\bor\b)\s*/g, ' ' + prefix + ' '),
  )
  for (const [tag, words] of Object.entries(allergies)) {
    clean = clean.replace(
      new RegExp(
        '\\b(?:(?:no|bina|without|avoid|exclude|skip|allergic to|allergy to|cannot eat|can.t eat) (?:any )?(?:' +
          words +
          ')|(?:' +
          words +
          ')[ -](?:free|allergy|mat|nahi|intolerant))\\b',
        'g',
      ),
      () => {
        exclude_allergens.push(tag)
        return ' '
      },
    )
  }
  if (
    /\b(?:nuts?[- ](?:free|allergy)|(?:no|without|avoid|skip|exclude|allergic to|allergy to|bina|don.t want|not want|cannot eat|can.t eat) (?:any\s*)?nuts?)\b/.test(
      clean,
    )
  )
    exclude_allergens.push('tree_nut', 'peanut')
  const diet = /\bjain\b/.test(text)
    ? 'jain'
    : /\beggetarian\b/.test(text)
      ? 'eggetarian'
      : /\b(veg|vegetarian|shakahari|veggie)\b/.test(text.replace(/non[ -]?veg(etarian)?/g, ''))
        ? 'veg'
        : undefined
  // Allergy phrases have been extracted. Only treat the request as fully understood
  // when no unrecognised dish, modifier or instruction remains.
  const dietaryMeal = Boolean(
    diet &&
    /\b(food|meal|dish|dishes|options)\b/.test(clean) &&
    !clean
      .replace(
        /\b(please|show|find|list|suggest|recommend|browse|order|get|me|i|want|a|some|and|jain|eggetarian|veg|vegetarian|shakahari|veggie|food|meal|dish|dishes|options)\b/g,
        '',
      )
      .replace(/[\s,]+/g, ''),
  )
  const price =
    text
      .replace(/(\d),(?=\d{3})/g, '$1')
      .match(
        /(?:under|below|within|budget(?: of| is)?|up to|max(?:imum)?|less than|at most|upto)\s*(?:rs\.?|₹|inr)?\s*(\d+)\b(?!\s*min)/,
      ) ||
    text.match(/(?:₹|rs\.?)\s*(\d+)/) ||
    text.match(/(\d+)\s*(?:rupees|rs\b|ke andar|se kam)/)
  const eta = text.match(/(\d+)\s*(?:min|minute)/)
  const place = places.find(
    (r) =>
      new RegExp('\\b' + r.name.toLowerCase() + '\\b').test(text) ||
      new RegExp('\\b' + r.id.toLowerCase() + '\\b').test(text),
  )
  if (place) clean = clean.replace(place.name.toLowerCase(), '')
  const cuisine =
    ['south indian', 'north indian', 'street food', 'chinese', 'healthy', 'seafood'].find((c) =>
      clean.includes(c),
    ) || (/\b(desserts?|sweets?|meetha)\b/.test(clean) ? 'Desserts' : undefined)
  const query = names.find((n) => new RegExp('\\b' + n + '\\b').test(clean))
  const mild = /less spicy|not spicy|non.spicy|mild|no spice|kam teekha/.test(clean)
  const spicy = !mild && /spicy|fiery|teekha|teekhi|tikha|extra hot/.test(clean)
  const light = /light|healthy|halka/.test(clean)
  const quick = /\bfast\b|quick|jaldi|hurry/.test(clean)
  const f = {
    exclude_allergens: [...new Set(exclude_allergens)],
    diet,
    restaurant_id: place?.id,
    query,
    cuisine,
    min_spice: spicy ? 4 : undefined,
    max_spice: mild ? 2 : light ? 2 : undefined,
    max_eta_minutes: eta ? Number(eta[1]) : quick ? 30 : undefined,
  }
  if (!dietaryMeal && !place && !query && !cuisine && !spicy && !mild && !light && !quick) {
    if (intent === 'sweet') f.cuisine = 'Desserts'
    if (intent === 'spicy') f.min_spice = 4
    if (intent === 'quick' && !eta) f.max_eta_minutes = 30
    if (intent === 'light') f.max_spice = 2
  }
  const rating = text.match(
    /(\d(?:\.\d)?)\s*(?:stars?|\+ rating)|rating (?:over |above |of )?(\d(?:\.\d)?)/,
  )
  if (rating) f.min_rating = Number(rating[1] || rating[2])
  return {
    filters: f,
    qty: quantity(text),
    cap: price ? Number(price[1]) : undefined,
    place,
    dietaryMeal,
  }
}
