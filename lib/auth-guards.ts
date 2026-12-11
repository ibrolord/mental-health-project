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

export function shouldDeferAnonymousSignIn(): boolean {
  if (typeof window === 'undefined') return false;
  
  if (isBot()) return true;
  
  const pathname = window.location.pathname;
  return isPublicMarketingRoute(pathname);
}
