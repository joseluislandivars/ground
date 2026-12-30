# Ground

Ground suggests exposed soil points from a drone digital surface model (DSM). Review the points on the map, then interpolate a digital terrain model (DTM) and calculate a canopy height model (CHM). The app runs locally in English, Spanish and Portuguese.

[Watch the 44-second walkthrough](https://joseluislandivars.github.io/field-tools/#watch-ground) · [Explore Field Tools](https://joseluislandivars.github.io/field-tools/)

![Ground showing turquoise sample points on exposed soil between crop plots, ready for review before terrain interpolation.](docs/images/ground-points.jpg)

*Ground suggested 173 points across the Athalassa trial in Cyprus. This detail shows the points over a cropped March 13, 2025 [PHENOWEX orthomosaic](https://doi.org/10.5281/zenodo.23529043) by Sajjad et al. (2026), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).*

## Map detail

Pause after zooming in to see a sharper window on compatible 8-bit RGB GeoTIFFs. The app uses the available processor and memory hints to limit the window to 1,280–2,304 pixels per side. It reads only the needed region, using a suitable overview when available. If the source blocks are too large, the overview stays visible. Zoom in further or use a tiled GeoTIFF with overviews for very large mosaics. The detail layer is for viewing only and pauses during processing.

## Run locally

Download and extract the [Ground ZIP](https://github.com/joseluislandivars/ground/releases/download/v1.2.0/ground-1.2.0.zip), or clone the repository. On Windows, double-click `Start.cmd`. On macOS or Linux, run `bash start.sh` in the extracted folder. Keep the terminal open while working. Press Ctrl+C to stop.

The first launch needs internet access to install dependencies and, if needed, Node.js 24. The app uses the loopback address, normally [127.0.0.1:4723](http://127.0.0.1:4723). Inputs and processing stay in the browser. The satellite basemap requests tiles from Esri, which can reveal the area being viewed. Hide the basemap to work without tiles.

## Make a terrain model

1. Choose a single-band DSM GeoTIFF with elevations in metres. Optionally add a matching 8-bit RGB orthomosaic GeoTIFF to help screen vegetation. Try the simulated files in [public/sample](public/sample) first.
2. Select **Find ground points**. Look for exposed soil throughout the field and along its edges. Click a suspect point to remove it or click exposed soil to add a DSM sample. Use **Undo** to reverse an edit. Aim for at least 30 well-distributed points. Under closed canopy, a DSM alone can mistake a flat patch of vegetation for soil. Use aligned RGB when available and review interior points before interpolating.
3. If Ground detects raised beds, it shows the estimated spacing and height automatically. If it detects rows but cannot estimate the bed height, it warns you and keeps ordinary point interpolation. Select **Interpolate DTM**. Check coverage, look for gaps and review negative heights. Choose **Review points** to adjust the samples and interpolate again.
4. Save the terrain and canopy height GeoTIFFs or export the points as WGS84 GeoJSON with elevation in `elev_m`.

Use north-up, pixel-is-area rasters in the same UTM CRS (WGS 84 north or south, or NAD83 north). RGB pixel size can differ. Confirm vertical units and image alignment before processing. Large files may exceed browser memory.

## Method and limits

A worker samples up to 1,800 pixels along the longest side for detection. It divides the scene into cells with a nominal size of 3 m or the longest ground dimension divided by 85, whichever is greater. RGB screening excludes dark, green and blue-dominant pixels. At least 75% of a candidate's 3 × 3 neighborhood must pass the screen and agree in elevation within 8 cm. Ground favors the 15th percentile of eligible DSM elevations in either mode. The optional orthomosaic only screens candidates and provides a visual check. Changing the eligible points can change the surface. Given the same reviewed points, the interpolation is identical. It balances elevation with spatial coverage, favors perimeter samples at the edges, and rejects local elevation outliers. These thresholds are local design choices.

Ground triangulates the reviewed points in projected coordinates and linearly interpolates elevation at each native DSM pixel center. Ground groups samples connected by a chain of triangle edges no longer than four nominal cell widths each. It keeps each triangle whose three vertices belong to the same group. This lets the surface span a planted block when nearby samples connect around it along the alleys. Triangles between disconnected groups are omitted. Wide spans can smooth over real terrain changes, even across a concave field edge. Check those areas against exposed soil and add points where possible. Missing DSM cells and unsupported areas remain NoData (−9999). Both Float32 GeoTIFFs retain the DSM grid and CRS. CHM equals DSM minus DTM, including negative differences. Coverage uses valid DSM pixels as the denominator. The negative fraction uses covered pixels.

**Local processing.** Ground divides full-resolution interpolation and compression into horizontal strips. It selects one to four workers using browser CPU and memory estimates and the size of TIFF blocks. It places each strip at its original row and retries failed or unresponsive helpers’ work locally. The strip budget excludes previews and compressed outputs. Very large files can still exceed browser memory.

### Automatic raised beds

Ground estimates a dominant row direction from DSM slopes on the detection grid. It looks for repeating cross-row slopes roughly 0.45–2.4 m apart with at least eight samples per cycle. Within a window about three rows wide, it locates crests and furrows using the local phase of the repeating slope. Areas without a clear signal receive little or no correction.

To estimate height, Ground looks for gently rounded cross sections with two lower furrows and sloping shoulders. It requires at least 30 candidate crests across 12 or more spatial cells, covering at least 2% of the inspected profiles. It uses the median rise in short gaps between taller plants when enough are visible, otherwise the median of the accepted profiles. These are local heuristics. The optional RGB image does not supply any bed measurements.

Ground subtracts the estimated relief at each reviewed point, triangulates the underlying surface, then restores the rounded profile at each supported DSM pixel. This preserves the original point elevations and avoids adding a bed twice. The GeoJSON always contains the measured elevations.

The model assumes a dominant spacing and one representative height. Separate fields with different bed systems before processing. Short, rounded vegetation can resemble beds, and dense canopy can hide them. Standing water, shadows, ditches and steep slopes can also produce false ground points. Compare the crests with a bare-soil flight after bed formation when available. Check against surveyed elevations before relying on small height differences.

## Research and sources

### Papers and books

- Landivar Scott, J. L., Reyes, E. J., Ramos, J. U., Bhandari, M., Landivar, J. A., & Gaona, F. M. (2026). [Unmanned Aircraft Systems (UAS) Manual. A Guide to Collecting and Processing UAS Data for Agriculture Applications](https://search.worldcat.org/search?q=bn%3A9798234008572). Texas A&M AgriLife Research and Extension Center, Corpus Christi. SCSC-PU-253, April revision, §5.8, pp. 54–55. ISBN 979-8-234-00857-2.
  Ground adapts the manual's point distribution, DSM sampling, TIN interpolation, matching grid and canopy height workflow. Automatic point selection and the connectivity rule were developed for this app.

### Data and software

- Sajjad, N., Kamilaris, A., Pallides, A., & Padubidri, C. (2026). [UAV-LiDAR Dataset for High-Throughput Phenotyping of Triticale and Durum Wheat Genotypes in Athalassa, Cyprus (2024–2025)](https://doi.org/10.5281/zenodo.23529043). Zenodo, record 23529043. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  For a development check, the March 13 RGB image was clipped with a 2 m margin and the DSM and supplied DTM were bilinearly resampled to its 1.06 cm grid. Across 80 plot polygons, mean terrain differences from the supplied DTM were −0.117 m with RGB and −0.078 m with DSM alone. This comparison does not establish independent accuracy. The preview and walkthrough show Ground’s point overlay on the cropped RGB image. The walkthrough also shows terrain and canopy heights generated in Ground. The source rasters and reference polygons are excluded from this repository. The bundled samples are synthetic.
- Landivar Scott, J. L. (2026). [Trace](https://github.com/joseluislandivars/trace/tree/9c92c6f87461200ed14f17cf8bd6cc512c10d904). GitHub, revision 9c92c6f, MIT.
  Ground adapts the launcher, map controls, visual styling and raster preview reader.
- Agafonkin, V., & Mapbox contributors (2026). [Delaunator](https://github.com/mapbox/delaunator), v5.1.0. Mapbox, ISC.
  Delaunator supplies triangle indices. Ground groups connected samples, filters triangles and interpolates elevations using barycentric coordinates.
- Schindler, F., & contributors. [GeoTIFF.js](https://github.com/geotiffjs/geotiff.js), v3.0.5. GitHub, MIT.
  Reads georeferencing, preview samples and full-resolution DSM strips. Ground writes the output rasters.
- MapLibre contributors. [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js), v6.20.0. MapLibre, BSD-3-Clause.
  Displays the imagery and editable points over [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9). Basemap tiles are for orientation only.

## How to cite

Landivar Scott, J. L. (2026). [Ground](https://github.com/joseluislandivars/ground/releases/tag/v1.2.0) (v1.2.0) [Computer software].

## Checks

Run `npm run lint`, `npm test` and `npm run build`. With Ground running, install Chromium using `npx playwright install chromium` and run `npm run test:sample` to exercise the bundled files, point editing, interpolation and downloads.
