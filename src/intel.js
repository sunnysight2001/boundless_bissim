// BOUNDLESS v3 – market intelligence: town snapshots, customer profiles, hidden potential, products and Head Office support.
// Everything here is fixed content or derived deterministically from it, so every player of a town sees the same market.

// A small deterministic hash so generated details (visitors, competitor strength…) vary by customer but never change.
function hash(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
const pick = (arr, seed) => arr[Math.floor(hash(seed) * arr.length) % arr.length];
const between = (a, b, seed, step = 1) => Math.round((a + (b - a) * hash(seed)) / step) * step;

// ----------------------------------------------------------------------------- products (SKUs)
// price: ₹ per unit (towns vary a little). margin: our gross margin. premium: counts towards premium share.
const SKUS = [
  { id: 'classic', name: 'Cacao Classic', price: 20, margin: 0.32, premium: false, img: 'products/cacao-classic.jpg', segments: 'Families, kirana shoppers, everyday treat', line: 'Our best-known bar. Sells everywhere, steady but slow-growing.' },
  { id: 'crispbite', name: 'CrispBite Wafer', price: 10, margin: 0.30, premium: false, img: 'products/crispbite-wafer.jpg', segments: 'Students, children, travellers', line: 'Cheap and crunchy. The impulse buy at the counter.' },
  { id: 'mini', name: 'Mini Moments', price: 5, margin: 0.28, premium: false, img: 'products/mini-moments.jpg', segments: 'Children, schools, price-conscious buyers', line: 'Single-bite packs. Big volume, thin margin.' },
  { id: 'dark70', name: 'Dark 70', price: 120, margin: 0.45, premium: true, img: 'products/dark-70.jpg', segments: 'Young professionals, café crowd, health-aware adults', line: 'Premium dark chocolate. High margin; needs the right shoppers.' },
  { id: 'celebration', name: 'Celebration Box', price: 350, margin: 0.42, premium: true, img: 'products/celebration-box.jpg', segments: 'Gifting: festivals, weddings, birthdays, corporate', line: 'Gift box. Huge in season, quiet the rest of the time.' },
  { id: 'nourish', name: 'Nourish Cacao', price: 40, margin: 0.40, premium: false, img: 'products/nourish-cacao.jpg', segments: 'Gym-goers, health-conscious families, office snackers', line: 'New healthy cocoa snack bar. Launches in Q3.', launchQuarter: 3 },
];
const SKU_IDS = SKUS.map(s => s.id);

// Per store type: our current sales split across SKUs (share) and how much its shoppers want each SKU (fit 0–1).
const STORE_SKU = {
  kirana:      { share: { classic: .36, crispbite: .30, mini: .26, dark70: .03, celebration: .05 }, fit: { classic: .85, crispbite: .9, mini: .9, dark70: .2, celebration: .35, nourish: .25 } },
  supermarket: { share: { classic: .24, crispbite: .14, mini: .10, dark70: .27, celebration: .25 }, fit: { classic: .7, crispbite: .5, mini: .45, dark70: .9, celebration: .8, nourish: .85 } },
  mall:        { share: { classic: .20, crispbite: .16, mini: .09, dark70: .30, celebration: .25 }, fit: { classic: .55, crispbite: .6, mini: .4, dark70: .9, celebration: .85, nourish: .6 } },
  school:      { share: { classic: .30, crispbite: .36, mini: .30, dark70: .02, celebration: .02 }, fit: { classic: .75, crispbite: .9, mini: .95, dark70: .1, celebration: .1, nourish: .7 } },
  cafe:        { share: { classic: .25, crispbite: .20, mini: .10, dark70: .35, celebration: .10 }, fit: { classic: .6, crispbite: .55, mini: .35, dark70: .9, celebration: .4, nourish: .8 } },
  petrol:      { share: { classic: .34, crispbite: .36, mini: .20, dark70: .05, celebration: .05 }, fit: { classic: .8, crispbite: .95, mini: .7, dark70: .3, celebration: .3, nourish: .4 } },
  gym:         { share: { classic: .20, crispbite: .22, mini: .08, dark70: .40, celebration: .10 }, fit: { classic: .35, crispbite: .45, mini: .3, dark70: .8, celebration: .15, nourish: 1 } },
  sweet:       { share: { classic: .15, crispbite: .05, mini: .10, dark70: .10, celebration: .60 }, fit: { classic: .5, crispbite: .25, mini: .4, dark70: .6, celebration: 1, nourish: .2 } },
  distributor: { share: { classic: .36, crispbite: .30, mini: .30, dark70: .02, celebration: .02 }, fit: { classic: .9, crispbite: .9, mini: .9, dark70: .2, celebration: .4, nourish: .3 } },
};

// What a typical store of each type looks like day to day.
const STORE_PROFILE = {
  kirana:      { visitors: [180, 420], bill: [60, 180], peak: '7–10 a.m. and 6–9 p.m.', season: 'Steady; peaks at festivals and month-start pay days', rival: 'chocozing' },
  supermarket: { visitors: [500, 1400], bill: [450, 1200], peak: 'Weekends 11 a.m.–8 p.m.', season: 'Weekend family shopping; gifting peaks at festivals', rival: 'velvetta' },
  mall:        { visitors: [900, 2500], bill: [150, 400], peak: 'Evenings and weekends', season: 'Holidays, weekends and festival sales', rival: 'velvetta' },
  school:      { visitors: [600, 3000], bill: [20, 60], peak: 'Lunch break and after classes', season: 'Term time only; quiet in vacations and exam leave', rival: 'quickbite' },
  cafe:        { visitors: [120, 380], bill: [180, 450], peak: 'Afternoons and late evenings', season: 'Busy in college terms and on weekends', rival: 'velvetta' },
  petrol:      { visitors: [400, 1100], bill: [40, 120], peak: 'Commute hours; late night', season: 'Travel peaks: long weekends and holidays', rival: 'chocozing' },
  gym:         { visitors: [150, 450], bill: [80, 250], peak: '6–9 a.m. and 6–10 p.m.', season: 'New-year and pre-summer sign-up rush', rival: 'quickbite' },
  sweet:       { visitors: [250, 800], bill: [300, 1500], peak: 'Evenings; festival weeks all day', season: 'Festivals and weddings: 3–4× normal sales', rival: 'chocozing' },
  distributor: { visitors: [40, 120], bill: [4000, 25000], peak: 'Mornings, when retailers restock', season: 'Stocks up 3–4 weeks before festivals', rival: 'chocozing' },
};

// ----------------------------------------------------------------------------- hidden potential, per customer
// [starting relationship 0–100, hidden SKU or null, clue]. The clue is something a sharp manager notices on a visit;
// the game never says "sell X here". Pushing the hidden SKU unlocks extra sales the store's type alone would not suggest.
const CUSTOMER_INTEL = {
  college: [
    [74, 'celebration', 'Students buy birthday gifts for friends here at midnight; the owner keeps asking if we have “something in a box”.'],
    [56, 'dark70', 'Students order “mocha with dark chocolate” all day. The owner asked whether there is a dark bar he could sell at the counter.'],
    [38, null, 'The principal wants smaller, lower-sugar portions. The canteen manager complains that our stock arrives late.'],
    [62, 'dark70', 'A cyclists’ club meets here on Sunday mornings; riders ask for “dark, less sugar”.'],
    [47, 'celebration', 'Parents visiting the hostels buy gifts on weekends, but the store has no gift shelf yet.'],
    [68, null, 'Supplies 40 small shops near campus. Wants a better scheme before the exam rush.'],
    [22, 'dark70', 'The Instagram crowd here posts “dark chocolate pairings” with their coffee.'],
    [14, 'nourish', 'Members keep asking the trainer for “something healthy but chocolate”.'],
    [26, 'celebration', 'The kiosk sells birthday gifts to students; chocolate boxes are its top request.'],
    [30, null, '800 students are moving into the new block; the owner wants cheap single-serve packs.'],
    [16, 'celebration', 'Festival gift boxes are its business; the owner is open to adding chocolate boxes.'],
    [8, null, 'Never been called on. Its canteen sells a rival’s wafers.'],
  ],
  temple: [
    [70, null, 'Gift boxes sell all year; the owner wants faster delivery before festival weeks.'],
    [64, 'celebration', 'Pilgrim lodges buy return-gift packets here in bulk.'],
    [58, null, 'Supplies the parikrama route; complains that rival vans visit twice as often.'],
    [44, 'celebration', 'Bus groups buy gifts to take home on the way back.'],
    [52, 'dark70', 'Weekend families from the city ask for “the dark chocolate we get at home”.'],
    [36, null, 'The trust that runs the canteen is cautious about sugar for children.'],
    [18, 'celebration', 'Pilgrims want premium packs to offer at the temple and take home.'],
    [22, 'celebration', 'The new plaza draws pilgrims who shop for souvenirs and gifts.'],
    [28, null, 'Crowds at dawn; sells out of small packs by 8 a.m.'],
    [20, 'dark70', 'City visitors at the lodge café order coffee and something premium with it.'],
    [12, 'nourish', 'Retreat visitors are health-conscious and read every label.'],
    [10, null, 'New pump on the bypass; owner is still choosing brands.'],
  ],
  tech: [
    [72, null, 'Our best shelf in town; the manager tracks sales per shelf metre every week.'],
    [58, 'nourish', 'Office crowd asks for “healthy snacks for meetings”.'],
    [66, 'dark70', 'Young professionals in the PGs buy dark chocolate for late-night work.'],
    [48, null, 'Commuters buy quick snacks; the owner wants a better counter display.'],
    [40, 'nourish', 'Members ask the front desk for protein and healthy snack bars.'],
    [60, 'celebration', 'Supplies office pantries; HR teams ask about gift boxes at year-end.'],
    [24, 'celebration', 'Prime spot in the mall that opens next month.'],
    [14, 'dark70', 'Imported brands on every shelf; the buyer wants something premium and local.'],
    [20, 'nourish', 'Runs six office pantries; employees ask for healthier options.'],
    [16, 'nourish', 'Open 24 hours; night-shift members buy snacks at the door.'],
    [18, 'celebration', 'Designer sweets for corporate gifting; Diwali orders are its year.'],
    [8, null, 'Parents here care about health and read every label.'],
  ],
  market: [
    [70, null, 'Sets prices for the whole market. Wants a better scheme than ChocoZing’s.'],
    [62, 'celebration', 'Vegetable-market traders buy gift boxes for their families at festivals.'],
    [54, null, 'Cloth-market traders snack all day; the owner wants small packs on the counter.'],
    [46, null, 'Bus passengers buy in a hurry; the counter is cluttered.'],
    [42, 'dark70', 'Festival boxes are famous here; richer customers ask for premium chocolate too.'],
    [34, null, 'Strict about promotions; the principal respects regular, polite visits.'],
    [12, null, 'Rival wholesaler; never stocked us. Margin is all it talks about.'],
    [20, 'dark70', 'The first modern store in town; aspiring families will shop here.'],
    [24, null, 'Railway passengers buy in a rush; the shop runs out of wafers by evening.'],
    [18, 'celebration', 'Weekly-market shoppers buy gifts here for village weddings.'],
    [16, 'crispbite', 'Three tea-stall outlets; customers want something crunchy with chai.'],
    [10, null, 'New truckers’ stop on the bypass.'],
  ],
  coastal: [
    [68, 'dark70', 'Tourists on the promenade ask for “something premium to take home”.'],
    [56, 'dark70', 'Beach café; tourists order dessert and coffee at sunset.'],
    [52, null, 'Local families buy small packs; the owner wants fewer, more reliable deliveries.'],
    [62, 'celebration', 'Resorts buy their supplies here and ask about welcome-gift boxes.'],
    [40, null, 'Weekend city traffic; the owner wants a better counter display.'],
    [46, 'celebration', 'Famous bakery; tourists buy gift boxes to carry home.'],
    [20, 'celebration', 'Gift shop inside the biggest resort; guests buy souvenirs.'],
    [22, 'dark70', 'New tourist market by the lighthouse; visitors pay for premium.'],
    [14, 'nourish', 'Surfers and yoga tourists read every label.'],
    [24, null, 'Harbour workers and ferry passengers; very price-sensitive.'],
    [18, null, 'Supplies villages along the coast; wants a better scheme.'],
    [10, null, 'Big school; the annual sports day draws all the parents.'],
  ],
  industrial: [
    [72, null, 'Rush at every shift change; the owner wants stock delivered before shifts.'],
    [60, 'celebration', 'Supplies canteens; managers order gift boxes for bonus season.'],
    [50, null, 'Feeds 3,000 workers a day; the canteen manager wants value packs.'],
    [44, null, 'Truckers and night-shift workers buy quick snacks.'],
    [56, null, 'Families of workers; very price-sensitive.'],
    [38, 'dark70', 'Managers’ township; better incomes and city tastes.'],
    [16, null, 'New plant hiring 2,000 workers soon; choosing canteen suppliers now.'],
    [22, 'celebration', 'Railway families buy gifts for festivals and weddings.'],
    [12, 'nourish', 'Young workers who play football and kabaddi; they want energy snacks.'],
    [20, 'celebration', 'Bonus-time gifting from managers.'],
    [14, null, 'Big cash-and-carry on the highway; buys in bulk.'],
    [18, 'dark70', 'Supervisors’ café; they ask for “something better than wafers”.'],
  ],
};

// ----------------------------------------------------------------------------- town snapshots
// population in lakh, income ₹ per person per year, age split %, shopper segments %, the town's whole chocolate market
// (₹ lakh a quarter, all brands), localities, trends, three years of our growth and a written brief.
const TOWN_INTEL = {
  college: {
    population: 1.8, income: 140000, age: { 'Under 15': 17, '15–24': 38, '25–44': 29, '45+': 16 },
    segments: { Students: 40, 'Young families': 24, 'Traders & shopkeepers': 16, 'Faculty & staff': 10, Others: 10 }, market: 150,
    localities: [['Campus Gate', 'Hostels, cafés and late-night shops. Busy till 2 a.m.'], ['Old Market', 'Family kiranas and the wholesaler.'], ['Riverside', 'Second college and the new hostel block. Under-served.'], ['Station Road', 'Petrol pumps and bus stops.']],
    trends: ['Students snack late during exams and order online.', 'Café culture is growing fast near campus.', 'Gym-going and “healthy snacking” are rising among students.'],
    history: [12, 21, 16],
    brief: 'College Town has grown every year. The jump in Year 2 came from two new hostels; growth slowed last year as Velvetta opened branded cafés. Everyday packs carry the volume, but most of our customers sit around Campus Gate: Riverside is almost untouched.',
  },
  temple: {
    population: 1.2, income: 110000, age: { 'Under 15': 22, '15–24': 18, '25–44': 30, '45+': 30 },
    segments: { Pilgrims: 35, 'Local families': 30, 'Shopkeepers & lodges': 20, 'Students': 8, Others: 7 }, market: 140,
    localities: [['Temple Road', 'Sweet shops and gift stores; crowds all year.'], ['Ghats', 'River ghats; huge crowds at dawn.'], ['New Plaza', 'Pilgrim shopping plaza that opened last year.'], ['Bypass', 'Buses, pumps and new lodges.']],
    trends: ['Pilgrim numbers grow every year.', 'Gifting moves from loose sweets to boxed gifts.', 'City visitors bring city tastes (dark chocolate, premium).'],
    history: [9, 14, 19],
    brief: 'Temple Town is speeding up: more pilgrims every year, and more of them buy boxed gifts to take home. Our business leans on two big gift-sellers; the new plaza and the bypass are where the next customers are.',
  },
  tech: {
    population: 2.4, income: 320000, age: { 'Under 15': 15, '15–24': 20, '25–44': 46, '45+': 19 },
    segments: { 'Young professionals': 42, 'Families': 26, 'Students': 10, 'Office pantries': 12, Others: 10 }, market: 190,
    localities: [['IT Park', 'Offices, cafés and premium stores.'], ['PG Lanes', 'Young professionals in shared housing.'], ['Phoenix Mall', 'Opens next month; 120 stores.'], ['Ring Road', 'Commuters and fuel stops.']],
    trends: ['Premium and “mindful” snacking are growing fastest.', 'Companies spend more on employee wellness and gifting.', 'Quick-commerce apps deliver in 10 minutes.'],
    history: [18, 24, 20],
    brief: 'Tech Suburb is the richest and fastest-growing town. Shoppers pay for premium and healthy products, but Velvetta is strong in modern stores. Offices and the new mall are big, untapped doors.',
  },
  market: {
    population: 1.5, income: 95000, age: { 'Under 15': 24, '15–24': 20, '25–44': 30, '45+': 26 },
    segments: { 'Families': 38, 'Traders': 25, 'Travellers': 15, 'Students': 12, Others: 10 }, market: 145,
    localities: [['Mandi', 'Wholesale lanes; prices are set here.'], ['Cloth Market', 'Traders snack all day.'], ['Bus Stand', 'Being rebuilt; new shops coming.'], ['Station Road', 'Railway passengers.']],
    trends: ['Price wars between brands at kirana stores.', 'The first modern stores are opening.', 'Weekly haat brings villages into town.'],
    history: [7, 11, 9],
    brief: 'Market Town grows slowly and fights on price. Wholesalers decide what reaches 300 small shops. Growth will come from coverage, new retail clusters and the first modern stores, not from bigger schemes alone.',
  },
  coastal: {
    population: 0.9, income: 150000, age: { 'Under 15': 18, '15–24': 20, '25–44': 34, '45+': 28 },
    segments: { 'Tourists': 38, 'Local families': 30, 'Resorts & hotels': 14, 'Fishing & harbour': 10, Others: 8 }, market: 135,
    localities: [['Beach Road', 'Promenade, cafés and kiosks.'], ['Resort Belt', 'Big resorts and their shops.'], ['Harbour', 'Workers and ferry passengers.'], ['Lighthouse', 'New tourist market.']],
    trends: ['Tourist seasons are getting longer.', 'Tourists buy premium souvenirs.', 'Heat and humidity hurt shops without cooling.'],
    history: [15, 6, 18],
    brief: 'Coastal Town swings with the tourist season: Year 2 dipped after a weak season, then bounced back. Tourists pay for premium and gifts; local families want small, cheap packs. Resorts and the new lighthouse market are open doors.',
  },
  industrial: {
    population: 2.0, income: 120000, age: { 'Under 15': 21, '15–24': 24, '25–44': 37, '45+': 18 },
    segments: { 'Shift workers': 42, 'Worker families': 28, 'Managers': 10, 'Truckers & travellers': 10, Others: 10 }, market: 150,
    localities: [['Gate 2', 'Shift-change rush at the factory gates.'], ['Labour Colony', 'Worker families; price-sensitive.'], ['Township', 'Managers’ homes; better incomes.'], ['Highway', 'Trucks and the cash-and-carry.']],
    trends: ['A new auto plant will hire 2,000 workers.', 'Longer shifts change when people shop.', 'Bonus season drives a gifting spike.'],
    history: [10, 8, 13],
    brief: 'Industrial Town moves with the factories: shifts, hiring and bonuses. Value packs sell at the gates; managers in the township buy premium. The new auto plant is the biggest opportunity this year.',
  },
};

// Small per-town price differences (±5%), so every town has its own economics.
function skuPrice(townId, skuId) {
  const s = SKUS.find(x => x.id === skuId);
  return Math.round(s.price * (0.95 + 0.1 * hash(townId + skuId)));
}

// ----------------------------------------------------------------------------- Head Office support
// One request a quarter. HO backs plans that promise real growth; the cost is charged to your profit.
const HO_SUPPORT = [
  { id: 'campaign', name: 'Regional brand campaign', icon: '📣', cost: 2.0, what: 'Radio, hoardings and social ads across your town.', when: 'Useful when many stores could sell more, when you are pushing a new product or new customers, or when shoppers do not know us yet.' },
  { id: 'merch', name: 'Merchandising squad', icon: '🧰', cost: 1.2, what: 'A team that sets up eye-level shelves and counter units.', when: 'Useful when you are already using Shelf display in busy self-service stores: supermarkets, petrol shops and malls.' },
  { id: 'kam', name: 'Key-account manager visit', icon: '🤝', cost: 1.0, what: 'A senior manager visits your biggest chosen customer with you.', when: 'Useful when a big customer is cooling towards us, or a large prospect needs a senior push to sign.' },
  { id: 'tradefund', name: 'Trade-scheme fund', icon: '💰', cost: 2.5, what: 'Extra money for retailer schemes.', when: 'Useful in a price war at kirana stores and wholesalers. Makes every retailer scheme you run twice as strong.' },
];
const HO_MIN_JUMP = 0.10; // HO backs plans that promise at least +10% over last quarter

// ----------------------------------------------------------------------------- customer detail
function customerIntel(townId, i, typeId, name) {
  const row = (CUSTOMER_INTEL[townId] || [])[i] || [40, null, ''];
  const p = STORE_PROFILE[typeId];
  const seed = townId + name;
  return {
    rel: row[0], hidden: row[1] ? { sku: row[1], clue: row[2] } : null, clue: row[2],
    visitors: between(p.visitors[0], p.visitors[1], seed + 'v', 10), bill: between(p.bill[0], p.bill[1], seed + 'b', 10),
    peak: p.peak, season: p.season,
    rival: p.rival, rivalPosition: pick(['leads here', 'is level with us', 'is behind us'], seed + 'r'),
    ourShare: i < 6 ? 0.30 + 0.3 * hash(seed + 's') : 0, // our share of this store's chocolate sales today
  };
}

module.exports = { SKUS, SKU_IDS, STORE_SKU, STORE_PROFILE, CUSTOMER_INTEL, TOWN_INTEL, HO_SUPPORT, HO_MIN_JUMP, skuPrice, customerIntel, hash };
