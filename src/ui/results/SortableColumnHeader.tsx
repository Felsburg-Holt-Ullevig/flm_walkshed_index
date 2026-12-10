import { useEffect, useRef, useState } from 'react';

type SortDirection = 'ascending' | 'descending';

export function SortableColumnHeader({
  className,
  label,
  direction,
  onSort,
}: {
  className?: string;
  label: string;
  direction: SortDirection | 'none';
  onSort: (direction?: SortDirection) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLFieldSetElement>(null);
  const firstAction = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = () => menu.current?.hidePopover();
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const position = () => {
    const button = trigger.current;
    const options = menu.current;
    if (!button || !options) return;

    const anchor = button.getBoundingClientRect();
    const { height, width } = options.getBoundingClientRect();
    const viewport = document.documentElement;
    const gap = 4;
    const left = Math.max(gap, Math.min(anchor.right - width, viewport.clientWidth - width - gap));
    const top =
      anchor.bottom + height + gap * 2 <= viewport.clientHeight
        ? anchor.bottom + gap
        : Math.max(gap, anchor.top - height - gap);
    options.style.left = `${left}px`;
    options.style.top = `${top}px`;
    options.dataset.positioned = '';
    firstAction.current?.focus({ preventScroll: true });
  };

  const choose = (order: SortDirection) => {
    onSort(order);
    menu.current?.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  };

  return (
    <th
      className={className}
      aria-sort={direction}
      onContextMenu={(event) => {
        event.preventDefault();
        trigger.current?.focus({ preventScroll: true });
        menu.current?.showPopover();
      }}
    >
      <button type="button" className="column-heading" ref={trigger} onClick={() => onSort()}>
        {label}
      </button>
      <fieldset
        ref={menu}
        popover="auto"
        aria-label={`Sort ${label}`}
        className="column-sort-popover"
        onToggle={(event) => {
          const visible = event.currentTarget.matches(':popover-open');
          setOpen(visible);
          if (visible) position();
          else delete event.currentTarget.dataset.positioned;
        }}
        onBlur={(event) => {
          if (
            event.relatedTarget &&
            event.relatedTarget !== trigger.current &&
            !event.currentTarget.contains(event.relatedTarget)
          ) {
            event.currentTarget.hidePopover();
          }
        }}
      >
        <button type="button" ref={firstAction} onClick={() => choose('ascending')}>
          Sort ascending
        </button>
        <button type="button" onClick={() => choose('descending')}>
          Sort descending
        </button>
      </fieldset>
    </th>
  );
}
