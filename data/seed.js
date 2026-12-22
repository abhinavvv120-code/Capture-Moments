'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const photos = JSON.parse(fs.readFileSync(path.join(__dirname, 'photos.json'), 'utf8'));

const profiles = [
  {
    id: 'ananya-rao', name: 'Ananya Rao', city: 'Tirupati', serviceCities: ['Visakhapatnam', 'Vijayawada'], base: 7000,
    specialties: ['Wedding', 'Engagement', 'Haldi/Mehendi/Sangeet', 'Birthday', 'Portrait'],
    bio: 'I look for the small gestures that make a family gathering feel like itself. My work is shaped by the early light and generous rituals of temple towns.',
    languages: ['Telugu', 'Tamil', 'English'], response: 'Usually within 4 hours', equipment: 'Sony A7 IV · 35mm and 85mm primes · Godox flash', verified: true,
    reviews: [
      ['Sowmya P.', 5, 'Ananya gave our ceremony room to breathe and still caught every detail we cared about. The family portraits felt relaxed, even for our shy grandparents.'],
      ['Harish R.', 5, 'The photographs brought back the sounds of the morning as much as the faces. Communication was clear from our first call.'],
      ['Lavanya K.', 4, 'We loved the gentle colour and the way Ananya noticed the little rituals. The preview arrived quickly and the full set was carefully organised.']
    ]
  },
  {
    id: 'meera-nair', name: 'Meera Nair', city: 'Hyderabad', serviceCities: ['Vijayawada', 'Visakhapatnam'], base: 11000,
    specialties: ['Wedding', 'Baby Shower', 'Housewarming', 'Birthday', 'Portrait'],
    bio: 'I photograph people in the places where they feel most at ease, often at home and close to family. My frames are quiet, warm and built around the way a day actually unfolds.',
    languages: ['Malayalam', 'Telugu', 'English'], response: 'Usually within 6 hours', equipment: 'Canon R6 Mark II · RF 24-70mm · 50mm prime', verified: true,
    reviews: [
      ['Nisha T.', 5, 'Meera made our baby shower feel like a visit with friends, not a photo session. We have a lovely mix of group photographs and unplanned moments.'],
      ['Akhil M.', 5, 'She understood that our housewarming was about the people coming home to us. The pictures are natural and full of familiar faces.'],
      ['Ritu S.', 4, 'The portraits of my parents are now framed in our living room. Meera gave everyone simple direction without making the afternoon feel staged.']
    ]
  },
  {
    id: 'kabir-khan', name: 'Kabir Khan', city: 'Hyderabad', serviceCities: ['Pune', 'Delhi', 'Kolkata'], base: 13000,
    specialties: ['Wedding', 'Engagement', 'Corporate', 'Product Shoot', 'Portrait'],
    bio: 'I combine a documentary eye with a clean sense of composition, whether I am on a crowded set or with two people on a quiet terrace. I grew up between old Hyderabad lanes and new studios, and both still shape my work.',
    languages: ['Urdu', 'Hindi', 'English', 'Telugu'], response: 'Usually within 3 hours', equipment: 'Nikon Z8 · 24-70mm f/2.8 · Profoto B10', verified: true,
    reviews: [
      ['Farhan A.', 5, 'Kabir directed our engagement portraits with a light touch and found beautiful corners we would have walked past. The final edit has a consistent, thoughtful mood.'],
      ['Ayesha K.', 5, 'He handled a fast-moving launch event without missing the speakers or the candid conversations. Delivery was on the date he promised.'],
      ['Naveen G.', 4, 'Our product images were crisp and considered, with a useful mix of wide compositions and detail shots. Kabir was easy to plan with.']
    ]
  },
  {
    id: 'sahana-iyer', name: 'Sahana Iyer', city: 'Bengaluru', serviceCities: ['Mysuru', 'Coimbatore'], base: 16000,
    specialties: ['Wedding', 'Engagement', 'Haldi/Mehendi/Sangeet', 'Baby Shower', 'Portrait'],
    bio: 'I work with available light whenever it lets a moment stay unforced. Bengaluru rain, busy homes and lively dance floors have taught me to keep my camera ready and my direction simple.',
    languages: ['Kannada', 'Tamil', 'English'], response: 'Usually within 5 hours', equipment: 'Sony A7R V · 24mm and 50mm primes · Aputure light', verified: true,
    reviews: [
      ['Madhuri V.', 5, 'Sahana captured our haldi with such warmth and humour. She was attentive around older relatives and still kept up with the children.'],
      ['Pranav S.', 5, 'The engagement set feels like us: a little playful, a little quiet, and never over-posed. Planning the shoot over messages was straightforward.'],
      ['Divya N.', 5, 'Our wedding photographs have a lovely sense of place and the rainy portraits are favourites. The gallery was easy to browse and share with family.']
    ]
  },
  {
    id: 'rohan-desai', name: 'Rohan Desai', city: 'Bengaluru', serviceCities: ['Mysuru', 'Pune'], base: 14000,
    specialties: ['Wedding', 'Birthday', 'Housewarming', 'College Fest', 'Corporate'],
    bio: 'I enjoy the energy of a full room and the quieter pause just outside it. My background in live music photography helps me anticipate the next moment without taking over the scene.',
    languages: ['Kannada', 'Gujarati', 'Hindi', 'English'], response: 'Usually within 8 hours', equipment: 'Fujifilm X-H2 · 16-55mm · 56mm f/1.2', verified: false,
    reviews: [
      ['Rhea D.', 5, 'Rohan understood the pace of our birthday and made sure the family photographs did not take over the party. The candid set is full of personality.'],
      ['Vikram J.', 4, 'He covered our campus showcase from setup through the final performance and delivered a strong mix of stage and audience frames.'],
      ['Anu B.', 5, 'Our housewarming gallery feels personal rather than formal. Rohan was punctual, calm and thoughtful about photographing the small details.']
    ]
  },
  {
    id: 'ishita-menon', name: 'Ishita Menon', city: 'Chennai', serviceCities: ['Coimbatore', 'Visakhapatnam'], base: 12000,
    specialties: ['Wedding', 'Engagement', 'Haldi/Mehendi/Sangeet', 'Birthday', 'Portrait'],
    bio: 'I am drawn to honest expressions, the in-between frames and colour that feels true to the room. Chennai has given me a deep affection for ceremonies where many generations meet.',
    languages: ['Tamil', 'Malayalam', 'English'], response: 'Usually within 5 hours', equipment: 'Canon R5 · RF 35mm · RF 70-200mm', verified: true,
    reviews: [
      ['Janani R.', 5, 'Ishita photographed our wedding with patience and great awareness of family traditions. Her portraits are beautiful without feeling stiff.'],
      ['Suresh P.', 5, 'The ceremony coverage is complete and the details are carefully seen. We appreciated how clearly Ishita explained the package and delivery dates.'],
      ['Mira L.', 4, 'She made our engagement session relaxed from the first few minutes. We received a lovely balance of close portraits and wider Chennai scenes.']
    ]
  },
  {
    id: 'arjun-nair', name: 'Arjun Nair', city: 'Kochi', serviceCities: ['Coimbatore', 'Mysuru'], base: 10000,
    specialties: ['Wedding', 'Engagement', 'Baby Shower', 'Housewarming', 'Portrait'],
    bio: 'I tell wedding stories with a fondness for place, weather and the people who make a gathering feel generous. My photographs are calm even when the day is moving quickly.',
    languages: ['Malayalam', 'English', 'Tamil'], response: 'Usually within 6 hours', equipment: 'Nikon Z6 III · 24-120mm · 85mm f/1.8', verified: true,
    reviews: [
      ['Anjali K.', 5, 'Arjun found lovely frames in the rain and never made the day feel delayed for photographs. Our families were very comfortable around him.'],
      ['Thomas M.', 4, 'He photographed our housewarming with care and gave us a beautiful record of the people who came. The delivery schedule was clear and met.'],
      ['Deepa V.', 5, 'The baby shower photos are gentle and personal. Arjun listened closely to what we wanted and captured the grandparents especially well.']
    ]
  },
  {
    id: 'diya-shah', name: 'Diya Shah', city: 'Jaipur', serviceCities: ['Delhi', 'Lucknow', 'Indore'], base: 9000,
    specialties: ['Wedding', 'Engagement', 'Haldi/Mehendi/Sangeet', 'Birthday', 'Portrait'],
    bio: 'I look for the colour and movement already present in a celebration rather than adding a theme of my own. Growing up in Jaipur taught me to notice the beauty of a familiar courtyard at different hours.',
    languages: ['Hindi', 'Marwari', 'English'], response: 'Usually within 4 hours', equipment: 'Sony A7 IV · 24-70mm · 85mm portrait lens', verified: true,
    reviews: [
      ['Kritika S.', 5, 'Diya captured our mehendi exactly as it felt: bright, loud and very close-knit. She gave us portraits without pulling us away for long.'],
      ['Manav R.', 5, 'The wedding gallery has a beautiful sense of Jaipur without turning the city into a backdrop. Diya was kind with our whole family.'],
      ['Roshni A.', 4, 'Our birthday photographs are lively and full of small interactions. Diya was organised and easy to reach during planning.']
    ]
  },
  {
    id: 'vivaan-kapoor', name: 'Vivaan Kapoor', city: 'Mumbai', serviceCities: ['Pune', 'Ahmedabad'], base: 22000,
    specialties: ['Wedding', 'Corporate', 'Product Shoot', 'Birthday', 'Portrait'],
    bio: 'I make clean, expressive images for people and products, with a documentary approach when the room is full. Years on Mumbai sets taught me to stay prepared and work well with tight schedules.',
    languages: ['Hindi', 'English', 'Marathi'], response: 'Usually within 2 hours', equipment: 'Canon R5 Mark II · 24-70mm · Profoto B10X', verified: true,
    reviews: [
      ['Neha B.', 5, 'Vivaan balanced formal family photographs with the spontaneous parts of our wedding. The delivery included several useful crops for our album layout.'],
      ['Aman P.', 5, 'The product set was consistent and polished, and the lighting plan was explained before the shoot. He kept our small team on schedule.'],
      ['Saira M.', 4, 'Our company gathering was covered discreetly and thoroughly. The gallery included strong speaker images and natural photographs of the guests.']
    ]
  },
  {
    id: 'tara-fernandes', name: 'Tara Fernandes', city: 'Goa', serviceCities: ['Pune', 'Mysuru'], base: 15000,
    specialties: ['Wedding', 'Engagement', 'Baby Shower', 'Birthday', 'Portrait'],
    bio: 'I love celebrations that unfold outdoors and portraits that leave room for the breeze and the landscape. My approach is easygoing, with a careful eye on the moments people might otherwise miss.',
    languages: ['Konkani', 'English', 'Hindi'], response: 'Usually within 7 hours', equipment: 'Sony A7C II · 20-70mm · 35mm prime', verified: false,
    reviews: [
      ['Elena D.', 5, 'Tara photographed our beach ceremony with a lovely mix of wide scenes and small personal moments. She adapted easily when the weather changed.'],
      ['Rohan F.', 5, 'The birthday photos feel joyful and unforced, and Tara was wonderful with our younger guests. We are glad we chose a photographer who knows Goa well.'],
      ['Asha G.', 4, 'She made our engagement portraits feel like a walk together rather than a formal shoot. The final photographs have a soft, natural colour.']
    ]
  },
  {
    id: 'nikhil-bhat', name: 'Nikhil Bhat', city: 'Mumbai', serviceCities: ['Pune', 'Delhi', 'Ahmedabad', 'Kolkata'], base: 20000,
    specialties: ['Corporate', 'College Fest', 'Product Shoot', 'Housewarming', 'Portrait'],
    bio: 'I photograph live events with an eye for structure, energy and the people behind the production. For product work I slow down, build a simple lighting plan and make every frame earn its place.',
    languages: ['Marathi', 'Hindi', 'Kannada', 'English'], response: 'Usually within 3 hours', equipment: 'Nikon Z8 · 14-30mm · 50mm · LED panels', verified: true,
    reviews: [
      ['Siddharth C.', 5, 'Nikhil covered our college fest from the first sound check to the closing set. His photographs communicate the atmosphere and the scale of the event.'],
      ['Pooja N.', 5, 'We needed a practical catalogue set on a tight schedule and Nikhil delivered consistent images with thoughtful composition.'],
      ['Ravi K.', 4, 'He documented our housewarming without interrupting conversations and made sure the family portrait included everyone. Reliable and considerate.']
    ]
  },
  {
    id: 'kavya-srinivasan', name: 'Kavya Srinivasan', city: 'Udaipur', serviceCities: ['Ahmedabad', 'Indore', 'Lucknow'], base: 14000,
    specialties: ['Wedding', 'Engagement', 'Baby Shower', 'Housewarming', 'Portrait'],
    bio: 'I build photographs around connection, gentle direction and the colours that belong to a place. Working across Udaipur has taught me to leave a little space for the landscape to join the story.',
    languages: ['Tamil', 'Hindi', 'English'], response: 'Usually within 6 hours', equipment: 'Fujifilm GFX 50S II · 32-64mm · 110mm', verified: true,
    reviews: [
      ['Ira M.', 5, 'Kavya made our destination wedding feel intimate even with many guests. The lake portraits are lovely, and she was thoughtful about family customs.'],
      ['Karan S.', 5, 'Our engagement photographs are calm and elegant without looking overly arranged. Kavya helped us feel at ease from the start.'],
      ['Mitali J.', 4, 'She photographed the baby shower with warmth and a good sense of timing. We particularly love the photographs of our parents with the new baby.']
    ]
  }
];

const packageRatios = { standard: 1.7, premium: 2.6 };
function roundTo500(value) { return Math.round(value / 500) * 500; }
function packagesFor(base) {
  const standard = roundTo500(base * packageRatios.standard);
  const premium = roundTo500(base * packageRatios.premium);
  return [
    {
      id: 'basic', name: 'Basic', hours: 4, price: base,
      deliverables: ['One photographer', 'Up to 4 hours of coverage', 'At least 120 edited photographs', 'Private online gallery'],
      teaserHours: 48, galleryWeeks: 8, albumWeeks: 14, albumIncluded: false
    },
    {
      id: 'standard', name: 'Standard', hours: 8, price: standard,
      deliverables: ['One photographer', 'Up to 8 hours of coverage', 'At least 300 edited photographs', 'Private online gallery', 'One planning call'],
      teaserHours: 48, galleryWeeks: 8, albumWeeks: 16, albumIncluded: false
    },
    {
      id: 'premium', name: 'Premium', hours: 12, price: premium,
      deliverables: ['One photographer', 'Up to 12 hours of coverage', 'At least 450 edited photographs', 'Private online gallery', 'Two planning calls', 'Printed album included'],
      teaserHours: 48, galleryWeeks: 10, albumWeeks: 18, albumIncluded: true
    }
  ];
}

function createSeed() {
  const photographers = profiles.map((profile) => {
    const packageList = packagesFor(profile.base);
    const gallery = photos.photographers[profile.id];
    if (!Array.isArray(gallery) || gallery.length !== 8) throw new Error(`Expected eight photo records for ${profile.id}`);
    return {
      id: profile.id,
      name: profile.name,
      city: profile.city,
      serviceCities: profile.serviceCities || [],
      specialties: profile.specialties,
      bio: profile.bio,
      languages: profile.languages,
      responseTime: profile.response,
      equipment: profile.equipment,
      verified: profile.verified,
      packages: packageList,
      portfolio: gallery.map((item, index) => ({
        id: `${profile.id}-${String(index + 1).padStart(2, '0')}`,
        src: `/photos/${profile.id}/${item.file}?v=20261222b`, // cache-bust: new card covers (photos v2) must not serve stale duplicates
        width: item.width,
        height: item.height,
        caption: item.caption,
        alt: item.alt,
        credit: item.credit
      }))
    };
  });

  const reviews = profiles.flatMap((profile) => profile.reviews.map(([author, rating, text], index) => ({
    id: randomUUID(),
    bookingId: `SAMPLE-${profile.id}-${index + 1}`,
    customerId: `sample-customer-${profile.id}-${index + 1}`,
    photographerId: profile.id,
    author,
    rating,
    text,
    createdAt: `2026-${String(8 + (index % 4)).padStart(2, '0')}-${String(8 + index * 5).padStart(2, '0')}T10:00:00.000Z`,
    sample: true
  })));

  return {
    schemaVersion: 1,
    users: [],
    photographers,
    bookings: [],
    reviews,
    blockedDates: [],
    notifications: [],
    revokedTokens: [],
    sampleData: true
  };
}

module.exports = { createSeed, profiles };
