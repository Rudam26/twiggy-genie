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
    'has my order been picked up',
    'how far away is the rider',
    'delivery kab hogi',
  ],
  usual: [
    'repeat my last meal',
    'reorder my usual',
    'same food as yesterday',
    'what did I eat last time',
    'my regular please',
    'kal wala khana',
    'send my regular meal',
    'repeat the last thing i ordered',
    'phir se wahi khana',
  ],
  sweet: [
    'sweet tooth',
    'i would love a sweet treat',
    'something sugary',
    'meetha chahiye',
    'a sweet after dinner',
    'craving dessert',
    'kuch meetha milega',
    'finish with something sugary',
  ],
  light: [
    'a low calorie meal',
    'something lighter',
    'healthy lunch',
    'fresh and healthy',
    'halka khana',
    'nothing too heavy',
    'i would like a lighter bite',
    'kuch halka sa',
  ],
  spicy: [
    'bring on the heat',
    'something fiery',
    'hot and spicy',
    'teekha khana',
    'make my mouth burn',
    'a spicy snack',
    'extra chilli please',
    'something with a kick',
    'kuch teekha lao',
  ],
  quick: [
    'i am in a hurry',
    'fastest meal',
    'quick delivery',
    'as soon as possible',
    'jaldi bhejo',
    'need a quick bite',
    'i have very little time',
    'jaldi kuch bhej do',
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
    'let me see the choices',
    'can i look at the menu',
    'what could i try',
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
const numberWords = {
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
  chaar: 4,
  paanch: 5,
}
const amount = '(\\d+|' + Object.keys(numberWords).join('|') + ')'
export function quantity(text) {
  const valid =
    '\\b(?!\\s*(?:min|rupee|rs\\b|se kam|se zyada nahi|ke andar|you\\b|at most|per person|each))'
  const match =
    text.match(
      new RegExp(
        '\\b(?:make (?:it|that)|change (?:it )?to|family of|group of|for|quantity|qty|set to|order|get(?: me)?|add|send|want|need|give me|pack)\\s+' +
          amount +
          valid,
      ),
    ) ||
    text.match(new RegExp('^' + amount + valid)) ||
    text.match(
      new RegExp(
        '\\b' +
          amount +
          '\\s+(?:portions?|people|persons?|servings?|logo?n?|dosas?|idlis?|biryanis?|thalis?|rolls?|parathas?)\\b',
      ),
    ) ||
    text.match(/\bx\s*(\d+)\b/)
  return match ? (numberWords[match[1]] ?? Number(match[1])) : undefined
}

const ingredient =
  '(?:' + [...Object.values(allergies), 'nuts?', 'chicken', 'meat', 'non[ -]?veg'].join('|') + ')'
const series =
  ingredient + '(?:\\s*(?:,\\s*(?:(?:and|or)\\s+)?|\\band\\b|\\bor\\b|&|/)\\s*' + ingredient + ')*'
const avoid =
  'no|without|avoid|skip|exclude|allergic to|allergy to|sensitive to|intolerant to|bina|(?:cannot|can.t|do not|don.t|not|never) (?:eat|have|want|tolerate|consume|like)'
const exclusions = new RegExp(
  '\\b(?:' +
    avoid +
    ')\\s+(?:any\\s*)?(' +
    series +
    ')\\b|\\b(' +
    series +
    ')[ -](?:free|allergies|allergy|mat|nahi|intolerant|intolerance|makes? me sick|(?:is|are) (?:a no-go|my allergy))\\b',
  'g',
)
const tags = Object.entries(allergies).map(([tag, words]) => [
  tag,
  new RegExp('^(?:' + words + ')$'),
])
function restrictions(text) {
  const exclude_allergens = new Set()
  let noChicken = false,
    noMeat = false
  const clean = text.replace(exclusions, (_, before, after) => {
    for (const item of (before || after).match(new RegExp('\\b' + ingredient + '\\b', 'g')) ?? []) {
      if (item === 'chicken') noChicken = true
      else if (/^(meat|non[ -]?veg)$/.test(item)) noMeat = true
      else if (/^nuts?$/.test(item)) {
        exclude_allergens.add('peanut')
        exclude_allergens.add('tree_nut')
      } else for (const [tag, pattern] of tags) if (pattern.test(item)) exclude_allergens.add(tag)
    }
    return ' '
  })
  return { clean, exclude_allergens: [...exclude_allergens], noChicken, noMeat }
}
export function parse(text, intent) {
  const { clean: food, exclude_allergens, noChicken, noMeat } = restrictions(text)
  let clean = food
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/\b(biryani|dosa|idli|prawn|egg|thali|roll|paratha)s\b/g, '$1')
  const diet = /\bjain\b/.test(text)
    ? 'jain'
    : /\beggetarian\b/.test(text)
      ? 'eggetarian'
      : noMeat ||
          /\b(veg|vegetarian|shakahari|veggie)\b/.test(text.replace(/non[ -]?veg(etarian)?/g, ''))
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
  const currency = text.replace(/(\d),(?=\d{3})/g, '$1')
  const unitPrice = currency.match(
    /(?:₹|rs\.?)?\s*(\d+)\s*(?:rupees?|rs\.?)?\s*(?:each|per (?:person|dish|portion|head)|a head)\b/,
  )
  const priceText = unitPrice ? currency.replace(unitPrice[0], ' ') : currency
  const price =
    priceText.match(
      /(?:under|below|within|budget(?: of| is)?|up to|max(?:imum)?|less than|at most|upto|spend|no more than|limit(?: of| is)?|only have|can afford)\s*(?:rs\.?|₹|inr)?\s*(\d+)\b(?!\s*min)/,
    ) ||
    priceText.match(/(?:₹|rs\.?)\s*(\d+)/) ||
    priceText.match(
      /(\d+)\s*(?:rupees|rs\b|ke andar|se kam|se zyada nahi|at most|maximum|max\b|or less|only)/,
    )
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
    qty: quantity(food),
    cap: price ? Number(price[1]) : undefined,
    place,
    dietaryMeal,
    noChicken,
    unitPrice: unitPrice ? Number(unitPrice[1]) : undefined,
    unresolved:
      /\b(?:allerg(?:y|ic|ies)|intolerant|sensitive to|vegan|cannot (?:eat|have|tolerate)|can.t (?:eat|have|tolerate)|nut allergy)\b/.test(
        clean,
      ),
    clean,
  }
}
