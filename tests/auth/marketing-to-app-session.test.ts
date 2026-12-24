import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  pathname: '/',
  getSession: vi.fn(),
  signInAnonymously: vi.fn(),
  onAuthStateChange: vi.fn(),
}));

const hookRuntime = vi.hoisted(() => {
  const states: unknown[] = [];
  let stateCursor = 0;
  const effects: Array<{
    create: () => void | (() => void);
    deps?: unknown[];
    cleanup?: () => void;
    prevDeps?: unknown[];
  }> = [];
  let effectCursor = 0;

  return {
    reset() {
      for (const effect of effects) effect.cleanup?.();
      states.length = 0;
      effects.length = 0;
      stateCursor = 0;
      effectCursor = 0;
    },
    beginRender() {
      stateCursor = 0;
      effectCursor = 0;
    },
    useState<T>(initial: T | (() => T)): [T, (value: T | ((current: T) => T)) => void] {
      const index = stateCursor++;
      if (!(index in states)) {
        states[index] = typeof initial === 'function' ? (initial as () => T)() : initial;
      }
      const setState = (value: T | ((current: T) => T)) => {
        states[index] =
          typeof value === 'function'
            ? (value as (current: T) => T)(states[index] as T)
            : value;
      };
      return [states[index] as T, setState];
    },
    useRef<T>(initial: T): { current: T } {
      const index = stateCursor++;
      if (!(index in states)) states[index] = { current: initial };
      return states[index] as { current: T };
    },
    useCallback<T>(callback: T, deps?: unknown[]): T {
      const index = stateCursor++;
      const previous = states[index] as { callback: T; deps?: unknown[] } | undefined;
      const changed =
        !previous ||
        !deps ||
        !previous.deps ||
        previous.deps.length !== deps.length ||
        deps.some((value, depIndex) => !Object.is(value, previous.deps?.[depIndex]));
      if (changed) states[index] = { callback, deps: deps ? [...deps] : undefined };
      return (states[index] as { callback: T }).callback;
    },
    useEffect(create: () => void | (() => void), deps?: unknown[]) {
      const index = effectCursor++;
      const previous = effects[index];
      effects[index] = {
        create,
        deps,
        cleanup: previous?.cleanup,
        prevDeps: previous?.prevDeps,
      };
    },
    runEffects() {
      for (const effect of effects) {
        const deps = effect.deps;
        const prev = effect.prevDeps;
        const changed =
          !prev ||
          !deps ||
          prev.length !== deps.length ||
          deps.some((value, index) => !Object.is(value, prev[index]));
        if (!changed) continue;
        effect.cleanup?.();
        const cleanup = effect.create();
        effect.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
        effect.prevDeps = deps ? [...deps] : undefined;
      }
    },
  };
});

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  const React =
    (actual as typeof actual & { default?: typeof actual }).default ?? actual;
  (globalThis as { React?: unknown }).React = React;
  return {
    ...actual,
    default: React,
    useState: hookRuntime.useState,
    useRef: hookRuntime.useRef,
    useCallback: hookRuntime.useCallback,
    useEffect: hookRuntime.useEffect,
  };
});

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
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

vi.mock('@/lib/api/client', () => ({
  apiRequest: vi.fn(),
}));

import React from 'react';
import { AuthProvider } from '@/lib/auth-context';

(globalThis as { React?: unknown }).React = React;

const home = readFileSync(resolve(process.cwd(), 'app/page.tsx'), 'utf8');
const authContext = readFileSync(resolve(process.cwd(), 'lib/auth-context.tsx'), 'utf8');
const onboarding = readFileSync(resolve(process.cwd(), 'app/onboarding/page.tsx'), 'utf8');

const anonymousUser = {
  id: 'anon-1',
  is_anonymous: true,
};

const anonymousSession = {
  access_token: 'token',
  user: anonymousUser,
};

async function settle() {
  for (let i = 0; i < 12; i++) {
    hookRuntime.beginRender();
    AuthProvider({ children: null });
    hookRuntime.runEffects();
    await Promise.resolve();
    await Promise.resolve();
  }
}

function stubBrowser(pathname: string, userAgent = 'Mozilla/5.0') {
  mocks.pathname = pathname;
  vi.stubGlobal('navigator', {
    userAgent,
    webdriver: false,
  });
  const localStorage = {
    getItem: () => null,
    removeItem: () => undefined,
  };
  vi.stubGlobal('window', {
    location: { pathname, origin: 'https://mhtoolkit.org' },
    localStorage,
  });
  vi.stubGlobal('localStorage', localStorage);
}

describe('marketing to app client-side session', () => {
  beforeEach(() => {
    hookRuntime.reset();
    vi.clearAllMocks();
    stubBrowser('/');
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
    mocks.signInAnonymously.mockResolvedValue({
      data: { session: anonymousSession },
      error: null,
    });
    mocks.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  afterEach(() => {
    hookRuntime.reset();
    vi.unstubAllGlobals();
  });

  it('links the homepage Web app control to /onboarding with client-side navigation', () => {
    expect(home).toContain('<Link href="/onboarding">Web app</Link>');
    expect(onboarding).toContain('disabled={!mood || !user || authLoading || loading}');
    expect(authContext).toContain('usePathname()');
    expect(authContext).toContain('ensureSession()');
  });

  it('creates a session after homepage to /onboarding client-side navigation', async () => {
    hookRuntime.beginRender();
    AuthProvider({ children: null });
    hookRuntime.runEffects();
    await settle();

    expect(mocks.signInAnonymously).not.toHaveBeenCalled();

    stubBrowser('/onboarding');
    await settle();

    expect(mocks.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('keeps marketing pages session-free after client-side navigation between them', async () => {
    hookRuntime.beginRender();
    AuthProvider({ children: null });
    hookRuntime.runEffects();
    await settle();

    stubBrowser('/privacy');
    await settle();

    expect(mocks.signInAnonymously).not.toHaveBeenCalled();
  });

  it('keeps bots session-free after client-side navigation into the app', async () => {
    stubBrowser('/', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)');
    hookRuntime.beginRender();
    AuthProvider({ children: null });
    hookRuntime.runEffects();
    await settle();

    stubBrowser(
      '/onboarding',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
    );
    await settle();

    expect(mocks.signInAnonymously).not.toHaveBeenCalled();
  });
});
