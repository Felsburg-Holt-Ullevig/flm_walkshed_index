import { type ReactNode, useEffect, useRef, useState } from 'react';

export function Popover({
  id,
  label,
  icon,
  children,
}: {
  id: string;
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false);
    };
    const element = wrapper.current;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    element?.addEventListener('keydown', handleEscape);
    document.addEventListener('pointerdown', outside);
    return () => {
      element?.removeEventListener('keydown', handleEscape);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);

  return (
    <div className="map-controls__layers" ref={wrapper}>
      <button
        type="button"
        ref={trigger}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {icon}
      </button>
      {open && children}
    </div>
  );
}
