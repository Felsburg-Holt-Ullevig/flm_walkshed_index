import { type CSSProperties, type ReactNode, useRef, useState } from 'react';
import { IconChevronDown } from '../icons';
import { ResizeBar } from './ResizeBar';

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
  const [height, setHeight] = useState<number>();
  const hasContent = children != null && children !== false;
  const panel = useRef<HTMLDivElement>(null);
  const resize = (value: number | undefined) => {
    if (value === undefined || value === 0) {
      panel.current?.querySelector('.results-table')?.scrollTo({ top: 0 });
    }
    setHeight(value === 0 ? undefined : value);
    if (expanded !== (value !== 0)) onExpandedChange?.(value !== 0);
  };
  return (
    <section
      className="drawer"
      aria-labelledby="drawer-title"
      data-resized={expanded && height !== undefined ? true : undefined}
      style={
        height === undefined
          ? undefined
          : ({ '--drawer-user-height': `${height}px` } as CSSProperties)
      }
    >
      {hasContent && <ResizeBar axis="drawer" onResize={resize} />}
      <div className="drawer__header">
        <h2 id="drawer-title" className="drawer__title">
          {hasContent ? (
            <button
              type="button"
              className="button button--ghost"
              aria-expanded={expanded}
              aria-controls="drawer-panel"
              onClick={() => resize(expanded ? 0 : undefined)}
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
        <div
          ref={panel}
          id="drawer-panel"
          role="region"
          aria-labelledby="drawer-title"
          hidden={!expanded}
        >
          {children}
        </div>
      )}
    </section>
  );
}
