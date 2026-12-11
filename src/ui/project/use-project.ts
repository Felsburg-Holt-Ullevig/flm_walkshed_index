import {
  type ChangeEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  downloadText,
  MAX_PROJECT_BYTES,
  PROJECT_SIZE_ERROR,
  type ProjectInputs,
  parseProject,
  projectFileName,
  serializeProject,
} from '../../adapters/project-file';
import { EMPTY_SET, type LocationSet } from '../../domain/locations';
import { parseMinutes, parseSpeed, WALKSHED_DEFAULTS } from '../../domain/walkshed/settings';

type Replacement = 'new' | 'open' | ProjectInputs;
type ProjectDialog =
  | { kind: 'confirm'; action: Replacement }
  | { kind: 'save'; afterSave: Replacement | null }
  | { kind: 'error'; message: string };

const UNTITLED = 'Untitled Project';
const APP_TITLE = 'First/Last Mile Walkshed Index';

const EMPTY_FINGERPRINT = JSON.stringify([
  UNTITLED,
  EMPTY_SET,
  String(WALKSHED_DEFAULTS.visibleMinutes),
  String(WALKSHED_DEFAULTS.walkSpeedMph),
]);

export function useProject({
  points,
  minutesText,
  speedText,
  onReplace,
}: {
  points: LocationSet;
  minutesText: string;
  speedText: string;
  onReplace: (project: ProjectInputs | null) => void;
}) {
  const [name, setName] = useState(UNTITLED);
  const [savedFingerprint, setSavedFingerprint] = useState(EMPTY_FINGERPRINT);
  const [justOpened, setJustOpened] = useState(0);
  const [dialog, setDialog] = useState<ProjectDialog | null>(null);
  const [readResult, setReadResult] = useState<{
    id: number;
    fingerprint: string;
    result: ReturnType<typeof parseProject>;
  } | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const requestId = useRef(0);
  const approvedFingerprint = useRef<string | null>(null);
  const fingerprint = JSON.stringify([name, points, minutesText, speedText]);
  const unsaved = points.locations.length > 0 && fingerprint !== savedFingerprint;

  const rememberReplacement = useEffectEvent(() => setSavedFingerprint(fingerprint));
  useEffect(() => {
    if (justOpened > 0) rememberReplacement();
  }, [justOpened]);

  useEffect(() => {
    document.title = name === UNTITLED ? APP_TITLE : `${name} – ${APP_TITLE}`;
  }, [name]);

  useLayoutEffect(() => {
    if (dialog) {
      modal.current?.showModal();
    } else {
      returnFocus.current?.focus({ preventScroll: true });
    }
  }, [dialog]);

  function dismiss() {
    setDialog((current) => (current === dialog ? null : current));
  }

  function perform(action: Replacement, allowedFingerprint = fingerprint) {
    if (action === 'open') {
      approvedFingerprint.current = allowedFingerprint;
      // Close a confirmation or save dialog before activating the picker.
      modal.current?.close();
      setDialog(null);
      fileInput.current?.click();
      return;
    }
    const project = action === 'new' ? null : action;
    onReplace(project);
    setName(project?.name ?? UNTITLED);
    setJustOpened((count) => count + 1);
    setDialog(null);
  }

  function request(action: 'new' | 'open' | 'save') {
    requestId.current++;
    const focused = document.activeElement;
    returnFocus.current = focused instanceof HTMLElement ? focused : null;
    if (action === 'save') setDialog({ kind: 'save', afterSave: null });
    else if (unsaved) setDialog({ kind: 'confirm', action });
    else perform(action);
  }

  function save(nextName: string): string | null {
    if (dialog?.kind !== 'save') return null;
    const minutes = parseMinutes(minutesText);
    if (!minutes.ok) return minutes.error;
    const speed = parseSpeed(speedText);
    if (!speed.ok) return speed.error;
    const text = serializeProject(
      {
        name: nextName,
        points,
        walkshed: { visibleMinutes: minutes.value, walkSpeedMph: speed.value },
      },
      new Date(),
      __APP_COMMIT__,
    );
    if (new TextEncoder().encode(text).byteLength > MAX_PROJECT_BYTES) return PROJECT_SIZE_ERROR;
    try {
      downloadText(projectFileName(nextName), text, 'application/json');
    } catch {
      return 'Could not download the project file.';
    }
    const nextFingerprint = JSON.stringify([nextName, points, minutesText, speedText]);
    setName(nextName);
    setSavedFingerprint(nextFingerprint);
    if (dialog.afterSave) perform(dialog.afterSave, nextFingerprint);
    else setDialog(null);
    return null;
  }

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    const id = ++requestId.current;
    const authorized = approvedFingerprint.current ?? fingerprint;
    let result: ReturnType<typeof parseProject>;
    try {
      result =
        file.size > MAX_PROJECT_BYTES
          ? { ok: false, error: PROJECT_SIZE_ERROR }
          : parseProject(await file.text());
    } catch {
      result = { ok: false, error: 'Could not read the project file.' };
    }
    if (id === requestId.current) setReadResult({ id, fingerprint: authorized, result });
  }

  const finishRead = useEffectEvent((read: NonNullable<typeof readResult>) => {
    if (read.id !== requestId.current) return;
    if (!read.result.ok) {
      setDialog({ kind: 'error', message: read.result.error });
    } else if (unsaved && read.fingerprint !== fingerprint) {
      // A file may finish reading after the user has made further changes.
      setDialog({ kind: 'confirm', action: read.result.project });
    } else {
      perform(read.result.project);
    }
  });
  useEffect(() => {
    if (readResult) {
      finishRead(readResult);
      setReadResult(null);
    }
  }, [readResult]);

  return {
    name,
    revision: justOpened,
    dialog,
    modal,
    fileInput,
    request,
    dismiss,
    readFile,
    save,
    discard: () => {
      if (dialog?.kind === 'confirm') perform(dialog.action);
    },
    saveFirst: () => {
      if (dialog?.kind === 'confirm') setDialog({ kind: 'save', afterSave: dialog.action });
    },
  };
}
