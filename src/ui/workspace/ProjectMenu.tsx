import { useRef, useState } from 'react';
import {
  downloadLocal,
  MAX_PROJECT_BYTES,
  parseProject,
  prepareProjectSave,
  safeFilename,
} from '../../adapters/project-file';
import type { WorkspaceDocument } from '../../application/workspace-document';
import { HeaderIcon, HeaderMenu } from './HeaderMenu';
import { Modal } from './Modal';

export function ProjectMenu({
  children,
  rename,
  dirty,
  getProject,
  onSaved,
  onStartOver,
  onOpen,
}: {
  children: React.ReactNode;
  rename: () => void;
  dirty: boolean;
  getProject: () => WorkspaceDocument;
  onSaved: () => void;
  onStartOver: () => void;
  onOpen: (project: WorkspaceDocument) => void;
}) {
  const [pending, setPending] = useState<'start-over' | 'open' | null>(null);
  const [opening, setOpening] = useState(false);
  const [candidate, setCandidate] = useState<WorkspaceDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inputsCopy, setInputsCopy] = useState<{ name: string; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const cancelPrompt = useRef<HTMLButtonElement>(null);
  const readSequence = useRef(0);
  const closeOpen = () => {
    readSequence.current++;
    setLoading(false);
    setOpening(false);
  };
  const save = (): boolean => {
    setError(null);
    try {
      const project = getProject();
      const prepared = prepareProjectSave(project);
      if (prepared.inputsOnly) {
        setPending(null);
        setInputsCopy({ name: safeFilename(project.name), text: prepared.text });
        return false;
      }
      downloadLocal(`${safeFilename(project.name)}.flm.json`, prepared.text);
      onSaved();
      return true;
    } catch (cause) {
      console.warn('Project save failed', cause);
      setError('Your project could not be saved. Your work is still open.');
      return false;
    }
  };
  const act = (action: 'start-over' | 'open') => {
    if (action === 'start-over') onStartOver();
    else {
      setCandidate(null);
      setError(null);
      setOpening(true);
    }
  };
  const request = (action: 'start-over' | 'open') => {
    setError(null);

    if (dirty || action === 'start-over') setPending(action);
    else act(action);
  };
  const read = async (file: File | undefined) => {
    if (!file) return;
    const request = ++readSequence.current;
    setLoading(true);
    setError(null);
    setCandidate(null);
    try {
      if (file.size > MAX_PROJECT_BYTES)
        throw Error('Choose a project file that is 20 MB or smaller.');
      const content = await file.text().catch(() => {
        throw Error('This file could not be read. Choose the project file again.');
      });
      const project = parseProject(content);
      if (request === readSequence.current) setCandidate(project);
    } catch (cause) {
      if (request === readSequence.current)
        setError(
          cause instanceof Error
            ? cause.message
            : 'Could not open this project. Your current work is still open.',
        );
    } finally {
      if (request === readSequence.current) setLoading(false);
    }
  };
  const startingOver = pending === 'start-over';
  return (
    <>
      <div className="project-menu">
        <HeaderIcon name="file" />
        <div className="project-label">
          {dirty && <span className="project-dirty-dot" aria-hidden="true" />}
          {children}
          <span role="status" id="project-save-status" className="project-save-status">
            {dirty ? 'Unsaved changes' : ''}
          </span>
        </div>
        <HeaderMenu
          label="Project"
          id="project-actions"
          items={[
            {
              label: 'Rename',
              detail: 'Change the project name',
              icon: 'rename',
              run: rename,
            },
            {
              label: 'Open',
              detail: 'Resume work from a saved file',
              icon: 'open',
              run: () => request('open'),
            },
            {
              label: 'New',
              detail: 'Start with an empty map',
              icon: 'new',
              run: () => request('start-over'),
            },
          ]}
        >
          {null}
        </HeaderMenu>
      </div>
      <button type="button" className="save-project" disabled={!dirty} onClick={save}>
        <HeaderIcon name="save" />
        Save
      </button>
      {inputsCopy && (
        <Modal title="Save project inputs?" onClose={() => setInputsCopy(null)}>
          <p>The full project exceeds the file limits or contains results that cannot be saved.</p>
          <p>
            This copy includes your stops, settings and transit data. Create walksheds and run the
            index again after opening it. Your full project will stay open with unsaved changes.
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="button-row">
            <button
              type="button"
              className="primary"
              onClick={() => {
                try {
                  downloadLocal(`${inputsCopy.name}.inputs.flm.json`, inputsCopy.text);
                  setInputsCopy(null);
                  setError(null);
                } catch {
                  setError('The copy could not be saved. Your project is still open.');
                }
              }}
            >
              Save Inputs
            </button>
            <button type="button" onClick={() => setInputsCopy(null)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
      {pending && (
        <Modal
          title={startingOver ? 'Start over?' : 'Unsaved changes'}
          closeButton={false}
          initialFocus={cancelPrompt}
          onClose={() => setPending(null)}
        >
          {startingOver && (
            <p>This clears the current project, including its stops, walksheds, and results.</p>
          )}
          {dirty && <p>You have unsaved changes. Save your current project before continuing?</p>}
          {error && <p role="alert">{error}</p>}
          <div className="button-row">
            <button
              type="button"
              className="primary"
              onClick={() => {
                if (!dirty || save()) {
                  setPending(null);
                  act(pending);
                }
              }}
            >
              {dirty ? 'Save and Continue' : 'Start Over'}
            </button>
            {dirty && (
              <button
                type="button"
                onClick={() => {
                  setPending(null);
                  act(pending);
                }}
              >
                Continue Without Saving
              </button>
            )}
            <button ref={cancelPrompt} type="button" onClick={() => setPending(null)}>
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
      {error && !opening && !pending && !inputsCopy && <p role="alert">{error}</p>}
    </>
  );
}
