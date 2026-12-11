import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInAnonymously: vi.fn(),
  onAuthStateChange: vi.fn(),
}));

vi.mock('@/lib/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      signInAnonymously: mocks.signInAnonymously,
      onAuthStateChange: mocks.onAuthStateChange,
    },
  },
}));

vi.stubGlobal('navigator', {
  userAgent: 'Mozilla/5.0',
  webdriver: false,
});

vi.stubGlobal('window', {
  location: { pathname: '/' },
});

import { isBot, isPublicMarketingRoute, shouldDeferAnonymousSignIn } from '@/lib/auth-guards';

describe('lazy anonymous sign-in guards', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0',
      webdriver: false,
    });
    vi.stubGlobal('window', {
      location: { pathname: '/' },
    });
  });

  it('detects Googlebot user agent', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      webdriver: false,
    });

    expect(isBot()).toBe(true);
  });

  it('detects webdriver flag', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0',
      webdriver: true,
    });

    expect(isBot()).toBe(true);
  });

  it('detects various bot patterns', () => {
    const botUserAgents = [
      'Mozilla/5.0 (compatible; bingbot/2.0)',
      'Mozilla/5.0 (compatible; spider/1.0)',
      'HeadlessChrome/90.0',
      'PlayStore-Google/1.0',
      'GoogleOther',
      'Dataprovider',
      'preview-bot',
    ];

    for (const ua of botUserAgents) {
      vi.stubGlobal('navigator', {
        userAgent: ua,
        webdriver: false,
      });
      expect(isBot()).toBe(true);
    }
  });

  it('does not flag normal user agents as bots', () => {
    const normalUserAgents = [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    ];

    for (const ua of normalUserAgents) {
      vi.stubGlobal('navigator', {
        userAgent: ua,
        webdriver: false,
      });
      expect(isBot()).toBe(false);
    }
  });

  it('identifies public marketing routes', () => {
    const publicRoutes = ['/', '/privacy', '/research', '/resources', '/support'];
    
    for (const route of publicRoutes) {
      expect(isPublicMarketingRoute(route)).toBe(true);
    }
  });

  it('identifies app routes as non-public', () => {
    const appRoutes = [
      '/daily-reset',
      '/dashboard',
      '/onboarding',
      '/tracker',
      '/goals',
      '/habits',
    ];
    
    for (const route of appRoutes) {
      expect(isPublicMarketingRoute(route)).toBe(false);
    }
  });

  it('defers anonymous sign-in for bots on any route', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)',
      webdriver: false,
    });
    vi.stubGlobal('window', {
      location: { pathname: '/daily-reset' },
    });

    expect(shouldDeferAnonymousSignIn()).toBe(true);
  });

  it('defers anonymous sign-in for humans on marketing routes', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0',
      webdriver: false,
    });
    vi.stubGlobal('window', {
      location: { pathname: '/' },
    });

    expect(shouldDeferAnonymousSignIn()).toBe(true);
  });

  it('allows anonymous sign-in for humans on app routes', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0',
      webdriver: false,
    });
    vi.stubGlobal('window', {
      location: { pathname: '/daily-reset' },
    });

    expect(shouldDeferAnonymousSignIn()).toBe(false);
  });

  it('allows anonymous sign-in for humans on onboarding', () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0',
      webdriver: false,
    });
    vi.stubGlobal('window', {
      location: { pathname: '/onboarding' },
    });

    expect(shouldDeferAnonymousSignIn()).toBe(false);
  });
});
