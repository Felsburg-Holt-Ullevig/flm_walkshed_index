import { describe, expect, it } from 'vitest';
import { dataText, formatBytes, sessionUsageLine } from './data-size';

describe('data size text', () => {
  it('formats bytes, kilobytes and megabytes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(999)).toBe('999 B');
    expect(formatBytes(1000)).toBe('1.0 KB');
    expect(formatBytes(4_210_000)).toBe('4.2 MB');
  });

  it('says when the compressed size is not reported', () => {
    expect(dataText(2500, null)).toBe(
      '2.5 KB received (uncompressed), transfer size not reported by the server',
    );
    expect(dataText(2_500_000, 600_000)).toBe(
      '2.5 MB received (uncompressed), 600.0 KB transferred',
    );
  });

  it('writes the session line', () => {
    expect(sessionUsageLine({ requests: 1, bytes: 120, transferBytes: 0 })).toBe(
      'Street source this session: 1 request, 120 B received (uncompressed), 0 B transferred.',
    );
    expect(sessionUsageLine({ requests: 1234, bytes: 0, transferBytes: null })).toMatch(
      /^Street source this session: 1,234 requests, /,
    );
  });
});
