import { type ReactNode, type RefObject, useEffect, useId, useRef } from 'react';

export function Modal({
  title,
  children,
  onClose,
  closeButton = true,
  initialFocus,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  closeButton?: boolean;
  initialFocus?: RefObject<HTMLButtonElement | null>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const opener = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    initialFocus?.current?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus();
        requestAnimationFrame(() => {
          if (opener.isConnected && document.activeElement === document.body) opener.focus();
        });
      }
    };
  }, [initialFocus]);
  return (
    <dialog
      ref={dialog}
      className="workspace-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        {closeButton && (
          <button type="button" onClick={onClose} aria-label={`Close ${title}`}>
            Close
          </button>
        )}
      </header>
      {children}
    </dialog>
  );
}
