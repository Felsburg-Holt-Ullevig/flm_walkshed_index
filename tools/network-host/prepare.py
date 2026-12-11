"""Prepare lossless spatial partitions from a read-only GeoPackage; no GIS dependencies."""
import argparse
import hashlib
import json
import math
import pathlib
import sqlite3
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'featureserver'))
import gpkg_common

FIELDS = ['fid', 'highway', 'name', 'sidewalk', 'footway', 'way_id', 'from_node_id', 'to_node_id']
CELL = 0.025


def encode(value):
    return json.dumps(value, separators=(',', ':'), ensure_ascii=False, allow_nan=False)


def prepare(source, destination, release, bounds=None):
    destination.mkdir(parents=True, exist_ok=False)
    started = time.monotonic()
    with source.open('rb') as stream:
        source_hash = hashlib.file_digest(stream, 'sha256').hexdigest()
    c = gpkg_common.open_readonly(source)
    layer = next(l for l in gpkg_common.list_feature_layers(c) if l['table'] == 'pedestrian_edges')
    if layer['srs_id'] != 4326 or not gpkg_common.rtree_exists(c, layer):
        raise ValueError('Expected indexed WGS84 pedestrian_edges')
    columns = {col['name'] for col in layer['columns']}
    if not set(FIELDS).issubset(columns):
        raise ValueError('Missing FeatureServer contract fields')
    bounds = bounds or layer['extent']
    # Select whole source features, including lines crossing the release boundary.
    sql = 'SELECT ' + ','.join('t.' + gpkg_common.quote_ident(f) for f in FIELDS + [layer['geom_col']])
    sql += ' FROM rtree_pedestrian_edges_geom r CROSS JOIN pedestrian_edges t ON t.fid=r.id WHERE r.maxx>=? AND r.minx<=? AND r.maxy>=? AND r.miny<=?'
    rows = c.execute(sql, (bounds[0], bounds[2], bounds[1], bounds[3]))
    staging = sqlite3.connect(destination / 'staging.sqlite3')
    staging.execute('CREATE TABLE rows(x INTEGER,y INTEGER,fid INTEGER,value TEXT,PRIMARY KEY(x,y,fid)) WITHOUT ROWID')
    count = 0
    for row in rows:
        geom = gpkg_common.parse_geometry(row[-1])
        if geom['type'] not in ('LineString', 'MultiLineString'):
            raise ValueError('Non-line geometry')
        lines = [geom['coordinates']] if geom['type'] == 'LineString' else geom['coordinates']
        points = [p for line in lines for p in line]
        if not points or any(len(line) < 2 for line in lines) or any(len(p) != 2 or not all(math.isfinite(v) for v in p) for p in points):
            raise ValueError('Invalid coordinates')
        props = dict(zip(FIELDS, row[:-1]))
        if not isinstance(props['fid'], int) or not isinstance(props['highway'], str):
            raise ValueError('Invalid identity or highway')
        feature = encode({'type': 'Feature', 'geometry': geom, 'properties': props})
        x0, x1 = [math.floor(v / CELL) for v in (min(p[0] for p in points), max(p[0] for p in points))]
        y0, y1 = [math.floor(v / CELL) for v in (min(p[1] for p in points), max(p[1] for p in points))]
        if (x1-x0+1)*(y1-y0+1) > 200:
            raise ValueError('Feature spans too many partitions')
        staging.executemany('INSERT INTO rows VALUES(?,?,?,?)', ((x,y,props['fid'],feature) for x in range(x0,x1+1) for y in range(y0,y1+1)))
        count += 1
        if count % 25000 == 0:
            staging.commit()
            print(encode({'prepared_features': count}), flush=True)
    staging.commit()
    tiles = {}
    (destination / 'tiles').mkdir()
    for x, y in staging.execute('SELECT DISTINCT x,y FROM rows'):
        key = f'tiles/{x}_{y}.json'
        values = [r[0] for r in staging.execute('SELECT value FROM rows WHERE x=? AND y=? ORDER BY fid', (x,y))]
        value = ('[' + ','.join(values) + ']').encode('utf8')
        if len(value) > 8000000:
            raise ValueError(f'Partition exceeds memory bound: {key}')
        (destination / key).write_bytes(value)
        tiles[key] = {'sha256': hashlib.sha256(value).hexdigest(), 'bytes': len(value), 'features': len(values)}
    m = {'schema': 'flm-network-host-v1', 'release': release, 'cellSize': CELL,
         'crs': 'EPSG:4326', 'bounds': bounds, 'coverage': 'experimental; completeness unestablished',
         'featureCount': count, 'sourceFile': source.name, 'sourceSha256': source_hash,
         'geometryTransform': 'none; whole source geometries and object IDs preserved',
         'fields': FIELDS, 'attribution': '© OpenStreetMap contributors; Open Database License 1.0; https://www.openstreetmap.org/copyright',
         'tiles': tiles}
    (destination / 'manifest.json').write_text(encode(m), encoding='utf8')
    staging.close()
    c.close()
    (destination / 'staging.sqlite3').unlink()
    print(encode({'release': release, 'features': count, 'tiles': len(tiles), 'bytes': sum(t['bytes'] for t in tiles.values()), 'seconds': round(time.monotonic()-started, 3)}), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=pathlib.Path, required=True)
    parser.add_argument('--destination', type=pathlib.Path, required=True)
    parser.add_argument('--release', required=True)
    parser.add_argument('--bounds', type=float, nargs=4)
    args = parser.parse_args()
    prepare(args.source.resolve(), args.destination, args.release, args.bounds)
