import { expect, test } from '@playwright/test';

test.describe('Go Tracky Phase 3 — Journal & Reviews Protection', () => {
  test('protects /journal and /api/journal* endpoints', async ({ page, request }) => {
    const journalApi = await request.get('/api/journal');
    expect([401, 503]).toContain(journalApi.status());

    const periodicApi = await request.get('/api/reviews/periodic?view=weekly');
    expect([401, 503]).toContain(periodicApi.status());

    await page.goto('/journal');
    await expect(page).toHaveURL(/\/login/);
  });
});
