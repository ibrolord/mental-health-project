'use client';

export function isBot(): boolean {
  if (typeof navigator === 'undefined') return false;
  
  if (navigator.webdriver === true) return true;
  
  const ua = navigator.userAgent;
  return /bot|spider|crawl|headless|PlayStore-Google|GoogleOther|Dataprovider|preview/i.test(ua);
}

export function isPublicMarketingRoute(pathname: string): boolean {
  const publicRoutes = [
    '/',
    '/privacy',
    '/research',
    '/resources',
    '/support',
  ];
  
  return publicRoutes.includes(pathname);
}

export function shouldDeferAnonymousSignIn(pathname?: string | null): boolean {
  if (typeof window === 'undefined' && pathname == null) return false;

  if (isBot()) return true;

  const path =
    pathname ??
    (typeof window === 'undefined' ? null : window.location.pathname);
  if (!path) return false;

  return isPublicMarketingRoute(path);
}
