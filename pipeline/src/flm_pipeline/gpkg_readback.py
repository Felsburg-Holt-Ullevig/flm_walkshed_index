"""Indexed, ordered batches for GeoPackages written by this pipeline."""

from pyogrio import read_dataframe


def read_fid_batch(path, layer, offset, count):
    """Read and validate a contiguous batch of generated feature IDs."""
    # The layer names here come from the writers, never from source data.
    table = '"' + layer.replace('"', '""') + '"'
    sql = f"SELECT * FROM {table} WHERE fid BETWEEN {offset + 1} AND {offset + count} ORDER BY fid"
    frame = read_dataframe(path, sql=sql, sql_dialect="SQLITE", fid_as_index=True)
    if list(frame.index) != list(range(offset + 1, offset + count + 1)):
        raise ValueError(f"Missing or unexpected feature IDs in {layer} at row {offset + 1}")
    return frame
