import type { ReactNode, RefObject } from 'react';

export function Dialog({
  dialog,
  titleId,
  descriptionId,
  onClose,
  children,
}: {
  dialog: RefObject<HTMLDialogElement | null>;
  titleId: string;
  descriptionId?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation();
      }}
    >
      {children}
    </dialog>
  );
}
