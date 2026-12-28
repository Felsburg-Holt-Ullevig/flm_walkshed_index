import { strToU8, unzipSync, zipSync } from 'fflate';
import type { WorkspaceDocument } from '../application/workspace-document';

export type ExportFormat = 'xlsx' | 'csv' | 'shp' | 'geojson';
export interface ExportArtifact {
  name: string;
  bytes: Uint8Array;
  type: string;
}
const xml = (value: unknown) =>
  String(value ?? '')
    // XML 1.0 forbids these control characters; Excel rejects a workbook that contains them.
    // biome-ignore lint/suspicious/noControlCharactersInRegex: removing them is the point.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  const safe = typeof value === 'string' && /^[\s]*[=+@-]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};
export function exportSummary(project: WorkspaceDocument, ids: readonly string[]): string {
  return [
    `Project: ${project.name}`,
    `Exported: ${new Date().toISOString()}`,
    `Scope: ${ids.length} of ${project.locations.locations.length} stops`,
    `Geometry: ${project.run?.illustrative ? 'ILLUSTRATIVE CONCEPT SHAPES — not network analysis' : 'Experimental network geometry'}`,
    `Index: ${project.index ? 'ILLUSTRATIVE SAMPLE SCORES' : 'Not calculated'}`,
    `Settings: ${JSON.stringify(project.run?.settings ?? project.settings)}`,
    `Source: ${project.run?.sourceUrl ?? 'Not available'}`,
    'Source vintage: Not available',
    'Approved methodology version: Not available',
    `App: ${project.appVersion}`,
    `Existing transit: ${project.transit.existing?.name ?? 'Not available'}`,
    `Forecast: ${project.transit.forecast?.name ?? 'Not available'}`,
    'Stop results may overlap. No combined unique population or area is calculated.',
    'Export subsets retain the original illustrative comparison context.',
  ].join('\n');
}

export function exportRows(
  project: WorkspaceDocument,
  ids: readonly string[],
): (string | number | null)[][] {
  const scores = [...(project.index?.rows ?? [])]
    .filter((row) => row.overall !== null)
    .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0));
  return project.locations.locations
    .filter((station) => ids.includes(station.id))
    .map((station) => {
      const row = project.index?.rows.find((row) => row.stationId === station.id);
      return [
        station.sourceId ?? station.id,
        station.name,
        station.lng,
        station.lat,
        row?.overall === null || row?.overall === undefined
          ? null
          : scores.findIndex((item) => item.stationId === station.id) + 1,
        row?.overall ?? null,
        ...(row?.components ?? [null, null, null]),
        project.run?.reply.fill.some(
          (feature) =>
            feature.properties.locationId === station.id &&
            feature.properties.geometryType === 'illustrative-buffer',
        )
          ? 'Illustrative buffer'
          : project.run?.reply.entries.some(
                (entry) => entry.locationId === station.id && entry.status === 'ok',
              )
            ? project.run.illustrative
              ? 'Illustrative walkshed'
              : 'Network walkshed'
            : 'Not calculated',
        row?.overall !== null && row?.overall !== undefined
          ? 'Illustrative index result'
          : 'Not calculated',
      ];
    });
}
export const RESULT_HEADERS = [
  'Stop ID',
  'Stop',
  'Longitude',
  'Latitude',
  'Overall rank (illustrative)',
  'Overall (illustrative)',
  'Population (illustrative)',
  'Transit Ridership (illustrative)',
  'Traffic Safety (illustrative)',
  'Geometry type',
  'Calculation status',
];

function workbook(tables: { name: string; rows: (string | number | null)[][] }[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const columns = (index: number) => {
    let value = index + 1;
    let result = '';
    while (value > 0) {
      value--;
      result = String.fromCharCode(65 + (value % 26)) + result;
      value = Math.floor(value / 26);
    }
    return result;
  };
  files['[Content_Types].xml'] = strToU8(
    `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
  );
  files['_rels/.rels'] = strToU8(
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  );
  files['xl/workbook.xml'] = strToU8(
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${tables.map((table, i) => `<sheet name="${xml(table.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
  );
  files['xl/_rels/workbook.xml.rels'] = strToU8(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${tables.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  files['xl/styles.xml'] = strToU8(
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF416984"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0" fillId="0" borderId="0" xfId="0"/><xf fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>',
  );
  tables.forEach((table, i) => {
    const width = Math.max(...table.rows.map((row) => row.length));
    const last = `${columns(width - 1)}${table.rows.length}`;
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${width}" width="24" customWidth="1"/></cols><sheetData>${table.rows.map((row, r) => `<row r="${r + 1}">${row.map((value, c) => (typeof value === 'number' ? `<c r="${columns(c)}${r + 1}" s="${r === 0 ? 1 : 0}"><v>${value}</v></c>` : `<c r="${columns(c)}${r + 1}" t="inlineStr" s="${r === 0 ? 1 : 0}"><is><t xml:space="preserve">${xml(value)}</t></is></c>`)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`,
    );
  });
  return zipSync(files);
}

export async function buildResultArtifact(
  format: ExportFormat,
  project: WorkspaceDocument,
  ids: readonly string[],
  eligibleIds: readonly string[],
  filename: string,
): Promise<ExportArtifact> {
  const summary = exportSummary(project, ids);
  const rows = exportRows(project, ids);
  const metadata = {
    project: project.name,
    generated: new Date().toISOString(),
    analysisStatus: project.index
      ? 'illustrative-index'
      : project.run?.illustrative
        ? 'illustrative-geometry'
        : 'experimental-geometry',
    originalStationCount: project.locations.locations.length,
    selectedStationCount: ids.length,
    appVersion: project.appVersion,
    methodologyVersion: null,
    dataVintage: null,
    settings: project.run?.settings ?? project.settings,
    source: project.run?.sourceUrl ?? null,
  };
  if (format === 'csv')
    return {
      name: `${filename}.csv`,
      bytes: strToU8(
        [RESULT_HEADERS, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n'),
      ),
      type: 'text/csv;charset=utf-8',
    };
  if (format === 'xlsx')
    return {
      name: `${filename}.xlsx`,
      bytes: workbook([
        {
          name: 'Summary',
          rows: [['Analysis summary'], ...summary.split('\n').map((line) => [line])],
        },
        { name: 'Stop results', rows: [RESULT_HEADERS, ...rows] },
        {
          name: 'Settings',
          rows: [
            ['Setting', 'Value'],
            ...Object.entries(metadata.settings).map(([key, value]) => [key, String(value)]),
          ],
        },
        {
          name: 'Data sources',
          rows: [
            ['Source', 'Value'],
            ['Geometry', metadata.source ?? 'Not available'],
            ['Data vintage', 'Not available'],
            ['Methodology version', 'Not available'],
            ['App', project.appVersion],
          ],
        },
      ]),
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  const stations = project.locations.locations.filter((row) => ids.includes(row.id));
  const features = [
    ...stations.map((station) => ({
      type: 'Feature',
      properties: {
        station_id: station.sourceId ?? station.id,
        name: station.name,
        geom_type: 'Stop',
        status: eligibleIds.includes(station.id) ? 'Ready' : 'Not calculated',
      },
      geometry: { type: 'Point', coordinates: [station.lng, station.lat] },
    })),
    ...(project.run?.reply.fill ?? [])
      .filter(
        (feature) =>
          feature.properties.locationId !== null &&
          ids.includes(feature.properties.locationId) &&
          eligibleIds.includes(feature.properties.locationId),
      )
      .map((feature) => ({
        type: 'Feature',
        properties: {
          station_id:
            stations.find((row) => row.id === feature.properties.locationId)?.sourceId ??
            feature.properties.locationId,
          name: stations.find((row) => row.id === feature.properties.locationId)?.name ?? '',
          geom_type:
            feature.properties.geometryType === 'illustrative-buffer'
              ? 'Illustrative buffer'
              : project.run?.illustrative
                ? 'Illustrative'
                : 'Network',
          status: 'Ready',
        },
        geometry: feature.geometry,
      })),
  ];
  const geojson = { type: 'FeatureCollection', properties: metadata, features };
  if (format === 'geojson')
    return {
      name: `${filename}.geojson`,
      bytes: strToU8(JSON.stringify(geojson)),
      type: 'application/geo+json',
    };
  const { zip } = await import('@mapbox/shp-write');
  const bytes = await zip(geojson, {
    outputType: 'uint8array',
    compression: 'STORE',
    types: { point: 'stops', polygon: 'walksheds' },
  });
  const files = unzipSync(bytes);
  files['Analysis summary.txt'] = strToU8(summary);
  files['Metadata.json'] = strToU8(JSON.stringify(metadata, null, 2));
  return { name: `${filename}-shapefile.zip`, bytes: zipSync(files), type: 'application/zip' };
}

export function packageArtifacts(
  artifacts: readonly ExportArtifact[],
  summary: string,
): Uint8Array {
  return zipSync(
    Object.fromEntries([
      ...artifacts.map((file) => [file.name, file.bytes]),
      ['Analysis summary.txt', strToU8(summary)],
    ]),
  );
}
