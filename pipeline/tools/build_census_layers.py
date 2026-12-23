"""Download, check and combine the Census data used by the walkshed index.

Writes one GeoPackage with three polygon layers for Colorado: block groups and
tracts with American Community Survey (ACS) counts, and Census blocks with jobs
from LEHD. Field definitions are in pipeline/config/census-layers.toml. The guide
is pipeline/census-layers.md.
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import csv
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import lru_cache
import gzip
import hashlib
from http.client import HTTPException
import io
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import time
import tomllib
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import geopandas as gpd
import pandas as pd
from pyogrio import list_layers, read_dataframe, read_info, write_dataframe
import shapely
from shapely.geometry import MultiPolygon

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline" / "src"))

from flm_pipeline.census_normalize import NormalizationError, normalize_quartet  # noqa: E402
from flm_pipeline.census_sample import CensusSampleError, _zip_shapefile  # noqa: E402
from flm_pipeline.cli import _promote_directory  # noqa: E402
from flm_pipeline.runtime import runtime_versions  # noqa: E402

DEFINITIONS = ROOT / "pipeline" / "config" / "census-layers.toml"
ACS_SITE = "https://www2.census.gov/programs-surveys/acs/summary_file"
TIGER_SITE = "https://www2.census.gov/geo/tiger"
LEHD_SITE = "https://lehd.ces.census.gov/data/lodes/LODES8/co"

# The Census Bureau publishes ACS tables in this bulk format from 2021 on.
FIRST_YEAR = 2021
STATE_ROW = "0400000US08"
ROW_PREFIX = {"block_groups": "1500000US", "tracts": "1400000US"}
SAVED_ROWS = (b"GEO_ID|", b"0400000US08|", b"1400000US08", b"1500000US08")
SOURCE_NAMES = {"acs": "ACS survey", "boundaries": "Boundaries", "jobs": "LEHD jobs"}

SOURCE_CRS = "EPSG:4269"
OUTPUT_CRS = "EPSG:4326"
AREA_CRS = "EPSG:26913"
FEET = 0.3048
COLORADO = (-109.1, 36.9, -102.0, 41.1)
TIMEOUT_SECONDS = 60
RETRY_WAITS = (2, 10, None)
# The Census Bureau answers 401 for files that are uploaded but not released.
NOT_PUBLISHED = {401, 403, 404}


class CensusLayerError(ValueError):
    """Raised when the data cannot be downloaded or fails a check."""


@dataclass(frozen=True)
class Field:
    layer: str
    name: str
    meaning: str
    unit: str
    role: str
    table: str
    cells: dict[str, list[int]]
    share_of: str | None = None

    @property
    def lines(self) -> list[int]:
        return sorted(line for lines in self.cells.values() for line in lines)


@dataclass(frozen=True)
class Definitions:
    version: str
    approval: str
    table_lines: dict[str, int]
    fields: list[Field]

    def layer(self, name: str) -> list[Field]:
        return [field for field in self.fields if field.layer == name]


def load_definitions(path: Path = DEFINITIONS) -> Definitions:
    raw = tomllib.loads(path.read_text(encoding="utf-8"))
    fields = [Field(**item) for item in raw["field"]]
    for group in raw["threshold"]:
        cells: dict[str, list[int]] = {}
        for step in group["steps"]:
            cells = {**cells, step["label"]: [step["line"]]}
            fields.append(Field(
                group["layer"], step["name"], step["meaning"], group["unit"],
                "reference", group["table"], cells, group["share_of"],
            ))
    fields.sort(key=lambda field: list(ROW_PREFIX).index(field.layer))
    return Definitions(raw["version"], raw["approval"], raw["table_lines"], fields)


# ---------- Which years can be used ----------

def source_urls(year: int, jobs_year: int, tables) -> dict[str, dict[str, str]]:
    """Every file one build downloads, grouped by source."""
    survey = f"{ACS_SITE}/{year}/table-based-SF"
    tiger = f"{TIGER_SITE}/TIGER{year}"
    jobs = f"{LEHD_SITE}/wac/co_wac_S000_JT00_{jobs_year}.csv"
    return {
        "acs": {
            "layouts": f"{survey}/documentation/ACS{year}5YR_Table_Shells.txt",
            **{table: f"{survey}/data/5YRData/acsdt5y{year}-{table.lower()}.dat" for table in tables},
        },
        "boundaries": {
            "block_groups": f"{tiger}/BG/tl_{year}_08_bg.zip",
            "tracts": f"{tiger}/TRACT/tl_{year}_08_tract.zip",
            "job_blocks": f"{tiger}/TABBLOCK20/tl_{year}_08_tabblock20.zip",
        },
        "jobs": {
            "jobs": f"{jobs}.gz",
            "checksum": f"{jobs}.sha256sum",
            "version": f"{LEHD_SITE}/version.txt",
        },
    }


def _retry(work, url: str):
    """Run a request, trying again when the connection or the server fails."""
    for wait in RETRY_WAITS:
        try:
            return work()
        except HTTPError as error:
            if wait is None or (error.code < 500 and error.code != 429):
                raise
        except (OSError, HTTPException) as error:
            if wait is None:
                raise CensusLayerError(f"Could not download {url}: {error}") from error
        time.sleep(wait)


def published(url: str) -> bool:
    """Whether a file is out. Only a clear refusal counts as "not published"."""
    def head():
        with urlopen(Request(url, method="HEAD"), timeout=TIMEOUT_SECONDS):
            return True

    try:
        return _retry(head, url)
    except HTTPError as error:
        if error.code in NOT_PUBLISHED:
            return False
        raise CensusLayerError(f"{url} answered HTTP {error.code}; try again later") from error


def availability(year: int, tables) -> dict[str, bool]:
    """For each source, whether every file for this data year is published."""
    groups = source_urls(year, year, tables)
    urls = [(source, url) for source, files in groups.items() for url in files.values()]
    with ThreadPoolExecutor(max_workers=8) as pool:
        found = list(pool.map(lambda item: published(item[1]), urls))
    return {source: all(ok for (name, _), ok in zip(urls, found) if name == source) for source in groups}


def candidate_years() -> range:
    return range(datetime.now(UTC).year, FIRST_YEAR - 1, -1)


def latest_year(tables, *, jobs: bool) -> int:
    """The newest year published by every source (or by ACS and boundaries only)."""
    for year in candidate_years():
        found = availability(year, tables)
        missing = [SOURCE_NAMES[name] for name, ok in found.items() if not ok and (jobs or name != "jobs")]
        if not missing:
            return year
        print(f"  {year} skipped, not published yet: {', '.join(missing)}", flush=True)
    raise CensusLayerError(
        "No year is published by every source. Check that this computer can reach "
        "www2.census.gov and lehd.ces.census.gov."
    )


def print_years(tables) -> None:
    print("Year  Survey period  " + "  ".join(SOURCE_NAMES.values()) + "  Usable")
    default = None
    for year in candidate_years():
        found = availability(year, tables)
        cells = [("yes" if found[key] else "no").ljust(len(name)) for key, name in SOURCE_NAMES.items()]
        usable = "yes" if all(found.values()) else "no"
        if usable == "yes" and default is None:
            default, usable = year, "yes (default)"
        print(f"{year}  {f'{year - 4}-{year}':<13}  {'  '.join(cells)}  {usable}")


# ---------- Download ----------

def _sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _write_json(path: Path, value) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def _colorado_row(line: bytes) -> bool:
    return line.startswith(SAVED_ROWS)


def fetch(url: str, path: Path, *, refresh: bool = False, keep=None) -> dict:
    """Save a file, or reuse the earlier copy, and return its download record.

    `keep` selects the lines to save from a text file. The recorded size and
    SHA-256 always describe the complete published file.
    """
    note = path.with_name(path.name + ".source.json")
    if not refresh and path.is_file() and note.is_file():
        record = json.loads(note.read_text(encoding="utf-8"))
        if record["url"] == url and record["saved_sha256"] == _sha256(path):
            return record
        print(f"  {path.name} changed since it was downloaded; downloading it again", flush=True)
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(path.name + ".part")

    def download():
        digest, size = hashlib.sha256(), 0
        with urlopen(url, timeout=TIMEOUT_SECONDS) as response, partial.open("wb") as out:
            chunks = io.BufferedReader(response, 1 << 20) if keep else iter(lambda: response.read(1 << 20), b"")
            for chunk in chunks:
                digest.update(chunk)
                size += len(chunk)
                if keep is None or keep(chunk):
                    out.write(chunk)
            expected = response.headers.get("Content-Length")
        if expected is not None and size != int(expected):
            raise OSError(f"received {size} of {expected} bytes")
        return digest.hexdigest(), size, response.headers.get("Last-Modified")

    print(f"  Downloading {url.rsplit('/', 1)[1]}", flush=True)
    try:
        digest, size, modified = _retry(download, url)
        partial.replace(path)
    except HTTPError as error:
        advice = "run with --list-years to see the years you can use" if error.code in NOT_PUBLISHED else "try again later"
        raise CensusLayerError(f"{url} answered HTTP {error.code}; {advice}") from error
    finally:
        partial.unlink(missing_ok=True)
    record = {
        "url": url,
        "downloaded_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "last_modified": modified,
        "published_bytes": size,
        "published_sha256": digest,
        "saved_rows": "Colorado only" if keep else "all",
        "saved_sha256": _sha256(path),
    }
    _write_json(note, record)
    return record


def download_all(urls, downloads: Path, year: int, jobs_year: int, refresh: bool):
    """Return the local path and download record of every source file."""
    paths, records = {}, {}
    for source, files in urls.items():
        folder = downloads / str(jobs_year if source == "jobs" else year)
        for name, url in files.items():
            is_table = source == "acs" and name != "layouts"
            path = folder / (("colorado-" if is_table else "") + url.rsplit("/", 1)[1])
            paths[name] = path
            records[name] = fetch(url, path, refresh=refresh, keep=_colorado_row if is_table else None)
    return paths, records


# ---------- Read and check ----------

def read_layouts(path: Path, tables) -> dict[str, dict]:
    """Official title, universe and line labels of each table."""
    layouts = {table: {"labels": {}} for table in tables}
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream, delimiter="|", quoting=csv.QUOTE_NONE):
            layout = layouts.get(row["Table ID"])
            if layout is None or not row["Unique ID"].strip():
                continue
            layout["title"], layout["universe"] = row["Title"].strip(), row["Universe"].strip()
            layout["labels"][int(row["Unique ID"].rsplit("_", 1)[1])] = row["Label"].strip()
    return layouts


def check_layouts(layouts, definitions: Definitions, year: int) -> None:
    """Stop if the selected year's tables do not match the field definitions."""
    problems = [
        f"{table} has {len(layouts[table]['labels'])} lines, expected {count}"
        for table, count in definitions.table_lines.items() if len(layouts[table]["labels"]) != count
    ]
    for field in definitions.fields:
        for label, lines in field.cells.items():
            problems += [
                f"{field.name}: {field.table} line {line} is \"{layouts[field.table]['labels'].get(line)}\", expected \"{label}\""
                for line in lines if layouts[field.table]["labels"].get(line) != label
            ]
    if problems:
        raise CensusLayerError(f"The {year} ACS tables differ from the field definitions: " + "; ".join(problems[:5]))


@lru_cache(maxsize=None)
def _estimate(token: str) -> int | None:
    """One published estimate; None when the Census Bureau did not publish a count."""
    return normalize_quartet(token, None, None, None).estimate


def read_table(path: Path, table: str) -> pd.DataFrame:
    frame = pd.read_csv(path, sep="|", dtype=str, keep_default_na=False, index_col="GEO_ID")
    if frame.index.has_duplicates:
        raise CensusLayerError(f"{table} repeats a geography")
    if STATE_ROW not in frame.index:
        raise CensusLayerError(f"{table} has no Colorado total")
    return frame


def add_cells(frame: pd.DataFrame, table: str, lines: list[int]) -> pd.Series:
    """Sum table lines for every area. A missing cell makes the sum missing."""
    total = None
    for line in lines:
        try:
            cell = frame[f"{table}_E{line:03d}"].map(_estimate).astype("Int64")
        except NormalizationError as error:
            raise CensusLayerError(f"{table} line {line} has an unexpected value: {error}") from error
        total = cell if total is None else total + cell
    return total


def read_boundaries(path: Path, layer: str) -> gpd.GeoDataFrame:
    """Polygons keyed by Census ID, with the full area of each polygon."""
    suffix = "20" if layer == "job_blocks" else ""
    source, _ = _zip_shapefile(path, layer)
    frame = read_dataframe(source, columns=[f"GEOID{suffix}", f"ALAND{suffix}", f"AWATER{suffix}"])
    if frame.crs is None or frame.crs.to_epsg() != 4269:
        raise CensusLayerError(f"{layer} boundaries are not in {SOURCE_CRS}")
    frame = frame.rename(columns={f"{name}{suffix}": name for name in ("GEOID", "ALAND", "AWATER")})
    return frame.set_index("GEOID").sort_index()


def finish_layer(frame: gpd.GeoDataFrame, layer: str, period: str) -> gpd.GeoDataFrame:
    """Check the polygons, measure them and put the columns in output order."""
    west, south, east, north = frame.total_bounds
    if not (COLORADO[0] < west < east < COLORADO[2] and COLORADO[1] < south < north < COLORADO[3]):
        raise CensusLayerError(f"{layer} boundaries fall outside Colorado")
    if not frame.geom_type.isin({"Polygon", "MultiPolygon"}).all() or not frame.geometry.is_valid.all():
        raise CensusLayerError(f"{layer} contains an invalid polygon")
    counts = [name for name in frame.columns if name not in {"ALAND", "AWATER", "geometry"}]
    result = frame.reset_index()
    result.insert(1, "Data_Year", period)
    result["Area_SqFt"] = result.geometry.to_crs(AREA_CRS).area / FEET**2
    result = result.astype({**{name: "Int32" for name in counts}, "ALAND": "float64", "AWATER": "float64"})
    # NAD 83 to WGS 84 (EPSG:1188) is a zero shift, so the published coordinates are kept.
    result = result.set_crs(OUTPUT_CRS, allow_override=True)
    result.geometry = [part if part.geom_type == "MultiPolygon" else MultiPolygon([part]) for part in result.geometry]
    return result[["GEOID", "Data_Year", *counts, "Area_SqFt", "ALAND", "AWATER", "geometry"]]


def build_survey_layer(layer: str, definitions: Definitions, tables, boundary_path: Path, period: str):
    """Join the ACS counts to their polygons and reconcile them with the state."""
    fields, prefix = definitions.layer(layer), ROW_PREFIX[layer]
    shapes = read_boundaries(boundary_path, layer)
    if shapes.index.has_duplicates:
        raise CensusLayerError(f"{layer} boundaries repeat an ID")
    rows = [STATE_ROW, *(prefix + shapes.index)]
    totals, values = {}, {}
    for table in dict.fromkeys(field.table for field in fields):
        frame = tables[table]
        published_ids = set(frame.index[frame.index.str.startswith(prefix)])
        unmatched = sorted(published_ids.symmetric_difference(rows[1:]))
        if unmatched:
            raise CensusLayerError(f"{table} and the {layer} boundaries differ in {len(unmatched)} IDs, such as {unmatched[0]}")
        totals[table] = add_cells(frame.loc[rows], table, [1])
    reconciliation = {}
    for field in fields:
        value = add_cells(tables[field.table].loc[rows], field.table, field.lines)
        values[field.name] = value
        if field.share_of:
            whole = values[field.share_of]
            if not totals[field.table].equals(whole):
                raise CensusLayerError(f"{field.table} line 1 differs from {layer}.{field.share_of}")
            if (value > whole).any():
                raise CensusLayerError(f"{layer}.{field.name} is larger than {field.share_of}")
        known, state = int(value.iloc[1:].sum()), value.iloc[0]
        missing = int(value.iloc[1:].isna().sum())
        if pd.isna(state) or known > state or (known != state and not missing):
            raise CensusLayerError(f"{layer}.{field.name} adds up to {known}, but the published Colorado total is {state}")
        reconciliation[field.name] = {"layer_sum": known, "published_state_total": int(state), "missing_areas": missing}
    counts = pd.DataFrame({name: value.iloc[1:].to_numpy(dtype=object) for name, value in values.items()}, index=shapes.index)
    joined = shapes.join(counts.astype("Int64"))
    return finish_layer(gpd.GeoDataFrame(joined, crs=shapes.crs), layer, period), reconciliation


def build_jobs_layer(paths, jobs_year: int):
    """Join the LEHD job counts to 2020 Census blocks."""
    content = gzip.decompress(paths["jobs"].read_bytes())
    expected = paths["checksum"].read_text(encoding="ascii").split()[0]
    if hashlib.sha256(content).hexdigest() != expected:
        raise CensusLayerError("The LEHD jobs file does not match its published checksum; run again with --refresh")
    jobs = pd.read_csv(io.BytesIO(content), dtype={"w_geocode": str}, usecols=["w_geocode", "C000"]).set_index("w_geocode")["C000"]
    if jobs.empty or jobs.index.has_duplicates or (jobs <= 0).any():
        raise CensusLayerError("The LEHD jobs file is empty, repeats a block or has a count below 1")
    shapes = read_boundaries(paths["job_blocks"], "job_blocks")
    unmatched = jobs.index.difference(shapes.index)
    if shapes.index.has_duplicates or len(unmatched):
        raise CensusLayerError(f"{len(unmatched)} LEHD blocks have no boundary or a boundary ID repeats")
    joined = shapes.loc[jobs.index.sort_values()].join(jobs.rename("Jobs"))
    frame = finish_layer(joined, "job_blocks", str(jobs_year))
    return frame, {"Jobs": {"layer_sum": int(jobs.sum()), "blocks_without_jobs_left_out": len(shapes) - len(jobs)}}


# ---------- Write ----------

def write_and_verify(path: Path, layers: dict[str, gpd.GeoDataFrame]) -> None:
    """Write every layer, then reopen the file and compare each value and shape."""
    for name, frame in layers.items():
        write_dataframe(
            frame, path, layer=name, driver="GPKG", geometry_type="MultiPolygon",
            layer_options={"DESCRIPTION": f"Data year {frame['Data_Year'].iloc[0]}. Source: U.S. Census Bureau."},
        )
    if set(list_layers(path)[:, 0]) != set(layers):
        raise CensusLayerError("The GeoPackage has unexpected layers")
    for name, expected in layers.items():
        info = read_info(path, layer=name, force_feature_count=True)
        if (info["crs"], info["geometry_type"], info["features"]) != (OUTPUT_CRS, "MultiPolygon", len(expected)):
            raise CensusLayerError(f"{name} reopened with another CRS, geometry type or count")
        actual = read_dataframe(path, layer=name)
        if list(actual.columns) != list(expected.columns):
            raise CensusLayerError(f"{name} reopened with other fields")
        for column in expected.columns.drop("geometry"):
            left, right = actual[column].astype(object), expected[column].astype(object)
            if not ((left == right) | (left.isna() & right.isna())).fillna(False).all():
                raise CensusLayerError(f"{name}.{column} changed when the file was reopened")
        if not shapely.equals_identical(actual.geometry.values, expected.geometry.values).all():
            raise CensusLayerError(f"{name} shapes changed when the file was reopened")


def write_source_values(folder: Path, definitions: Definitions, tables) -> None:
    """Save the published estimate and margin of error behind every ACS field."""
    for layer, prefix in ROW_PREFIX.items():
        lines: dict[str, set[int]] = {}
        for field in definitions.layer(layer):
            lines.setdefault(field.table, {1}).update(field.lines)
        parts = []
        for table, used in lines.items():
            frame = tables[table]
            columns = [f"{table}_{kind}{line:03d}" for line in sorted(used) for kind in "EM"]
            parts.append(frame.loc[frame.index.str.startswith(prefix), columns])
        values = pd.concat(parts, axis=1).sort_index()
        values.to_csv(folder / f"source-values-{layer}.csv", lineterminator="\n")


def write_field_dictionary(path: Path, definitions: Definitions, layouts, year: int, jobs_year: int) -> None:
    header = ["layer", "field", "meaning", "unit", "role", "share_of", "source", "source_title", "universe", "lines_added", "line_labels"]
    rows = [[
        field.layer, field.name, field.meaning, field.unit, field.role, field.share_of or "",
        f"ACS {year - 4}-{year} table {field.table}", layouts[field.table]["title"], layouts[field.table]["universe"],
        " + ".join(f"{field.table}_{line:03d}" for line in field.lines), "; ".join(field.cells),
    ] for field in definitions.fields]
    rows.append(["job_blocks", "Jobs", "Number of jobs", "jobs", "index", "", f"LEHD LODES 8 workplace file {jobs_year}", "All jobs by workplace block", "Jobs", "C000", "Total number of jobs"])
    boundaries = f"TIGER/Line {year}"
    for name, meaning, unit, source in (
        ("GEOID", "Census ID", "text", boundaries),
        ("Data_Year", "Years the counts describe", "text", "Selected data year"),
        ("Area_SqFt", f"Full polygon area, measured in {AREA_CRS}", "square feet", f"Calculated from {boundaries}"),
        ("ALAND", "Land area published by the Census Bureau", "square metres", boundaries),
        ("AWATER", "Water area published by the Census Bureau", "square metres", boundaries),
    ):
        rows.append(["all", name, meaning, unit, "geography", "", source, "", "", "", ""])
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        csv.writer(stream).writerows([header, *rows])


def build(year: int, jobs_year: int, downloads: Path, destination: Path, *, refresh: bool = False) -> dict:
    """Build into a temporary folder and publish it only after every check passes."""
    if destination.exists():
        raise CensusLayerError(f"{destination} already exists; choose a new --destination")
    definitions = load_definitions()
    period = f"{year - 4}-{year}"
    print(f"Data years: ACS {period}, TIGER/Line {year}, LEHD jobs {jobs_year}", flush=True)
    print(f"Source files in {downloads}", flush=True)
    paths, records = download_all(source_urls(year, jobs_year, definitions.table_lines), downloads, year, jobs_year, refresh)

    print("Checking table definitions and joining counts to boundaries", flush=True)
    layouts = read_layouts(paths["layouts"], definitions.table_lines)
    check_layouts(layouts, definitions, year)
    tables = {table: read_table(paths[table], table) for table in definitions.table_lines}
    layers, reconciliation = {}, {}
    for layer in ROW_PREFIX:
        layers[layer], reconciliation[layer] = build_survey_layer(layer, definitions, tables, paths[layer], period)
    layers["job_blocks"], reconciliation["job_blocks"] = build_jobs_layer(paths, jobs_year)

    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination.parent, prefix=".census-layers-") as temporary:
        staging = Path(temporary) / "release"
        staging.mkdir()
        gpkg = staging / f"colorado_census_acs{year}_jobs{jobs_year}.gpkg"
        print("Writing the GeoPackage, then reopening it to compare every row", flush=True)
        write_and_verify(gpkg, layers)
        write_source_values(staging, definitions, tables)
        write_field_dictionary(staging / "field-dictionary.csv", definitions, layouts, year, jobs_year)
        report = {
            "status": "pass",
            "created_at": datetime.now(UTC).isoformat(timespec="seconds"),
            "geopackage": gpkg.name,
            "geopackage_bytes": gpkg.stat().st_size,
            "geopackage_sha256": _sha256(gpkg),
            "data_years": {"acs": period, "boundaries": year, "jobs": jobs_year},
            "layer_counts": {name: len(frame) for name, frame in layers.items()},
            "crs": OUTPUT_CRS,
            "coverage": "Colorado",
            "checks": {
                "table_definitions_match": True,
                "every_area_joined_once": True,
                "sums_match_published_state_totals": True,
                "parts_do_not_exceed_totals": True,
                "jobs_file_matches_published_checksum": True,
                "all_gis_records_reopened": True,
            },
            "reconciliation": reconciliation,
            "definitions": {
                "version": definitions.version,
                "definitions_sha256": _sha256(DEFINITIONS),
                "script_sha256": _sha256(Path(__file__)),
                "approval": definitions.approval,
            },
            "jobs_release": paths["version"].read_text(encoding="utf-8").strip().splitlines(),
            "attribution": (
                f"Source: U.S. Census Bureau, {period} American Community Survey 5-Year Estimates; "
                f"{year} TIGER/Line Shapefiles; LEHD Origin-Destination Employment Statistics, {jobs_year}."
            ),
            "limitations": [
                "ACS counts are sample estimates. source-values-*.csv holds the published margins of error; no error is calculated for combined or area-weighted counts.",
                "Blocks with no jobs in the LEHD file are left out of job_blocks.",
                "LEHD counts jobs covered by unemployment insurance and federal jobs, in April to June. The data are partially synthetic, so counts for single blocks are approximate.",
            ],
            "sources": records,
            "runtime": runtime_versions(),
        }
        _write_json(staging / "build-report.json", report)
        if destination.exists():
            raise CensusLayerError(f"{destination} already exists; choose a new --destination")
        _promote_directory(staging, destination)
    return report


def _year(text: str):
    if text == "latest":
        return text
    if not text.isdecimal() or int(text) < FIRST_YEAR:
        raise argparse.ArgumentTypeError(f"use 'latest' or a year from {FIRST_YEAR} on")
    return int(text)


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--year", type=_year, default="latest", help="data year; an ACS year ends a five-year period, so 2024 means 2020-2024 (default: the newest year published by every source)")
    parser.add_argument("--jobs-year", type=int, help="use another year for LEHD jobs only")
    parser.add_argument("--list-years", action="store_true", help="show the years each source has published, then stop")
    parser.add_argument("--refresh", action="store_true", help="download every file again instead of reusing earlier downloads")
    parser.add_argument("--downloads", type=Path, default=ROOT / "data" / "raw" / "census-layers", help="folder for downloaded files")
    parser.add_argument("--destination", type=Path, help="new folder for the results (default: data/generated/census-layers/<years>-<time>)")
    args = parser.parse_args(argv)
    try:
        tables = load_definitions().table_lines
        if args.list_years:
            print_years(tables)
            return
        year = args.year
        if year == "latest":
            print("Looking for the newest year published by every source", flush=True)
            year = latest_year(tables, jobs=args.jobs_year is None)
        jobs_year = args.jobs_year or year
        stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
        destination = args.destination or ROOT / "data" / "generated" / "census-layers" / f"acs{year}-jobs{jobs_year}-{stamp}"
        report = build(year, jobs_year, args.downloads, destination, refresh=args.refresh)
    except (CensusLayerError, CensusSampleError) as error:
        sys.exit(f"Stopped, no results were written: {error}")
    print(json.dumps({"status": report["status"], "path": str(destination / report["geopackage"]), **report["layer_counts"]}, indent=2))


if __name__ == "__main__":
    main()
