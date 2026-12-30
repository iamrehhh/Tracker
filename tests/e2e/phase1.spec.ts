import { expect, test } from '@playwright/test';

test.describe('Go Tracky Phase 1 — Auth Protection & Login UI', () => {
  test('renders Google Sign-In only on /login and protects app & API routes', async ({
    page,
    request,
  }) => {
    const healthRes = await request.get('/api/health');
    expect(healthRes.ok()).toBeTruthy();
    const healthJson = await healthRes.json();
    expect(healthJson.ok).toBe(true);
    expect(healthJson.app).toBe('gotracky');

    // Protected API rejects unauthenticated access
    const goalsApiRes = await request.get('/api/goals');
    expect([401, 503]).toContain(goalsApiRes.status());

    // Protected route redirects to /login
    await page.goto('/today');
    await expect(page).toHaveURL(/\/login/);

    // Verify Google Sign-In ONLY (no email or password form inputs)
    await expect(page.getByRole('button', { name: /continue with google/i })).toBeVisible();
    await expect(page.locator('input[type="email"]')).toHaveCount(0);
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });
});
