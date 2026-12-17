import { useEffect, useMemo, useRef, useState } from 'react';
import type { TransitDataset, WorkspaceDocument } from '../../application/workspace-document';
import type { Location } from '../../domain/locations';
import { AUTO_UPDATE_DELAY_MS, SAMPLE_INDEX_DELAY_MS } from '../timing';
import { illustrativeIndexRows } from './illustrative-index';

export function useConceptResults(
  locations: readonly Location[],
  readyIds: readonly string[],
  geometryKey: string,
  geometryStale: boolean,
  geometryRunning: boolean,
  auto: boolean,
) {
  const [index, setIndex] = useState<WorkspaceDocument['index']>(null);
  const visibleIndex = useMemo(() => {
    if (!index) return null;
    const currentIds = new Set(locations.map(({ id }) => id));
    const rows = index.rows.filter(({ stationId }) => currentIds.has(stationId));
    return rows.length === index.rows.length ? index : { ...index, rows };
  }, [index, locations]);
  const [transit, setTransit] = useState<WorkspaceDocument['transit']>({
    existing: null,
    forecast: null,
  });
  const [running, setRunning] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [mappedIndex, setMappedIndex] = useState('overall');
  const [sortKey, setSortKey] = useState('overall');
  const [sortDirection, setSortDirection] = useState<'ascending' | 'descending'>('descending');
  const [detailId, setDetailId] = useState<string | null>(null);
  const sequence = useRef(0);
  const previous = useRef(index);
  const canceledSignature = useRef<string | null>(null);
  const signature = JSON.stringify([geometryKey, transit]);
  const latestInputs = useRef('');
  latestInputs.current = JSON.stringify([signature, geometryStale, geometryRunning]);
  const stale = index !== null && (index.signature !== signature || geometryStale);
  const readyKey = readyIds.join('|');
  const idsKey = locations.map((row) => row.id).join('|');
  useEffect(() => {
    const ids = new Set(idsKey.split('|'));
    setSelected((current) => current.filter((id) => ids.has(id)));
  }, [idsKey]);
  useEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
  const run = async () => {
    if (!readyIds.length || geometryStale || geometryRunning || running) return;
    const request = ++sequence.current;
    canceledSignature.current = null;
    previous.current = index;
    setRunning(true);
    const inputs = latestInputs.current;
    await new Promise((resolve) => setTimeout(resolve, SAMPLE_INDEX_DELAY_MS));
    if (sequence.current !== request) return;
    if (inputs !== latestInputs.current) {
      setRunning(false);
      return;
    }
    const rows = illustrativeIndexRows(
      locations.map((station) => station.id),
      readyIds,
    );
    setIndex({ rows, signature, illustrative: true });
    setRunning(false);
  };
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (
      !auto ||
      !index ||
      !stale ||
      geometryStale ||
      geometryRunning ||
      running ||
      !readyKey ||
      canceledSignature.current === signature
    )
      return;
    const timer = setTimeout(() => {
      void runRef.current();
    }, AUTO_UPDATE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [auto, index, stale, geometryStale, geometryRunning, running, readyKey, signature]);
  const reset = () => {
    sequence.current++;
    setRunning(false);
    setIndex(null);
    setTransit({ existing: null, forecast: null });
    setSelected([]);
    setComparing(false);
    setMappedIndex('overall');
    setSortKey('overall');
    setSortDirection('descending');
    setDetailId(null);
  };
  return {
    index: visibleIndex,
    transit,
    setTransit: (kind: 'existing' | 'forecast', file: TransitDataset | null) =>
      setTransit((current) => ({ ...current, [kind]: file })),
    running,
    stale,
    run,
    cancel: () => {
      sequence.current++;
      canceledSignature.current = signature;
      setRunning(false);
      setIndex(previous.current);
    },
    selected,
    comparing: comparing && selected.length > 0,
    setComparing,
    setSelected,
    mappedIndex,
    setMappedIndex,
    sortKey,
    setSortKey,
    sortDirection,
    setSortDirection,
    detailId,
    setDetailId,
    reset,
    restore: (document: WorkspaceDocument) => {
      sequence.current++;
      setRunning(false);
      setIndex(document.index);
      setTransit(document.transit);
      setSelected(document.view.exportIds);
      setComparing(false);
      setMappedIndex(document.view.mappedIndex);
      setSortKey(document.view.sortKey);
      setSortDirection(document.view.sortDirection);
      setDetailId(document.view.detailId);
    },
  };
}
export type ConceptResultsState = ReturnType<typeof useConceptResults>;
