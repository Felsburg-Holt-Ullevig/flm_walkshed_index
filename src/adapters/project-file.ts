import type { LocationSet } from '../domain/locations';
import { parseMinutes, parseSpeed } from '../domain/walkshed/settings';
import { validateLocationSet } from './storage/locations-store';

export const PROJECT_FORMAT = 'flm-walkshed-project';
export const PROJECT_VERSION = 1;
export const MAX_PROJECT_BYTES = 1_000_000;
export const MAX_PROJECT_NAME_LENGTH = 100;
export const PROJECT_SIZE_ERROR = 'Project files must be 1 MB or smaller.';

export interface ProjectInputs {
  name: string;
  points: LocationSet;
  walkshed: { visibleMinutes: number; walkSpeedMph: number };
}

type ProjectRead = { ok: true; project: ProjectInputs } | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(field: string): ProjectRead {
  return { ok: false, error: `This project file is damaged: ${field} is invalid.` };
}

export function serializeProject(p: ProjectInputs, savedAt: Date, appCommit: string): string {
  return JSON.stringify(
    {
      format: PROJECT_FORMAT,
      version: PROJECT_VERSION,
      savedAt: savedAt.toISOString(),
      appCommit,
      name: p.name.trim(),
      points: {
        nextNumber: p.points.nextNumber,
        locations: p.points.locations.map(({ id, number, name, lng, lat }) => ({
          id,
          number,
          name,
          lng,
          lat,
        })),
      },
      walkshed: {
        visibleMinutes: p.walkshed.visibleMinutes,
        walkSpeedMph: p.walkshed.walkSpeedMph,
      },
    },
    null,
    2,
  );
}

export function parseProject(text: string): ProjectRead {
  if (new TextEncoder().encode(text).byteLength > MAX_PROJECT_BYTES) {
    return { ok: false, error: PROJECT_SIZE_ERROR };
  }
  const notProject = 'This is not a walkshed project file.';
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return { ok: false, error: notProject };
  }
  if (!isRecord(doc) || doc.format !== PROJECT_FORMAT) return { ok: false, error: notProject };
  if (typeof doc.version === 'number' && doc.version > PROJECT_VERSION) {
    return { ok: false, error: 'This project was saved by a newer version of the application.' };
  }
  if (doc.version !== PROJECT_VERSION) return invalid('version');
  if (typeof doc.savedAt !== 'string' || !Number.isFinite(Date.parse(doc.savedAt))) {
    return invalid('savedAt');
  }
  if (typeof doc.appCommit !== 'string' || doc.appCommit.trim() === '') return invalid('appCommit');
  const name = typeof doc.name === 'string' ? doc.name.trim() : '';
  if (!name || name.length > MAX_PROJECT_NAME_LENGTH) return invalid('name');
  const points = validateLocationSet(doc.points);
  if (!points) return invalid('points');
  if (!isRecord(doc.walkshed)) return invalid('walkshed');
  const { visibleMinutes, walkSpeedMph } = doc.walkshed;
  if (typeof visibleMinutes !== 'number') return invalid('walkshed.visibleMinutes');
  if (typeof walkSpeedMph !== 'number') return invalid('walkshed.walkSpeedMph');
  const minutes = parseMinutes(String(visibleMinutes));
  if (!minutes.ok) return invalid('walkshed.visibleMinutes');
  const speed = parseSpeed(String(walkSpeedMph));
  if (!speed.ok) return invalid('walkshed.walkSpeedMph');

  return {
    ok: true,
    project: {
      name,
      points,
      walkshed: {
        visibleMinutes: minutes.value,
        walkSpeedMph: speed.value,
      },
    },
  };
}

export function projectFileName(name: string): string {
  let base = name
    .trim()
    .replace(/[^\p{L}\p{N} _-]+/gu, '-')
    .slice(0, 80)
    .replace(/[\uD800-\uDBFF]$/u, '')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(base)) base = 'Untitled Project';
  if (/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])$/i.test(base)) base = `_${base}`;
  return `${base}.flm.json`;
}

export function downloadText(fileName: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
