'use client';

import { ArrowUpRight } from 'lucide-react';
import { APP_STORE_BADGE, APP_STORE_URL } from '@/lib/landing-content';
import { recordOperationalEvent } from '@/lib/observability';
import { useAuth } from '@/lib/auth-context';
import styles from '../app/landing.module.css';

export function AppStoreBadge({ size = 'large' }: { size?: 'large' | 'small' }) {
  const height = size === 'large' ? 52 : 44;
  const width = size === 'large' ? 156 : 132;
  const { ensureSession } = useAuth();

  const handleClick = async () => {
    try {
      await ensureSession();
      void recordOperationalEvent('landing_app_store_click');
    } catch {
      // Best effort - don't block navigation if session creation fails
    }
  };

  return (
    <a 
      href={APP_STORE_URL} 
      className={styles.badgeLink}
      onClick={handleClick}
    >
      {/* Apple's official badge artwork, shown unmodified as their marketing guidelines require. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img 
        src={APP_STORE_BADGE.src} 
        alt="Download on the App Store" 
        width={width} 
        height={height} 
        className={styles.badge} 
      />
    </a>
  );
}

export function GetAppLink() {
  const { ensureSession } = useAuth();

  const handleClick = async () => {
    try {
      await ensureSession();
      void recordOperationalEvent('landing_app_store_click');
    } catch {
      // Best effort - don't block navigation if session creation fails
    }
  };

  return (
    <a 
      href={APP_STORE_URL} 
      className={styles.navCta}
      onClick={handleClick}
    >
      Get the app <ArrowUpRight size={16} aria-hidden="true" />
    </a>
  );
}
