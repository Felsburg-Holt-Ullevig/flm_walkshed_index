"""Prepare a local-only search index from named streets sharing a pedestrian node."""
import argparse
import itertools
import json
import re
import sqlite3
import struct
import unicodedata
from collections import defaultdict
from pathlib import Path


def bucket(name):
    text = unicodedata.normalize("NFD", name.lower()).encode("ascii", "ignore").decode()
    text = re.sub(r"^(north|east|south|west|n|e|s|w)\s+", "", text)
    return re.sub("[^a-z0-9]", "", text)[:2]


def build(source, folder):
    db = sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)
    if db.execute("SELECT srs_id FROM gpkg_geometry_columns WHERE table_name='pedestrian_nodes'").fetchone() != (4326,):
        raise ValueError("Expected EPSG:4326 pedestrian nodes")
    names = defaultdict(set)
    for start, end, street in db.execute("SELECT from_node_id,to_node_id,name FROM pedestrian_edges WHERE name IS NOT NULL AND name != ''"):
        names[start].add(street)
        names[end].add(street)
    parts = defaultdict(list)
    count = 0
    for node, geom in db.execute("SELECT node_id,geom FROM pedestrian_nodes"):
        streets = names.get(node)
        if not streets or len(streets) < 2:
            continue
        if geom[:13] != bytes.fromhex("47500001e61000000101000000") or len(geom) != 29:
            raise ValueError("Expected little-endian 2D GeoPackage points without envelopes")
        x, y = struct.unpack_from("<dd", geom, 13)
        for a, b in itertools.combinations(sorted(streets), 2):
            for key in {bucket(a), bucket(b)}:
                if key:
                    parts[key].append((a, b, round(x, 6), round(y, 6)))
            count += 1
    db.close()
    folder.mkdir(parents=True, exist_ok=True)
    for key, rows in parts.items():
        (folder / f"{key}.json").write_text(json.dumps(rows, separators=(",", ":")), encoding="utf-8")
    (folder / "buckets.json").write_text(json.dumps(sorted(parts)), encoding="utf-8")
    print(f"{count} named street pairs at shared nodes in {len(parts)} buckets")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    build(parser.parse_args().source, Path("data/generated/prototype/intersections"))
