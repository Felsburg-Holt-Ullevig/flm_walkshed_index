import { type FocusEvent, useRef, useState } from 'react';
import {
  downloadLocal,
  parseProject,
  safeFilename,
  serializeProject,
} from '../../adapters/project-file';
import type { WorkspaceDocument } from '../../application/workspace-document';
import { Modal } from './Modal';

export function ProjectMenu({
  dirty,
  getProject,
  onSaved,
  onNew,
  onOpen,
}: {
  dirty: boolean;
  getProject: () => WorkspaceDocument;
  onSaved: () => void;
  onNew: () => void;
  onOpen: (project: WorkspaceDocument) => void;
}) {
  const [menu, setMenu] = useState(false);
  const [pending, setPending] = useState<'new' | 'open' | null>(null);
  const [opening, setOpening] = useState(false);
  const [candidate, setCandidate] = useState<WorkspaceDocument | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuRoot = useRef<HTMLDivElement>(null);
  const closeIfOutside = (event: FocusEvent) => {
    if (!menuRoot.current?.contains(event.relatedTarget)) setMenu(false);
  };
  const readSequence = useRef(0);
  const closeOpen = () => {
    readSequence.current++;
    setLoading(false);
    setOpening(false);
  };
  const save = (): boolean => {
    try {
      const data = getProject();
      downloadLocal(`${safeFilename(data.name)}.flm.json`, serializeProject(data));
      onSaved();
      setMessage(
        'Project download started. To reopen the file, choose Open from the Project menu.',
      );
      return true;
    } catch {
      setError('The project could not be prepared. Your workspace is unchanged.');
      return false;
    }
  };
  const act = (action: 'new' | 'open') => {
    if (action === 'new') onNew();
    else {
      setCandidate(null);
      setError(null);
      setOpening(true);
    }
  };
  const request = (action: 'new' | 'open') => {
    setMessage(null);
    setMenu(false);
    if (dirty) setPending(action);
    else act(action);
  };
  const read = async (file: File | undefined) => {
    if (!file) return;
    const request = ++readSequence.current;
    setLoading(true);
    setError(null);
    setCandidate(null);
    try {
      if (file.size > 20 * 1024 * 1024) throw Error('Project files must be smaller than 20 MB.');
      const project = parseProject(await file.text());
      if (request === readSequence.current) setCandidate(project);
    } catch (cause) {
      if (request === readSequence.current)
        setError(cause instanceof Error ? cause.message : 'Could not open project.');
    } finally {
      if (request === readSequence.current) setLoading(false);
    }
  };
  return (
    <div className="project-menu" ref={menuRoot}>
      <span role="status" className="project-save-status">
        {dirty ? 'Unsaved changes' : ''}
      </span>
      <button
        ref={trigger}
        type="button"
        aria-expanded={menu}
        aria-controls="project-actions"
        onBlur={closeIfOutside}
        onClick={() => setMenu(!menu)}
        onKeyDown={(event) => {
          if (menu && event.key === 'Escape') {
            event.stopPropagation();
            setMenu(false);
          }
        }}
      >
        Project <span aria-hidden="true">{'\u25be'}</span>
      </button>
      {menu && (
        <fieldset
          id="project-actions"
          className="project-actions"
          aria-label="Project actions"
          onBlur={closeIfOutside}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              setMenu(false);
              trigger.current?.focus();
            }
          }}
        >
          <button
            type="button"
            onClick={() => {
              setMenu(false);
              save();
              trigger.current?.focus();
            }}
          >
            Save
          </button>
          <button type="button" onClick={() => request('open')}>
            Open
          </button>
          <button type="button" onClick={() => request('new')}>
            New
          </button>
        </fieldset>
      )}
      {pending && (
        <Modal title="Unsaved changes" onClose={() => setPending(null)}>
          <p>Save your current project before replacing this workspace?</p>
          <div className="button-row">
            <button
              type="button"
              className="primary"
              onClick={() => {
                if (save()) {
                  const action = pending;
                  setPending(null);
                  act(action);
                }
              }}
            >
              Save and Continue
            </button>
            <button
              type="button"
              onClick={() => {
                const action = pending;
                setPending(null);
                act(action);
              }}
            >
              Continue Without Saving
            </button>
            <button type="button" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
      {opening && (
        <Modal title="Open" onClose={closeOpen}>
          <fieldset
            className="upload-drop"
            aria-label="Project file drop area"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              void read(event.dataTransfer.files[0]);
            }}
          >
            <label>
              Choose project JSON
              <input
                type="file"
                accept=".json"
                onChange={(event) => {
                  void read(event.currentTarget.files?.[0]);
                  event.currentTarget.value = '';
                }}
              />
            </label>
            <p className="hint">Browse or drop a saved .flm.json project here.</p>
          </fieldset>
          {loading && <p role="status">Reading project…</p>}
          {error && <p role="alert">{error}</p>}
          {candidate && (
            <p>
              {candidate.name} · {candidate.locations.locations.length} stops ·{' '}
              {candidate.run?.reply.fill.length ?? 0} saved geometries
            </p>
          )}
          <div className="button-row">
            <button
              type="button"
              className="primary"
              disabled={!candidate || loading}
              onClick={() => {
                if (candidate) {
                  onOpen(candidate);
                  closeOpen();
                }
              }}
            >
              Open
            </button>
            <button type="button" onClick={closeOpen}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
      <span className="project-download-status" role="status">
        {!dirty && !opening && !pending ? message : null}
      </span>
      {error && !opening && <p role="alert">{error}</p>}
    </div>
  );
}
