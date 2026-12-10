// BOUNDLESS v2 – game content: towns, customers, products, activities, news and rivals.
// All money is in ₹ lakh per quarter.

const ENGINE_VERSION = '3.0.0';
const QUARTERS = 4;

// Activities. Most go to named customers (cost = coins per customer); Digital is town-wide, bought in levels.
const ACTIVITIES = [
  { id: 'sampling', name: 'Sampling', icon: '🍫', img: 'products/sampling.jpg', cost: 20, blurb: 'Let shoppers taste. Strong where people try new things.' },
  { id: 'display', name: 'Shelf display', icon: '🗄️', img: 'products/shelf-display.jpg', cost: 15, blurb: 'Win the eye-level shelf. Strong in busy self-service stores.' },
  { id: 'scheme', name: 'Retailer scheme', icon: '🤝', cost: 25, blurb: 'Extra margin or free goods for the retailer. Moves volume, costs profit.' },
  { id: 'event', name: 'Local event', icon: '🎪', img: 'news/town-fair.jpg', cost: 30, blurb: 'Be where the crowd is: fairs, fests, sports days.' },
  { id: 'visits', name: 'Extra visits', icon: '🚶', cost: 10, blurb: 'More calls: better relationships and faster problem solving.' },
  { id: 'digital', name: 'Digital', icon: '📱', img: 'news/viral-trend.jpg', cost: 20, townWide: true, blurb: 'Social posts, WhatsApp groups, delivery apps. Reaches the whole town.' },
];
const CUSTOMER_ACTS = ['sampling', 'display', 'scheme', 'event', 'visits'];
const DIGITAL_LEVELS = [{ level: 0, name: 'None', coins: 0 }, { level: 1, name: 'Basic', coins: 20 }, { level: 2, name: 'Strong', coins: 40 }];
// Activities cost about twice what they did in v3.0 and hit harder, so a budget is a handful of real choices, not a page of ticks.
// News tests were written in the old coin units: they are compared after dividing by this scale.
const COIN_SCALE = 2;
// Saying yes to the Regional Manager's challenge: a joint visit at one customer, plus one perk the player picks.
const RM_PERKS = [
  { id: 'free', icon: '🎁', name: 'One free activity', what: 'Add one activity for a chosen customer at no coin cost.' },
  { id: 'intel', icon: '🔎', name: 'Market intel', what: 'Your RM tells you what one customer’s shoppers are quietly asking for.' },
  { id: 'shield', icon: '🛡️', name: 'Shield', what: 'QuickBite cannot copy your activities this quarter or next.' },
  { id: 'hofast', icon: '🏢', name: 'Head Office fast-track', what: 'One Head Office support at no cost to profit, even after a missed target.' },
  { id: 'pulse', icon: '⚡', name: 'Extra pulse move', what: 'Three adjustments mid-quarter instead of two.' },
];
const ACT_IDS = ACTIVITIES.map(a => a.id);

const PRODUCTS = [
  { id: 'classic', name: 'Cacao Classic', kind: 'everyday', img: 'products/cacao-classic.jpg' },
  { id: 'crispbite', name: 'CrispBite Wafer', kind: 'everyday', img: 'products/crispbite-wafer.jpg' },
  { id: 'mini', name: 'Mini Moments', kind: 'everyday', img: 'products/mini-moments.jpg' },
  { id: 'dark70', name: 'Dark 70', kind: 'premium', img: 'products/dark-70.jpg' },
  { id: 'celebration', name: 'Celebration Box', kind: 'premium', img: 'products/celebration-box.jpg' },
  { id: 'nourish', name: 'Nourish Cacao', kind: 'new', img: 'products/nourish-cacao.jpg', launchQuarter: 3 },
];

// Product focus is a lead SKU per customer; these mix groups are derived from it for news cards and charts.
const MIXES = {
  everyday: { name: 'Everyday push', premiumShare: 0.15, margin: 0.32 },
  balanced: { name: 'Balanced', premiumShare: 0.35, margin: 0.35 },
  premium: { name: 'Premium push', premiumShare: 0.60, margin: 0.43 },
};

// Store types: picture, tags, how well each activity works there (sampling, display, scheme, event, digital, visits),
// how much the store's shoppers like premium, and how well Nourish Cacao fits.
const STORE_TYPES = {
  kirana:      { label: 'Kirana store',        store: 'stores/kirana-store.jpg',       face: 'customers/kirana-owner.jpg',        tags: ['kirana', 'everyday'],       aff: [0.8, 1.3, 1.6, 0.5, 0.3, 1.0], prem: 0.20, nourish: 0.2 },
  supermarket: { label: 'Supermarket',         store: 'stores/supermarket.jpg',        face: 'customers/supermarket-manager.jpg', tags: ['modern', 'premium'],        aff: [1.3, 1.6, 0.8, 0.5, 1.0, 0.3], prem: 0.70, nourish: 0.8 },
  mall:        { label: 'Mall kiosk',          store: 'stores/mall-kiosk.jpg',         face: 'customers/mall-kiosk-owner.jpg',    tags: ['mall', 'premium', 'youth'], aff: [1.6, 1.0, 0.3, 1.3, 0.8, 0.5], prem: 0.80, nourish: 0.5 },
  school:      { label: 'School canteen',      store: 'stores/school-canteen.jpg',     face: 'customers/school-principal.jpg',    tags: ['school', 'youth'],          aff: [1.3, 0.5, 0.3, 1.6, 0.8, 1.0], prem: 0.25, nourish: 0.6 },
  cafe:        { label: 'Café',                store: 'stores/cafe.jpg',               face: 'customers/cafe-owner.jpg',          tags: ['cafe', 'youth', 'health'],  aff: [1.6, 0.8, 0.3, 1.0, 1.3, 0.5], prem: 0.60, nourish: 0.8 },
  petrol:      { label: 'Petrol-pump shop',    store: 'stores/petrol-pump-shop.jpg',   face: 'customers/petrol-shop-manager.jpg', tags: ['impulse'],                  aff: [0.5, 1.6, 1.3, 0.3, 0.8, 1.0], prem: 0.35, nourish: 0.3 },
  gym:         { label: 'Gym counter',         store: 'stores/gym-counter.jpg',        face: 'customers/gym-owner.jpg',           tags: ['health', 'youth'],          aff: [1.6, 0.8, 0.3, 1.0, 1.3, 0.5], prem: 0.55, nourish: 1.0 },
  sweet:       { label: 'Sweet shop',          store: 'stores/sweet-shop.jpg',         face: 'customers/sweet-shop-owner.jpg',    tags: ['gifting', 'premium'],       aff: [0.8, 1.3, 1.0, 0.5, 0.3, 1.6], prem: 0.85, nourish: 0.2 },
  distributor: { label: 'Wholesale distributor', store: 'stores/distributor-godown.jpg', face: 'customers/distributor.jpg',       tags: ['wholesale', 'kirana'],      aff: [0.3, 0.5, 1.6, 0.8, 1.0, 1.3], prem: 0.30, nourish: 0.2 },
};

// The shared blueprint: every town has the same six existing sales values and six prospect potentials.
const EXISTING_SLOTS = [16, 12, 10, 9, 7, 6];   // current quarterly sales, ₹ lakh (total 60)
const PROSPECT_SLOTS = [14, 11, 9, 8, 6, 5];    // full quarterly potential once won (total 53)

// Each town: [type, shop name, owner, one-line profile]. First six are existing customers (in slot order), last six prospects.
const TOWNS = [
  {
    id: 'college', name: 'College Town', character: 'Students, cafés and hostels', invites: 'Everyday products, impulse, digital', color: '#1F6F6A',
    customers: [
      ['kirana', 'Sharma General Store', 'Ramesh Sharma', 'Busy store opposite the boys’ hostel. Sells by volume, loves schemes.'],
      ['cafe', 'Brew & Books Café', 'Arjun Nair', 'Students study here for hours. Open to tasting new things.'],
      ['school', 'St. Xavier’s College Canteen', 'Dr. Meera Iyer', 'Huge footfall at lunch. The principal is careful about what is sold.'],
      ['petrol', 'Campus Fuel Stop', 'Suresh Patil', 'Late-night snack stop for bikers and students.'],
      ['supermarket', 'FreshMart Express', 'Priya Menon', 'Small modern store; tracks every shelf metre.'],
      ['distributor', 'Gupta Traders', 'Mahesh Gupta', 'Supplies 40 small shops around campus. Thinks in cartons.'],
      ['cafe', 'Third Wave Coffee Lab', 'Kabir Shah', 'New premium café, Instagram crowd. Picky about brands.'],
      ['gym', 'IronHouse Gym', 'Rohan Desai', 'Fitness students; protein bars sell fast here.'],
      ['mall', 'CityWalk Mall Kiosk', 'Neha Kapoor', 'Kiosk in the small mall near the college gate.'],
      ['kirana', 'New Hostel Mart', 'Imran Qureshi', 'Opened beside the new hostel block. Still choosing suppliers.'],
      ['sweet', 'Annapurna Sweets', 'Gopal Agarwal', 'Old family sweet shop; gifting at festivals.'],
      ['school', 'Riverside Junior College', 'Mrs. Lata Rao', 'Second campus across the river. Never been called on.'],
    ],
  },
  {
    id: 'temple', name: 'Temple Town', character: 'Pilgrims, festivals and sweet shops', invites: 'Gifting, premium, seasonal peaks', color: '#9A4F1C',
    customers: [
      ['sweet', 'Shri Krishna Mithai Bhandar', 'Gopal Agarwal', 'Biggest sweet shop on the temple road. Gift boxes all year.'],
      ['kirana', 'Lakshmi Provision Store', 'Ramesh Sharma', 'Family kirana that every pilgrim lodge buys from.'],
      ['distributor', 'Temple Road Distributors', 'Mahesh Gupta', 'Supplies shops along the parikrama route.'],
      ['petrol', 'Highway Pilgrim Stop', 'Suresh Patil', 'Buses stop here on the way to the temple.'],
      ['supermarket', 'Mangal Supermarket', 'Priya Menon', 'Only modern store in town. Families shop on weekends.'],
      ['school', 'Vidya Mandir School', 'Dr. Meera Iyer', 'Large school; canteen run by the trust.'],
      ['sweet', 'Prasad Gift House', 'Hari Prasad', 'Sells gift hampers to pilgrims. Wants premium packs.'],
      ['mall', 'Teerth Plaza Kiosk', 'Neha Kapoor', 'Kiosk in the new pilgrim shopping plaza.'],
      ['kirana', 'Ghat Corner Store', 'Imran Qureshi', 'Small shop at the river ghat; crowds at dawn.'],
      ['cafe', 'Dharamshala Café', 'Arjun Nair', 'Café attached to a big pilgrim lodge.'],
      ['gym', 'Yoga & Fitness Centre', 'Rohan Desai', 'Yoga retreat visitors; health-conscious.'],
      ['petrol', 'Bypass Fuel Mart', 'Vikram Singh', 'New pump on the bypass road.'],
    ],
  },
  {
    id: 'tech', name: 'Tech Suburb', character: 'Offices, malls and gyms', invites: 'Premium, mindful snacks, supermarkets', color: '#3F5FA8',
    customers: [
      ['supermarket', 'Nature’s Basket Plus', 'Priya Menon', 'Premium supermarket next to the IT park.'],
      ['cafe', 'Byte Café', 'Arjun Nair', 'Office crowd café; meetings all day.'],
      ['kirana', 'Tech Park Daily Needs', 'Ramesh Sharma', 'Kirana serving the PG accommodations.'],
      ['petrol', 'Ring Road Fuel & Shop', 'Suresh Patil', 'Commuter stop on the ring road.'],
      ['gym', 'Cult Fit Studio', 'Rohan Desai', 'Young professionals before and after work.'],
      ['distributor', 'Metro Wholesale', 'Mahesh Gupta', 'Supplies office pantries and small stores.'],
      ['mall', 'Phoenix Mall Kiosk', 'Neha Kapoor', 'Prime spot in the mall that opens next month.'],
      ['supermarket', 'Gourmet Galleria', 'Kavya Reddy', 'High-end grocery; imported brands on every shelf.'],
      ['cafe', 'Corporate Pantry Co.', 'Kabir Shah', 'Runs pantries in six office towers.'],
      ['gym', 'Anytime Fitness Hub', 'Vikram Singh', 'Open 24 hours; snack counter by the door.'],
      ['sweet', 'Modern Mithai Studio', 'Gopal Agarwal', 'Designer sweets for corporate gifting.'],
      ['school', 'Global International School', 'Dr. Meera Iyer', 'Expensive school; parents care about health.'],
    ],
  },
  {
    id: 'market', name: 'Market Town', character: 'Wholesale and a dense kirana network', invites: 'Coverage, schemes, volume', color: '#B4532A',
    customers: [
      ['distributor', 'Bansal Wholesale Mandi', 'Mahesh Gupta', 'Biggest wholesaler; sets prices for the whole market.'],
      ['kirana', 'Ganesh Kirana', 'Ramesh Sharma', 'Corner store at the vegetable market.'],
      ['kirana', 'Patel Provision', 'Imran Qureshi', 'Serves the cloth market traders.'],
      ['petrol', 'Bus Stand Fuel Shop', 'Suresh Patil', 'Next to the bus stand; buses all day.'],
      ['sweet', 'Halwai Chowk Sweets', 'Gopal Agarwal', 'Famous for festival boxes.'],
      ['school', 'Govt. Higher Secondary School', 'Dr. Meera Iyer', 'Large school; strict about promotions.'],
      ['distributor', 'Jain Brothers Distributors', 'Vikram Singh', 'Rival wholesaler; never stocked us.'],
      ['supermarket', 'Reliance Smart Point', 'Priya Menon', 'First modern store; opening soon.'],
      ['kirana', 'Station Road Stores', 'Ramesh Iyer', 'Busy shop near the railway station.'],
      ['kirana', 'Haat Bazaar Store', 'Salim Khan', 'Weekly-market shop with a loyal crowd.'],
      ['cafe', 'Chai Point Junction', 'Arjun Nair', 'Busy tea stall chain; three outlets.'],
      ['petrol', 'Bypass Fuel Stop', 'Kabir Shah', 'New truckers’ stop on the bypass.'],
    ],
  },
  {
    id: 'coastal', name: 'Coastal Town', character: 'Tourists, resorts and weekends', invites: 'Premium gifting, seasonality', color: '#2B7A99',
    customers: [
      ['mall', 'Beach Road Kiosk', 'Neha Kapoor', 'Kiosk on the beach promenade.'],
      ['cafe', 'Sunset Shack Café', 'Arjun Nair', 'Beach café; tourists all evening.'],
      ['kirana', 'Fishermen’s Colony Store', 'Ramesh Sharma', 'Local families; small packs only.'],
      ['supermarket', 'Coast Mart', 'Priya Menon', 'Where resorts buy their supplies.'],
      ['petrol', 'Coastal Highway Fuel', 'Suresh Patil', 'Weekend traffic from the city.'],
      ['sweet', 'Goa Bakery & Sweets', 'Gopal Agarwal', 'Famous bakery; tourists buy gift boxes.'],
      ['cafe', 'Resort Lobby Store', 'Kabir Shah', 'Gift shop inside the biggest resort.'],
      ['mall', 'Lighthouse Market Kiosk', 'Kavya Reddy', 'New tourist market next to the lighthouse.'],
      ['gym', 'Surf & Yoga Club', 'Rohan Desai', 'Surfers and yoga tourists.'],
      ['kirana', 'Harbour Corner Store', 'Imran Qureshi', 'Harbour workers and ferry passengers.'],
      ['distributor', 'Konkan Distributors', 'Mahesh Gupta', 'Supplies villages along the coast.'],
      ['school', 'Coastal Public School', 'Dr. Meera Iyer', 'Big school; annual sports day draws parents.'],
    ],
  },
  {
    id: 'industrial', name: 'Industrial Town', character: 'Factory canteens and shift workers', invites: 'Value packs, kirana stores', color: '#5E6B3A',
    customers: [
      ['kirana', 'Shift Gate Kirana', 'Ramesh Sharma', 'Outside Gate 2; rush at every shift change.'],
      ['distributor', 'Industrial Area Suppliers', 'Mahesh Gupta', 'Supplies canteens and labour colonies.'],
      ['school', 'Tata Steel Works Canteen', 'Dr. Meera Iyer', 'Feeds 3,000 workers a day.'],
      ['petrol', 'Truck Terminal Fuel', 'Suresh Patil', 'Truckers and night-shift workers.'],
      ['kirana', 'Labour Colony Store', 'Imran Qureshi', 'Families of workers; very price-sensitive.'],
      ['supermarket', 'Township Supermarket', 'Priya Menon', 'Managers’ township; better incomes.'],
      ['school', 'New Auto Plant Canteen', 'Vikram Singh', 'New plant hiring 2,000 workers soon.'],
      ['kirana', 'Railway Colony Kirana', 'Salim Khan', 'Railway quarters; steady families.'],
      ['gym', 'Workers’ Sports Club', 'Rohan Desai', 'Football and kabaddi club for young workers.'],
      ['sweet', 'Township Sweets', 'Gopal Agarwal', 'Bonus-time gifting from managers.'],
      ['distributor', 'Highway Cash & Carry', 'Kabir Shah', 'Big cash-and-carry on the highway.'],
      ['cafe', 'Shift Break Café', 'Arjun Nair', 'Small café for supervisors.'],
    ],
  },
];

// Rivals: fixed computer brands. Every town faces one of each style.
const RIVALS = [
  { id: 'chocozing', name: 'ChocoZing', style: 'Price fighter', blurb: 'Cuts prices and floods kirana stores.' },
  { id: 'velvetta', name: 'Velvetta', style: 'Brand builder', blurb: 'Big premium brand; loud advertising.' },
  { id: 'quickbite', name: 'QuickBite', style: 'Fast follower', blurb: 'Copies whatever works, one quarter later.' },
];

// ----------------------------------------------------------------------------- news cards
// test: when a team counts as having spotted an opportunity or handled a threat.
// effect: what happens to sales of the matching customers (tag, 'focus' or 'all'): gain when spotted, loss when missed.
const SHARED_NEWS = {
  1: [
    { id: 'viral', title: 'A chocolate-snack trend is going viral', text: 'Short videos of “chocolate + chai” are trending with young people across the state.', img: 'news/viral-trend.jpg', kind: 'opportunity',
      test: { coins: { activity: 'digital', min: 15 } }, effect: { tag: 'youth', gain: 0.10 },
      spotted: 'You rode the trend online and young shoppers came looking for us.', missed: 'The trend came and went without us. Digital was the door.' },
  ],
  2: [
    { id: 'copy', title: 'QuickBite copies your best activity', text: 'Our rival QuickBite has started doing exactly what worked for you last quarter, in the same stores.', img: 'news/rival-van.jpg', kind: 'threat',
      test: { reduceCopied: { max: 25 } }, effect: { tag: 'focus', loss: 0.06 },
      spotted: 'You moved your effort before the copy bit hard.', missed: 'You kept pouring coins into the copied activity, and it gave less each time.' },
  ],
  3: [
    { id: 'launch', title: 'Cacao Nation launches Nourish Cacao', text: 'A healthy cocoa snack bar is now available. Which of your customers should get it first?', img: 'products/nourish-cacao.jpg', kind: 'opportunity',
      test: { nourish: { minFit: 0.8 } }, effect: { nourishFit: true, gain: 0.12 },
      spotted: 'You placed Nourish Cacao where health-minded shoppers already were.', missed: 'Nourish Cacao went to stores where nobody was looking for it.' },
    { id: 'festival', title: 'Festival season is coming', text: 'Diwali is six weeks away. Families are planning gifts and sweets.', img: 'news/festival-season.jpg', kind: 'opportunity',
      test: { mixCount: { mix: 'premium', min: 2 } }, effect: { tag: 'premium', gain: 0.12 },
      spotted: 'You pushed premium and gift packs into the festival rush.', missed: 'Festival shoppers wanted gifts; our shelves showed everyday bars.' },
  ],
  4: [
    { id: 'rule', title: 'New rule: no promotions near schools', text: 'From this quarter, no sampling or events within 100 metres of any school.', img: 'news/new-rule-notice.jpg', kind: 'threat',
      test: { avoid: { tag: 'school', activities: ['sampling', 'event'], max: 0 } }, effect: { tag: 'school', loss: 0.15 },
      spotted: 'You changed the school plan in time and stayed within the rule.', missed: 'You kept promoting at a school. It was stopped and cost goodwill.' },
  ],
};

// Mid-quarter flash news (Q2–Q4), shown at the pulse.
const FLASH_NEWS = {
  2: { id: 'fair', title: 'Flash: town fair in month 3', text: 'The town has announced a three-day fair next month. Stalls are still available.', img: 'news/town-fair.jpg', kind: 'opportunity',
    test: { any: [{ coins: { activity: 'event', min: 15 } }, { idea: ['event'] }] }, effect: { tag: 'all', gain: 0.05 },
    spotted: 'You took a stall at the fair and met thousands of families.', missed: 'The fair drew the whole town. We were not there.' },
  3: { id: 'pricecut', title: 'Flash: ChocoZing cuts prices at kirana stores', text: 'ChocoZing is offering kirana owners an extra 5% margin this month.', img: 'news/rival-van.jpg', kind: 'threat',
    test: { any: [{ coins: { activity: 'scheme', min: 10 } }, { coins: { activity: 'visits', min: 15 } }] }, effect: { tag: 'kirana', loss: 0.10 },
    spotted: 'You defended your kirana stores with visits and a fair scheme.', missed: 'ChocoZing’s offer pulled kirana shelves away from us.' },
  4: { id: 'monsoon', title: 'Flash: heavy rain slows the markets', text: 'An unseasonal storm keeps shoppers at home for two weeks.', img: 'news/monsoon-rain.jpg', kind: 'threat',
    test: { any: [{ coins: { activity: 'digital', min: 15 } }, { coins: { activity: 'visits', min: 15 } }] }, effect: { tag: 'all', loss: 0.04 },
    spotted: 'You reached shoppers at home through delivery apps and kept stores stocked.', missed: 'With footfall down, we had no way to reach shoppers at home.' },
};

// Town news: the same pattern everywhere – Q1 opportunity, Q2 opportunity, Q3 threat, Q4 opportunity.
const TOWN_NEWS = {
  college: {
    1: { id: 'exams', title: 'Exam season at the college', text: 'Students are studying late for six weeks. Cafés and hostel shops stay open till 2 a.m.', img: 'news/exam-season.jpg', kind: 'opportunity',
      test: { focusTag: { tag: 'youth', mix: 'everyday', min: 1 } }, effect: { tag: 'youth', gain: 0.12 },
      spotted: 'Everyday snacks reached students during the late-night exam weeks.', missed: 'Students snacked all night during exams, mostly on other brands.' },
    2: { id: 'fest', title: 'College fest next month', text: 'The annual fest brings 10,000 students and visitors over three days.', img: 'news/town-fair.jpg', kind: 'opportunity',
      test: { any: [{ coins: { activity: 'event', min: 15 } }, { idea: ['event', 'school'] }] }, effect: { tag: 'youth', gain: 0.12 },
      spotted: 'Our stall at the college fest put Cacao Nation in 10,000 hands.', missed: 'The fest came and went without a Cacao Nation stall.' },
    3: { id: 'cafechain', title: 'A rival café chain opens near campus', text: 'Velvetta has opened a branded café with its own chocolate range.', img: 'news/rival-van.jpg', kind: 'threat',
      test: { focusTag: { tag: 'cafe', min: 1 } }, effect: { tag: 'cafe', loss: 0.15 },
      spotted: 'You protected your café customers before Velvetta could win them.', missed: 'Our cafés were left alone and Velvetta took their counters.' },
    4: { id: 'hostel', title: 'New hostel block opens: 800 students', text: 'A new hostel opens beside campus; its shop is still choosing suppliers.', img: 'news/exam-season.jpg', kind: 'opportunity',
      test: { focusProspect: { tag: 'kirana', min: 1 } }, effect: { tag: 'kirana', gain: 0.10 },
      spotted: 'You signed the new hostel shop before anyone else.', missed: 'The new hostel shop chose another brand.' },
  },
  temple: {
    1: { id: 'pilgrim', title: 'Pilgrim season begins', text: 'Two lakh pilgrims are expected over the next three months.', img: 'news/festival-season.jpg', kind: 'opportunity',
      test: { focusTag: { tag: 'gifting', min: 1 } }, effect: { tag: 'gifting', gain: 0.12 },
      spotted: 'Gift shops on the temple road sold our boxes to pilgrims.', missed: 'Pilgrims bought gifts all season, but not ours.' },
    2: { id: 'jatra', title: 'Temple fair (jatra) next month', text: 'The annual jatra fills the town for a week.', img: 'news/town-fair.jpg', kind: 'opportunity',
      test: { any: [{ coins: { activity: 'event', min: 15 } }, { idea: ['event', 'community'] }] }, effect: { tag: 'all', gain: 0.07 },
      spotted: 'We were part of the jatra, and the whole town saw us.', missed: 'The jatra was the biggest week of the year, and we missed it.' },
    3: { id: 'cheapgift', title: 'ChocoZing launches cheap gift packs', text: 'ChocoZing is pushing low-price gift packs into sweet shops.', img: 'news/rival-van.jpg', kind: 'threat',
      test: { all: [{ focusTag: { tag: 'gifting', min: 1 } }, { any: [{ coins: { activity: 'visits', min: 15 } }, { coins: { activity: 'display', min: 15 } }] }] }, effect: { tag: 'gifting', loss: 0.15 },
      spotted: 'You held the sweet-shop shelves with visits and displays.', missed: 'Cheap gift packs pushed our boxes to the back shelf.' },
    4: { id: 'wedding', title: 'Wedding season', text: 'Over 300 weddings are booked in the next two months.', img: 'news/festival-season.jpg', kind: 'opportunity',
      test: { mixCount: { mix: 'premium', min: 2 } }, effect: { tag: 'premium', gain: 0.12 },
      spotted: 'Wedding families bought our premium boxes as return gifts.', missed: 'Wedding gifting went to other brands.' },
  },
  tech: {
    1: { id: 'mall', title: 'A new mall opens next month', text: 'Phoenix Mall opens with 120 stores. Its kiosks are signing suppliers now.', img: 'news/new-mall-opening.jpg', kind: 'opportunity',
      test: { focusProspect: { tag: 'mall', min: 1 } }, effect: { tag: 'mall', gain: 0.15, progress: 0.5 },
      spotted: 'You were first through the door at the new mall.', missed: 'The new mall signed other brands while we were busy elsewhere.' },
    2: { id: 'wellness', title: 'Office wellness week', text: 'IT companies are running a wellness week; snack counters want healthy options.', img: 'news/school-sports-day.jpg', kind: 'opportunity',
      test: { all: [{ focusTag: { tag: 'health', min: 1 } }, { coins: { activity: 'sampling', min: 15 } }] }, effect: { tag: 'health', gain: 0.12 },
      spotted: 'Sampling at gyms and cafés during wellness week paid off.', missed: 'Wellness week came and went without us at the snack counters.' },
    3: { id: 'margin', title: 'Supermarket chain demands higher margin', text: 'The big supermarkets say they will cut shelf space unless brands pay more.', img: 'news/new-rule-notice.jpg', kind: 'threat',
      test: { all: [{ focusTag: { tag: 'modern', min: 1 } }, { any: [{ coins: { activity: 'visits', min: 10 } }, { coins: { activity: 'scheme', min: 10 } }] }] }, effect: { tag: 'modern', loss: 0.15 },
      spotted: 'You negotiated with the supermarkets and kept your shelf space.', missed: 'Supermarkets cut our shelf space while we looked elsewhere.' },
    4: { id: 'corporate', title: 'Year-end corporate gifting', text: 'Companies are ordering gift boxes for 40,000 employees.', img: 'products/festive-hamper.jpg', kind: 'opportunity',
      test: { mixCount: { mix: 'premium', min: 2 } }, effect: { tag: 'premium', gain: 0.12 },
      spotted: 'Corporate gift orders came to our premium range.', missed: 'Corporate gifting orders went to Velvetta.' },
  },
  market: {
    1: { id: 'wholesale', title: 'The wholesale market expands', text: 'A new wholesale lane opens; 60 more retailers will buy here every week.', img: 'stores/distributor-godown.jpg', kind: 'opportunity',
      test: { focusTag: { tag: 'wholesale', min: 1 } }, effect: { tag: 'wholesale', gain: 0.12 },
      spotted: 'Your wholesalers carried us into 60 new shops.', missed: 'New retailers stocked up through wholesalers that did not push us.' },
    2: { id: 'haat', title: 'Weekly haat moves to main road', text: 'The weekly market moves to the main road, right past our kirana stores.', img: 'news/town-fair.jpg', kind: 'opportunity',
      test: { any: [{ coins: { activity: 'event', min: 15 } }, { coins: { activity: 'display', min: 20 } }, { idea: ['event', 'community'] }] }, effect: { tag: 'kirana', gain: 0.10 },
      spotted: 'Haat shoppers saw us on every shelf along the main road.', missed: 'Haat crowds walked past shelves with no Cacao Nation display.' },
    3: { id: 'undercut', title: 'ChocoZing undercuts at kirana stores', text: 'ChocoZing is selling at 10% below our price through wholesalers.', img: 'news/rival-van.jpg', kind: 'threat',
      test: { all: [{ focusTag: { tag: 'kirana', min: 1 } }, { coins: { activity: 'scheme', min: 15 } }] }, effect: { tag: 'kirana', loss: 0.12 },
      spotted: 'A smart scheme kept our kirana stores loyal.', missed: 'Kirana stores switched to the cheaper brand.' },
    4: { id: 'busstand', title: 'New retailer cluster at the bus stand', text: 'Twenty new shops open at the rebuilt bus stand.', img: 'stores/petrol-pump-shop.jpg', kind: 'opportunity',
      test: { focusProspect: { min: 1, mix: 'everyday' } }, effect: { tag: 'focus', gain: 0.08 },
      spotted: 'You opened new accounts while the shops were choosing.', missed: 'The new shops filled their shelves without us.' },
  },
  coastal: {
    1: { id: 'tourist', title: 'Tourist season starts', text: 'Hotels are fully booked for the next three months.', img: 'stores/mall-kiosk.jpg', kind: 'opportunity',
      test: { mixCount: { mix: 'premium', min: 1, tag: 'premium' } }, effect: { tag: 'premium', gain: 0.12 },
      spotted: 'Tourists found our premium range where they shop.', missed: 'Tourists wanted something special; we offered everyday bars.' },
    2: { id: 'beachfest', title: 'Beach festival next month', text: 'Music, food stalls and 20,000 visitors on the beach.', img: 'news/town-fair.jpg', kind: 'opportunity',
      test: { any: [{ coins: { activity: 'event', min: 15 } }, { idea: ['event'] }] }, effect: { tag: 'all', gain: 0.07 },
      spotted: 'Our beach-festival stall was the sweetest spot on the sand.', missed: 'The beach festival had every brand but ours.' },
    3: { id: 'heat', title: 'A heat wave hits small shops', text: 'Chocolate is melting on shelves in shops without cooling.', img: 'news/monsoon-rain.jpg', kind: 'threat',
      test: { coins: { activity: 'visits', min: 15 } }, effect: { tag: 'kirana', loss: 0.15 },
      spotted: 'Extra visits kept stock fresh and moved it to cool shelves.', missed: 'Melted stock came back as returns.' },
    4: { id: 'xmas', title: 'Christmas and New Year tourists', text: 'The biggest tourist fortnight of the year is coming.', img: 'products/festive-hamper.jpg', kind: 'opportunity',
      test: { mixCount: { mix: 'premium', min: 2 } }, effect: { tag: 'premium', gain: 0.12 },
      spotted: 'Holiday tourists filled their bags with our gift packs.', missed: 'Holiday gifting went to other brands.' },
  },
  industrial: {
    1: { id: 'hiring', title: 'New auto plant hires 2,000 workers', text: 'The new plant opens its canteen next month and is choosing suppliers.', img: 'news/new-mall-opening.jpg', kind: 'opportunity',
      test: { focusProspect: { tag: 'school', min: 1 } }, effect: { tag: 'school', gain: 0.12, progress: 0.5 },
      spotted: 'You signed the new plant canteen early.', missed: 'The new plant canteen signed another brand.' },
    2: { id: 'sportsday', title: 'Factory sports day', text: 'All plants hold a sports day; families come too.', img: 'news/school-sports-day.jpg', kind: 'opportunity',
      test: { any: [{ coins: { activity: 'event', min: 15 } }, { idea: ['event', 'community'] }] }, effect: { tag: 'all', gain: 0.07 },
      spotted: 'Workers and families met Cacao Nation at sports day.', missed: 'Sports day happened without us.' },
    3: { id: 'shifts', title: 'Shift change cuts canteen hours', text: 'Plants move to longer shifts; canteens open fewer hours.', img: 'news/new-rule-notice.jpg', kind: 'threat',
      test: { focusTag: { tag: 'kirana', min: 2 } }, effect: { tag: 'school', loss: 0.15 },
      spotted: 'You followed workers to the gate kiranas when canteens closed.', missed: 'Canteen sales fell and we had no cover at the gate shops.' },
    4: { id: 'bonus', title: 'Annual bonus paid next month', text: 'Workers receive their yearly bonus; families plan treats.', img: 'products/festive-hamper.jpg', kind: 'opportunity',
      test: { any: [{ mixCount: { mix: 'balanced', min: 2 } }, { mixCount: { mix: 'premium', min: 1 } }] }, effect: { tag: 'all', gain: 0.06 },
      spotted: 'Bonus-time treats included our bigger packs.', missed: 'Bonus money went on other treats.' },
  },
};

// Big-idea types. value = how much a well-fitting idea of this type can add (share of the 10% cap).
const IDEA_TYPES = {
  event: { name: 'Local event', value: 1.0 },
  school: { name: 'School or college', value: 0.9 },
  sampling: { name: 'Sampling drive', value: 0.7 },
  partnership: { name: 'Partnership', value: 1.0 },
  digital: { name: 'Digital', value: 0.8 },
  community: { name: 'Community', value: 0.9 },
  other: { name: 'Other', value: 0.6 },
  none: { name: 'No idea given', value: 0 },
};
const IDEA_CAP = 0.10;

const SCORE_WEIGHTS = { business: 60, target: 20, smart: 20 };
// Engine tuning (kept in one place so calibration is easy to see).
const TUNE = { pushScale: 2.0, lift: 0.2, win: 0.8, winStart: 0.6, winCap: 1.3, busRange: 1.0, cross: 0.2, digital: 0.02, campaign: 0.02 };
// Targets are cumulative: sales this quarter compared with the quarter before the game. +100% = 2X.
const TARGET_MAX = 150;
const TARGET_BANDS = [
  { id: 'safe', label: 'Safe', max: 20, line: 'Conservative. Easy to defend, but it asks little of you.' },
  { id: 'stretch', label: 'Stretch', max: 40, line: 'Challenging but achievable with a sharp plan.' },
  { id: 'bold', label: 'Bold', max: 60, line: 'Highly ambitious. Your customers, products and activities must all pull their weight.' },
  { id: 'verybold', label: 'Very Bold', max: Infinity, line: 'Exceptional ambition. Only a plan that wins new customers and unlocks new products gets here.' },
];
const targetBand = t => TARGET_BANDS.find(b => Number(t) <= b.max);
// Bold plans get backing: the budget grows with the jump you promise over last quarter's sales.
// Head Office trusts managers who deliver: miss last quarter's target by more than 5% and the extra is halved.
function budgetFor(target, lastSales, startSales, credible = true) {
  const jump = startSales * (1 + Number(target) / 100) / lastSales - 1;
  const extra = 5 * Math.round(Math.max(0, jump - 0.05) * 60 * (credible ? 1 : 0.5));
  return Math.min(200, 100 + extra);
}
const promisedJump = (target, lastSales, startSales) => startSales * (1 + Number(target) / 100) / lastSales - 1;
// The 2X challenge: end the year selling twice what the town sold in the quarter before the game.
const TWO_X = 2;
const PULSE_MAX_MOVES = 2;
const FIXED_COSTS = 5;     // ₹ lakh per quarter: your salary, travel, distributor costs
const COIN_VALUE = 0.02;   // ₹ lakh per Cocoa Coin spent (₹2,000); unspent coins stay in profit
const NATURAL_GROWTH = 0.02;
const NATURAL_TARGET = 0.05; // the town's 'natural' quarter growth

function townNews(townId, q) {
  const list = [...(SHARED_NEWS[q] || [])];
  const t = TOWN_NEWS[townId] && TOWN_NEWS[townId][q];
  if (t) list.push({ ...t, scope: 'town' });
  return list.map(n => ({ scope: 'shared', ...n }));
}

module.exports = {
  ENGINE_VERSION, QUARTERS, ACTIVITIES, ACT_IDS, PRODUCTS, MIXES, STORE_TYPES, EXISTING_SLOTS, PROSPECT_SLOTS, TOWNS, RIVALS,
  SHARED_NEWS, FLASH_NEWS, TOWN_NEWS, IDEA_TYPES, IDEA_CAP, SCORE_WEIGHTS, TUNE, TARGET_MAX, TARGET_BANDS, targetBand, budgetFor, promisedJump, TWO_X, PULSE_MAX_MOVES,
  FIXED_COSTS, COIN_VALUE, COIN_SCALE, RM_PERKS, NATURAL_GROWTH, NATURAL_TARGET, townNews, CUSTOMER_ACTS, DIGITAL_LEVELS, ...require('./intel'),
};
