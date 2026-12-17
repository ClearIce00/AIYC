import { describe, expect, it } from 'vitest';
import {
  checkSliderChallenge, consumeSliderTicket, createSliderChallenge, isValidSliderTicket,
} from '../server/captcha.mjs';

const MINUTE = 60 * 1000;

describe('slider captcha', () => {
  it('creates a challenge with a target within 22%~78%', () => {
    const challenge = createSliderChallenge();
    expect(challenge.id).toBeTruthy();
    expect(challenge.targetPercent).toBeGreaterThanOrEqual(22);
    expect(challenge.targetPercent).toBeLessThanOrEqual(78);
    expect(challenge.expiresIn).toBeGreaterThan(0);
  });

  it('issues a one-time ticket only when the slider aligns with the target', () => {
    const challenge = createSliderChallenge();
    const result = checkSliderChallenge(challenge.id, challenge.targetPercent);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ticket).toBeTruthy();
    expect(isValidSliderTicket(result.ticket)).toBe(true);
    expect(consumeSliderTicket(result.ticket)).toBe(true);
    expect(consumeSliderTicket(result.ticket)).toBe(false);
    expect(isValidSliderTicket(result.ticket)).toBe(false);
  });

  it('accepts positions within tolerance and rejects those outside it', () => {
    const aligned = createSliderChallenge();
    const near = checkSliderChallenge(aligned.id, aligned.targetPercent + 2.5);
    expect(near.ok).toBe(true);

    const off = createSliderChallenge();
    const idx = off.targetPercent <= 50 ? 'under' : 'over';
    const wrong = checkSliderChallenge(off.id, off.targetPercent + (idx === 'over' ? 8 : -8));
    expect(wrong.ok).toBe(false);
  });

  it('rejects unknown, malformed and already-used challenges', () => {
    expect(checkSliderChallenge('not-a-real-id', 50).ok).toBe(false);
    expect(checkSliderChallenge(undefined, 50).ok).toBe(false);

    const challenge = createSliderChallenge();
    expect(checkSliderChallenge(challenge.id, null).ok).toBe(false);
    expect(checkSliderChallenge(challenge.id, 'abc').ok).toBe(false);

    const ok = checkSliderChallenge(challenge.id, challenge.targetPercent);
    expect(ok.ok).toBe(true);
    const again = checkSliderChallenge(challenge.id, challenge.targetPercent);
    expect(again.ok).toBe(false);
  });

  it('invalidates a challenge after three failed attempts', () => {
    const challenge = createSliderChallenge();
    const wrong = challenge.targetPercent > 50 ? challenge.targetPercent - 20 : challenge.targetPercent + 20;
    expect(checkSliderChallenge(challenge.id, wrong).ok).toBe(false);
    expect(checkSliderChallenge(challenge.id, wrong).ok).toBe(false);
    const third = checkSliderChallenge(challenge.id, wrong);
    expect(third.ok).toBe(false);
    if (!third.ok) expect(third.error).toContain('失败次数过多');
    expect(checkSliderChallenge(challenge.id, challenge.targetPercent).ok).toBe(false);
  });

  it('expires challenges and tickets based on time', () => {
    const t = Date.now();
    const challenge = createSliderChallenge(t);
    const late = checkSliderChallenge(challenge.id, challenge.targetPercent, t + 3 * MINUTE);
    expect(late.ok).toBe(false);

    const fresh = createSliderChallenge(t);
    const result = checkSliderChallenge(fresh.id, fresh.targetPercent, t);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(isValidSliderTicket(result.ticket, t + 4 * MINUTE)).toBe(true);
    expect(isValidSliderTicket(result.ticket, t + 6 * MINUTE)).toBe(false);
  });
});
