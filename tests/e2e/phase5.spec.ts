import { expect, test } from '@playwright/test';

test.describe('Go Tracky Phase 5 — PWA, Security Headers & Export Protection', () => {
  test('serves PWA manifest, service worker, icons, security headers, and protects export endpoints', async ({
    page,
    request,
  }) => {
    // Manifest & PWA assets
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.ok()).toBeTruthy();
    const manifest = await manifestRes.json();
    expect(manifest.short_name).toBe('Go Tracky');
    expect(manifest.start_url).toBe('/today');

    const swRes = await request.get('/sw.js');
    expect(swRes.ok()).toBeTruthy();

    const iconRes = await request.get('/icons/icon-192.png');
    expect(iconRes.ok()).toBeTruthy();

    // Security headers on /login
    const loginRes = await page.goto('/login');
    expect(loginRes?.headers()['x-frame-options']).toBe('DENY');
    expect(loginRes?.headers()['x-content-type-options']).toBe('nosniff');

    // Export / Year-End protection
    for (const protectedApi of [
      '/api/export/json',
      '/api/export/csv',
      '/api/export/year-end-pdf',
      '/api/reviews/year-end',
    ]) {
      const res = await request.get(protectedApi);
      expect([401, 503]).toContain(res.status());
    }

    await page.goto('/reviews/year-end');
    await expect(page).toHaveURL(/\/login/);
  });
});
