/**
 * Gaming Lounge Platform — Configurable Venue & Content Data Layer
 *
 * NOTE: Provides structured default catalog & template configuration for any gaming lounge.
 * In connected mode, dynamic overrides load directly from Supabase `business_settings`.
 */

export interface PricingOption {
  duration: string;
  durationMinutes: number;
  price: number;
  label: string;
}

export interface StationExperience {
  id: string;
  title: string;
  tagline: string;
  category: 'ps5' | 'ps4' | 'pool' | 'addon';
  description: string;
  specs: string[];
  pricing: PricingOption[];
  badge?: string;
  availableCountNote: string;
  imageAlt: string;
  accentColor: string; // 'blue' | 'purple' | 'cyan' | 'magenta'
}

export interface MenuItem {
  id: string;
  name: string;
  category: 'mains' | 'sides' | 'desserts';
  categoryLabel: string;
  price: number;
  description: string;
  isVeg: boolean;
  isSpicy?: boolean;
  badge?: string;
  servingNote?: string;
  isAvailable?: boolean;
}

export interface GameTitleItem {
  id: string;
  title: string;
  platform: string;
  tag: string;
  genre: string;
  players: string;
  featured?: boolean;
  description?: string;
  slug?: string;
  coverImageUrl?: string;
  storagePath?: string;
  isAvailable?: boolean;
  isActive?: boolean;
  isArchived?: boolean;
  categoryId?: string;
}

export type GameItem = GameTitleItem;

export const ESPL_SUPPORTED_TITLES: GameTitleItem[] = [
  { id: 'game-fc24', title: 'EA Sports FC 24', platform: 'PS5 / PS4', tag: 'Competitive Football', genre: 'Sports Simulation', players: '1-4 Players', featured: true, description: 'HyperMotionV realism and competitive 1v1 / 2v2 multiplayer matches.' },
  { id: 'game-tekken8', title: 'Tekken 8', platform: 'PS5', tag: '1v1 Fighting', genre: 'Competitive Fighter', players: '1-2 Players', featured: true, description: 'Unreal Engine 5 visceral combat with new Heat System mechanics.' },
  { id: 'game-mk1', title: 'Mortal Kombat 1', platform: 'PS5', tag: 'Tournament Fighter', genre: 'Fighting', players: '1-2 Players', featured: false, description: 'Reborn Mortal Kombat Universe featuring Kameo Fighters.' },
  { id: 'game-gt7', title: 'Gran Turismo 7', platform: 'PS5 (Steering Wheel)', tag: 'Sim Racing', genre: 'Racing Simulator', players: '1-2 Players', featured: true, description: 'Precision physics and force-feedback steering wheel cockpit support.' },
  { id: 'game-spiderman2', title: 'Marvel’s Spider-Man 2', platform: 'PS5', tag: 'Single Player Action', genre: 'Action-Adventure', players: '1 Player', featured: false, description: 'DualSense adaptive trigger support and lightning-fast web-swinging.' },
  { id: 'game-wwe2k24', title: 'WWE 2K24', platform: 'PS5 / PS4', tag: 'Multiplayer Co-op', genre: 'Wrestling Simulation', players: '1-4 Players', featured: false, description: '40 Years of WrestleMania with 4-player couch co-op rumble.' },
  { id: 'game-gtav', title: 'GTA V', platform: 'PS5 / PS4', tag: 'Open World', genre: 'Action RPG', players: '1 Player', featured: false, description: 'Enhanced 4K graphics, 60 FPS performance mode, and Los Santos.' },
  { id: 'game-gowr', title: 'God of War Ragnarök', platform: 'PS5', tag: 'Action RPG', genre: 'Action-Adventure', players: '1 Player', featured: false, description: 'Kratos and Atreus embark on a mythic journey across the Nine Realms.' }
];

export const ESPL_GAMES = ESPL_SUPPORTED_TITLES;

export interface BusinessInfo {
  name: string;
  venueName: string;
  tagline: string;
  fullAddress: string;
  addressLines: string[];
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  googleMapsQuery: string;
  googleMapsUrl: string;
  openingHoursDisplay: string;
  isHoursConfirmed: boolean;
  phoneDisplay: string;
  isPhoneConfirmed: boolean;
  emailDisplay: string;
  isEmailConfirmed: boolean;
  instagramHandle: string;
  socials: {
    instagram: string;
    discord: string;
    whatsapp: string;
  };
}

export interface TournamentItem {
  id: string;
  title: string;
  game: string;
  format: string;
  dateStatus: string;
  entryFee: string;
  prizePool: string;
  status: 'upcoming' | 'registering' | 'completed';
  statusLabel: string;
}

export interface OfferConfig {
  id: string;
  code: string;
  title: string;
  description: string;
  discountBadge: string;
  terms: string;
  isActive: boolean;
}

export const ESPL_BUSINESS_INFO: BusinessInfo = {
  name: 'ArenaOS',
  venueName: 'Flagship Gaming Lounge',
  tagline: 'Esports • Pool Lounge • Snack Bar',
  fullAddress: 'Suite 200, Central Gaming Hub, Tech District, Metro City 100001',
  addressLines: [
    'Flagship Gaming Lounge, Level 2',
    'Central Gaming Hub, Tech District',
    'Metro City 100001'
  ],
  landmark: 'Central Transit & Esports Plaza',
  city: 'Metro City',
  state: 'Tech District',
  pincode: '100001',
  googleMapsQuery: 'Central Gaming Hub, Tech District',
  googleMapsUrl: 'https://maps.google.com/?q=Central+Gaming+Hub+Tech+District',
  openingHoursDisplay: 'Open Daily: 11:00 AM – 11:00 PM',
  isHoursConfirmed: true,
  phoneDisplay: '+1 (555) 010-4820',
  isPhoneConfirmed: true,
  emailDisplay: 'hello@arenaos-lounge.example',
  isEmailConfirmed: true,
  instagramHandle: '@arenaos.lounge',
  socials: {
    instagram: 'https://instagram.com/arenaos.lounge',
    discord: 'https://discord.gg/arenaos',
    whatsapp: '#'
  }
};

export const LOUNGE_BUSINESS_INFO = ESPL_BUSINESS_INFO;

export const ESPL_EXPERIENCES: StationExperience[] = [
  {
    id: 'ps5-console',
    title: 'PlayStation 5 Stations',
    tagline: 'Next-Gen Ultra 4K HDR Gaming',
    category: 'ps5',
    description: 'Immerse in next-generation high-refresh gaming on dedicated ultra-HD displays powered by DualSense haptic feedback controllers and top competitive titles.',
    specs: ['4K 120Hz Ultra Gaming Displays', 'DualSense Haptic Wireless Controllers', 'EA FC, Tekken 8, Spider-Man, MK1 Library', 'Ergonomic Gaming Bucket Seating'],
    pricing: [
      { duration: '30 Minutes', durationMinutes: 30, price: 70, label: '₹70 / 30m' },
      { duration: '1 Hour', durationMinutes: 60, price: 120, label: '₹120 / 1h' }
    ],
    badge: 'FLAGSHIP CONSOLE',
    availableCountNote: 'Multiple dedicated PS5 stations',
    imageAlt: 'PlayStation 5 console setup with ambient blue lounge lighting',
    accentColor: 'blue'
  },
  {
    id: 'ps4-console',
    title: 'PlayStation 4 Stations',
    tagline: 'Classic Competitive Multiplayer',
    category: 'ps4',
    description: 'Enjoy fast-paced 1v1 and co-op favorites on high-performance PS4 consoles with precision DualShock 4 controllers and the complete couch multiplayer library.',
    specs: ['Full HD High-Response Gaming Displays', 'DualShock 4 Wireless Controllers', 'FIFA, WWE 2K, GTA V, Mortal Kombat', 'Multiplayer Couch Setup'],
    pricing: [
      { duration: '30 Minutes', durationMinutes: 30, price: 60, label: '₹60 / 30m' },
      { duration: '1 Hour', durationMinutes: 60, price: 100, label: '₹100 / 1h' }
    ],
    badge: 'POPULAR COUCH CO-OP',
    availableCountNote: 'Dedicated PS4 stations',
    imageAlt: 'PlayStation 4 gaming station with purple ambient backlight',
    accentColor: 'purple'
  },
  {
    id: 'tournament-pool',
    title: 'Tournament Pool Lounge',
    tagline: 'Precision Slate Cue Sports',
    category: 'pool',
    description: 'Step up to our tournament-grade 8-ball and 9-ball slate pool tables. Balanced lighting, premium French chalk, precision cue sticks, and dedicated lounge seating.',
    specs: ['Championship High-Speed Cloth Felt', 'Precision Maple Cue Sticks', 'Aramith Tournament Ball Sets', 'Elevated Spectator Lounge Seating'],
    pricing: [
      { duration: '30 Minutes', durationMinutes: 30, price: 100, label: '₹100 / 30m' },
      { duration: '1 Hour', durationMinutes: 60, price: 180, label: '₹180 / 1h' }
    ],
    badge: 'CHAMPIONSHIP SLATE',
    availableCountNote: 'Tournament standard tables',
    imageAlt: 'Tournament pool table with precision cue balls and overhead lighting',
    accentColor: 'cyan'
  },
  {
    id: 'racing-addons',
    title: 'Hardware Add-ons & Peripherals',
    tagline: 'Elevate Your Competitive Loadout',
    category: 'addon',
    description: 'Add extra wireless controllers for 4-player co-op matches or strap into our racing steering wheel rig for true force-feedback track immersion.',
    specs: ['Force-Feedback Racing Steering Wheel Rig', 'Extra DualSense / DualShock Controllers', 'Instant Plug & Play Calibration'],
    pricing: [
      { duration: 'Extra Controller', durationMinutes: 60, price: 30, label: '+₹30 per session' },
      { duration: 'Steering Wheel Rig', durationMinutes: 60, price: 50, label: '+₹50 per session' }
    ],
    badge: 'PRO ACCESSORIES',
    availableCountNote: 'Available on-demand with any console station',
    imageAlt: 'Racing steering wheel and controller accessories with magenta glow',
    accentColor: 'magenta'
  }
];

export const ESPL_MENU_ITEMS: MenuItem[] = [
  // MAINS
  {
    id: 'm1',
    name: 'Respawn Burger & Fries',
    category: 'mains',
    categoryLabel: 'Main Course',
    price: 140,
    description: 'Crispy seasoned patty nestled in a toasted sesame bun with melted cheese, secret house sauce, and seasoned golden fries.',
    isVeg: true,
    badge: 'FAN FAVORITE'
  },
  {
    id: 'm2',
    name: 'OP Burger & Fries',
    category: 'mains',
    categoryLabel: 'Main Course',
    price: 160,
    description: 'Loaded double-patty supreme burger with caramelized onions, extra cheddar drizzle, crisp greens, and salted crinkle fries.',
    isVeg: false,
    badge: 'CHEF SPECIAL'
  },
  {
    id: 'm3',
    name: 'Level-Up Momo (Paneer)',
    category: 'mains',
    categoryLabel: 'Main Course',
    price: 85,
    description: 'Steamed artisanal dumplings packed with spiced cottage cheese and herbs, served with fiery roasted red chili garlic dip.',
    isVeg: true,
    isSpicy: true
  },
  {
    id: 'm4',
    name: 'MVP Momo (Chicken)',
    category: 'mains',
    categoryLabel: 'Main Course',
    price: 99,
    description: 'Juicy minced chicken dumplings seasoned with Himalayan aromatics, steamed to perfection with authentic spicy dipping chutney.',
    isVeg: false,
    isSpicy: true,
    badge: 'HOT SELLER'
  },
  {
    id: 'm5',
    name: 'XP Roll (Veg)',
    category: 'mains',
    categoryLabel: 'Main Course',
    price: 100,
    description: 'Flaky handmade paratha wrap stuffed with sauteed cottage cheese chunks, crisp peppers, mint mayonnaise, and tangy spice blend.',
    isVeg: true
  },
  {
    id: 'm6',
    name: 'Power-Up Roll (Chicken)',
    category: 'mains',
    categoryLabel: 'Main Course',
    price: 120,
    description: 'Smoked chicken tikka morsels wrapped in a butter-griddled paratha with pickled onions and zesty coriander garlic sauce.',
    isVeg: false
  },
  {
    id: 'm7',
    name: 'Skewer Strike (Chicken)',
    category: 'mains',
    categoryLabel: 'Main Course',
    price: 130,
    description: 'Tender marinated chicken breast skewers flame-seared with house barbecue glaze, served with fresh cooling lemon-herb dip.',
    isVeg: false,
    badge: 'HIGH PROTEIN'
  },
  {
    id: 'm8_paneer',
    name: 'Custom Loadout (Paneer)',
    category: 'mains',
    categoryLabel: 'Main Course',
    price: 80,
    description: 'Build your custom snack plate with spiced grilled paneer chunks, specialty dips, and crunchy toppings.',
    isVeg: true,
    servingNote: 'Customizable base'
  },
  {
    id: 'm8_chicken',
    name: 'Custom Loadout (Chicken)',
    category: 'mains',
    categoryLabel: 'Main Course',
    price: 100,
    description: 'Build your custom snack plate with seasoned chicken bites, savory garlic glaze, and crispy accompaniments.',
    isVeg: false,
    servingNote: 'Customizable base'
  },

  // SIDES
  {
    id: 's1',
    name: 'Noob Fries',
    category: 'sides',
    categoryLabel: 'Sides',
    price: 50,
    description: 'Classic skin-on golden potato fries tossed in sea salt, served piping hot with creamy tomato emulsion dip.',
    isVeg: true
  },
  {
    id: 's2',
    name: 'Rage Quit Fries',
    category: 'sides',
    categoryLabel: 'Sides',
    price: 60,
    description: 'Fiery peri-peri coated crispy fries loaded with smoky spice dust and tangy chipotle dip. Made for high-octane matches.',
    isVeg: true,
    isSpicy: true,
    badge: 'SPICY HIT'
  },

  // DESSERTS
  {
    id: 'd1',
    name: 'Game Over Brownie',
    category: 'desserts',
    categoryLabel: 'Dessert',
    price: 70,
    description: 'Dense Belgian chocolate fudge brownie served warm with molten chocolate swirl. The ultimate sweet post-match reward.',
    isVeg: true,
    badge: 'SWEET FINISH'
  },
  {
    id: 'd2',
    name: 'Final Boss',
    category: 'desserts',
    categoryLabel: 'Dessert',
    price: 85,
    description: 'Showstopper sundae combining warm brownie chunk crumble, chocolate ganache, crunchy choco-chips, and sweet velvet sauce.',
    isVeg: true,
    badge: 'SIGNATURE DESSERT'
  }
];

export const ESPL_TOURNAMENTS_PLACEHOLDER: TournamentItem[] = [
  {
    id: 't-fc24-weekend',
    title: 'FC 24 Weekend Showdown',
    game: 'EA Sports FC 24 (PS5)',
    format: '1v1 Single Elimination',
    dateStatus: 'Registrations Opening Soon',
    entryFee: '₹150 [Configurable]',
    prizePool: '₹2,500 Cash + Trophy [Configurable]',
    status: 'upcoming',
    statusLabel: 'COMING SOON'
  },
  {
    id: 't-tekken8-clash',
    title: 'Iron Fist Arena — Tekken 8',
    game: 'Tekken 8 (PS5)',
    format: 'Double Elimination (Best of 3)',
    dateStatus: 'Monthly Community Bracket',
    entryFee: '₹100 [Configurable]',
    prizePool: '₹1,500 + XP Boost [Configurable]',
    status: 'upcoming',
    statusLabel: 'ANNOUNCING SOON'
  },
  {
    id: 't-8ball-pool',
    title: '8-Ball Master Series',
    game: 'Tournament Slate Pool',
    format: 'Race to 3 Frames',
    dateStatus: 'Weekend Evening Bracket',
    entryFee: '₹200 [Configurable]',
    prizePool: '₹3,000 + Custom Cue Voucher [Configurable]',
    status: 'upcoming',
    statusLabel: 'COMING SOON'
  }
];

export const ESPL_OFFERS_PLACEHOLDER: OfferConfig[] = [
  {
    id: 'welcome-squad',
    code: 'WELCOME-LOUNGE',
    title: 'Squad Power Hour',
    description: 'Special introductory combo offers for multi-hour console & pool sessions. Managed dynamically via lounge admin.',
    discountBadge: 'DYNAMIC PROMO',
    terms: 'Valid on 1hr+ reservations. Subject to active slot availability.',
    isActive: true
  },
  {
    id: 'student-pass',
    code: 'LEVELUP-WEEKDAY',
    title: 'Weekday Afternoon XP Boost',
    description: 'Bonus loyalty points and discounted snack pairings for early afternoon sessions.',
    discountBadge: 'BONUS XP',
    terms: 'Applicable Monday to Thursday between 12:00 PM – 4:00 PM.',
    isActive: true
  }
];

export const ESPL_NAV_LINKS = [
  { label: 'Experiences', href: '/games' },
  { label: 'Pricing', href: '/pricing' },
  { label: 'Snack Bar', href: '/food' },
  { label: 'Tournaments', href: '/tournaments' },
  { label: 'Lounge XP', href: '/rewards' },
  { label: 'About', href: '/about' },
  { label: 'Contact', href: '/contact' }
];

export const LOUNGE_NAV_LINKS = ESPL_NAV_LINKS;
