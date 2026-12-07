import type { ReactNode, RefObject } from 'react';

export function Dialog({
  dialog,
  titleId,
  onClose,
  children,
}: {
  dialog: RefObject<HTMLDialogElement | null>;
  titleId: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation();
      }}
    >
      {children}
    </dialog>
  );
}
