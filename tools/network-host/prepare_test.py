import hashlib
import json
import pathlib
import sqlite3
import struct
import tempfile
import unittest

from prepare import prepare
from validate import validate
from pack import pack


class PrepareTests(unittest.TestCase):
    def test_literal_source_geometry_identity_boundaries_and_no_source_writes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            source = root / 'source.gpkg'
            c = sqlite3.connect(source)
            c.executescript('''
            CREATE TABLE gpkg_contents(table_name TEXT,data_type TEXT,srs_id INTEGER,min_x REAL,min_y REAL,max_x REAL,max_y REAL);
            CREATE TABLE gpkg_geometry_columns(table_name TEXT,column_name TEXT,geometry_type_name TEXT,srs_id INTEGER);
            CREATE TABLE pedestrian_edges(fid INTEGER PRIMARY KEY,highway TEXT,name TEXT,sidewalk TEXT,footway TEXT,way_id TEXT,from_node_id TEXT,to_node_id TEXT,geom BLOB);
            CREATE VIRTUAL TABLE rtree_pedestrian_edges_geom USING rtree(id,minx,maxx,miny,maxy);
            INSERT INTO gpkg_contents VALUES('pedestrian_edges','features',4326,-105,40,-104.95,40.05);
            INSERT INTO gpkg_geometry_columns VALUES('pedestrian_edges','geom','LINESTRING',4326);
            ''')
            points = [(-104.99,40.01),(-104.96,40.01)]
            blob = b'GP'+bytes([0,1])+struct.pack('<i',4326)+struct.pack('<BII',1,2,2)+b''.join(struct.pack('<dd',*p) for p in points)
            c.execute('INSERT INTO pedestrian_edges VALUES(?,?,?,?,?,?,?,?,?)',(7,'footway','Literal path',None,None,'0009','001','002',blob))
            c.execute('INSERT INTO rtree_pedestrian_edges_geom VALUES(7,-104.99,-104.96,40.01,40.01)')
            c.commit()
            c.close()
            original = source.read_bytes()
            destination = root / 'release'
            prepare(source,destination,'literal-v1')
            m = json.loads((destination/'manifest.json').read_text())
            self.assertEqual(m['featureCount'],1)
            self.assertEqual(m['sourceSha256'],hashlib.sha256(original).hexdigest())
            self.assertEqual(len(m['tiles']),2)
            for key,metadata in m['tiles'].items():
                data = (destination/key).read_bytes()
                self.assertEqual(hashlib.sha256(data).hexdigest(),metadata['sha256'])
                feature = json.loads(data)[0]
                self.assertEqual(feature['geometry'],{'type':'LineString','coordinates':[list(p) for p in points]})
                self.assertEqual(feature['properties']['fid'],7)
                self.assertEqual(feature['properties']['way_id'],'0009')
                self.assertEqual(feature['properties']['from_node_id'],'001')
            self.assertEqual(source.read_bytes(),original)
            self.assertEqual(sorted(p.name for p in root.iterdir()),['release','source.gpkg'])
            self.assertTrue(validate(destination,source)['validated'])
            self.assertEqual(pack(destination)['packed_objects'],1)
            packed=json.loads((destination/'manifest.json').read_text())
            self.assertEqual(len(packed['tiles']),2)
            self.assertTrue(validate(destination,source)['validated'])
            with self.assertRaises(FileExistsError):
                prepare(source,destination,'literal-v1')


if __name__ == '__main__':
    unittest.main()
