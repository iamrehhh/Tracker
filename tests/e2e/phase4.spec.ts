import { expect, test } from '@playwright/test';

test.describe('Go Tracky Phase 4 — Habits, Analytics & Focus Protection', () => {
  test('protects /habits, /analytics, and Phase 4 APIs', async ({ page, request }) => {
    const habitsApi = await request.get('/api/habits');
    expect([401, 503]).toContain(habitsApi.status());

    const analyticsApi = await request.get('/api/analytics?range=30d');
    expect([401, 503]).toContain(analyticsApi.status());

    const focusApi = await request.get('/api/focus');
    expect([401, 503]).toContain(focusApi.status());

    await page.goto('/habits');
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/analytics');
    await expect(page).toHaveURL(/\/login/);
  });
});
