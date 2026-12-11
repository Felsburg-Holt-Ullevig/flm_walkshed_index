"""Pack unchanged verified partition bytes; retain per-partition range/hash identities."""
import argparse
import hashlib
import json
from pathlib import Path


def pack(directory):
    path = directory / 'manifest.json'
    manifest = json.loads(path.read_text(encoding='utf8'))
    if 'objects' in manifest:
        raise ValueError('Release is already packed')
    (directory / 'packs').mkdir(exist_ok=False)
    objects = {}
    value = bytearray()
    number = 0

    def flush():
        nonlocal value, number
        if not value:
            return
        key = f'packs/{number:05d}.jsonl'
        data = bytes(value)
        (directory / key).write_bytes(data)
        objects[key] = {'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data)}
        value = bytearray()
        number += 1

    for key, metadata in manifest['tiles'].items():
        data = (directory / key).read_bytes()
        if len(data) != metadata['bytes'] or hashlib.sha256(data).hexdigest() != metadata['sha256']:
            raise ValueError('Partition identity mismatch')
        if len(value) + len(data) + 1 > 4000000:
            flush()
        metadata['pack'] = f'packs/{number:05d}.jsonl'
        metadata['offset'] = len(value)
        value.extend(data)
        value.extend(b'\n')
    flush()
    manifest['objects'] = objects
    # Independently reopen every saved range before promoting the packed manifest.
    for tile in manifest['tiles'].values():
        with (directory / tile['pack']).open('rb') as stream:
            stream.seek(tile['offset'])
            data = stream.read(tile['bytes'])
        if hashlib.sha256(data).hexdigest() != tile['sha256']:
            raise ValueError('Packed range identity mismatch')
    temporary = directory / 'manifest.packed.json'
    temporary.write_text(json.dumps(manifest,separators=(',',':'),ensure_ascii=False),encoding='utf8')
    temporary.replace(path)
    return {'packed_objects': len(objects), 'partitions': len(manifest['tiles']), 'bytes': sum(o['bytes'] for o in objects.values())}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('directory', type=Path)
    print(json.dumps(pack(parser.parse_args().directory)))
