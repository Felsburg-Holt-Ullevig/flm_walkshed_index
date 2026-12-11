"""Compare every returned feature and page against the read-only source service."""
import argparse
import json
import time
import urllib.parse
import urllib.request

FIELDS = 'fid,highway,name,sidewalk,footway,way_id,from_node_id,to_node_id'


def fetch(base, bounds):
    features = []
    pages = 0
    started = time.monotonic()
    while True:
        query = urllib.parse.urlencode({'geometry': ','.join(map(str,bounds)), 'f': 'geojson',
            'inSR': '4326', 'outSR': '4326', 'outFields': FIELDS,
            'resultOffset': len(features), 'resultRecordCount': 100, 'orderByFields': 'fid'})
        with urllib.request.urlopen(urllib.request.Request(base+'/query?'+query, headers={'User-Agent': 'FLM-network-verification/1.0 Mozilla/5.0'}), timeout=120) as response:
            page = json.load(response)
        if 'error' in page:
            raise ValueError(page['error'])
        features.extend(page['features'])
        pages += 1
        if not page.get('exceededTransferLimit'):
            return features, pages, round(time.monotonic()-started,3)
        if not page['features'] or pages > 500:
            raise ValueError('Invalid pagination')


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--local', required=True)
    p.add_argument('--remote', required=True)
    args = p.parse_args()
    cases = [(-104.95,39.74,-104.94,39.75),(-104.945,39.765,-104.935,39.775),
             (-104.945,39.72,-104.935,39.73),(-104.951,39.749,-104.949,39.751)]
    for bounds in cases:
        local, pages, _ = fetch(args.local,bounds)
        remote, remote_pages, seconds = fetch(args.remote,bounds)
        # Feature.id is optional GeoJSON presentation metadata; the required
        # numeric object identity is fid in both adapters.
        records = lambda features: [(f.get('id', f['properties']['fid']), f['geometry'], f['properties']) for f in features]
        if records(local) != records(remote) or pages != remote_pages:
            raise AssertionError(f'Source comparison failed at {bounds}')
        print(json.dumps({'bounds':bounds,'features':len(remote),'pages':pages,'exact_match':True,'hosted_seconds':seconds}),flush=True)
