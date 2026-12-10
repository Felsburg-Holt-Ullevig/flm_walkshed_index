import { type ReactNode, useState } from 'react';
import { IconChevronDown } from '../icons';

export function Disclosure({
  id,
  label,
  children,
  defaultOpen = false,
  className,
}: {
  id: string;
  label: ReactNode;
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
        className="disclosure-trigger"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {label}
        <IconChevronDown />
      </button>
      <section id={id} aria-labelledby={`${id}-trigger`} hidden={!open}>
        {children}
      </section>
    </div>
  );
}
