import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  deriveUpgradeProfile, stableHash, UPGRADE_CYCLE_DAYS, UPGRADE_REGIONS,
} from '../server/pricing.mjs';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiyunchong-upgrade-'));
process.env.DB_FILE = path.join(tmpDir, 'db.json');
process.env.APP_MODE = 'demo';
const store = await import('../server/store.mjs');

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const REGION_SKU_KEYWORD: Record<string, string> = {
  菲律宾: '菲区',
};

describe('deriveUpgradeProfile', () => {
  it('hashes text deterministically', () => {
    expect(stableHash('abc')).toBe(stableHash('abc'));
    expect(stableHash('abc')).not.toBe(stableHash('abd'));
    expect(UPGRADE_REGIONS.map(r => r.name)).toEqual(['菲律宾']);
  });

  it('derives a stable region and remaining days per account', () => {
    const a = deriveUpgradeProfile('User@Example.com');
    const b = deriveUpgradeProfile('user@example.com');
    expect(a).toEqual(b);
    expect(a.region.name).toBe('菲律宾');
    expect(UPGRADE_REGIONS).toContainEqual(a.region);
    expect(a.remainingDays).toBeGreaterThanOrEqual(6);
    expect(a.remainingDays).toBeLessThan(UPGRADE_CYCLE_DAYS);
  });
});

describe('quoteUpgrade', () => {
  it('rejects an unrecognizable session with 422', async () => {
    let error: any;
    try {
      await store.quoteUpgrade(null, { productId: 18, session: 'not-a-session' });
    } catch (err) {
      error = err;
    }
    expect(error?.status).toBe(422);
    expect(String(error?.message)).toContain('Session 无法识别');
  });

  it('rejects products that are not upgrade products', async () => {
    let error: any;
    try {
      await store.quoteUpgrade(null, { productId: 1, session: 'demo-session:buyer@example.com' });
    } catch (err) {
      error = err;
    }
    expect(error?.status).toBe(404);
  });

  it('returns a same-region upgrade option from product 18', async () => {
    const session = JSON.stringify({ user: { email: 'buyer@example.com' } });
    const quote = await store.quoteUpgrade(null, { productId: 18, session });

    expect(quote.account).toBe('bu***@example.com');
    expect(quote.currentPlan).toContain('Plus');
    expect(quote.cycleDays).toBe(UPGRADE_CYCLE_DAYS);
    expect(UPGRADE_REGIONS.map(r => r.name)).toContain(quote.region);
    expect(quote.remainingDays).toBeGreaterThanOrEqual(6);
    expect(quote.remainingDays).toBeLessThan(UPGRADE_CYCLE_DAYS);
    expect(quote.options).toHaveLength(1);
    expect(quote.options[0].name).toBe(quote.targetPlan);
    expect(quote.options[0].name).toContain(REGION_SKU_KEYWORD[quote.region]);
    expect(quote.region).toBe('菲律宾');
    expect(quote.options[0].skuId).toBe(181);

    const again = await store.quoteUpgrade(null, { productId: 18, session: 'demo-session:BUYER@example.com' });
    expect(again.region).toBe(quote.region);
    expect(again.remainingDays).toBe(quote.remainingDays);
    expect(again.options[0].skuId).toBe(quote.options[0].skuId);
  });
});
