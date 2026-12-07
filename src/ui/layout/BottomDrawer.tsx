import type { ReactNode } from 'react';
import { IconChevronDown } from '../icons';

interface BottomDrawerProps {
  title: string;
  summary: string;
  children?: ReactNode;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
}

export function BottomDrawer({
  title,
  summary,
  children,
  expanded = false,
  onExpandedChange,
}: BottomDrawerProps) {
  const hasContent = children != null && children !== false;
  return (
    <section className="drawer" aria-labelledby="drawer-title">
      <div className="drawer__header">
        <h2 id="drawer-title" className="drawer__title">
          {hasContent ? (
            <button
              type="button"
              className="button button--ghost"
              aria-expanded={expanded}
              aria-controls="drawer-panel"
              onClick={() => onExpandedChange?.(!expanded)}
            >
              <IconChevronDown />
              {title}
            </button>
          ) : (
            title
          )}
        </h2>
        <p className="drawer__summary">{summary}</p>
      </div>
      {hasContent && (
        // biome-ignore lint/a11y/useSemanticElements: the design brief specifies this named region markup.
        <div id="drawer-panel" role="region" aria-labelledby="drawer-title" hidden={!expanded}>
          {children}
        </div>
      )}
    </section>
  );
}
