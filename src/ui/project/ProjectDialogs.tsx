import { Dialog } from '../layout/Dialog';
import { ConfirmReplaceDialog } from './ConfirmReplaceDialog';
import { SaveProjectDialog } from './SaveProjectDialog';
import type { useProject } from './use-project';

export function ProjectDialogs({ project }: { project: ReturnType<typeof useProject> }) {
  const { dialog, modal, name, dismiss } = project;
  return (
    <>
      <input
        ref={project.fileInput}
        type="file"
        accept=".json,application/json"
        aria-label="Project File"
        hidden
        onChange={(event) => void project.readFile(event)}
      />
      {dialog?.kind === 'confirm' && (
        <ConfirmReplaceDialog
          dialog={modal}
          projectName={name}
          onClose={dismiss}
          onDiscard={project.discard}
          onSaveFirst={project.saveFirst}
        />
      )}
      {dialog?.kind === 'save' && (
        <SaveProjectDialog
          dialog={modal}
          projectName={name}
          onClose={dismiss}
          onSave={project.save}
        />
      )}
      {dialog?.kind === 'error' && (
        <Dialog dialog={modal} titleId="open-project-error-title" onClose={dismiss}>
          <h2 id="open-project-error-title">Could Not Open Project</h2>
          <div className="project-dialog">
            <p>{dialog.message}</p>
            <footer>
              <button type="button" className="button" onClick={dismiss}>
                OK
              </button>
            </footer>
          </div>
        </Dialog>
      )}
    </>
  );
}
