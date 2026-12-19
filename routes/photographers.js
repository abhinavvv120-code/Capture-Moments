/**
 * ============================================================================
 * PHOTOGRAPHERS, PORTFOLIOS, REVIEWS & FAVOURITES ROUTES (/api/photographers)
 * ============================================================================
 */

const express = require('express');
const { getDb } = require('../db');
const { CITIES, EVENTS } = require('../db/seedData');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { resolvePhotoUrl } = require('../services/storageService');

const router = express.Router();

function enrichPhotographer(photographer, userFavourites = []) {
  return {
    ...photographer,
    photo: resolvePhotoUrl(photographer.photo),
    portfolio: (photographer.portfolio || []).map((item) => ({
      ...item,
      image: resolvePhotoUrl(item.image),
    })),
    isFavourite: userFavourites.includes(photographer.id),
  };
}

router.get('/meta/filters', (req, res) => {
  res.json({
    cities: CITIES,
    events: EVENTS,
  });
});

router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const { search = '', city = 'ALL', event = 'ALL', maxBudget = 0, sort = 'rating_desc', date = '' } = req.query;
    let list = await db.getPhotographers({ search, city, event, maxBudget, sort });
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      const checks = await Promise.all(
        list.map(async (p) => ({
          photographer: p,
          conflict: await db.findBookingConflict(p.id, String(date), 1),
        }))
      );
      list = checks.filter((item) => !item.conflict).map((item) => item.photographer);
    }
    const favourites = req.user ? await db.getUserFavourites(req.user.sub) : [];
    res.json({
      photographers: list.map((p) => enrichPhotographer(p, favourites)),
      total: list.length,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const photographer = await db.getPhotographerById(req.params.id);
    if (!photographer) {
      return res.status(404).json({ error: 'Photographer not found.' });
    }
    const [reviews, bookedDates, favourites] = await Promise.all([
      db.getReviewsByPhotographer(photographer.id),
      db.getBookedDatesForPhotographer(photographer.id),
      req.user ? db.getUserFavourites(req.user.sub) : Promise.resolve([]),
    ]);

    return res.json({
      photographer: enrichPhotographer(photographer, favourites),
      reviews,
      bookedDates,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/availability', async (req, res, next) => {
  try {
    const db = getDb();
    const photographer = await db.getPhotographerById(req.params.id);
    if (!photographer) {
      return res.status(404).json({ error: 'Photographer not found.' });
    }
    const bookedDates = await db.getBookedDatesForPhotographer(photographer.id);
    const { date, days = 1 } = req.query;
    let conflict = null;
    if (date) {
      conflict = await db.findBookingConflict(photographer.id, String(date), Number(days) || 1);
    }
    return res.json({
      photographerId: photographer.id,
      bookedDates,
      available: !conflict,
      conflict,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/reviews', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const photographer = await db.getPhotographerById(req.params.id);
    if (!photographer) {
      return res.status(404).json({ error: 'Photographer not found.' });
    }

    const { rating, comment, eventType = 'Wedding' } = req.body || {};
    const numRating = Number(rating);
    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5 stars.' });
    }
    if (!comment || String(comment).trim().length < 5) {
      return res.status(400).json({ error: 'Please write at least 5 characters in your review.' });
    }

    const review = {
      id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      photographerId: photographer.id,
      userId: req.user.sub,
      authorName: req.user.name,
      eventType: String(eventType),
      rating: numRating,
      comment: String(comment).trim(),
      createdAt: new Date().toISOString(),
    };

    const result = await db.addReview(review);
    return res.status(201).json({
      message: 'Thank you for sharing your review!',
      review: result.review,
      rating: result.photographer?.rating,
      reviewsCount: result.photographer?.reviewsCount,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/favourite', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const photographer = await db.getPhotographerById(req.params.id);
    if (!photographer) {
      return res.status(404).json({ error: 'Photographer not found.' });
    }
    const result = await db.toggleFavourite(req.user.sub, photographer.id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
