# Design — Soft Instrument Surfaces

The September 2026 reference direction pairs rounded, softly lit panels with
quiet labels and large, light numerals. The supplied music-library and health
instrument references guide rounded form, shallow relief and quiet typography. The interface now
uses warm neutral materials and a single sage-green accent with deliberate inlays,
following the user-supplied sage/olive/ivory photograph. Airport
terminal signs and security-zone decoration are retired.

## Invariants

- Preserve light/dark theme selection and map geometry. Use warm ivory, gray olive and
  olive-charcoal UI surfaces; softly lit identity plates sit above the neutral sidebar
  backdrop. Layer separation comes from luminance, fine rims and shallow shadows.
- Keep Figtree for controls, airport codes and numeric readings. Here place
  names use Lora 500 with Noto Serif SC / Songti SC for Chinese. Numeric
  readings use tabular figures.
- Keep the map first: desktop sidebars retain their allocated width; rounded
  groups sit within that column and do not cover additional geography.
- Preserve routes, data contracts, real-time updates and click paths.
- ADSBao is not a commercial product; do not introduce marketing sections.

## Surface construction

`src/soft-surfaces.css` owns the current interface geometry and material and is
loaded after the foundational styles. Reuse its tokens rather than inventing
another card treatment.

- Major identities and instrument groups use a 24px outer radius, 12px column
  insets and 12–18px gaps. Inner controls use 14–18px radii; icon tiles use
  10–13px radii. Tiny status icons may sit in circular wells.
- Use a fine upper rim and a broad, low-opacity shadow to suggest shallow
  elevation. Dark surfaces use a restrained olive-charcoal sheen. Never add colored
  glows, large accent-colored backgrounds, or full-screen blur.
- Group related readings within one surface. Do not put every label in a card.
- Replace continuous vertical rails with small icon or identifier tiles. The
  36px rail primitive remains available for dense secondary content, but the
  main identity and metric layout no longer requires a 48px reading axis.
- Glass-to-solid panels (`.glass-solid`): focus cards and the desktop airport
  header island are a solid `--soft-paper` plate at the top that turns into
  clear, refracting Glisse glass at the bottom. Identity text sits on the
  solid part; chips and glass buttons sit on the glass part with a denser
  chip fill. Home cards repeat the gradient without refraction. Keep these
  panels under Glisse's 80,000 px² bend limit; larger glass only frosts, as
  every glass does in Safari and the iOS PWA. Dropdown menus use the same
  glass the other way round: a clear lip on the trigger's side (top when the
  menu drops down, bottom when it opens up) that turns solid before the first
  option, so every option and the selected-option lens sit on the solid part.
  To hold 60 fps the bend pauses while the map pans or zooms, only one panel
  bends at a time (an open dropdown wins over every panel, and an open focus
  card wins over the header), and a device that drops frames while bending
  keeps the frost for the session.
- Search fields read as recessed rounded controls. Settings form compact
  groups with quiet separators. Every interactive element retains visible
  keyboard focus and its existing selected/expanded state.

## Identity and color

Use one sage hue with three material roles: readable ink (`--soft-accent`,
`#4e654d` light / `#b5c6a4` dark), a solid small inlay with contrasting glyph
(`--soft-accent-inlay` / `--soft-accent-on-inlay`), and a mixed wash
(`--soft-accent-wash`). See [the reference study](docs/design/sage-color-study.md).
Identity codes, medallions, directory code tiles and selected readings establish
a recurring color hierarchy. Existing temperature scales may carry the same ink. Keep Track's marker, focus and the focal-airport
edge. Never use sage as a full panel fill, provider strip or colored glow;
ordinary action buttons retain neutral materials.

- Identities use neutral plates, subtle directional light, green identifiers
  and small sage icon inlays. Directory code wells use a lighter tint.
- Provider links use quiet monochrome marks with contrast in both themes.
- Map land uses warm paper, water uses gray sage and dark geography uses
  olive charcoal. Aircraft retain strong contrasting ink; selected aircraft
  and traces use sage alongside their existing rings and labels.
- Active readings use a sage wash, rim, icon inlay and underline, with their
  existing pressed state. Hover must preserve selection. Active filter icon
  wells repeat the tint; ordinary controls remain neutral.
- Loading and successful asynchronous states use neutral dots; unavailable
  states use a high-contrast neutral outline with the existing status label, so
  brand green never reads as a successful result for unavailable data.
- Identity photographs retain their real content and grayscale treatment. Map colors
  are authored in `mapTileLanguageModel.ts`, shared by Standard and Terrain;
  do not flatten geographic layers with a canvas grayscale filter.

Airport codes and callsigns lead; location and full names follow. Do not
truncate away the main identifier just to fit an icon. Page endings use ordinary
spacing with clearance for the mobile dock, without decorative boundary text.

## Typography and lists

- Large readouts use light weight, tight tracking and tabular numerals. Units
  are smaller and sit on the same baseline; clock and long weather readings
  use a slightly smaller size to fit narrow desktop columns.
- Labels are quieter, but remain readable. Icons sit beside labels rather
  than occupying full-height colored bands.
- The airport directory uses visible topic headings, rounded code tiles and
  fine separators within each group. Long names wrap without colliding with
  trailing navigation indicators.
- Nearby traffic remains dense and virtualized. Keep its exact row height
  unless the virtualizer measurement contract is updated with it.
- Preview cards and floating toolbars share the soft rim and curvature. The
  map labels use corresponding ivory/olive plates and readable ink.

## Motion and accessibility

- Retain short, state-driven icon motion. Do not animate whole reading surfaces
  on every data refresh or add a delay before information can be read.
- Respect reduced motion and reduced transparency. No new continuous effects.
- Selection is indicated by structure as well as color. Keep labels, units,
  keyboard access and focus rings present.
- One option chosen among several (tab rows, segmented controls, the sidebar
  view grid, single-choice dropdowns, base-map rows) sits under a clear Glisse
  lens (`GlassLens`) with no outline and no fill of its own. Its bend and
  dispersion mark the selection, and it slides on Glisse's spring. Glisse
  refraction stays off page-wide; only these lenses and the glass-to-solid
  panels opt back in.
- Loading surfaces mirror the rounded identity and metric-group geometry.

## Visual review

Review Home, an airport, a tracked flight, weather, filters and a map preview:

1. Check both themes in a real browser, including a narrow mobile viewport.
2. Verify column/map bounds, no horizontal overflow and readable long values.
3. Exercise search, view switching, unit toggles, selection and settings.
4. Check focus visibility and reduced-motion behavior.
5. Confirm neutral identity/provider surfaces and the identity/selection/data
   hierarchy of one accent; flight-rule severity and missing data stay neutral.
6. Run a current production build and inspect the changed CSS for duplicated
   rules, unsupported selectors and unnecessary visual machinery.

## Page and PWA edge

`--app-page-chrome-bg` resolves to `--soft-column` in both themes. HTML, body,
mobile detail panels and the runtime theme-color meta share that opaque color.
The manifest launch background uses the light value. A 56px mobile map edge
fade begins at the same color and recedes into geography; it never intercepts
pointer input. Keep this alignment on theme changes and SPA navigation.
Verify native iOS chrome separately from desktop responsive emulation.
