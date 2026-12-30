import { expect, test } from '@playwright/test';

test.describe('Go Tracky Phase 2 — Planning Routes & Cron Security', () => {
  test('protects /calendar, /inbox, and /api/cron/dispatch', async ({ page, request }) => {
    // Cron endpoint must reject missing/invalid Bearer secret
    const cronRes = await request.get('/api/cron/dispatch');
    expect(cronRes.status()).toBe(401);

    const inboxApiRes = await request.get('/api/inbox');
    expect([401, 503]).toContain(inboxApiRes.status());

    const calendarApiRes = await request.get('/api/calendar?start=2026-12-01&end=2026-12-31');
    expect([401, 503]).toContain(calendarApiRes.status());

    await page.goto('/calendar');
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/inbox');
    await expect(page).toHaveURL(/\/login/);
  });
});
