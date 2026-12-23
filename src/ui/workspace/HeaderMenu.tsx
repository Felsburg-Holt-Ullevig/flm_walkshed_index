import { type ReactNode, useEffect, useRef, useState } from 'react';

const icons = {
  file: 'M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6 M9 16h6',
  save: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  open: 'M3 19V5h7l2 3h9v3M3 19l3-8h16l-3 8z',
  rename: 'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  new: 'M12 4v16M4 12h16',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3l-1 1v1m0 3v.1',
  down: 'm6 9 6 6 6-6',
  start: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M10 8l6 4-6 4z',
  guide: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  method: 'M5 2h14v20H5zM9 6h6M9 11h.1m5 0h.1M9 16h.1m5 0h.1',
  keys: 'M2 5h20v14H2zM6 9h.1m4 0h.1m4 0h.1m4 0h.1M7 14h10',
  about: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v6m0-10v.1',
  external: 'M14 3h7v7M21 3 10 14M10 4H4v16h16v-6',
};
export function HeaderIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden="true"
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  );
}
type Item = { label: string; detail: string; icon: keyof typeof icons } & (
  | { run: () => void }
  | { url: string }
);
export function HeaderMenu({
  label,
  id,
  children,
  items,
}: {
  label: string;
  id: string;
  children: ReactNode;
  items: Item[];
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
    };
  }, [open]);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <div className="header-disclosure" ref={root}>
      <button
        type="button"
        ref={trigger}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (open && e.key === 'Escape') {
            e.stopPropagation();
            close();
          }
        }}
      >
        {children}
        <HeaderIcon name="down" />
      </button>
      {open && (
        <fieldset
          id={id}
          className="header-actions"
          aria-label={`${label} actions`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              close();
              return;
            }
            const options = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('a,button'));
            const i = options.indexOf(e.target as HTMLElement);
            const next = (
              { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: options.length - 1 } as Record<
                string,
                number
              >
            )[e.key];
            if (next !== undefined) {
              e.preventDefault();
              options[(next + options.length) % options.length]?.focus();
            }
          }}
        >
          {items.map((item) => {
            const content = (
              <>
                <HeaderIcon name={item.icon} />
                <span>
                  {item.label}
                  <small>{item.detail}</small>
                </span>
              </>
            );
            return 'url' in item ? (
              <a key={item.label} href={item.url} target="_blank" rel="noopener" onClick={close}>
                {content}
                <HeaderIcon name="external" />
                <span className="visually-hidden"> (opens in a new tab)</span>
              </a>
            ) : (
              <button
                key={item.label}
                type="button"
                aria-label={item.label}
                onClick={() => {
                  close();
                  item.run();
                }}
              >
                {content}
              </button>
            );
          })}
        </fieldset>
      )}
    </div>
  );
}
