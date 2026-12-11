import { type ReactNode, useState } from 'react';

export function Disclosure({
  id,
  label,
  expandedLabel,
  children,
  defaultOpen = false,
  className,
}: {
  id: string;
  label: ReactNode;
  expandedLabel: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={className}>
      <button
        id={`${id}-trigger`}
        type="button"
        className="link-button disclosure-trigger"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {open ? expandedLabel : label}
      </button>
      <section id={id} aria-labelledby={`${id}-trigger`} hidden={!open}>
        {children}
      </section>
    </div>
  );
}
