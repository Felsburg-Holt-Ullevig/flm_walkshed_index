import { describe, expect, it } from 'vitest';
import { RecordingTransferMeter, type TimingEntry } from './transfer-meter';

const HOST = 'services.example.com';

function entry(over: Partial<TimingEntry> = {}): TimingEntry {
  return {
    name: `https://${HOST}/arcgis/rest/services/x/FeatureServer/0/query`,
    initiatorType: 'fetch',
    startTime: 100,
    transferSize: 500,
    encodedBodySize: 450,
    ...over,
  };
}

describe('RecordingTransferMeter', () => {
  it('counts only fetches to the source host', () => {
    const meter = new RecordingTransferMeter();
    meter.setHost(HOST);
    meter.record(entry());
    meter.record(entry({ name: 'https://tiles.example.com/0/0/0.pbf' }));
    meter.record(entry({ initiatorType: 'img' }));
    expect(meter.total()).toBe(500);
  });

  it('reports null when the server gives no sizes', () => {
    const meter = new RecordingTransferMeter();
    meter.setHost(HOST);
    meter.record(entry({ transferSize: 0, encodedBodySize: 0 }));
    expect(meter.total()).toBeNull();
    expect(meter.between(0, 1000)).toBeNull();
  });

  it('sums requests that started within a window', () => {
    const meter = new RecordingTransferMeter();
    meter.setHost(HOST);
    meter.record(entry({ startTime: 10 }));
    meter.record(entry({ startTime: 20, transferSize: 300 }));
    meter.record(entry({ startTime: 30, transferSize: 7 }));
    expect(meter.between(15, 25)).toBe(300);
    expect(meter.total()).toBe(807);
  });

  it('clears on a host change and ignores entries before a host is set', () => {
    const meter = new RecordingTransferMeter();
    meter.record(entry());
    meter.setHost(HOST);
    expect(meter.total()).toBeNull();
    meter.record(entry());
    meter.setHost('other.example.com');
    expect(meter.total()).toBeNull();
  });
});
