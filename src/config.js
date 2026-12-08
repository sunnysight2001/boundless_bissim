// BOUNDLESS – The Chocolate Brand Challenge
// Game configuration: every coefficient the engine uses lives here so it is visible and auditable.
// Values are prototype placeholders for pilot calibration, not market research.

const ENGINE_VERSION = '1.0.0';
const TOTAL_ROUNDS = 5;

const SEGMENTS = [
  { id: 'VAL', name: 'Everyday Value Seekers', short: 'Value', needs: 'Affordable treat, familiar taste, value', occasions: 'Daily snack, personal treat', levers: 'Pack-price architecture, availability, quality', priceSens: 0.9, freqOpt: 1 },
  { id: 'IND', name: 'Indulgence Seekers', short: 'Indulgence', needs: 'Taste, texture, experience, novelty', occasions: 'Evening/weekend indulgence', levers: 'Premium cues, product experience, innovation', priceSens: 0.35, freqOpt: 2 },
  { id: 'YNG', name: 'Young Snack Explorers', short: 'Young', needs: 'Fun, variety, convenience, discovery', occasions: 'School/college break, on-the-go', levers: 'Wafer/minis, visibility, sampling, digital buzz', priceSens: 0.6, freqOpt: 3 },
  { id: 'GIF', name: 'Gifting & Premium Buyers', short: 'Gifting', needs: 'Presentation, quality, occasion fit', occasions: 'Festivals, birthdays, celebrations', levers: 'Gift boxes, seasonal activation, merchandising', priceSens: 0.25, freqOpt: 2 },
  { id: 'MND', name: 'Mindful Choice Explorers', short: 'Mindful', needs: 'Portion, ingredients, transparent information', occasions: 'Planned snack, personal treat', levers: 'Clear product information, relevant formats', priceSens: 0.45, freqOpt: 2 },
];
const SEG_IDS = SEGMENTS.map(s => s.id);

const SKUS = [
  { id: 'CLASSIC', name: 'Cacao Classic', role: 'Core volume', proposition: 'Familiar, dependable everyday chocolate', tier: 'Value/mainstream', price: 10, cost: 5.4, wastage: 0.03,
    fit: { VAL: 0.9, IND: 0.4, YNG: 0.5, GIF: 0.2, MND: 0.3 } },
  { id: 'CRISP', name: 'CrispBite Wafer', role: 'Growth driver', proposition: 'Light, crunchy snack for quick breaks', tier: 'Mainstream', price: 12, cost: 6.2, wastage: 0.05,
    fit: { VAL: 0.5, IND: 0.4, YNG: 0.9, GIF: 0.1, MND: 0.3 } },
  { id: 'DARK', name: 'Dark 70', role: 'Premium/differentiated', proposition: 'Intense dark chocolate experience', tier: 'Premium', price: 22, cost: 9.8, wastage: 0.04,
    fit: { VAL: 0.1, IND: 0.9, YNG: 0.3, GIF: 0.5, MND: 0.6 } },
  { id: 'MINI', name: 'Mini Moments', role: 'Impulse/trial', proposition: 'Small-format affordable treat', tier: 'Entry/impulse', price: 5, cost: 2.7, wastage: 0.05,
    fit: { VAL: 0.7, IND: 0.3, YNG: 0.8, GIF: 0.2, MND: 0.5 } },
  { id: 'BOX', name: 'Celebration Box', role: 'Gifting/occasion', proposition: 'Assorted premium box for sharing', tier: 'Premium', price: 45, cost: 21, wastage: 0.15,
    fit: { VAL: 0.05, IND: 0.6, YNG: 0.2, GIF: 1.0, MND: 0.2 } },
  { id: 'NOURISH', name: 'Nourish Cacao', role: 'Emerging proposition', proposition: 'Portion-conscious or ingredient-led option', tier: 'Upper mainstream', price: 18, cost: 8.8, wastage: 0.06,
    fit: { VAL: 0.2, IND: 0.3, YNG: 0.4, GIF: 0.2, MND: 0.95 } },
];
const SKU_IDS = SKUS.map(s => s.id);

const CHANNELS = [
  { id: 'GT', name: 'General Trade', cost: 0.08 },
  { id: 'MT', name: 'Modern Trade', cost: 0.13 },
  { id: 'EC', name: 'E-commerce / Quick Commerce', cost: 0.16 },
  { id: 'CV', name: 'Convenience / Impulse', cost: 0.09 },
  { id: 'OG', name: 'Occasion / Gifting Partners', cost: 0.11 },
];
const CH_IDS = CHANNELS.map(c => c.id);

// Share of each segment's purchases that happen in each channel.
const CHANNEL_AFFINITY = {
  VAL: { GT: 0.5, MT: 0.15, EC: 0.05, CV: 0.25, OG: 0.05 },
  IND: { GT: 0.2, MT: 0.35, EC: 0.2, CV: 0.15, OG: 0.1 },
  YNG: { GT: 0.2, MT: 0.1, EC: 0.3, CV: 0.4, OG: 0.0 },
  GIF: { GT: 0.1, MT: 0.25, EC: 0.2, CV: 0.0, OG: 0.45 },
  MND: { GT: 0.15, MT: 0.35, EC: 0.35, CV: 0.1, OG: 0.05 },
};

const MEDIA = [
  { id: 'DIGITAL', name: 'Digital & Social', eff: 1.0, fit: { VAL: 0.4, IND: 0.6, YNG: 1.0, GIF: 0.5, MND: 0.8 } },
  { id: 'MASS', name: 'TV / Mass Media', eff: 0.85, fit: { VAL: 0.9, IND: 0.8, YNG: 0.5, GIF: 0.6, MND: 0.5 } },
  { id: 'INSTORE', name: 'In-store & Outdoor', eff: 0.95, fit: { VAL: 0.8, IND: 0.5, YNG: 0.7, GIF: 0.7, MND: 0.4 } },
  { id: 'CONTENT', name: 'Influencer & Content', eff: 0.9, fit: { VAL: 0.3, IND: 0.7, YNG: 0.9, GIF: 0.5, MND: 0.9 } },
];

const MESSAGES = [
  { id: 'TASTE', name: 'Taste & Indulgence', fit: { VAL: 0.4, IND: 1.0, YNG: 0.5, GIF: 0.6, MND: 0.3 } },
  { id: 'VALUE', name: 'Everyday Value', fit: { VAL: 1.0, IND: 0.2, YNG: 0.5, GIF: 0.1, MND: 0.3 } },
  { id: 'FUN', name: 'Fun & Discovery', fit: { VAL: 0.5, IND: 0.4, YNG: 1.0, GIF: 0.2, MND: 0.3 } },
  { id: 'GIFT', name: 'Gifting & Occasions', fit: { VAL: 0.2, IND: 0.6, YNG: 0.2, GIF: 1.0, MND: 0.2 } },
  { id: 'MINDFUL', name: 'Ingredients & Portion', fit: { VAL: 0.3, IND: 0.4, YNG: 0.3, GIF: 0.2, MND: 1.0 } },
];

// One innovation project may be started per round; it launches the following round.
const INNOVATIONS = [
  { id: 'DARK_MINI', name: 'Dark 70 Mini Squares', sku: 'DARK', cost: 12, bonus: { IND: 0.12, MND: 0.12, YNG: 0.08 } },
  { id: 'FEST_GIFT', name: 'Festival Gift Edition', sku: 'BOX', cost: 10, bonus: { GIF: 0.15, IND: 0.08 } },
  { id: 'CRISP_FLAV', name: 'CrispBite New Flavour', sku: 'CRISP', cost: 8, bonus: { YNG: 0.12, VAL: 0.06 } },
  { id: 'NOURISH_PACK', name: 'Nourish Portion Pack', sku: 'NOURISH', cost: 10, bonus: { MND: 0.15, VAL: 0.06 } },
  { id: 'CLASSIC_MULTI', name: 'Classic Value Multipack', sku: 'CLASSIC', cost: 6, bonus: { VAL: 0.1 } },
  { id: 'MINI_JAR', name: 'Mini Moments Sharing Jar', sku: 'MINI', cost: 8, bonus: { YNG: 0.08, GIF: 0.1 } },
];

const RESEARCH = [
  { id: 'CONSUMER', name: 'Consumer insight study', cost: 5, reveals: 'Price sensitivity, best message and contact frequency for each segment' },
  { id: 'COMPETITOR', name: 'Competitor intelligence', cost: 5, reveals: 'Signals of competitor responses being prepared' },
  { id: 'CHANNEL', name: 'Channel audit', cost: 5, reveals: 'Distribution, shelf visibility and saturation by channel' },
];

const SKU_ROLES = {
  grow: { label: 'Grow', weight: 1.35 },
  defend: { label: 'Defend', weight: 1.0 },
  test: { label: 'Test', weight: 0.7 },
  deprioritise: { label: 'Deprioritise', weight: 0.3 },
};

const COMPETITOR_ARCHETYPES = {
  PRICE_FIGHTER: { label: 'Price Fighter', strength: 'Low price, frequent promotions, value range', response: 'Matches selected discounts; defends volume outlets', weakness: 'Margin pressure; weaker premium story', lag: 1, bias: { VAL: 0.08, IND: -0.05, YNG: 0.04, GIF: -0.08, MND: -0.04 } },
  BRAND_BUILDER: { label: 'Brand Builder', strength: 'Awareness, consistent campaigns, brand recall', response: 'Counter-messaging and media weight', weakness: 'Expensive; can be slow to adapt', lag: 2, bias: { VAL: 0.03, IND: 0.07, YNG: 0.02, GIF: 0.04, MND: 0.0 } },
  CHANNEL_CAPTAIN: { label: 'Channel Captain', strength: 'Distribution and retailer relationships', response: 'Defends key channels and shelf position', weakness: 'Less differentiated consumer proposition', lag: 2, bias: { VAL: 0.05, IND: 0.0, YNG: 0.05, GIF: -0.02, MND: 0.0 } },
  NICHE_SPECIALIST: { label: 'Niche Specialist', strength: 'Strong in one segment or occasion', response: 'Protects its niche; imitates relevant innovation', weakness: 'Limited reach outside its niche', lag: 1, bias: null /* set from niche */ },
  FAST_FOLLOWER: { label: 'Fast Follower', strength: 'Quick imitation of visible success', response: 'Copies proven offers after a lag', weakness: 'May copy surface features but not execution', lag: 1, bias: { VAL: 0.0, IND: 0.0, YNG: 0.02, GIF: 0.0, MND: 0.0 } },
};

// Territories. demandIndex × segment mix = demand in thousand units per round.
// startShare = our share of branded category sales. budget in BC per round.
const TERRITORIES = [
  { id: 'A', name: 'Territory A – Mature & Defended', archetype: 'Mature & Defended', demandIndex: 120, growth: 0.03, startShare: 0.24,
    puzzle: 'Defend core, improve mix and margin, find new occasions', opportunity: 'Premium mix and new occasions',
    mix: { VAL: 0.32, IND: 0.24, YNG: 0.18, GIF: 0.14, MND: 0.12 },
    segGrowth: { VAL: 0.01, IND: 0.04, YNG: 0.03, GIF: 0.05, MND: 0.07 },
    awareness: 0.78, preference: 0.5, trust: 0.66,
    distribution: { GT: 0.78, MT: 0.72, EC: 0.45, CV: 0.66, OG: 0.4 },
    skuSupport: { CLASSIC: 'defend', CRISP: 'defend', DARK: 'defend', MINI: 'defend', BOX: 'test', NOURISH: 'test' },
    promoHistory: 5, priceSensMult: 1.0,
    competitors: [
      { name: 'RoyalCocoa', archetype: 'BRAND_BUILDER', budget: 3, strongest: true },
      { name: 'Choco Saver', archetype: 'PRICE_FIGHTER', budget: 2 },
      { name: 'SnackHub', archetype: 'FAST_FOLLOWER', budget: 2 },
    ] },
  { id: 'B', name: 'Territory B – Emerging Growth', archetype: 'Emerging Growth', demandIndex: 80, growth: 0.09, startShare: 0.16,
    puzzle: 'Build awareness and distribution without overinvesting', opportunity: 'Availability and awareness',
    mix: { VAL: 0.34, IND: 0.16, YNG: 0.28, GIF: 0.1, MND: 0.12 },
    segGrowth: { VAL: 0.07, IND: 0.08, YNG: 0.12, GIF: 0.08, MND: 0.1 },
    awareness: 0.46, preference: 0.44, trust: 0.6,
    distribution: { GT: 0.5, MT: 0.35, EC: 0.3, CV: 0.4, OG: 0.2 },
    skuSupport: { CLASSIC: 'grow', CRISP: 'defend', DARK: 'test', MINI: 'defend', BOX: 'test', NOURISH: 'deprioritise' },
    promoHistory: 5, priceSensMult: 1.05,
    competitors: [
      { name: 'MegaSweets', archetype: 'CHANNEL_CAPTAIN', budget: 3, strongest: true },
      { name: 'Choco Saver', archetype: 'PRICE_FIGHTER', budget: 2 },
      { name: 'BeanCraft', archetype: 'NICHE_SPECIALIST', niche: 'IND', budget: 1 },
    ] },
  { id: 'C', name: 'Territory C – Promotion-Heavy Battle', archetype: 'Promotion-Heavy Battle', demandIndex: 105, growth: 0.04, startShare: 0.2,
    puzzle: 'Avoid destructive price war; build value and distinction', opportunity: 'Reduce discount dependence',
    mix: { VAL: 0.38, IND: 0.18, YNG: 0.22, GIF: 0.1, MND: 0.12 },
    segGrowth: { VAL: 0.02, IND: 0.05, YNG: 0.05, GIF: 0.04, MND: 0.07 },
    awareness: 0.68, preference: 0.42, trust: 0.58,
    distribution: { GT: 0.7, MT: 0.65, EC: 0.4, CV: 0.6, OG: 0.3 },
    skuSupport: { CLASSIC: 'grow', CRISP: 'grow', DARK: 'test', MINI: 'defend', BOX: 'test', NOURISH: 'deprioritise' },
    promoHistory: 15, priceSensMult: 1.25,
    competitors: [
      { name: 'Choco Saver', archetype: 'PRICE_FIGHTER', budget: 3, strongest: true },
      { name: 'MegaSweets', archetype: 'CHANNEL_CAPTAIN', budget: 2 },
      { name: 'SnackHub', archetype: 'FAST_FOLLOWER', budget: 2 },
    ] },
  { id: 'D', name: 'Territory D – Premium White Space', archetype: 'Premium White Space', demandIndex: 90, growth: 0.06, startShare: 0.18,
    puzzle: 'Grow premium mix while controlling inventory risk', opportunity: 'Gifting and premium assortment',
    mix: { VAL: 0.24, IND: 0.24, YNG: 0.14, GIF: 0.24, MND: 0.14 },
    segGrowth: { VAL: 0.02, IND: 0.07, YNG: 0.04, GIF: 0.09, MND: 0.08 },
    awareness: 0.6, preference: 0.46, trust: 0.64,
    distribution: { GT: 0.6, MT: 0.6, EC: 0.45, CV: 0.5, OG: 0.35 },
    skuSupport: { CLASSIC: 'defend', CRISP: 'defend', DARK: 'test', MINI: 'defend', BOX: 'test', NOURISH: 'test' },
    promoHistory: 5, priceSensMult: 0.85,
    competitors: [
      { name: 'Maison Truffe', archetype: 'NICHE_SPECIALIST', niche: 'GIF', budget: 3, strongest: true },
      { name: 'RoyalCocoa', archetype: 'BRAND_BUILDER', budget: 2 },
      { name: 'Choco Saver', archetype: 'PRICE_FIGHTER', budget: 1 },
    ] },
  { id: 'E', name: 'Territory E – Portfolio Imbalance', archetype: 'Portfolio Imbalance', demandIndex: 100, growth: 0.05, startShare: 0.22,
    puzzle: 'Broaden portfolio productivity and reduce dependence', opportunity: 'Broaden portfolio contribution',
    mix: { VAL: 0.34, IND: 0.2, YNG: 0.2, GIF: 0.12, MND: 0.14 },
    segGrowth: { VAL: 0.02, IND: 0.06, YNG: 0.06, GIF: 0.05, MND: 0.09 },
    awareness: 0.7, preference: 0.48, trust: 0.62,
    distribution: { GT: 0.75, MT: 0.55, EC: 0.35, CV: 0.6, OG: 0.25 },
    skuSupport: { CLASSIC: 'grow', CRISP: 'deprioritise', DARK: 'deprioritise', MINI: 'test', BOX: 'deprioritise', NOURISH: 'deprioritise' },
    promoHistory: 8, priceSensMult: 1.0,
    competitors: [
      { name: 'SnackHub', archetype: 'FAST_FOLLOWER', budget: 3, strongest: true },
      { name: 'RoyalCocoa', archetype: 'BRAND_BUILDER', budget: 2 },
      { name: 'PureBite', archetype: 'NICHE_SPECIALIST', niche: 'MND', budget: 1 },
    ] },
  // Sixth territory added so six teams can play (Appendix B: "provision for a sixth territory").
  { id: 'F', name: 'Territory F – Digital-First Frontier', archetype: 'Digital-First Frontier', demandIndex: 85, growth: 0.08, startShare: 0.15,
    puzzle: 'Win online and on-the-go without buying share with discounts', opportunity: 'Quick-commerce reach and young/mindful segments',
    mix: { VAL: 0.24, IND: 0.18, YNG: 0.3, GIF: 0.1, MND: 0.18 },
    segGrowth: { VAL: 0.03, IND: 0.06, YNG: 0.11, GIF: 0.05, MND: 0.11 },
    awareness: 0.5, preference: 0.45, trust: 0.6,
    distribution: { GT: 0.45, MT: 0.5, EC: 0.4, CV: 0.55, OG: 0.25 },
    skuSupport: { CLASSIC: 'defend', CRISP: 'defend', DARK: 'test', MINI: 'defend', BOX: 'deprioritise', NOURISH: 'test' },
    promoHistory: 10, priceSensMult: 1.1,
    competitors: [
      { name: 'ZapSnack', archetype: 'PRICE_FIGHTER', budget: 3, strongest: true },
      { name: 'SnackHub', archetype: 'FAST_FOLLOWER', budget: 2 },
      { name: 'PureBite', archetype: 'NICHE_SPECIALIST', niche: 'MND', budget: 2 },
    ] },
];

// Event deck. Each event states its affected segment/channel/SKU, magnitude and duration.
const EVENTS = {
  NONE: { id: 'NONE', title: 'Market briefing – no disruption', text: 'Conditions follow the territory trend. Use this round to diagnose and position.', effects: {} },
  VIRAL_TREND: { id: 'VIRAL_TREND', title: 'Viral snack trend', text: 'A social-media snacking trend lifts Young Snack Explorers demand by 15% this round and next. Real opportunity or temporary noise?', effects: { segDemand: { YNG: 0.15 }, duration: 2 } },
  FESTIVAL: { id: 'FESTIVAL', title: 'Festival demand surge + cocoa cost rise', text: 'Festival season: Gifting & Premium demand +40% and Indulgence +10% this round. Cocoa prices push COGS of Dark 70 and Celebration Box up 8% from now on. Can supply and channels fulfil the surge?', effects: { segDemand: { GIF: 0.4, IND: 0.1 }, cogs: { DARK: 0.08, BOX: 0.08 }, duration: 1 } },
  CONSUMER_SHIFT: { id: 'CONSUMER_SHIFT', title: 'The Consumer Shift', text: 'Mindful Choice demand jumps 25% and keeps growing; Value Seekers soften 5%. Small formats gain appeal (Mini Moments and portion packs fit better). Shoppers respond 40% less to discounts (promotion fatigue). A competitor launches a mindful-choice product.', effects: { segDemand: { MND: 0.25, VAL: -0.05 }, permanentGrowth: { MND: 0.05 }, fitShift: { MINI: { MND: 0.08, YNG: 0.04 }, NOURISH: { MND: 0.05 } }, promoFatigue: 0.4, competitorLaunch: 'MND', duration: 99 } },
  CONSOLIDATION: { id: 'CONSOLIDATION', title: 'Retailer consolidation + supply disruption', text: 'Modern Trade chains merge: Modern Trade channel cost +3 points and our MT distribution falls 8% unless supported. A packaging supply disruption cuts production capacity by 15% this round. Which SKUs and channels get priority?', effects: { channelCost: { MT: 0.03 }, distributionShock: { MT: -0.08 }, capacity: -0.15, duration: 1 } },
  RAW_MATERIAL: { id: 'RAW_MATERIAL', title: 'Raw material cost increase', text: 'Sugar and cocoa costs push COGS of all SKUs up 6% from now on.', effects: { cogsAll: 0.06, duration: 99 } },
  PROMO_FATIGUE: { id: 'PROMO_FATIGUE', title: 'Promotion fatigue', text: 'Shoppers respond 40% less to discounts.', effects: { promoFatigue: 0.4, duration: 99 } },
};
const DEFAULT_EVENT_SCHEDULE = { 1: 'NONE', 2: 'VIRAL_TREND', 3: 'FESTIVAL', 4: 'CONSUMER_SHIFT', 5: 'CONSOLIDATION' };

const ROUNDS = [
  { n: 1, day: 'Day 1', title: 'Diagnose & Position', theme: 'Understand territory and set strategic position', output: 'Diagnosis and first allocation' },
  { n: 2, day: 'Day 1', title: 'The 2X Mandate', theme: 'Translate ambition into focused growth thesis', output: 'Segment, SKU and investment choices' },
  { n: 3, day: 'Day 2', title: 'Compete & Execute', theme: 'Deliver plan while competitors respond', output: 'Execution results and response' },
  { n: 4, day: 'Day 2', title: 'The Consumer Shift', theme: 'Respond to market disruption', output: 'Adapted strategy and portfolio' },
  { n: 5, day: 'Day 3', title: 'Build Beyond', theme: 'Build sustainable growth engine', output: 'Final result and 30/60/90-day roadmap' },
];

// Engine coefficients (bounded, configurable).
const COEF = {
  weights: { fit: 0.22, price: 0.18, awareness: 0.14, preference: 0.2, availability: 0.16, campaign: 0.1 },
  temperature: 0.11,
  outsideGap: 0.22,           // outside/unmet option sits this far below the market average attractiveness
  maxShare: 0.6,
  awarenessK: 0.11, awarenessDecay: 0.06, reachThreshold: 4.5, excessReachValue: 0.25,
  wearOutRepeat: 0.8, creativeRefreshCost: 4,
  prefK: 0.06, prefDecay: 0.05, prefAnchor: 0.4,
  engagementK: 0.07,
  distK: 0.05, distDecay: 0.025,
  visK: 0.09, visDecay: 0.3, visFloor: 0.3,
  capabilityK: 0.07, capabilityDecay: 0.06,
  promoDependenceGain: 1.4, promoDependenceDecay: 0.35,
  holdingCost: 0.04,
  fixedCostShare: 0.11,       // of baseline net revenue
  innovationComplexityCost: 1.5,
  capacityExpansionCost: 15, capacityExpansionGain: 0.12,
  baseCapacityMultiple: 1.35,
  growthPerRound: 0.5,        // each round is roughly half a year of the stated annual growth
  startInventoryWeeks: 0.18,
  startCashShare: 0.3,
  budgetShare: 0.15,          // of baseline net revenue
  priceChangeOptions: [-10, -5, 0, 5, 10],
  promoOptions: [0, 5, 10, 15, 20],
  capPricePremium: 0.12,
};

const BUSINESS_WEIGHTS = [
  { id: 'growth', label: 'Incremental business growth', weight: 25, rewards: 'Growth versus own baseline' },
  { id: 'potential', label: 'Growth versus territory potential', weight: 20, rewards: 'Capturing realistic opportunity' },
  { id: 'profit', label: 'Profitability and cash discipline', weight: 15, rewards: 'Contribution, margin and working capital' },
  { id: 'brand', label: 'Brand and portfolio health', weight: 15, rewards: 'Awareness, preference, repeat and portfolio balance' },
  { id: 'channel', label: 'Consumer and channel development', weight: 10, rewards: 'Segment penetration, availability and distribution quality' },
  { id: 'effectiveness', label: 'Budget effectiveness', weight: 10, rewards: 'Incremental value per unit of spend' },
  { id: 'adaptation', label: 'Adaptation and resilience', weight: 5, rewards: 'Response to competitors and market events' },
];
const LEADERSHIP_WEIGHTS = [
  { id: 'diagnosis', label: 'Diagnosis', weight: 20, evidence: 'Identifies the real growth constraint using data' },
  { id: 'focus', label: 'Strategic focus', weight: 20, evidence: 'Coherent choices and explicit trade-offs' },
  { id: 'differentiation', label: 'Differentiation', weight: 15, evidence: 'Credible way to win beyond imitation' },
  { id: 'execution', label: 'Execution discipline', weight: 20, evidence: 'Feasible, sequenced delivery' },
  { id: 'learning', label: 'Learning agility', weight: 15, evidence: 'Adapts intelligently to evidence' },
  { id: 'leadership', label: 'Team leadership', weight: 10, evidence: 'Role clarity, debate and accountability' },
];

module.exports = {
  ENGINE_VERSION, TOTAL_ROUNDS, SEGMENTS, SEG_IDS, SKUS, SKU_IDS, CHANNELS, CH_IDS, CHANNEL_AFFINITY,
  MEDIA, MESSAGES, INNOVATIONS, RESEARCH, SKU_ROLES, COMPETITOR_ARCHETYPES, TERRITORIES, EVENTS,
  DEFAULT_EVENT_SCHEDULE, ROUNDS, COEF, BUSINESS_WEIGHTS, LEADERSHIP_WEIGHTS,
};
