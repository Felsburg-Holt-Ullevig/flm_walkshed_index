import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { WorkspaceDocument } from '../application/workspace-document';
import { DEFAULT_WORKSPACE_SETTINGS, geometryInputs } from '../domain/walkshed/input-mode';
import {
  parseProject,
  prepareProjectSave,
  projectFingerprint,
  serializeProject,
} from './project-file';
import { buildResultArtifact, exportRows } from './results-export';
import { readStationFile } from './station-file';
import { readTransitFile } from './transit-file';

function fixture(): WorkspaceDocument {
  return {
    format: 'flm-concept-project',
    version: 1,
    appVersion: 'test',
    name: 'Test project',
    locations: {
      nextNumber: 3,
      locations: [
        { id: 'a', number: 1, sourceId: '001', name: '=Station A', lng: -105, lat: 39.75 },
        { id: 'b', number: 2, name: 'Station B', lng: -105.01, lat: 39.76 },
      ],
    },
    settings: { ...DEFAULT_WORKSPACE_SETTINGS },
    run: null,
    index: {
      illustrative: true,
      signature: 'test',
      rows: [
        { stationId: 'a', overall: 63, components: [65, 59, 75] },
        { stationId: 'b', overall: 82, components: [76, 85, 91] },
      ],
    },
    transit: { existing: null, forecast: null },
    view: {
      bounds: [-106, 39, -104, 41],
      zoom: 10,
      layers: { stations: true, walksheds: true, basemap: true, network: true },
      sidebarOpen: true,
      resultsOpen: true,
      sidebarWidth: 304,
      resultsHeight: 180,
      selectedId: null,
      detailId: null,
      exportIds: ['a'],
      mappedIndex: 'overall',
      sortKey: 'overall',
      sortDirection: 'descending',
      columns: ['component-0', 'component-1', 'component-2'],
    },
  };
}
describe('concept workspace contracts', () => {
  it('restores a project exactly, rejects incompatible or damaged station data, and ignores display-only dirtiness', () => {
    const project = fixture();
    expect(parseProject(JSON.stringify(project))).toEqual(project);
    expect(() => parseProject(JSON.stringify({ ...project, version: 2 }))).toThrow('incompatible');
    expect(() =>
      parseProject(
        JSON.stringify({
          ...project,
          locations: {
            ...project.locations,
            locations: [project.locations.locations[0], project.locations.locations[0]],
          },
        }),
      ),
    ).toThrow('invalid stop data');
    const changed = structuredClone(project);
    changed.view.mappedIndex = 'component-1';
    expect(projectFingerprint(changed)).toBe(projectFingerprint(project));
    changed.settings.minutes = 20;
    expect(projectFingerprint(changed)).not.toBe(projectFingerprint(project));
  });
  it('offers a reopenable copy when results exceed project limits', () => {
    const project = fixture();
    project.transit.existing = { name: 'counts.csv', records: [{ id: '001', value: 12 }] };
    expect(prepareProjectSave(project).inputsOnly).toBe(false);
    if (!project.index) throw Error('Missing test index');
    project.index.signature = 'a'.repeat(10001);
    const copy = prepareProjectSave(project);
    expect(copy.inputsOnly).toBe(true);
    expect(parseProject(copy.text)).toMatchObject({
      locations: project.locations,
      settings: project.settings,
      transit: project.transit,
      run: null,
      index: null,
      view: { resultsOpen: false, exportIds: [] },
    });
    expect(project.index.rows).toHaveLength(2);
    project.locations.nextNumber = 1;
    expect(() => prepareProjectSave(project)).toThrow();
  });
  it('distance geometry ignores time-only speed and crossing assumptions', () => {
    const settings = {
      ...DEFAULT_WORKSPACE_SETTINGS,
      mode: 'distance' as const,
      distanceMiles: 0.75,
    };
    expect(geometryInputs(settings)).toEqual(
      geometryInputs({ ...settings, minutes: 40, speedMph: 5, crossingSeconds: 50 }),
    );
    expect(
      (geometryInputs(settings).visibleMinutes * geometryInputs(settings).speedMph) / 60,
    ).toBeCloseTo(0.75);
  });
  it('round-trips a five-mile project and rejects a larger distance', () => {
    const project = fixture();
    project.settings = { ...project.settings, mode: 'distance', distanceMiles: 5 };
    expect(parseProject(JSON.stringify(project))).toEqual(project);
    project.settings.distanceMiles = 5.01;
    expect(() => parseProject(JSON.stringify(project))).toThrow();
  });
  it('keeps full-comparison ranks in subsets and escapes executable CSV cell text', async () => {
    const project = fixture();
    expect(exportRows(project, ['a'])[0]?.[4]).toBe(2);
    const csv = await buildResultArtifact('csv', project, ['a'], ['a'], 'test');
    expect(strFromU8(csv.bytes)).toContain("' =Station".replace(' ', ''));
    expect(strFromU8(csv.bytes)).not.toContain('Station B');
    expect(strFromU8(csv.bytes).split('\r\n')[0]).toContain(
      '"Population (illustrative)","Transit Ridership (illustrative)","Traffic Safety (illustrative)"',
    );
  });
  it('writes a four-sheet XLSX with string cells and numeric scores', async () => {
    const file = await buildResultArtifact('xlsx', fixture(), ['a'], ['a'], 'test');
    const entries = unzipSync(file.bytes);
    expect(strFromU8(entries['xl/workbook.xml'] ?? new Uint8Array())).toContain('Stop results');
    expect(Object.keys(entries).filter((key) => key.startsWith('xl/worksheets/'))).toHaveLength(4);
    expect(strFromU8(entries['xl/worksheets/sheet2.xml'] ?? new Uint8Array())).toContain(
      '<v>63</v>',
    );
    expect(strFromU8(entries['xl/worksheets/sheet2.xml'] ?? new Uint8Array())).toContain(
      't="inlineStr"',
    );
  });
  it('round-trips exported shapefile points, including companion CRS and preserved source IDs', async () => {
    const file = await buildResultArtifact('shp', fixture(), ['a'], ['a'], 'test');
    const entries = unzipSync(file.bytes);
    expect(Object.keys(entries).some((key) => key.endsWith('.prj'))).toBe(true);
    const rows = await readStationFile(new File([file.bytes.slice().buffer], file.name));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.lng).toBeCloseTo(-105, 8);
    expect(rows[0]).toMatchObject({ sourceId: '001', name: '=Station A', lat: 39.75 });
  });
  it('strips XML-forbidden control characters from XLSX text', async () => {
    const project = fixture();
    const [first] = project.locations.locations;
    if (first) first.name = 'Bell\u0007 Stop\u001F';
    const file = await buildResultArtifact('xlsx', project, ['a'], ['a'], 'test');
    const sheets = Object.entries(unzipSync(file.bytes))
      .filter(([key]) => key.startsWith('xl/worksheets/'))
      .map(([, bytes]) => strFromU8(bytes))
      .join('');
    expect(sheets).toContain('Bell Stop');
    expect(sheets.includes('\u0007') || sheets.includes('\u001F')).toBe(false);
  });

  it('refuses to save a project that Open would reject', () => {
    expect(parseProject(serializeProject(fixture())).name).toBe('Test project');
    expect(() => serializeProject({ ...fixture(), name: 'x'.repeat(101) })).toThrow();
  });

  it('validates transit values without replacing missing values by zero', async () => {
    const result = await readTransitFile(
      new File(['station_id,ridership\n001,\n002,0'], 'transit.csv'),
    );
    expect(result.records).toEqual([
      { id: '001', value: null },
      { id: '002', value: 0 },
    ]);
    await expect(
      readTransitFile(new File(['station_id,ridership\n001,-1'], 'transit.csv')),
    ).rejects.toThrow();
  });
});
