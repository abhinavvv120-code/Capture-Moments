'use strict';
/**
 * CaptureMoments Final — seed catalogue.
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
  const round500 = (n) => Math.round(n / 500) * 500;
  const standard = round500(base * 1.7);
  const premium = round500(base * 2.6);
  return [
    {
      tier: 'Basic',
      pricePerDay: base,
      hours: 4,
      editedPhotos: 120,
      deliveryDays: 56,
      photographers: 1,
      features: [
        '4 hours of coverage by 1 photographer',
        'At least 120 edited photographs',
        'Private online gallery to share with family',
        'Teaser set within 48 hours; full gallery in 6–8 weeks',
        `Signature ${style} colour grade`,
      ],
    },
    {
      tier: 'Standard',
      pricePerDay: standard,
      hours: 8,
      editedPhotos: 300,
      deliveryDays: 70,
      photographers: 2,
      features: [
        '8 hours of coverage by 2 photographers',
        'At least 300 edited photographs',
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
        'At least 450 edited photographs',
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
  const sample = seed.sampleReviews || [];
  return sample.map(([authorName, rating, comment], k) => ({
    id: `seed-rv-${seed.id}-${k + 1}`,
    photographerId: seed.id,
    bookingId: null,
    authorName,
    rating,
    eventType: seed.specialties[k % seed.specialties.length],
    comment,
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
    "id": "ph1",
    "name": "Vivaan Kapoor",
    "city": "Mumbai",
    "basePrice": 22000,
    "rating": 4.67,
    "reviewsCount": 88,
    "years": 10,
    "eventsShot": 340,
    "weddingsShot": 190,
    "specialties": [
      "Wedding",
      "Corporate",
      "Product Shoot",
      "Birthday",
      "Portrait"
    ],
    "languages": [
      "Hindi",
      "English",
      "Marathi"
    ],
    "equipment": [
      "Canon R5 Mark II",
      "24-70mm",
      "Profoto B10X"
    ],
    "responseTime": "within 2 hours",
    "style": "clean expressive",
    "verified": true,
    "bio": "I make clean, expressive images for people and products, with a documentary approach when the room is full. Years on Mumbai sets taught me to stay prepared and work well with tight schedules.",
    "sampleReviews": [
      [
        "Neha B.",
        5,
        "Vivaan balanced formal family photographs with the spontaneous parts of our wedding. The delivery included several useful crops for our album layout."
      ],
      [
        "Aman P.",
        5,
        "The product set was consistent and polished, and the lighting plan was explained before the shoot. He kept our small team on schedule."
      ],
      [
        "Saira M.",
        4,
        "Our company gathering was covered discreetly and thoroughly. The gallery included strong speaker images and natural photographs of the guests."
      ]
    ]
  },
  {
    "id": "ph2",
    "name": "Sahana Iyer",
    "city": "Bengaluru",
    "basePrice": 16000,
    "rating": 5.0,
    "reviewsCount": 83,
    "years": 9,
    "eventsShot": 318,
    "weddingsShot": 177,
    "specialties": [
      "Wedding",
      "Engagement",
      "Haldi/Mehendi/Sangeet",
      "Baby Shower",
      "Portrait"
    ],
    "languages": [
      "Kannada",
      "Tamil",
      "English"
    ],
    "equipment": [
      "Sony A7R V",
      "24mm and 50mm primes",
      "Aputure light"
    ],
    "responseTime": "within 5 hours",
    "style": "available light",
    "verified": true,
    "bio": "I work with available light whenever it lets a moment stay unforced. Bengaluru rain, busy homes and lively dance floors have taught me to keep my camera ready and my direction simple.",
    "sampleReviews": [
      [
        "Madhuri V.",
        5,
        "Sahana captured our haldi with such warmth and humour. She was attentive around older relatives and still kept up with the children."
      ],
      [
        "Pranav S.",
        5,
        "The engagement set feels like us: a little playful, a little quiet, and never over-posed. Planning the shoot over messages was straightforward."
      ],
      [
        "Divya N.",
        5,
        "Our wedding photographs have a lovely sense of place and the rainy portraits are favourites. The gallery was easy to browse and share with family."
      ]
    ]
  },
  {
    "id": "ph3",
    "name": "Rohan Desai",
    "city": "Bengaluru",
    "basePrice": 14000,
    "rating": 4.67,
    "reviewsCount": 52,
    "years": 6,
    "eventsShot": 252,
    "weddingsShot": 138,
    "specialties": [
      "Wedding",
      "Birthday",
      "Housewarming",
      "College Fest",
      "Corporate"
    ],
    "languages": [
      "Kannada",
      "Gujarati",
      "Hindi",
      "English"
    ],
    "equipment": [
      "Fujifilm X-H2",
      "16-55mm",
      "56mm f/1.2"
    ],
    "responseTime": "within 8 hours",
    "style": "live energy",
    "verified": false,
    "bio": "I enjoy the energy of a full room and the quieter pause just outside it. My background in live music photography helps me anticipate the next moment without taking over the scene.",
    "sampleReviews": [
      [
        "Rhea D.",
        5,
        "Rohan understood the pace of our birthday and made sure the family photographs did not take over the party. The candid set is full of personality."
      ],
      [
        "Vikram J.",
        4,
        "He covered our campus showcase from setup through the final performance and delivered a strong mix of stage and audience frames."
      ],
      [
        "Anu B.",
        5,
        "Our housewarming gallery feels personal rather than formal. Rohan was punctual, calm and thoughtful about photographing the small details."
      ]
    ]
  },
  {
    "id": "ph4",
    "name": "Ishita Menon",
    "city": "Chennai",
    "basePrice": 12000,
    "rating": 4.67,
    "reviewsCount": 77,
    "years": 7,
    "eventsShot": 274,
    "weddingsShot": 151,
    "specialties": [
      "Wedding",
      "Engagement",
      "Haldi/Mehendi/Sangeet",
      "Birthday",
      "Portrait"
    ],
    "languages": [
      "Tamil",
      "Malayalam",
      "English"
    ],
    "equipment": [
      "Canon R5",
      "RF 35mm",
      "RF 70-200mm"
    ],
    "responseTime": "within 5 hours",
    "style": "honest colour",
    "verified": true,
    "bio": "I am drawn to honest expressions, the in-between frames and colour that feels true to the room. Chennai has given me a deep affection for ceremonies where many generations meet.",
    "sampleReviews": [
      [
        "Janani R.",
        5,
        "Ishita photographed our wedding with patience and great awareness of family traditions. Her portraits are beautiful without feeling stiff."
      ],
      [
        "Suresh P.",
        5,
        "The ceremony coverage is complete and the details are carefully seen. We appreciated how clearly Ishita explained the package and delivery dates."
      ],
      [
        "Mira L.",
        4,
        "She made our engagement session relaxed from the first few minutes. We received a lovely balance of close portraits and wider Chennai scenes."
      ]
    ]
  },
  {
    "id": "ph5",
    "name": "Diya Shah",
    "city": "Jaipur",
    "basePrice": 9000,
    "rating": 4.67,
    "reviewsCount": 56,
    "years": 5,
    "eventsShot": 230,
    "weddingsShot": 125,
    "specialties": [
      "Wedding",
      "Engagement",
      "Haldi/Mehendi/Sangeet",
      "Birthday",
      "Portrait"
    ],
    "languages": [
      "Hindi",
      "Marwari",
      "English"
    ],
    "equipment": [
      "Sony A7 IV",
      "24-70mm",
      "85mm portrait lens"
    ],
    "responseTime": "within 4 hours",
    "style": "colour and movement",
    "verified": true,
    "bio": "I look for the colour and movement already present in a celebration rather than adding a theme of my own. Growing up in Jaipur taught me to notice the beauty of a familiar courtyard at different hours.",
    "sampleReviews": [
      [
        "Kritika S.",
        5,
        "Diya captured our mehendi exactly as it felt: bright, loud and very close-knit. She gave us portraits without pulling us away for long."
      ],
      [
        "Manav R.",
        5,
        "The wedding gallery has a beautiful sense of Jaipur without turning the city into a backdrop. Diya was kind with our whole family."
      ],
      [
        "Roshni A.",
        4,
        "Our birthday photographs are lively and full of small interactions. Diya was organised and easy to reach during planning."
      ]
    ]
  },
  {
    "id": "ph6",
    "name": "Kabir Khan",
    "city": "Hyderabad",
    "basePrice": 13000,
    "rating": 4.67,
    "reviewsCount": 71,
    "years": 8,
    "eventsShot": 296,
    "weddingsShot": 164,
    "specialties": [
      "Wedding",
      "Engagement",
      "Corporate",
      "Product Shoot",
      "Portrait"
    ],
    "languages": [
      "Urdu",
      "Hindi",
      "English",
      "Telugu"
    ],
    "equipment": [
      "Nikon Z8",
      "24-70mm f/2.8",
      "Profoto B10"
    ],
    "responseTime": "within 3 hours",
    "style": "clean composition",
    "verified": true,
    "bio": "I combine a documentary eye with a clean sense of composition, whether I am on a crowded set or with two people on a quiet terrace. I grew up between old Hyderabad lanes and new studios, and both still shape my work.",
    "sampleReviews": [
      [
        "Farhan A.",
        5,
        "Kabir directed our engagement portraits with a light touch and found beautiful corners we would have walked past. The final edit has a consistent, thoughtful mood."
      ],
      [
        "Ayesha K.",
        5,
        "He handled a fast-moving launch event without missing the speakers or the candid conversations. Delivery was on the date he promised."
      ],
      [
        "Naveen G.",
        4,
        "Our product images were crisp and considered, with a useful mix of wide compositions and detail shots. Kabir was easy to plan with."
      ]
    ]
  },
  {
    "id": "ph7",
    "name": "Tara Fernandes",
    "city": "Goa",
    "basePrice": 15000,
    "rating": 4.67,
    "reviewsCount": 61,
    "years": 7,
    "eventsShot": 274,
    "weddingsShot": 151,
    "specialties": [
      "Wedding",
      "Engagement",
      "Baby Shower",
      "Birthday",
      "Portrait"
    ],
    "languages": [
      "Konkani",
      "English",
      "Hindi"
    ],
    "equipment": [
      "Sony A7C II",
      "20-70mm",
      "35mm prime"
    ],
    "responseTime": "within 7 hours",
    "style": "outdoor easygoing",
    "verified": false,
    "bio": "I love celebrations that unfold outdoors and portraits that leave room for the breeze and the landscape. My approach is easygoing, with a careful eye on the moments people might otherwise miss.",
    "sampleReviews": [
      [
        "Elena D.",
        5,
        "Tara photographed our beach ceremony with a lovely mix of wide scenes and small personal moments. She adapted easily when the weather changed."
      ],
      [
        "Rohan F.",
        5,
        "The birthday photos feel joyful and unforced, and Tara was wonderful with our younger guests. We are glad we chose a photographer who knows Goa well."
      ],
      [
        "Asha G.",
        4,
        "She made our engagement portraits feel like a walk together rather than a formal shoot. The final photographs have a soft, natural colour."
      ]
    ]
  },
  {
    "id": "ph8",
    "name": "Ananya Rao",
    "city": "Tirupati",
    "basePrice": 7000,
    "rating": 4.67,
    "reviewsCount": 64,
    "years": 6,
    "eventsShot": 252,
    "weddingsShot": 138,
    "specialties": [
      "Wedding",
      "Engagement",
      "Haldi/Mehendi/Sangeet",
      "Birthday",
      "Portrait"
    ],
    "languages": [
      "Telugu",
      "Tamil",
      "English"
    ],
    "equipment": [
      "Sony A7 IV",
      "35mm and 85mm primes",
      "Godox flash"
    ],
    "responseTime": "within 4 hours",
    "style": "quiet documentary",
    "verified": true,
    "bio": "I look for the small gestures that make a family gathering feel like itself. My work is shaped by the early light and generous rituals of temple towns.",
    "sampleReviews": [
      [
        "Sowmya P.",
        5,
        "Ananya gave our ceremony room to breathe and still caught every detail we cared about. The family portraits felt relaxed, even for our shy grandparents."
      ],
      [
        "Harish R.",
        5,
        "The photographs brought back the sounds of the morning as much as the faces. Communication was clear from our first call."
      ],
      [
        "Lavanya K.",
        4,
        "We loved the gentle colour and the way Ananya noticed the little rituals. The preview arrived quickly and the full set was carefully organised."
      ]
    ]
  },
  {
    "id": "ph9",
    "name": "Nikhil Bhat",
    "city": "Mumbai",
    "basePrice": 20000,
    "rating": 4.67,
    "reviewsCount": 69,
    "years": 8,
    "eventsShot": 296,
    "weddingsShot": 164,
    "specialties": [
      "Corporate",
      "College Fest",
      "Product Shoot",
      "Housewarming",
      "Portrait"
    ],
    "languages": [
      "Marathi",
      "Hindi",
      "Kannada",
      "English"
    ],
    "equipment": [
      "Nikon Z8",
      "14-30mm",
      "50mm",
      "LED panels"
    ],
    "responseTime": "within 3 hours",
    "style": "structured live",
    "verified": true,
    "bio": "I photograph live events with an eye for structure, energy and the people behind the production. For product work I slow down, build a simple lighting plan and make every frame earn its place.",
    "sampleReviews": [
      [
        "Siddharth C.",
        5,
        "Nikhil covered our college fest from the first sound check to the closing set. His photographs communicate the atmosphere and the scale of the event."
      ],
      [
        "Pooja N.",
        5,
        "We needed a practical catalogue set on a tight schedule and Nikhil delivered consistent images with thoughtful composition."
      ],
      [
        "Ravi K.",
        4,
        "He documented our housewarming without interrupting conversations and made sure the family portrait included everyone. Reliable and considerate."
      ]
    ]
  },
  {
    "id": "ph10",
    "name": "Meera Nair",
    "city": "Hyderabad",
    "basePrice": 11000,
    "rating": 4.67,
    "reviewsCount": 58,
    "years": 7,
    "eventsShot": 274,
    "weddingsShot": 151,
    "specialties": [
      "Wedding",
      "Baby Shower",
      "Housewarming",
      "Birthday",
      "Portrait"
    ],
    "languages": [
      "Malayalam",
      "Telugu",
      "English"
    ],
    "equipment": [
      "Canon R6 Mark II",
      "RF 24-70mm",
      "50mm prime"
    ],
    "responseTime": "within 6 hours",
    "style": "warm at-home",
    "verified": true,
    "bio": "I photograph people in the places where they feel most at ease, often at home and close to family. My frames are quiet, warm and built around the way a day actually unfolds.",
    "sampleReviews": [
      [
        "Nisha T.",
        5,
        "Meera made our baby shower feel like a visit with friends, not a photo session. We have a lovely mix of group photographs and unplanned moments."
      ],
      [
        "Akhil M.",
        5,
        "She understood that our housewarming was about the people coming home to us. The pictures are natural and full of familiar faces."
      ],
      [
        "Ritu S.",
        4,
        "The portraits of my parents are now framed in our living room. Meera gave everyone simple direction without making the afternoon feel staged."
      ]
    ]
  },
  {
    "id": "ph11",
    "name": "Arjun Nair",
    "city": "Kochi",
    "basePrice": 10000,
    "rating": 4.67,
    "reviewsCount": 49,
    "years": 6,
    "eventsShot": 252,
    "weddingsShot": 138,
    "specialties": [
      "Wedding",
      "Engagement",
      "Baby Shower",
      "Housewarming",
      "Portrait"
    ],
    "languages": [
      "Malayalam",
      "English",
      "Tamil"
    ],
    "equipment": [
      "Nikon Z6 III",
      "24-120mm",
      "85mm f/1.8"
    ],
    "responseTime": "within 6 hours",
    "style": "calm storytelling",
    "verified": true,
    "bio": "I tell wedding stories with a fondness for place, weather and the people who make a gathering feel generous. My photographs are calm even when the day is moving quickly.",
    "sampleReviews": [
      [
        "Anjali K.",
        5,
        "Arjun found lovely frames in the rain and never made the day feel delayed for photographs. Our families were very comfortable around him."
      ],
      [
        "Thomas M.",
        4,
        "He photographed our housewarming with care and gave us a beautiful record of the people who came. The delivery schedule was clear and met."
      ],
      [
        "Deepa V.",
        5,
        "The baby shower photos are gentle and personal. Arjun listened closely to what we wanted and captured the grandparents especially well."
      ]
    ]
  },
  {
    "id": "ph12",
    "name": "Kavya Srinivasan",
    "city": "Udaipur",
    "basePrice": 14000,
    "rating": 4.67,
    "reviewsCount": 54,
    "years": 7,
    "eventsShot": 274,
    "weddingsShot": 151,
    "specialties": [
      "Wedding",
      "Engagement",
      "Baby Shower",
      "Housewarming",
      "Portrait"
    ],
    "languages": [
      "Tamil",
      "Hindi",
      "English"
    ],
    "equipment": [
      "Fujifilm GFX 50S II",
      "32-64mm",
      "110mm"
    ],
    "responseTime": "within 6 hours",
    "style": "gentle connection",
    "verified": true,
    "bio": "I build photographs around connection, gentle direction and the colours that belong to a place. Working across Udaipur has taught me to leave a little space for the landscape to join the story.",
    "sampleReviews": [
      [
        "Ira M.",
        5,
        "Kavya made our destination wedding feel intimate even with many guests. The lake portraits are lovely, and she was thoughtful about family customs."
      ],
      [
        "Karan S.",
        5,
        "Our engagement photographs are calm and elegant without looking overly arranged. Kavya helped us feel at ease from the start."
      ],
      [
        "Mitali J.",
        4,
        "She photographed the baby shower with warmth and a good sense of timing. We particularly love the photographs of our parents with the new baby."
      ]
    ]
  }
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
  verified: seed.verified,
  badge: seed.verified ? 'Verified' : 'Rising Talent',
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
