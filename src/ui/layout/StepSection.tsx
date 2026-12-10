import { type ReactNode, useState } from 'react';
import { IconChevronDown } from '../icons';

export function StepSection({
  id,
  title,
  summary,
  status,
  initiallyOpen = false,
  inactive = false,
  children,
}: {
  id: string;
  title: string;
  summary?: string;
  status?: ReactNode;
  initiallyOpen?: boolean;
  inactive?: boolean;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <section
      className="step"
      data-state={open ? 'open' : 'collapsed'}
      aria-labelledby={`${id}-heading`}
    >
      <h2 id={`${id}-heading`} className="step-heading">
        {inactive ? (
          <span className="step-trigger step-trigger--inactive">
            <span>{title}</span>
            <span className="visually-hidden"> (not yet available)</span>
          </span>
        ) : (
          <button
            className="step-trigger"
            type="button"
            aria-expanded={open}
            aria-controls={`${id}-panel`}
            onClick={() => setOpen(!open)}
          >
            <span>{title}</span>
            {!open && summary && <span className="step-summary">{summary}</span>}
            {status}
            <IconChevronDown />
          </button>
        )}
      </h2>
      {!inactive && (
        <div id={`${id}-panel`} className="step-panel" hidden={!open}>
          {children}
        </div>
      )}
    </section>
  );
}
