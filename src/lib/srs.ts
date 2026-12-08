import type { ReviewRating, SrsData } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

export function createInitialSrs(now = Date.now()): SrsData {
  return {
    interval: 0,
    easeFactor: 2.5,
    repetitions: 0,
    dueDate: now,
    state: 'new',
  };
}

/**
 * Clean SM-2 inspired spaced repetition scheduler tailored for mobile flashcards.
 * - again: reset repetitions, due in 10 minutes (learning)
 * - hard: small growth (or 12h on first review)
 * - good: standard SM-2 progression (1d -> 6d -> interval * ease)
 * - easy: boosted progression (4d on first review, else interval * ease * 1.3)
 */
export function scheduleReview(current: SrsData, rating: ReviewRating, now = Date.now()): SrsData {
  let { interval, easeFactor, repetitions, state } = current;

  if (rating === 'again') {
    repetitions = 0;
    interval = 0;
    easeFactor = Math.max(1.3, easeFactor - 0.2);
    state = 'learning';
    return {
      interval,
      easeFactor,
      repetitions,
      state,
      lastReviewed: now,
      dueDate: now + 10 * 60 * 1000, // 10 minutes
    };
  }

  if (rating === 'hard') {
    easeFactor = Math.max(1.3, easeFactor - 0.15);
    if (repetitions === 0) {
      interval = 0.5; // 12 hours
      state = 'learning';
    } else {
      interval = Math.max(1, Math.round(interval * 1.2));
      state = 'review';
    }
    repetitions += 1;
  } else if (rating === 'good') {
    if (repetitions === 0) {
      interval = 1;
    } else if (repetitions === 1) {
      interval = 6;
    } else {
      interval = Math.max(1, Math.round(interval * easeFactor));
    }
    repetitions += 1;
    state = 'review';
  } else {
    // easy
    easeFactor = Math.min(3.2, easeFactor + 0.15);
    if (repetitions === 0) {
      interval = 4;
    } else if (repetitions === 1) {
      interval = 8;
    } else {
      interval = Math.max(1, Math.round(interval * easeFactor * 1.3));
    }
    repetitions += 1;
    state = 'review';
  }

  return {
    interval,
    easeFactor,
    repetitions,
    state,
    lastReviewed: now,
    dueDate: now + Math.round(interval * DAY_MS),
  };
}

export function formatNextInterval(current: SrsData, rating: ReviewRating): string {
  const next = scheduleReview(current, rating, 0);
  const mins = Math.round(next.dueDate / (60 * 1000));
  if (mins < 60) return `${mins}分钟`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}小时`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}天`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}个月`;
  return `${(days / 365).toFixed(1)}年`;
}

export function isDue(srs: SrsData, now = Date.now()): boolean {
  return srs.dueDate <= now;
}
