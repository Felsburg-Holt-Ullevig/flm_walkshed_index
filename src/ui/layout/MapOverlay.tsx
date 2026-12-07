import type { ReactNode } from 'react';

export function MapOverlay({
  slot,
  children,
}: {
  slot: 'top-left' | 'top-right' | 'bottom-left';
  children: ReactNode;
}) {
  return <div className={`map-overlay map-overlay--${slot}`}>{children}</div>;
}
