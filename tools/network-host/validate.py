"""Reopen partition bytes and reconcile the complete ID inventory to the source."""
import argparse
import hashlib
import json
import sqlite3
import time


def validate(directory, source):
    manifest = json.loads((directory / 'manifest.json').read_text(encoding='utf8'))
    seen = set()
    total = 0
    started = time.monotonic()
    for key, expected in manifest['tiles'].items():
        path = (directory / key).resolve()
        if not path.is_relative_to(directory.resolve()):
            raise ValueError('Partition path escapes release')
        data = path.read_bytes()
        if len(data) != expected['bytes'] or hashlib.sha256(data).hexdigest() != expected['sha256']:
            raise ValueError('Partition byte identity mismatch')
        features = json.loads(data)
        if len(features) != expected['features']:
            raise ValueError('Partition count mismatch')
        for feature in features:
            if feature['geometry']['type'] not in ('LineString', 'MultiLineString') or not isinstance(feature['properties']['fid'], int):
                raise ValueError('Invalid feature')
            seen.add(feature['properties']['fid'])
        total += len(data)
    if len(seen) != manifest['featureCount']:
        raise ValueError('Unique feature count mismatch')
    c = sqlite3.connect(source.resolve().as_uri() + '?mode=ro&immutable=1', uri=True)
    # This full-source check is for statewide releases, not a bounded pilot.
    for (fid,) in c.execute('SELECT fid FROM pedestrian_edges'):
        if fid not in seen:
            raise ValueError('Source feature omitted')
        seen.remove(fid)
    c.close()
    if seen:
        raise ValueError('Non-source feature included')
    with source.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != manifest['sourceSha256']:
            raise ValueError('Source byte identity mismatch')
    return {'validated': True, 'features': manifest['featureCount'], 'partitions': len(manifest['tiles']), 'bytes': total, 'sourceSha256': manifest['sourceSha256'], 'seconds': round(time.monotonic()-started, 3)}


if __name__ == '__main__':
    from pathlib import Path
    p = argparse.ArgumentParser()
    p.add_argument('--directory', type=Path, required=True)
    p.add_argument('--source', type=Path, required=True)
    args = p.parse_args()
    print(json.dumps(validate(args.directory, args.source)))
