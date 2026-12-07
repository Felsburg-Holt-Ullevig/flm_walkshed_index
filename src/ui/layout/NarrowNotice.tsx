import { useState } from 'react';
import { IconClose } from '../icons';

const DISMISSED = 'flm-walkshed-index:narrow-notice-dismissed';

export function NarrowNotice() {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISSED) === 'true';
    } catch {
      return false;
    }
  });
  if (dismissed) return null;
  return (
    <div className="narrow-notice" role="note">
      <span>
        This tool is designed for larger screens. You can still review and edit points here.
      </span>
      <button
        type="button"
        className="button button--icon button--ghost"
        aria-label="Dismiss notice"
        onClick={() => {
          try {
            sessionStorage.setItem(DISMISSED, 'true');
          } catch {
            /* Keep dismissal for this visit. */
          }
          setDismissed(true);
          document.querySelector<HTMLButtonElement>('.header-menu-trigger')?.focus();
        }}
      >
        <IconClose />
      </button>
    </div>
  );
}
