import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isAddressQuery,
  isAreaQuery,
  resolveAddress,
  suggestAddresses,
  suggestAreas,
} from './colorado-address';

const address = { name: '200 E Colfax Ave, Denver', magicKey: 'selected-address' };
const candidate = {
  address: address.name,
  location: { x: -104.98487, y: 39.73963 },
  attributes: { Addr_type: 'PointAddress', AddNum: '200' },
};

function respond(payload: unknown) {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(payload));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe('Colorado address locator', () => {
  it('only offers a remote lookup for street-address input', () => {
    expect(isAddressQuery(' 200 E Colfax Ave ')).toBe(true);
    expect(isAddressQuery('200A Main St')).toBe(true);
    expect(isAddressQuery('Denver')).toBe(false);
    expect(isAddressQuery('200')).toBe(false);
  });

  it('drops duplicate, street-only, collection and different-number suggestions', async () => {
    const item = { text: address.name, magicKey: address.magicKey, isCollection: false };
    respond({
      suggestions: [
        item,
        item,
        { ...item, text: 'E Colfax Ave' },
        { ...item, text: '202 E Colfax Ave, Denver' },
        { ...item, isCollection: true },
      ],
    });
    await expect(suggestAddresses('200 E Colfax', new AbortController().signal)).resolves.toEqual([
      address,
    ]);
  });

  it('resolves the selected suggestion by key and requests longitude and latitude', async () => {
    const fetch = respond({ candidates: [candidate] });
    await expect(resolveAddress(address, new AbortController().signal)).resolves.toEqual({
      name: address.name,
      kind: 'address',
      tier: 0,
      lng: -104.98487,
      lat: 39.73963,
    });
    const request = new URL(fetch.mock.calls[0]?.[0] ?? '');
    expect(request.searchParams.get('magicKey')).toBe(address.magicKey);
    expect(request.searchParams.get('outSR')).toBe('4326');
  });

  it('does not use street-only, wrong-number or out-of-bounds candidates', async () => {
    const signal = new AbortController().signal;
    const fetch = respond({});
    for (const match of [
      { ...candidate, attributes: { Addr_type: 'StreetName', AddNum: '' } },
      { ...candidate, attributes: { Addr_type: 'PointAddress', AddNum: '202' } },
      { ...candidate, location: { x: 0, y: 0 } },
    ]) {
      fetch.mockResolvedValueOnce(Response.json({ candidates: [match] }));
      await expect(resolveAddress(address, signal)).resolves.toBeNull();
    }
  });

  it('supports partial ZIP and city queries and requests postal suggestions for digits', async () => {
    expect(isAreaQuery('8045')).toBe(true);
    expect(isAreaQuery('Jame')).toBe(true);
    expect(isAreaQuery('1st Ave')).toBe(true);
    expect(isAreaQuery('16th St Denver')).toBe(true);
    expect(isAreaQuery('80455 Jamestown')).toBe(true);
    expect(isAreaQuery('200 E Colfax')).toBe(false);
    const fetch = respond({
      suggestions: [
        { text: '80455, Jamestown, CO, USA', magicKey: 'zip', isCollection: false },
        { text: '80501, Longmont, CO, USA', magicKey: 'other', isCollection: false },
      ],
    });
    await expect(suggestAreas('80455 Jamestown', new AbortController().signal)).resolves.toEqual([
      { name: '80455, Jamestown, CO, USA', magicKey: 'zip', kind: 'zip' },
    ]);
    expect(new URL(fetch.mock.calls[0]?.[0] ?? '').searchParams.get('category')).toBe('Postal');
    expect(new URL(fetch.mock.calls[1]?.[0] ?? '').hostname).toBe('gis.colorado.gov');
  });

  it('validates the area type and Colorado region before using a result', async () => {
    const suggestion = { name: 'Jamestown, CO, USA', magicKey: 'city', kind: 'city' as const };
    const match = {
      ...candidate,
      address: suggestion.name,
      attributes: { Addr_type: 'Locality', RegionAbbr: 'CO' },
    };
    const fetch = respond({ candidates: [match] });
    const signal = new AbortController().signal;
    await expect(resolveAddress(suggestion, signal)).resolves.toMatchObject({ kind: 'city' });
    fetch.mockResolvedValueOnce(
      Response.json({
        candidates: [{ ...match, attributes: { Addr_type: 'Locality', RegionAbbr: 'NY' } }],
      }),
    );
    await expect(resolveAddress(suggestion, signal)).resolves.toBeNull();
  });

  it('treats a locator error response as unavailable', async () => {
    respond({ error: { code: 500 } });
    await expect(suggestAddresses('200 E Colfax', new AbortController().signal)).rejects.toThrow(
      'Invalid address locator response',
    );
  });
});
