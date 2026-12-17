declare module '@mapbox/shp-write' {
  export function zip(
    data: unknown,
    options: {
      outputType: 'uint8array';
      compression?: 'STORE' | 'DEFLATE';
      types?: Record<string, string>;
    },
  ): Promise<Uint8Array>;
}
