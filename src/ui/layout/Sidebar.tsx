import type { ReactNode } from 'react';

export function Sidebar({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  return (
    <aside id="panel" className="sidebar panel" aria-label="Analysis Steps" tabIndex={-1}>
      {children}
      {footer}
    </aside>
  );
}
