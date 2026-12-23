# Census layers for the walkshed index

Purpose: Explains the script that downloads, checks and combines the Census data the walkshed index will use.
Status: Current. The project lead has not yet approved the fields for scoring.
Read when: Building the Census layers, choosing data years, or changing which Census counts are kept.
Skip when: Working on the walking network, or on browser code that does not use Census data.

One command downloads the public Census files and writes one GeoPackage for Colorado with three polygon layers:

| Layer | One row per | Counts | Source |
|---|---|---|---|
| `block_groups` | Census block group | People and households | American Community Survey (ACS), five-year estimates |
| `tracts` | Census tract | Households and people with a disability | ACS, five-year estimates |
| `job_blocks` | 2020 Census block with at least one job | Jobs | LEHD Origin-Destination Employment Statistics (LODES 8) |

The layers hold counts, not percentages or scores. The app does not read them yet.

## Run it

Set up the [pipeline environment](environment-win-py312.md) once. Then, from the repository root:

```powershell
& .\.venv\Scripts\python.exe pipeline\tools\build_census_layers.py
```

No Census API key is needed. The first run for a year reads about 1.2 GB and keeps about 160 MB in `data/raw/census-layers/<year>/`. Later runs reuse those files. Each run writes a new folder in `data/generated/census-layers/` and prints its path. Git ignores both locations.

If a check fails, the script says why and writes no results.

## Choose the years

By default the script uses the newest year that ACS, the boundaries and LEHD have all published. To see what is available:

```powershell
& .\.venv\Scripts\python.exe pipeline\tools\build_census_layers.py --list-years
```

| Option | Use |
|---|---|
| `--year 2022` | Use this year for every source. An ACS year ends a five-year period, so 2022 means 2018–2022. The earliest is 2021. |
| `--jobs-year 2023` | Use another year for jobs only, for example when LEHD is a year behind ACS. |
| `--refresh` | Download every file again. |
| `--downloads`, `--destination` | Use other folders. The destination must not exist yet. |

To compare years, run the command once for each year. The years appear in the file name, in the `Data_Year` column and in `build-report.json`.

## Index fields

These are the counts for the index, and the totals that go with them. They follow the CDOT Walkshed Index Tool user guide, except that limited English and disability count people, not households. [`census-layers.toml`](config/census-layers.toml) holds the exact definitions.

| Layer | Field | Counts | Table and lines |
|---|---|---|---|
| `block_groups` | `Tot_Pop` | People | B01003 line 1 |
| `block_groups` | `Tot_HH` | Households | B11001 line 1 |
| `block_groups` | `Min_Pop` | People other than White alone, not Hispanic or Latino | B03002 lines 4–9 and 12 |
| `block_groups` | `Pop_5Plus` | People 5 and over, the total for `LEP_Pop` | B16004 line 1 |
| `block_groups` | `LEP_Pop` | People 5 and over who speak English less than very well | B16004 lines 6–8, 11–13, 16–18, 21–23, 28–30, 33–35, 38–40, 43–45, 50–52, 55–57, 60–62 and 65–67 |
| `block_groups` | `Und_18_Pop` | People under 18 | B01001 lines 3–6 and 27–30 |
| `block_groups` | `F65_Plus_Pop` | People 65 and over | B01001 lines 20–25 and 44–49 |
| `block_groups` | `LowIncHH` | Households with income below the poverty line | B17017 line 2 |
| `block_groups` | `ZeroVehHH` | Households with no vehicle | B25044 lines 3 and 10 |
| `tracts` | `Pop_Civilian` | Civilians living outside institutions, the total for `Disabled_Pop` | B18101 line 1 |
| `tracts` | `Disabled_Pop` | People with a disability | B18101 lines 4, 7, 10, 13, 16, 19, 23, 26, 29, 32, 35 and 38 |
| `job_blocks` | `Jobs` | Jobs by place of work | LODES workplace file, `C000` |

The user guide says "over 65". ACS age groups start at 65, so people aged 65 are included.

### Where the user guide and decision 0013 differ

The user guide and [decision 0013](../docs/decisions/0013-census-indicator-definitions-and-deferred-methods.md) define three indicators differently. The layers store both counts.

| Indicator | Index field | Also stored |
|---|---|---|
| Low income | User guide: `LowIncHH`, households below the poverty line, of `Tot_HH` | Decision 0013: `Pop_Under_200Pov`, people below 200% of the poverty line, of `Pop_PovStatus` |
| Limited English | Decision 0013: `LEP_Pop`, people 5 and over who speak English less than very well, of `Pop_5Plus` | User guide: `LEP_HH`, limited English-speaking households, of `Tot_HH` |
| Disability | Decision 0013: `Disabled_Pop`, people with a disability, of `Pop_Civilian` | User guide: `Disabled_HH`, households with at least one person with a disability, of `Tot_HH` in `tracts` |

Counting people for limited English and disability also matches the results of the original tool. Low income still differs from decision 0013. This script does not change that decision, and the project lead has not yet approved what is scored.

Decision 0013 defines percentages, while the original tool scores the counts themselves. The layers hold the counts and their totals, so either can be calculated.

Minority population, people 65 and over, and zero-vehicle households count the same groups in both. Decision 0013 does not cover people under 18 or jobs. Its population density can be calculated from `Tot_Pop` and `ALAND`.

### Other fields

- `Pop_Under_50Pov` to `Pop_Under_200Pov`: people below 50, 100, 125, 150, 185 and 200% of the poverty line.
- `HH_Under_10K` to `HH_Under_200K`: households below each ACS income step, in dollars of the last ACS year.
- `Area_SqFt`: full polygon area in square feet, measured in EPSG:26913.
- `ALAND`, `AWATER`: land and water area published by the Census Bureau, in square metres.

## Using the counts

- Method A1 in the [allocation specification](spatial-allocation-spec.md) estimates a count inside a walkshed: multiply the count by the overlapping area divided by `Area_SqFt`. Measure the overlap in EPSG:26913 too. The method is still experimental.
- For a percentage, add the counts first, then divide by the matching total. The `share_of` column in `field-dictionary.csv` names the total for each field.
- An empty count means the Census Bureau published no usable estimate. Do not read it as zero.
- `job_blocks` leaves out blocks with no jobs. Colorado land that no job block covers has zero jobs in the LEHD file.

## What the script checks

- The line labels and number of lines in the chosen year's tables match the field definitions.
- Every block group and tract has one row in each table and one polygon, and every job block has one polygon.
- Each count adds up to the published Colorado total. An area with an empty count is reported.
- Each table's own total equals the total stored for that layer, and no part is larger than its total.
- The jobs file matches the checksum published with it.
- After writing, the GeoPackage is reopened and every value and shape is compared.

## Results

| File | Content |
|---|---|
| `colorado_census_acs<year>_jobs<year>.gpkg` | The three layers, in EPSG:4326 (about 120 MB) |
| `field-dictionary.csv` | Meaning, unit, source table and lines of every field |
| `source-values-block_groups.csv`, `source-values-tracts.csv` | The published estimates and margins of error behind the ACS fields |
| `build-report.json` | Years, totals, checks, file hashes, download addresses and dates, and the credit line |

## View or publish the layers

Open the GeoPackage in ArcGIS Pro or QGIS. To serve it to a local copy of the app, use the [local FeatureServer](../tools/featureserver/README.md):

```powershell
py -3 tools\featureserver\gpkg_featureserver.py "data\generated\census-layers\FOLDER\FILE.gpkg" --port 8087
```

It lists `block_groups` as layer 0, `job_blocks` as layer 1 and `tracts` as layer 2.

Publishing to ArcGIS Online has not been tested, and needs approval. Esri documents [publishing a hosted feature layer from a GeoPackage](https://doc.arcgis.com/en/arcgis-online/manage-data/publish-features.htm), with one layer for each table. Two points matter for the app:

- Find layers by name. Their numbers can differ from the local server.
- ArcGIS Online stores shapes in Web Mercator. Keep using `Area_SqFt`, not the area field the service adds.

## When a new year is published

1. Run `--list-years`. A year is usable when every source says yes.
2. Run the build and compare the totals in `build-report.json` with the previous year.
3. If the script reports that a table differs from the definitions, compare the new table layout with [`census-layers.toml`](config/census-layers.toml). Correct the lines, raise its `version`, and update the tests.

LODES 8 uses 2020 Census blocks. A later LODES version, or 2030 blocks, needs a change to the script.

## Sources and credit

| Source | Location |
|---|---|
| ACS five-year table-based summary files | <https://www2.census.gov/programs-surveys/acs/summary_file/> |
| TIGER/Line block group, tract and block boundaries | <https://www2.census.gov/geo/tiger/> |
| LEHD LODES 8 Colorado workplace file, all jobs | <https://lehd.ces.census.gov/data/lodes/LODES8/co/wac/> |

These are works of the United States Government, so they have no copyright and no share-alike terms. The Census Bureau asks to be cited as the source; `build-report.json` has a credit line with the years. TIGER/Line® is a registered trademark of the Census Bureau and cannot be used in the name of a commercial product. The Census Bureau asks anyone who republishes the boundaries to say so in a visible place ([2024 TIGER/Line documentation](https://www2.census.gov/geo/pdfs/maps-data/data/tiger/tgrshp2024/TGRSHP2024_TechDoc.pdf), chapter 1).

## Known limits

- ACS counts are sample estimates, and block-group margins of error can be large. No error is calculated for combined or area-weighted counts.
- LEHD counts jobs covered by unemployment insurance, and federal jobs, from April to June. The data are partly synthetic, so a single block is approximate.
- The files cover Colorado only. A walkshed that crosses the state line is missing the part outside.
- The layers have not been reviewed in a GIS viewer.
