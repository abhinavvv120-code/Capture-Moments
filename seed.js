'use strict';
/**
 * CaptureMoments V4 — seed catalogue.
 * ---------------------------------------------------------------------------
 * This module is the single source of truth for the marketplace catalogue:
 * the 9 cities, the 10 event types and the 12 photographers (names, cities,
 * base prices and ratings carried over from V2, everything else deepened for
 * Bios, languages, equipment, response times, packages, portfolios,
 * seed reviews, rating distributions and pre-booked availability dates).
 *
 * In the AWS phase this catalogue becomes rows in Amazon RDS MySQL
 * (see db/schema.sql); locally it is plain data the API reads at boot.
 * User-generated data (accounts, bookings, new reviews, notifications)
 * lives separately in data/db.json and is merged with this seed at runtime.
 */

// ---------------------------------------------------------------------------
// Cities & events (locked product choices)
// ---------------------------------------------------------------------------

const CITIES = [
  { name: 'Tirupati', state: 'Andhra Pradesh' },
  { name: 'Hyderabad', state: 'Telangana' },
  { name: 'Bengaluru', state: 'Karnataka' },
  { name: 'Chennai', state: 'Tamil Nadu' },
  { name: 'Mumbai', state: 'Maharashtra' },
  { name: 'Jaipur', state: 'Rajasthan' },
  { name: 'Udaipur', state: 'Rajasthan' },
  { name: 'Kochi', state: 'Kerala' },
  { name: 'Goa', state: '' } // city-state: no "Goa, Goa",
];

const EVENTS = [
  'Wedding',
  'Engagement',
  'Haldi/Mehendi/Sangeet',
  'Birthday',
  'Baby Shower',
  'Housewarming',
  'Corporate',
  'College Fest',
  'Portrait',
  'Product Shoot',
];

const STATE_BY_CITY = Object.fromEntries(CITIES.map((c) => [c.name, c.state]));

// ---------------------------------------------------------------------------
// Image pools (Unsplash). Each event type has its own pool so a portfolio
// never shows a corporate stage photo captioned as a baby shower.
// ---------------------------------------------------------------------------

/* Focal crops: faces first (heads never cropped), entropy as the
   fallback for decor/interiors/product frames with no faces. */
const img = (id, w = 900, crop = 'faces,entropy') =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&crop=${crop}&w=${w}&q=80`;
const CROP_BY_EVENT = {
  Housewarming: 'entropy', Corporate: 'entropy', 'Product Shoot': 'entropy',
  'College Fest': 'entropy',
};
/* User-facing occasion names; internal values (API/filter) unchanged. */
const EVENT_LABELS = { Wedding: 'Wedding / Marriage' };
const eventLabel = (event) => EVENT_LABELS[event] || event;

const IMAGE_POOLS = {
  /* NOTE: only photo IDs already present in this catalogue are used —
     no invented IDs that might 404. Each ID sits in exactly one pool,
     so occasions never borrow each other's frames. */
  Wedding: [
    'photo-1519741497674-611481863552', 'photo-1511285560929-80b456fea0bc',
    'photo-1465495976277-4387d4b0b4c6', 'photo-1520854221256-17451cc331bf',
    'photo-1583939003579-730e3918a45a', 'photo-1522673607200-164d1b6ce486',
    'photo-1606800052052-a08af7148866', 'photo-1519225421980-715cb0215aed',
  ],
  Engagement: [
    'photo-1515934751635-c81c6bc9a2d8', 'photo-1529636798458-92182e662485',
    'photo-1494774157365-9e04c6720e47', 'photo-1529634806980-85c3dd6d34ac',
    'photo-1532712938310-34cb3982ef74',
  ],
  'Haldi/Mehendi/Sangeet': [
    'photo-1591604466107-ec97de577aff', 'photo-1469371670807-013ccf25f16a',
  ],
  Birthday: [
    'photo-1530103862676-de8c9debad1d', 'photo-1464349153735-7db50ed83c84',
    'photo-1513151233558-d860c5398176', 'photo-1527529482837-4698179dc6ce',
    'photo-1530103043960-ef38714abb15', 'photo-1602631985686-1bb0e669b869',
  ],
  'Baby Shower': [
    'photo-1519689680058-324335c77eba', 'photo-1492725764893-90b379c2b6e7',
    'photo-1519238263530-99bdd11df2ea', 'photo-1602052577122-f73b9710adba',
    'photo-1555252333-9f8e92e65df9', 'photo-1476234251651-f353703a034d',
  ],
  Housewarming: [
    'photo-1600585154340-be6161a56a0c', 'photo-1600607687939-ce8a6c25118c',
    'photo-1600210492486-724fe5d67fb0', 'photo-1560448204-e02f11c3d0e2',
    'photo-1493809842364-78817add7ffb', 'photo-1519710164239-da123dc03ef4',
  ],
  Corporate: [
    'photo-1540575467063-178a50c2df87', 'photo-1505373877841-8d25f7eb4661',
    'photo-1515187029135-18ee286d815b', 'photo-1414235077428-338989a2e8c0',
    'photo-1475721027785-f74eccf877e2', 'photo-1556761175-b413da4baf72',
  ],
  'College Fest': [
    'photo-1523580494863-6f3031224c94', 'photo-1541339907198-e08756dedf3f',
    'photo-1523050854058-8df90110c9f1', 'photo-1517486808906-6ca8b3f04846',
    'photo-1470229722913-7c0e2dbbafd3', 'photo-1492684223066-81342ee5ff30',
  ],
  Portrait: [
    'photo-1537633552985-df8429e8048b', 'photo-1508214751196-bcfd4ca60f91',
    'photo-1544005313-94ddf0286df2', 'photo-1500648767791-00dcc994a43e',
    'photo-1524504388940-b1c1722653e1', 'photo-1531746020798-e6953c6e8e04',
    'photo-1493863641943-9b68992a8d07', 'photo-1554080353-a576cf803bda',
  ],
  'Product Shoot': [
    'photo-1523275335684-37898b6faf30', 'photo-1505740420928-5e560c06d30e',
    'photo-1560343090-f0409e92791a', 'photo-1445205170230-053b83016050',
    'photo-1521572163474-6864f9cf17ab', 'photo-1495474472287-4d71bcdd2085',
  ],
};

// Hero image per photographer (index-aligned with PHOTOGRAPHER_SEED below).
const HERO_IMAGES = [
  'photo-1519741497674-611481863552', // Aarav — Udaipur wedding
  'photo-1591604466107-ec97de577aff', // Suhani — Jaipur haldi tones
  'photo-1583939003579-730e3918a45a', // Meera — Chennai couple
  'photo-1511285560929-80b456fea0bc', // Ananya — Mumbai wedding
  'photo-1520854221256-17451cc331bf', // Diya — Kochi bride
  'photo-1465495976277-4387d4b0b4c6', // Vikramaditya — Hyderabad hands
  'photo-1522673607200-164d1b6ce486', // Kabir — Goa wedding
  'photo-1606800052052-a08af7148866', // Karthikeya — Tirupati couple
  'photo-1537633552985-df8429e8048b', // Ishita — Mumbai portrait
  'photo-1540575467063-178a50c2df87', // Rohan — Bengaluru corporate
  'photo-1519689680058-324335c77eba', // Nandini — Hyderabad baby
  'photo-1523580494863-6f3031224c94', // Siddharth — Bengaluru fest
];

// ---------------------------------------------------------------------------
// Package builder. Basic = the photographer's base price (the price shown on
// cards and used by the budget filter); Standard ≈ 1.6×, Premium ≈ 2.4×,
// rounded to the nearest ₹1,000 so prices read cleanly.
// ---------------------------------------------------------------------------

function buildPackages(base, style) {
  const round1k = (n) => Math.round(n / 1000) * 1000;
  const standard = round1k(base * 1.6);
  const premium = round1k(base * 2.4);
  return [
    {
      tier: 'Basic',
      pricePerDay: base,
      hours: 4,
      editedPhotos: 60,
      deliveryDays: 56,
      photographers: 1,
      features: [
        '4 hours of coverage by 1 photographer',
        '60 professionally edited photos',
        'Private online gallery to share with family',
        'Teaser set within 48 hours; full gallery in 6–8 weeks',
        `Signature ${style} colour grade`,
      ],
    },
    {
      tier: 'Standard',
      pricePerDay: standard,
      hours: 8,
      editedPhotos: 220,
      deliveryDays: 70,
      photographers: 2,
      features: [
        '8 hours of coverage by 2 photographers',
        '220 professionally edited photos',
        'Same-day teaser set (15 photos) for social media',
        'Premium lay-flat album (30 pages)',
        'Private online gallery + full-resolution downloads',
        'Gallery in 8–10 weeks; album in 16–20 weeks',
      ],
      popular: true,
    },
    {
      tier: 'Premium',
      pricePerDay: premium,
      hours: 12,
      editedPhotos: 450,
      deliveryDays: 42,
      photographers: 3,
      features: [
        '12 hours of coverage by 3 photographers',
        '450 professionally edited photos',
        'Cinematic highlight film (3–5 minutes)',
        'Luxury album + 20 fine-art prints',
        'Drone coverage (venue permitting)',
        'Priority gallery in 4–6 weeks; album in 12–16 weeks',
        'Pre-event planning call and shot-list session',
      ],
    },
  ];
}

// ---------------------------------------------------------------------------
// Portfolio builder: 8 frames per photographer, rotating through their
// specialties so captions always match the image pool they came from.
// ---------------------------------------------------------------------------

/* Captions lead with the occasion, then the city. */
const CAPTION_TEMPLATES = [
  (event, city) => `${eventLabel(event)} · ${city} — candid, unposed, exactly as it felt`,
  (event, city) => `${eventLabel(event)} · ${city} · golden-hour frames`,
  (event, city) => `${eventLabel(event)} story · ${city}`,
  (event, city) => `${eventLabel(event)} · ${city} — the quiet moments between the big ones`,
  (event, city) => `${eventLabel(event)} · ${city}, shot on natural light`,
  (event, city) => `${eventLabel(event)} · ${city} · family, laughter, real light`,
  (event, city) => `Recent ${eventLabel(event).toLowerCase()} work · ${city}`,
  (event, city) => `${eventLabel(event)} · ${city} — delivered ahead of schedule`,
];

function buildPortfolio(seed, index) {
  const frames = [];
  /* Never repeat a frame inside one portfolio, and never reuse the
     photographer's card/hero image — card, profile hero and portfolio
     are three different surfaces and should look like it. */
  const used = new Set([HERO_IMAGES[index]]);
  for (let k = 0; k < 8; k += 1) {
    const event = seed.specialties[k % seed.specialties.length];
    const pool = IMAGE_POOLS[event] || IMAGE_POOLS.Wedding;
    let at = (index * 3 + k) % pool.length; /* spread rotations across photographers */
    let guard = 0;
    while (used.has(pool[at]) && guard < pool.length) {
      at = (at + 1) % pool.length;
      guard += 1;
    }
    /* Pool exhausted (small pools, e.g. Haldi): borrow the next unused
       frame from the photographer's other specialties before ever
       repeating one. Caption still follows the frame's own occasion. */
    let frameEvent = event;
    if (used.has(pool[at])) {
      for (const alt of seed.specialties) {
        const altPool = IMAGE_POOLS[alt] || [];
        const free = altPool.find((id) => !used.has(id));
        if (free) { frameEvent = alt; at = altPool.indexOf(free); break; }
      }
    }
    const sourcePool = IMAGE_POOLS[frameEvent] || pool;
    const photoId = sourcePool[at % sourcePool.length];
    used.add(photoId);
    const url = img(photoId, 1100, CROP_BY_EVENT[frameEvent]);
    frames.push({
      url,
      image: url, // alias for older frontend code
      caption: CAPTION_TEMPLATES[k % CAPTION_TEMPLATES.length](frameEvent, seed.city),
      event: frameEvent,
      city: seed.city,
    });
  }
  return frames;
}

// ---------------------------------------------------------------------------
// Seed reviews: 4 per photographer (48 total), written to sound like real
// Indian families — specific, warm, occasionally mentioning delivery speed,
// calm presence and elders being looked after. Ratings are mostly 5 with a
// believable sprinkle of 4s so the rating distribution is not a flat wall.
// ---------------------------------------------------------------------------

const REVIEW_AUTHORS = [
  'Priya & Aditya', 'Rohan Mehta', 'Kavita Singh', 'Sneha Reddy',
  'Arun Kumar', 'Divya Nair', 'Manoj Verma', 'Anitha Rao',
  'Lakshmi Prasanna', 'Vivek Anand', 'Shreya Kulkarni', 'Imran Sheikh',
  'Pooja Desai', 'Harish Chandra', 'Nikhil & Sana', 'Rekha Menon',
  'Deepak Yadav', 'Anjali Gupta', 'Suresh Babu', 'Farah Khan',
  'Gaurav Malhotra', 'Keerthi Reddy', 'Rahul Verma', 'Meena Iyer',
];

const REVIEW_COMMENTS = [
  'Calm, punctual and invisible when it mattered. The photos feel like the day actually felt, not like a staged shoot.',
  'Beautiful light, zero stress, and the gallery arrived two days earlier than promised. Worth every rupee.',
  'My parents were nervous about posing, but they were made so comfortable that the candid family frames are now our favourites.',
  'Booked for one function and immediately extended to the second day. Communication on WhatsApp was quick and clear throughout.',
  'The same-day teaser made our families in other cities feel like they were right there with us.',
  'No stiff posing, no shouting instructions — just gentle direction and honest moments. The album quality is superb.',
  'Delivered exactly what the package promised, and a little more. Colours are rich without looking filtered or fake.',
  'Reached the venue before us, scouted the light, and still caught every ritual. Very professional team.',
  'We compared four photographers and chose on the portfolio; the final photos matched that standard completely.',
  'Elderly grandparents were photographed with so much patience and respect. That alone earned five stars from our family.',
  'Editing is tasteful — skin looks like skin. Our relatives keep asking who shot it.',
  'One small delay in the album printing, but the digital gallery was early and the team kept us updated at every step.',
  'The candid frames of our friends laughing are priceless. Nobody even noticed the camera most of the time.',
  'Clear pricing, no surprise charges later, and the advance process felt safe and transparent.',
  'Shot in harsh afternoon light and still made everything look soft and golden. Serious technical skill.',
  'From the first call to final delivery, everything was organised. We have already recommended them to two cousins.',
];

const REVIEW_DATES = [
  '2026-08-16', '2026-09-05', '2026-09-27', '2026-10-11',
  '2026-10-25', '2026-11-08', '2026-11-18', '2026-11-29',
  '2026-12-02', '2026-12-06', '2026-12-10', '2026-12-13',
];

function buildSeedReviews(seed, index) {
  const ratings = [5, 5, 5, index % 3 === 0 ? 4 : 5];
  return ratings.map((rating, k) => ({
    id: `seed-rv-${seed.id}-${k + 1}`,
    photographerId: seed.id,
    bookingId: null,
    authorName: REVIEW_AUTHORS[(index * 4 + k) % REVIEW_AUTHORS.length],
    rating,
    eventType: seed.specialties[k % seed.specialties.length],
    comment: REVIEW_COMMENTS[(index * 3 + k * 5) % REVIEW_COMMENTS.length],
    verifiedBooking: true,
    createdAt: `${REVIEW_DATES[(index + k * 3) % REVIEW_DATES.length]}T10:30:00.000Z`,
  }));
}

/**
 * Rating distribution that sums to reviewsCount and is consistent with the
 * headline rating: overwhelmingly 5-star for 4.9+, a longer 4-star tail as
 * the rating eases toward 4.75. Computed, not hand-typed, so the numbers
 * can never contradict each other in the UI.
 */
function buildRatingDistribution(rating, reviewsCount) {
  // Solve roughly: share5 chosen so weighted average ≈ rating.
  const share5 = Math.min(0.97, Math.max(0.68, (rating - 4.0) / 1.0 + 0.06));
  let five = Math.round(reviewsCount * share5);
  let rest = reviewsCount - five;
  let four = Math.round(rest * 0.72);
  let three = Math.round((rest - four) * 0.62);
  let two = Math.round((rest - four - three) * 0.6);
  let one = rest - four - three - two;
  if (one < 0) { four += one; one = 0; }
  if (two < 0) { three += two; two = 0; }
  five = reviewsCount - four - three - two - one;
  return { 5: five, 4: four, 3: three, 2: two, 1: one };
}

/**
 * Pre-booked dates for the availability calendar: a believable scatter of
 * weekends in Jan–Mar 2027 (peak wedding season), deterministic per
 * photographer so restarts never reshuffle anyone's calendar.
 */
function buildBookedDates(index) {
  const dates = [];
  const base = new Date(Date.UTC(2027, 0, 9)); // Saturday 9 Jan 2027
  const offsets = [0, 7, 21, 35, 49, 63];
  offsets.forEach((offset, k) => {
    if ((index + k) % 4 === 3) return; // leave some weekends free
    const d = new Date(base.getTime() + (offset + (index % 3)) * 86400000);
    dates.push(d.toISOString().slice(0, 10));
  });
  return dates.sort();
}

// ---------------------------------------------------------------------------
// The 12 photographers. Names / cities / base prices / ratings / review
// counts / years / events shot / specialties are the established catalogue; bios,
// languages, equipment and response times.
// ---------------------------------------------------------------------------

const PHOTOGRAPHER_SEED = [
  {
    id: 'ph1', name: 'Aarav Sharma', city: 'Udaipur', basePrice: 68000,
    rating: 4.95, reviewsCount: 148, years: 9, eventsShot: 320, weddingsShot: 214,
    specialties: ['Wedding', 'Engagement', 'Portrait'],
    languages: ['Hindi', 'English', 'Marwari'],
    equipment: ['Canon EOS R5', 'Canon RF 28-70mm f/2L', 'Canon RF 85mm f/1.2L', 'DJI Mavic 3 Pro'],
    responseTime: 'within 1 hour', style: 'editorial',
    bio: 'Aarav shoots palace-city weddings the way they deserve to be remembered — unhurried, luminous and honest. Nine years around Udaipur\u2019s lakes and heritage venues taught him exactly where the light falls at 5:40 pm in January, and his couples never have to think about it. Expect calm direction, zero stiff posing, and a gallery that feels like a film stills set from your own life.',
  },
  {
    id: 'ph2', name: 'Suhani Rathore', city: 'Jaipur', basePrice: 58000,
    rating: 4.94, reviewsCount: 139, years: 8, eventsShot: 290, weddingsShot: 196,
    specialties: ['Wedding', 'Haldi/Mehendi/Sangeet', 'Engagement'],
    languages: ['Hindi', 'English'],
    equipment: ['Sony A7R V', 'Sony 35mm f/1.4 GM', 'Sony 85mm f/1.4 GM', 'Godox AD200 Pro'],
    responseTime: 'within 2 hours', style: 'warm documentary',
    bio: 'Suhani is Jaipur\u2019s haldi-and-mehendi specialist: turmeric yellow, marigold orange and uncontrollable laughter are her home turf. She blends into family functions so completely that aunties forget to perform for the camera — which is exactly why her frames feel alive. Her sangeet coverage is famous for catching the dance move nobody else saw.',
  },
  {
    id: 'ph3', name: 'Meera Krishnan', city: 'Chennai', basePrice: 42000,
    rating: 4.92, reviewsCount: 132, years: 7, eventsShot: 260, weddingsShot: 171,
    specialties: ['Wedding', 'Baby Shower', 'Housewarming'],
    languages: ['Tamil', 'English', 'Malayalam'],
    equipment: ['Nikon Z8', 'Nikon 24-70mm f/2.8 S', 'Nikon 85mm f/1.8 S', 'Profoto B10'],
    responseTime: 'within 2 hours', style: 'soft natural',
    bio: 'Meera photographs Tamil weddings and family milestones with a quiet, respectful eye — she knows every ritual, where to stand during the muhurtham, and when to lower the camera. Families book her again for baby showers and grihapravesams because she becomes, very quickly, one of their own. Gentle with elders, invisible during ceremonies, meticulous in delivery.',
  },
  {
    id: 'ph4', name: 'Ananya Deshmukh', city: 'Mumbai', basePrice: 62000,
    rating: 4.90, reviewsCount: 121, years: 8, eventsShot: 275, weddingsShot: 158,
    specialties: ['Wedding', 'Corporate', 'Product Shoot'],
    languages: ['Marathi', 'Hindi', 'English'],
    equipment: ['Canon EOS R3', 'Canon RF 24-105mm f/2.8L', 'Canon RF 50mm f/1.2L', 'Profoto D2 kit'],
    responseTime: 'within 1 hour', style: 'clean editorial',
    bio: 'Ananya moves between Mumbai ballroom weddings and boardroom brand shoots without missing a beat. Her corporate work is crisp and deadline-proof; her wedding work keeps that same polish but trades it for warmth. If your event has a run-sheet, a sponsor wall and a baraat, she is the rare photographer who handles all three calmly.',
  },
  {
    id: 'ph5', name: 'Diya Nair', city: 'Kochi', basePrice: 35000,
    rating: 4.89, reviewsCount: 84, years: 6, eventsShot: 190, weddingsShot: 122,
    specialties: ['Wedding', 'Engagement', 'Portrait'],
    languages: ['Malayalam', 'English', 'Tamil'],
    equipment: ['Sony A7 IV', 'Sony 24-70mm f/2.8 GM II', 'Sony 55mm f/1.8', 'DJI Mini 4 Pro'],
    responseTime: 'within 3 hours', style: 'airy coastal',
    bio: 'Diya shoots Kerala weddings in backwater light — kasavu white, jasmine, and that soft coastal glow Kochi does better than anywhere. Her engagement portraits around Fort Kochi\u2019s old streets are a local favourite. Unhurried, kind, and quietly funny, she is especially good with camera-shy couples.',
  },
  {
    id: 'ph6', name: 'Vikramaditya Rao', city: 'Hyderabad', basePrice: 52000,
    rating: 4.88, reviewsCount: 114, years: 9, eventsShot: 310, weddingsShot: 203,
    specialties: ['Wedding', 'Corporate', 'College Fest'],
    languages: ['Telugu', 'Hindi', 'English', 'Urdu'],
    equipment: ['Canon EOS R5', 'Canon RF 15-35mm f/2.8L', 'Canon RF 70-200mm f/2.8L', 'DJI Mavic 3'],
    responseTime: 'within 2 hours', style: 'grand cinematic',
    bio: 'Vikramaditya is Hyderabad\u2019s big-stage photographer: thousand-guest weddings, corporate summits and college fests with 5,000 students all get the same composed, cinematic treatment. A nine-year veteran who plans like an engineer — backup bodies, backup cards, backup plans — so the only surprises on your day are good ones.',
  },
  {
    id: 'ph7', name: 'Kabir D\u2019Souza', city: 'Goa', basePrice: 48000,
    rating: 4.87, reviewsCount: 91, years: 7, eventsShot: 210, weddingsShot: 134,
    specialties: ['Wedding', 'Birthday', 'Portrait'],
    languages: ['Konkani', 'English', 'Hindi', 'Portuguese'],
    equipment: ['Nikon Z6 III', 'Nikon 35mm f/1.8 S', 'Nikon 85mm f/1.8 S', 'Godox V1'],
    responseTime: 'within 2 hours', style: 'barefoot editorial',
    bio: 'Kabir shoots Goa the way Goa actually is — barefoot vows, salt in the air, sunset doing half the lighting design. Destination couples fly him across the state\u2019s beaches and heritage villas because he knows every tide table and every quiet corner. His birthday and portrait work carries the same relaxed, sun-warm signature.',
  },
  {
    id: 'ph8', name: 'Karthikeya Varma', city: 'Tirupati', basePrice: 24000,
    rating: 4.85, reviewsCount: 96, years: 6, eventsShot: 230, weddingsShot: 149,
    specialties: ['Wedding', 'Housewarming', 'Engagement'],
    languages: ['Telugu', 'English', 'Tamil'],
    equipment: ['Sony A7 III', 'Sony 28-75mm f/2.8', 'Sony 85mm f/1.8', 'Godox TT685 II'],
    responseTime: 'within 1 hour', style: 'honest traditional',
    bio: 'Karthikeya is Tirupati\u2019s own — temple-town weddings, engagements and grihapravesams shot with deep respect for ritual and family. Honest pricing, same-day teasers, and a team that treats your grandparents like their own. Most of his bookings come from one family recommending him to the next, which says everything.',
  },
  {
    id: 'ph9', name: 'Ishita Kapoor', city: 'Mumbai', basePrice: 32000,
    rating: 4.84, reviewsCount: 67, years: 5, eventsShot: 150, weddingsShot: 41,
    specialties: ['Portrait', 'Product Shoot', 'Birthday'],
    languages: ['Hindi', 'English'],
    equipment: ['Canon EOS R6 Mark II', 'Canon RF 85mm f/2', 'Canon RF 35mm f/1.8', 'Godox SL-150W'],
    responseTime: 'within 4 hours', style: 'soft studio',
    bio: 'Ishita is Mumbai\u2019s portrait-and-product specialist: founder headshots that do not look like passport photos, D2C product shoots that actually sell, and birthday coverage with a fashion eye. Her studio lighting is soft, flattering and fast — most portrait clients are done, delighted, in under an hour.',
  },
  {
    id: 'ph10', name: 'Rohan Kulkarni', city: 'Bengaluru', basePrice: 38000,
    rating: 4.82, reviewsCount: 109, years: 7, eventsShot: 240, weddingsShot: 96,
    specialties: ['Corporate', 'College Fest', 'Wedding'],
    languages: ['Kannada', 'Marathi', 'Hindi', 'English'],
    equipment: ['Sony A7 IV', 'Sony 16-35mm f/2.8 GM', 'Sony 70-200mm f/2.8 GM II', 'DJI RS 3 Pro'],
    responseTime: 'within 3 hours', style: 'energetic reportage',
    bio: 'Rohan covers Bengaluru\u2019s tech conferences, startup launches and college fests with reportage energy — sharp stage frames, real crowd emotion, same-night highlight sets for social teams. On weekends he brings that same eye to weddings, where his candid dance-floor work has a small cult following.',
  },
  {
    id: 'ph11', name: 'Nandini Reddy', city: 'Hyderabad', basePrice: 22000,
    rating: 4.78, reviewsCount: 74, years: 5, eventsShot: 165, weddingsShot: 58,
    specialties: ['Baby Shower', 'Birthday', 'Portrait'],
    languages: ['Telugu', 'English', 'Hindi'],
    equipment: ['Canon EOS R10', 'Canon RF 50mm f/1.8', 'Sigma 18-50mm f/2.8', 'Godox V860 III'],
    responseTime: 'within 2 hours', style: 'gentle pastel',
    bio: 'Nandini specialises in Hyderabad\u2019s smallest, sweetest milestones — seemanthams, first birthdays and family portraits — with a pastel-soft style parents adore. Patient with toddlers, quick with candid giggles, and sensibly priced, she is the photographer young families keep on speed dial.',
  },
  {
    id: 'ph12', name: 'Siddharth Menon', city: 'Bengaluru', basePrice: 19000,
    rating: 4.75, reviewsCount: 58, years: 4, eventsShot: 120, weddingsShot: 37,
    specialties: ['College Fest', 'Portrait', 'Engagement'],
    languages: ['Malayalam', 'Kannada', 'English', 'Hindi'],
    equipment: ['Sony A6400', 'Sigma 30mm f/1.4', 'Sony 18-105mm f/4', 'DJI Osmo Pocket 3'],
    responseTime: 'within 5 hours', style: 'youthful candid',
    bio: 'Siddharth is Bengaluru\u2019s rising talent for college fests, student portraits and young engagements — fast, friendly and priced for real budgets. Four years in, his fest coverage already runs on three college Instagram pages. Book him now, before the rest of the city catches on.',
  },
];

// Assemble the full catalogue objects the API serves.
const PHOTOGRAPHERS = PHOTOGRAPHER_SEED.map((seed, index) => ({
  id: seed.id,
  name: seed.name,
  city: seed.city,
  state: STATE_BY_CITY[seed.city],
  basePrice: seed.basePrice,
  pricePerDay: seed.basePrice, // card price = Basic package price
  rating: seed.rating,
  reviewsCount: seed.reviewsCount,
  years: seed.years,
  yearsExperience: seed.years,
  eventsShot: seed.eventsShot,
  weddingsShot: seed.weddingsShot,
  specialties: seed.specialties,
  style: seed.style,
  primaryOccasion: seed.specialties[0],
  primaryOccasionLabel: eventLabel(seed.specialties[0]),
  languages: seed.languages,
  equipment: seed.equipment,
  responseTime: seed.responseTime,
  verified: index < 10,
  badge: index < 10 ? 'Verified' : 'Rising Talent',
  image: img(HERO_IMAGES[index], 1200),
  bio: seed.bio,
  packages: buildPackages(seed.basePrice, seed.style),
  portfolio: buildPortfolio(seed, index),
  ratingDistribution: buildRatingDistribution(seed.rating, seed.reviewsCount),
  bookedDates: buildBookedDates(index),
}));

const SEED_REVIEWS = PHOTOGRAPHER_SEED.flatMap((seed, index) =>
  buildSeedReviews(seed, index));

// ---------------------------------------------------------------------------
// Catalogue invariants, checked once at load. A bad seed edit (duplicate
// id, typo'd specialty, distribution that no longer sums) should fail
// loudly at boot with a clear message, not surface as a broken filter
// or contradictory numbers mid-demo. The catalogue is then deep-frozen:
// runtime availability/reviews are merged copies (server.js), never
// mutations of this data.
// ---------------------------------------------------------------------------
(function validateSeed() {
  const fail = (msg) => { throw new Error(`seed.js catalogue error: ${msg}`); };
  const ids = new Set();
  for (const ph of PHOTOGRAPHERS) {
    if (ids.has(ph.id)) fail(`duplicate photographer id ${ph.id}`);
    ids.add(ph.id);
    if (!STATE_BY_CITY.hasOwnProperty(ph.city)) fail(`${ph.id}: unknown city ${ph.city}`);
    if (!(ph.basePrice > 0) || ph.pricePerDay !== ph.basePrice) fail(`${ph.id}: bad price`);
    if (ph.rating < 0 || ph.rating > 5) fail(`${ph.id}: rating out of range`);
    if (ph.packages.length !== 3
      || ph.packages[0].pricePerDay !== ph.basePrice
      || !(ph.packages[1].pricePerDay > ph.packages[0].pricePerDay)
      || !(ph.packages[2].pricePerDay > ph.packages[1].pricePerDay)) {
      fail(`${ph.id}: package tiers must ascend from the base price`);
    }
    for (const sp of ph.specialties) {
      if (!EVENTS.includes(sp)) fail(`${ph.id}: unknown specialty ${sp}`);
    }
    const distSum = Object.values(ph.ratingDistribution).reduce((a, b) => a + b, 0);
    if (distSum !== ph.reviewsCount) fail(`${ph.id}: rating distribution != reviewsCount`);
    for (const d of ph.bookedDates) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)
        || new Date(`${d}T00:00:00.000Z`).toISOString().slice(0, 10) !== d) {
        fail(`${ph.id}: invalid booked date ${d}`);
      }
    }
    if (new Set(ph.bookedDates).size !== ph.bookedDates.length) {
      fail(`${ph.id}: duplicate booked dates`);
    }
  }
  for (const r of SEED_REVIEWS) {
    if (!ids.has(r.photographerId)) fail(`review ${r.id}: unknown photographer`);
    if (!Number.isInteger(r.rating) || r.rating < 1 || r.rating > 5) {
      fail(`review ${r.id}: rating out of range`);
    }
  }
  const deepFreeze = (v) => {
    if (v && typeof v === 'object' && !Object.isFrozen(v)) {
      Object.freeze(v);
      for (const child of Object.values(v)) deepFreeze(child);
    }
    return v;
  };
  deepFreeze(CITIES); deepFreeze(EVENTS);
  deepFreeze(PHOTOGRAPHERS); deepFreeze(SEED_REVIEWS);
})();

module.exports = {
  CITIES,
  EVENTS,
  EVENT_LABELS,
  STATE_BY_CITY,
  PHOTOGRAPHERS,
  SEED_REVIEWS,
};
