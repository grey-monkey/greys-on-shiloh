# GREYSON SHILOH

An interactive planting map and field record for a one-acre food forest.

## Website

[greysonshiloh.com](https://greysonshiloh.com)

Open `index.html` in a browser to use the map locally. No installation or build step is required.

The map supports individual plant selection, grouped planting records, seasonal browsing, aerial imagery by year, and reference information. In edit mode, export changes to keep a saved copy.

## Files

| Path | Contents |
| --- | --- |
| `index.html` | Page structure |
| `css/site.css` | Styles |
| `js/data.js` | Map data: property geometry, plant records, plant profiles and photo credits |
| `js/app.js` | Map drawing, search, plant details and the map editor |
| `js/polygon-clipping.min.js` | Polygon library used to draw overlapping shapes (MIT license) |
| `images/plants/` | Plant reference photos, sized for the details panel |
| `images/aerials/` | Aerial imagery, one file per year, loaded only in Aerial view |
| `archive/edit-history.json` | Earlier positions, placement batches and measurement notes; the site does not load it |
| `sw.js`, `manifest.webmanifest` | Offline support and home-screen install |

## Updating

- **Plants and positions** are in `js/data.js`. Each mapped item is one entry in `features`; each kind of plant has one entry in `plantProfiles`, keyed by `"name|cultivar"`. The plant list in Explore and the Features list in edit mode are built from this data, so adding a plant needs no HTML changes.
- **Search** matches a plant's common name, cultivar and scientific name. Other names to match go in the profile's `searchAliases`, such as `"crape myrtle"`.
- **Legacy plants** (supplier `"Legacy"`, already growing before planting records began) are listed separately in planting history, each with its `locationLabel`.
- **Mature size** is a profile's `matureSize`: `heightFt` and `spreadFt` as `[min, max]` ranges, a `basis` (`natural spread`, `clump spread` or `recommended spacing`), a `source` and a `note`. With Mature size switched on under Map view, each plant gets a circle of the top of its spread range; vines with `recommended spacing` get a dashed circle of the minimum spacing. Plants without `matureSize` get no circle.
- **Pollination** is a profile's `pollination`: a `requirement` (`none`, `self-fertile`, `partly self-fertile`, `needs partner`, `unknown` or `not applicable`), and for plants that need or benefit from a partner, `partnerKeys` (profile keys that can pollinate it), `partnerRule` (shown as text), and `maxDistanceFt` when a source gives one. The Pollination check finds the nearest mapped partner for each of those plants: a green ring means one is within the distance, a red dashed ring means none is.
- Mature size and pollination values come from the linked sources, which appear under each plant's References. Where sources disagree, the `note` says so.
- **Photos** go in `images/plants/`, with an entry in `plantPhotos` whose `src` points to the file. About 900 px on the short side is plenty for the details panel.
- **Build number:** after changing any file, raise the number in `index.html` in both places: the `map-build` meta tag and the `?v=` on the stylesheet and script links. Browsers then load the new files instead of cached copies. Also set `revision` in `js/data.js` and `VERSION` in `sw.js` to match; exported edit files are named with the revision, and phones pick up a new offline copy when `VERSION` changes.

## Offline use

`sw.js` is a service worker. On greysonshiloh.com it saves the page, code and data, so the map opens without a signal, and it keeps each photo and aerial once viewed. The **Offline** panel in Explore saves all photos and aerials at once (about 8 MB). On a phone, adding the site to the home screen opens it like an app (`manifest.webmanifest`, icons in `images/`).

Saved photos are reused by file name, so give a replaced photo a new file name. Offline saving does not apply when `index.html` is opened from disk.

## Publishing

The site is served through GitHub Pages from `main`. Keep `CNAME`, which preserves the custom domain, and `.nojekyll` for direct static publishing. Verify the Pages deployment and live site after updates.

Plant image credits and references are included within the website. Original image licenses continue to apply.
