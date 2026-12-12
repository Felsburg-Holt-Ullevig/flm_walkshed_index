import type { RefObject } from 'react';
import { Dialog } from '../layout/Dialog';

export function ConfirmReplaceDialog({
  dialog,
  projectName,
  onClose,
  onDiscard,
  onSaveFirst,
}: {
  dialog: RefObject<HTMLDialogElement | null>;
  projectName: string;
  onClose: () => void;
  onDiscard: () => void;
  onSaveFirst: () => void;
}) {
  return (
    <Dialog dialog={dialog} titleId="replace-project-title" onClose={onClose}>
      <h2 id="replace-project-title">Replace Unsaved Project?</h2>
      <div className="project-dialog">
        <p>{projectName} has unsaved changes.</p>
        <footer>
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button button--danger" onClick={onDiscard}>
            Discard Changes
          </button>
          <button type="button" className="button button--primary" onClick={onSaveFirst}>
            Save First
          </button>
        </footer>
      </div>
    </Dialog>
  );
}
