import { type ReactNode, useEffect, useRef, useState } from 'react';
import { IconMore } from '../icons';

interface MenuItem {
  label: string;
  run: () => void;
}

export function MenuButton({
  id,
  label,
  anchored = false,
  items,
  trigger: triggerContent = <IconMore />,
  triggerClassName = 'button button--icon button--ghost',
}: {
  id: string;
  label: string;
  anchored?: boolean;
  trigger?: ReactNode;
  triggerClassName?: string;
  items: readonly MenuItem[];
}) {
  const [open, setOpen] = useState(false);
  const firstIndex = useRef(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const buttons = () => Array.from(menu.current?.querySelectorAll('button') ?? []);
  useEffect(() => {
    if (!open) return;
    const list = menu.current;
    const anchor = trigger.current;
    if (!list || !anchor) return;
    const position = () => {
      const bounds = anchor.getBoundingClientRect();
      const rowList = anchor.closest('.point-list')?.getBoundingClientRect();
      if (
        bounds.bottom <= 0 ||
        bounds.top >= window.innerHeight ||
        (rowList && (bounds.bottom <= rowList.top || bounds.top >= rowList.bottom))
      ) {
        setOpen(false);
        return;
      }
      const gap = 4;
      const below = window.innerHeight - bounds.bottom - gap;
      const above = bounds.top - gap;
      list.style.maxHeight = `${Math.max(above, below) - gap}px`;
      const { width, height } = list.getBoundingClientRect();
      const top = below >= above ? bounds.bottom + gap : above - height;
      list.style.top = `${top}px`;
      list.style.left = `${Math.max(gap, Math.min(bounds.right - width, window.innerWidth - width - gap))}px`;
    };
    if (anchored) {
      list.showPopover();
      position();
      window.addEventListener('scroll', position, true);
      window.addEventListener('resize', position);
    }
    list.querySelectorAll('button')[firstIndex.current]?.focus({ preventScroll: anchored });
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      if (anchored) {
        window.removeEventListener('scroll', position, true);
        window.removeEventListener('resize', position);
        list.hidePopover();
      }
    };
  }, [anchored, open]);
  return (
    <div className="point-menu" ref={wrapper}>
      <button
        ref={trigger}
        id={`${id}-trigger`}
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          firstIndex.current = 0;
          setOpen(!open);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          firstIndex.current = event.key === 'ArrowUp' ? items.length - 1 : 0;
          setOpen(true);
        }}
      >
        {triggerContent}
      </button>
      {open && (
        <div
          id={id}
          className="point-menu__items"
          ref={menu}
          popover={anchored ? 'manual' : undefined}
        >
          <div
            role="menu"
            aria-label={label}
            onKeyDown={(event) => {
              const options = buttons();
              const focused = document.activeElement;
              const index = focused instanceof HTMLButtonElement ? options.indexOf(focused) : -1;
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                trigger.current?.focus();
                setOpen(false);
              } else if (event.key === 'Tab') {
                setTimeout(() => setOpen(false), 0);
              } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
                event.preventDefault();
                const next =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? options.length - 1
                      : (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) %
                        options.length;
                options[next]?.focus();
              }
            }}
          >
            {items.map((item) => (
              <div key={item.label} role="none">
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => {
                    trigger.current?.focus();
                    setOpen(false);
                    item.run();
                  }}
                >
                  {item.label}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
