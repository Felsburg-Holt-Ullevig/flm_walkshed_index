import { type RefObject, useState } from 'react';
import { MAX_PROJECT_NAME_LENGTH } from '../../adapters/project-file';
import { Dialog } from '../layout/Dialog';

export function SaveProjectDialog({
  dialog,
  projectName,
  onClose,
  onSave,
}: {
  dialog: RefObject<HTMLDialogElement | null>;
  projectName: string;
  onClose: () => void;
  onSave: (name: string) => string | null;
}) {
  const [draft, setDraft] = useState(projectName);
  const [nameError, setNameError] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  return (
    <Dialog dialog={dialog} titleId="save-project-title" onClose={onClose}>
      <h2 id="save-project-title">Save Project</h2>
      <form
        className="project-dialog"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const name = draft.trim();
          if (!name || name.length > MAX_PROJECT_NAME_LENGTH) {
            setNameError(true);
            event.currentTarget.querySelector('input')?.focus();
            return;
          }
          setSaveError(onSave(name));
        }}
      >
        <label className="field-label" htmlFor="project-name">
          Project Name
        </label>
        <input
          id="project-name"
          className="field-input"
          value={draft}
          aria-invalid={nameError || undefined}
          aria-describedby={nameError ? 'project-name-error' : undefined}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setNameError(false);
            setSaveError(null);
          }}
        />
        {nameError && (
          <p id="project-name-error" className="field-error">
            Enter a project name of 100 characters or fewer.
          </p>
        )}
        {saveError && (
          <p className="field-error" role="alert">
            {saveError}
          </p>
        )}
        <footer>
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button--primary">
            Save Project
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
