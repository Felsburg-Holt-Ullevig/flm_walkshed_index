import { useEffect, useRef, useState } from 'react';
import { IconMore } from '../icons';

interface MenuItem {
  label: string;
  run: () => void;
}

export function MenuButton({
  id,
  label,
  items,
}: {
  id: string;
  label: string;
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
    const bounds = wrapper.current?.closest('.panel')?.getBoundingClientRect();
    if (list && bounds)
      list.dataset.above = String(list.getBoundingClientRect().bottom > bounds.bottom);
    menu.current?.querySelectorAll('button')[firstIndex.current]?.focus();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <div className="point-menu" ref={wrapper}>
      <button
        ref={trigger}
        id={`${id}-trigger`}
        type="button"
        className="button button--icon button--ghost"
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
        <IconMore />
      </button>
      {open && (
        <div
          id={id}
          className="point-menu__items"
          role="menu"
          aria-label={label}
          ref={menu}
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
      )}
    </div>
  );
}
