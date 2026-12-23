import csv
import gzip
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import threading
from urllib.request import ProxyHandler, build_opener
import zipfile

import geopandas as gpd
import pandas as pd
from pyogrio import read_dataframe, read_info
import pytest
import shapely
from shapely.geometry import MultiPolygon, Polygon, box

ROOT = Path(__file__).resolve().parents[3]
TOOL = ROOT / "pipeline" / "tools" / "build_census_layers.py"
spec = importlib.util.spec_from_file_location("build_census_layers", TOOL)
tool = importlib.util.module_from_spec(spec)
sys.modules["build_census_layers"] = tool
spec.loader.exec_module(tool)

# The published 2024 line labels of the twelve tables, copied from ACS20245YR_Table_Shells.txt.
# Every count and shape used here is synthetic.
LAYOUTS = ROOT / "pipeline" / "fixtures" / "acs-2024-table-layouts.txt"
DEFINITIONS = tool.load_definitions()
TABLES = DEFINITIONS.table_lines

# Synthetic counts: line 1 of a table is its total and every other line equals its own
# line number, so a wrong line changes the sum. The second area doubles every count.
TOTALS = {
    "B01001": 3000, "B01003": 3000, "B03002": 3000, "B16004": 2800, "C17002": 2900, "B18101": 2700,
    "B11001": 1200, "B17017": 1200, "B19001": 1200, "B22010": 1200, "B25044": 1200, "C16002": 1200,
}
GROUPS = {"080010001001": 1, "080010002001": 2}
TRACTS = {"08001000100": 1, "08001000200": 2}
JOBS = {"080010001001000": 12, "080010002001000": 5}

# Sums worked out by hand from the line numbers in the guide.
FIRST_GROUP = {
    "Tot_Pop": 3000, "Tot_HH": 1200, "Min_Pop": 51, "LEP_HH": 34, "Und_18_Pop": 132,
    "F65_Plus_Pop": 414, "LowIncHH": 2, "ZeroVehHH": 13, "Pop_5Plus": 2800, "LEP_Pop": 1314,
    "Pop_PovStatus": 2900, "Pop_Under_50Pov": 2, "Pop_Under_100Pov": 5, "Pop_Under_200Pov": 27,
    "HH_Under_10K": 2, "HH_Under_25K": 14, "HH_Under_35K": 27, "HH_Under_50K": 54, "HH_Under_200K": 135,
}
FIRST_TRACT = {"Tot_HH": 1200, "Disabled_HH": 9, "Pop_Civilian": 2700, "Disabled_Pop": 252}


def _feet(x, y, width, height):
    """A rectangle in feet, placed near Denver in the area CRS (metres)."""
    return box(*(value * 0.3048 for value in (x, y, x + width, y + height)))


def _place(shape):
    return shapely.transform(shape, lambda points: points + (500_000, 4_400_000))


HOLE = Polygon(_feet(0, 0, 1000, 1000).exterior, [_feet(400, 400, 200, 200).exterior])
TWO_PARTS = MultiPolygon([_feet(2000, 0, 500, 500), _feet(3000, 0, 500, 500)])


def _shapefile_zip(folder, ids, shapes, suffix=""):
    frame = gpd.GeoDataFrame(
        {f"GEOID{suffix}": ids, f"ALAND{suffix}": 100.0, f"AWATER{suffix}": 5.0},
        geometry=[_place(shape) for shape in shapes], crs="EPSG:26913",
    ).to_crs("EPSG:4269")
    folder.mkdir()
    frame.to_file(folder / "areas.shp")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for path in sorted(folder.iterdir()):
            archive.write(path, path.name)
    return buffer.getvalue()


@pytest.fixture(scope="module")
def boundary_files(tmp_path_factory):
    folder = tmp_path_factory.mktemp("boundaries")
    blocks = [_feet(0, 0, 100, 100), _feet(100, 0, 100, 100), _feet(2000, 0, 100, 100)]
    return {
        "BG/tl_{}_08_bg.zip": _shapefile_zip(folder / "bg", list(GROUPS), [HOLE, TWO_PARTS]),
        "TRACT/tl_{}_08_tract.zip": _shapefile_zip(folder / "tract", list(TRACTS), [HOLE, TWO_PARTS]),
        "TABBLOCK20/tl_{}_08_tabblock20.zip": _shapefile_zip(
            folder / "block", ["080010001001000", "080010001001001", "080010002001000"], blocks, "20"),
    }


def _table_file(table, lines):
    areas = {"0100000US": 50, "0400000US08": 3, "0400000US56": 9, "1500000US560010001001": 9}
    areas |= {f"1400000US{key}": scale for key, scale in TRACTS.items()}
    if table != "B18101":  # Published for tracts only.
        areas |= {f"1500000US{key}": scale for key, scale in GROUPS.items()}
    rows = ["|".join(["GEO_ID", *(f"{table}_{kind}{line:03d}" for line in range(1, lines + 1) for kind in "EM")])]
    for area, scale in areas.items():
        counts = [TOTALS[table] * scale, *(line * scale for line in range(2, lines + 1))]
        rows.append("|".join([area, *(f"{count}|5" for count in counts)]))
    text = "\n".join(rows) + "\n"
    if table == "B17017":  # The second block group has no published low-income estimate.
        text = re.sub(r"(1500000US080010002001\|2400\|5\|)4\|5", r"\1-666666666|-222222222", text)
    return text.encode()


class Server(ThreadingHTTPServer):
    request_queue_size = 64  # The year check opens several connections at once.


class Site:
    """A small copy of the Census and LEHD sites, served from this computer."""

    def __init__(self, boundary_files):
        self.boundary_files, self.files, self.status, self.cut_short, self.requests = boundary_files, {}, {}, set(), []

    def publish(self, year):
        survey = f"/acs/{year}/table-based-SF"
        self.files[f"{survey}/documentation/ACS{year}5YR_Table_Shells.txt"] = LAYOUTS.read_bytes()
        for table, lines in TABLES.items():
            self.files[f"{survey}/data/5YRData/acsdt5y{year}-{table.lower()}.dat"] = _table_file(table, lines)
        for name, content in self.boundary_files.items():
            self.files[f"/tiger/TIGER{year}/{name.format(year)}"] = content
        self.publish_jobs(year, JOBS)
        self.files["/lehd/version.txt"] = b"Data Vintage: test\n"

    def publish_jobs(self, year, jobs):
        text = "w_geocode,C000,CA01\n" + "".join(f"{block},{count},1\n" for block, count in jobs.items())
        name = f"/lehd/wac/co_wac_S000_JT00_{year}.csv"
        self.files[f"{name}.gz"] = gzip.compress(text.encode())
        self.files[f"{name}.sha256sum"] = f"{hashlib.sha256(text.encode()).hexdigest()}  {name[10:]}\n".encode()

    def find(self, part):
        return next(path for path in self.files if part in path)

    def replace(self, part, old, new):
        path = self.find(part)
        text = self.files[path].decode()
        assert old in text
        self.files[path] = text.replace(old, new).encode()


@pytest.fixture
def site(boundary_files, monkeypatch):
    copy = Site(boundary_files)

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            copy.requests.append(self.path)
            found = self.path in copy.files
            status = copy.status.get(self.path, 200 if found else 404)
            body = copy.files[self.path] if status == 200 else b""
            self.send_response(status)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command == "GET":
                self.wfile.write(body[:-10] if self.path in copy.cut_short else body)

        do_HEAD = do_GET

        def log_message(self, *args):
            pass

    server = Server(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    monkeypatch.setenv("NO_PROXY", "127.0.0.1")
    monkeypatch.setattr(tool, "ACS_SITE", f"{base}/acs")
    monkeypatch.setattr(tool, "TIGER_SITE", f"{base}/tiger")
    monkeypatch.setattr(tool, "LEHD_SITE", f"{base}/lehd")
    monkeypatch.setattr(tool, "RETRY_WAITS", (0, 0, None))
    monkeypatch.setattr(tool, "candidate_years", lambda: range(2024, 2020, -1))
    yield copy
    server.shutdown()
    server.server_close()


def test_definitions_use_the_right_lines_of_the_published_tables():
    layouts = tool.read_layouts(LAYOUTS, TABLES)
    tool.check_layouts(layouts, DEFINITIONS, 2024)
    for layer in ("block_groups", "tracts"):
        names = [field.name for field in DEFINITIONS.layer(layer)]
        assert len(names) == len(set(names))
        for position, field in enumerate(DEFINITIONS.layer(layer)):
            assert len(field.lines) == len(set(field.lines))
            assert field.role in {"index", "reference"}
            assert field.share_of is None or field.share_of in names[:position]

    # Work the lines out again from the published labels instead of the definitions file.
    def lines(table, wanted):
        return [line for line, label in layouts[table]["labels"].items() if wanted(label)]

    def first_age(label):
        return int(found[0]) if (found := re.search(r"\d+", label)) else None

    fields = {field.name: field for field in DEFINITIONS.fields}
    assert fields["Min_Pop"].lines == [4, 5, 6, 7, 8, 9, 12]
    assert fields["LEP_HH"].lines == lines("C16002", lambda label: label == "Limited English speaking household")
    assert fields["Und_18_Pop"].lines == lines("B01001", lambda label: first_age(label) is not None and first_age(label) < 18)
    assert fields["F65_Plus_Pop"].lines == lines("B01001", lambda label: (first_age(label) or 0) >= 65)
    assert fields["LowIncHH"].lines == lines("B17017", lambda label: "below poverty level" in label)
    assert fields["ZeroVehHH"].lines == lines("B25044", lambda label: label == "No vehicle available")
    assert fields["Disabled_HH"].lines == lines("B22010", lambda label: "1 or more persons with a disability" in label)
    assert fields["LEP_Pop"].lines == lines("B16004", lambda label: label.startswith("Speak English") and "very well" not in label)
    assert fields["Disabled_Pop"].lines == lines("B18101", lambda label: label == "With a disability")


def test_guide_lists_exactly_the_index_fields_with_their_table_lines():
    guide = (ROOT / "pipeline" / "census-layers.md").read_text(encoding="utf-8")
    section = guide.split("\n## Index fields\n")[1].split("\n#")[0]
    listed = {}
    for layer, name, table, text in re.findall(r"^\| `(\w+)` \| `(\w+)` \| [^|]+ \| (\w+) ([^|]+) \|$", section, re.M):
        ranges = [(int(first), int(last or first)) for first, last in re.findall(r"(\d+)(?:–(\d+))?", text)]
        listed[layer, name] = (table, [line for first, last in ranges for line in range(first, last + 1)])
    assert listed.pop(("job_blocks", "Jobs"))[0] == "LODES"
    assert listed == {(field.layer, field.name): (field.table, field.lines) for field in DEFINITIONS.fields if field.role == "index"}


def test_build_joins_counts_and_keeps_missing_values_missing(site, tmp_path):
    site.publish(2023)
    report = tool.build(2023, 2023, tmp_path / "raw", tmp_path / "out")
    gpkg = tmp_path / "out" / "colorado_census_acs2023_jobs2023.gpkg"
    assert report["status"] == "pass"
    assert report["layer_counts"] == {"block_groups": 2, "tracts": 2, "job_blocks": 2}
    assert report["geopackage_sha256"] == hashlib.sha256(gpkg.read_bytes()).hexdigest()

    groups = read_dataframe(gpkg, layer="block_groups").set_index("GEOID")
    first, second = groups.loc["080010001001"], groups.loc["080010002001"]
    assert {name: first[name] for name in FIRST_GROUP} == FIRST_GROUP
    assert pd.isna(second["LowIncHH"])
    assert {name: second[name] for name in FIRST_GROUP if name != "LowIncHH"} == {
        name: 2 * value for name, value in FIRST_GROUP.items() if name != "LowIncHH"}
    assert report["reconciliation"]["block_groups"]["LowIncHH"] == {
        "layer_sum": 2, "published_state_total": 6, "missing_areas": 1}
    assert set(groups["Data_Year"]) == {"2019-2023"}

    # Holes and separate parts survive, and the area excludes the hole.
    assert len(first.geometry.geoms[0].interiors) == 1 and len(second.geometry.geoms) == 2
    assert first["Area_SqFt"] == pytest.approx(960_000, rel=1e-6)
    assert second["Area_SqFt"] == pytest.approx(500_000, rel=1e-6)
    assert read_info(gpkg, layer="block_groups")["crs"] == "EPSG:4326"

    tracts = read_dataframe(gpkg, layer="tracts").set_index("GEOID")
    assert {name: tracts.loc["08001000100", name] for name in FIRST_TRACT} == FIRST_TRACT
    blocks = read_dataframe(gpkg, layer="job_blocks").set_index("GEOID")
    assert blocks["Jobs"].to_dict() == JOBS  # The block with no jobs is left out.

    with (tmp_path / "out" / "field-dictionary.csv").open(encoding="utf-8-sig", newline="") as stream:
        listed = {(row["layer"], row["field"]) for row in csv.DictReader(stream)}
    for layer in ("block_groups", "tracts", "job_blocks"):
        for column in read_dataframe(gpkg, layer=layer).columns.drop("geometry"):
            assert (layer, column) in listed or ("all", column) in listed

    # The published text, with margins of error, stays available beside the layers.
    source = pd.read_csv(tmp_path / "out" / "source-values-block_groups.csv", dtype=str, index_col="GEO_ID")
    assert source.loc["1500000US080010002001", ["B17017_E002", "B17017_M002"]].tolist() == ["-666666666", "-222222222"]
    assert source.loc["1500000US080010001001", "B01003_M001"] == "5"


def test_only_colorado_rows_are_saved_and_later_builds_reuse_them(site, tmp_path):
    site.publish(2023)
    tool.build(2023, 2023, tmp_path / "raw", tmp_path / "one")
    saved = tmp_path / "raw" / "2023" / "colorado-acsdt5y2023-b01003.dat"
    assert [line.split("|")[0] for line in saved.read_text().splitlines()] == [
        "GEO_ID", "0400000US08", "1400000US08001000100", "1400000US08001000200",
        "1500000US080010001001", "1500000US080010002001"]
    record = json.loads(saved.with_name(saved.name + ".source.json").read_text())
    published = site.files[site.find("b01003.dat")]
    assert (record["published_bytes"], record["published_sha256"]) == (len(published), hashlib.sha256(published).hexdigest())

    site.requests.clear()
    tool.build(2023, 2023, tmp_path / "raw", tmp_path / "two")
    assert site.requests == []
    saved.write_text("damaged")
    tool.build(2023, 2023, tmp_path / "raw", tmp_path / "three")
    assert [path.rsplit("/", 1)[1] for path in site.requests] == ["acsdt5y2023-b01003.dat"]
    with pytest.raises(tool.CensusLayerError, match="already exists"):
        tool.build(2023, 2023, tmp_path / "raw", tmp_path / "three")


@pytest.mark.parametrize(("damage", "message"), [
    (lambda site: site.replace("b25044", "1500000US080010002001|", "1500000US080010009001|"), "differ in 2 IDs"),
    (lambda site: site.replace("b01003", "0400000US08|9000", "0400000US08|9001"), "published Colorado total is 9001"),
    (lambda site: site.replace("b17017", "1500000US080010001001|1200|5|2|", "1500000US080010001001|1200|5|1201|"), "larger than Tot_HH"),
    (lambda site: site.replace("b17017", "1500000US080010001001|1200|", "1500000US080010001001|1199|"), "line 1 differs"),
    (lambda site: site.replace("b11001", "1500000US080010001001|1200|", "1500000US080010001001|-5|"), "B11001 line 1 has an unexpected value"),
    (lambda site: site.replace("Table_Shells", "No vehicle available", "No car available"), "ZeroVehHH: B25044 line 3"),
    (lambda site: site.replace("Table_Shells", "C17002|8.0|1|C17002_008", "C17002|8.0|1|"), "C17002 has 7 lines, expected 8"),
    (lambda site: site.replace("sha256sum", "  co_wac", "0  co_wac"), "published checksum"),
    (lambda site: site.publish_jobs(2023, {**JOBS, "080010009001000": 1}), "1 LEHD blocks have no boundary"),
    (lambda site: site.cut_short.add(site.find("b19001")), "received"),
    (lambda site: site.status.update({site.find("c16002"): 404}), "HTTP 404; run with --list-years"),
    (lambda site: site.status.update({site.find("c16002"): 503}), "HTTP 503; try again later"),
])
def test_a_failed_check_leaves_no_output(site, tmp_path, damage, message):
    site.publish(2023)
    damage(site)
    with pytest.raises(tool.CensusLayerError, match=message):
        tool.build(2023, 2023, tmp_path / "raw", tmp_path / "out" / "result")
    assert not (tmp_path / "out").exists() or list((tmp_path / "out").iterdir()) == []
    assert not list((tmp_path / "raw").rglob("*.part"))


def test_latest_year_needs_every_source_and_never_hides_an_outage(site, capsys):
    for year in (2022, 2023, 2024):
        site.publish(year)
    # The Census Bureau answers 401 for survey files that are not released yet.
    site.status[site.find("acsdt5y2024-b17017")] = 401
    assert tool.latest_year(TABLES, jobs=True) == 2023
    assert "2024 skipped, not published yet: ACS survey" in capsys.readouterr().out
    del site.files[site.find("JT00_2023.csv.gz")]
    assert tool.latest_year(TABLES, jobs=True) == 2022
    assert tool.latest_year(TABLES, jobs=False) == 2023

    tool.main(["--list-years"])
    listed = {line.split()[0]: line.split()[2:] for line in capsys.readouterr().out.splitlines()}
    assert listed["2024"] == ["no", "yes", "yes", "no"]
    assert listed["2022"] == ["yes", "yes", "yes", "yes", "(default)"]

    site.status[site.find("acsdt5y2024-b17017")] = 503
    with pytest.raises(tool.CensusLayerError, match="HTTP 503"):
        tool.latest_year(TABLES, jobs=True)


def test_command_builds_mixed_years_that_the_local_feature_server_can_serve(site, tmp_path, capsys):
    site.publish(2022)
    site.publish(2023)
    folder = tmp_path / "out"
    tool.main(["--year", "2023", "--jobs-year", "2022", "--downloads", str(tmp_path / "raw"), "--destination", str(folder)])
    gpkg = folder / "colorado_census_acs2023_jobs2022.gpkg"
    assert json.loads(capsys.readouterr().out.split("compare every row\n")[1])["path"] == str(gpkg)
    assert set(read_dataframe(gpkg, layer="job_blocks")["Data_Year"]) == {"2022"}

    server = subprocess.Popen(
        [sys.executable, "-I", str(ROOT / "tools" / "featureserver" / "gpkg_featureserver.py"), str(gpkg), "--port", "0", "--quiet"],
        stdout=subprocess.PIPE, text=True,
    )
    try:
        address = server.stdout.readline().split("Service: ")[1].strip()
        opener = build_opener(ProxyHandler({}))
        for number, layer in enumerate(("block_groups", "job_blocks", "tracts")):
            with opener.open(f"{address}/{number}/query?f=geojson&outFields=GEOID", timeout=30) as response:
                features = json.load(response)["features"]
            assert {item["geometry"]["type"] for item in features} == {"MultiPolygon"}
            assert [item["properties"]["GEOID"] for item in features] == list(read_dataframe(gpkg, layer=layer)["GEOID"])
    finally:
        server.terminate()
        server.wait(timeout=10)

    with pytest.raises(SystemExit, match="Stopped, no results were written.*--list-years"):
        tool.main(["--year", "2021", "--downloads", str(tmp_path / "raw"), "--destination", str(tmp_path / "none")])
