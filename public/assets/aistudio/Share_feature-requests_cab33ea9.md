# Feature Requests — `fichero studio` (Fabric adapter)

> Companion to `leveled-up-prompt.md`. These are **net-new** ideas beyond the correctness
> fixes (§1) and the high-value enhancements (§2) already specified, and beyond the
> existing `audit/plan-fabric-enhancements.md` tiers. Each is grounded in a real capability
> of the FICHERO_6181 or a real gap in the current editor. Prioritized P0–P3 with the
> reason it ships.

---

## P0 — the ones that make the tool actually useful for the real job

### FR-1 · Print-density (darkness) control + per-job render match
**Grounding**: the head supports `10 FF 10 00 <d>` (density/burn level), and the editor's
`engine.py` preview currently assumes a hardcoded threshold. A label that looks right on a
phone at 100% often prints too faint on coated stock, or too dark/blobby on cheap receipt
roll — and the user has **no idea why** because the preview is always one fixed tone.

- Add a **density slider** (e.g. 1–10, the device's range) in the print area.
- Pass `density` through `/api/print` → bridge → `SET_DENSITY` before the raster.
- **Render-match**: `engine.py`'s threshold dithering should accept a density hint so the
  `#ink` preview *approximates* the burn level (threshold curve shifts; Floyd gain). The
  preview stays WYSIWYG relative to the actual head output.
- **Why P0**: this is the #1 physical output mismatch a thermal printer user hits, and it's
  fully within the already-reverse-engineered protocol.

### FR-2 · Serial / counter / timestamp variable fields ("smart text")
**Grounding**: the printer exposes an SN query (`10 FF 20 F2`) and this is a **label
printer** — the single most common real-world need is sequential numbering (batch #0001,
#0002, …) and date/time stamps on each printed label.

- Add a `"kind": "counter"` (or `"var"`) text subclass: the element stores a template like
  `{serial}` / `{n}` / `{date}` / `{time}`.
- Inspector shows: start value, increment, zero-pad width, prefix/suffix, and a live preview.
- On `/api/print`, the scene is stamped per-copy (`copies: 10` → ten labels, each with
  `{n}` advanced), and `{serial}` resolves from the queried device SN.
- **Why P0**: turns a "design tool" into a "label *machine*"; without it, sequential labels
  require hand-editing the number and re-printing between every single label.

### FR-3 · Live printer status / battery in the editor (not just the bridge)
**Grounding**: `10 FF 50 F1` (battery), `10 FF 70` (info), `10 FF 20 F1` (version), shut-time
are all queryable and already polled before a job by the app.

- Surface a **real status pill** in the studio (battery %, online/offline, last error) by
  polling `/api/printer` on an interval, not only when the user clicks.
- Warn *before* print when the battery is below a threshold or the device is unreachable
  ("printer out of range — how a job fails is now pre-empted").
- **Why P0**: the current pill says "checking…" and never updates; a user printing away from
  the Mac has zero feedback until a job silently fails.

---

## P1 — high value, small to medium effort

### FR-4 · N-up / multi-label layout on one sheet
**Grounding**: the head is 50 mm wide but the common roll is 16 mm; you can fit several
narrow labels side-by-side but the editor only ever renders one label.

- Add an **N-up mode**: pick a tile size (e.g. 16×25 mm), a grid (1×1 / 2×2 / rows×cols),
  and render the *same* scene repeated into each tile, with a gutter.
- `/api/preview` and `/api/print` emit the composed raster; print uses the same single
  `GS v 0` block. Include an optional **cut line** (dashed) between tiles.
- **Why P1**: saves a full re-tooling pass when the user wants to bang out a sheet of address
  labels instead of one big label. No protocol risk (still one raster).

### FR-5 · Undo/redo **history panel** with scene diff preview
**Grounding**: undo exists (Tier 0.1) but is a blind LIFO; there is no visibility.

- Add a history drawer listing snapshots (with a small 1-bit thumbnail per entry, reusing the
  scene-hash preview cache) and click-to-restore any entry.
- Branch-safe: the current `redo` stack is LIFO and gets clobbered; a **tree** of snapshots
  (or at least a non-clobbering list) is far more forgiving for non-linear editing.
- **Why P1**: the studio is touch-first; a blind Ctrl+Z stack costs work when you overshoot.

### FR-6 · Alignment **ruler + mm readout** while dragging (live dimension feedback)
**Grounding**: the plan's Tier 3 mentions rulers, but the highest-leverage version is a
**live readout**.

- Show a floating `W × H` and `x, y` (mm) tooltip next to the selection during
  `object:moving`/`object:scaling`/`object:rotating`, plus center-cross and edge distances to
  the nearest neighbor (ties into the §2.1 alignment guides).
- **Why P1**: "is this 2 mm from the edge?" is the exact question a layout tool should answer
  without a calculator; mm is the unit the printer actually burns.

### FR-7 · Print **preview confirmation modal** (the "burn review")
**Grounding**: `/api/print` is irreversible (paper + a physical device); the current flow
goes straight from a tap to a burned label.

- Before sending, show a full-resolution 1-bit preview (the *actual* raster, not the scaled
  `#ink` layer), the dot dimensions (`1648 × 1327 dots`), copies, and — if FR-2/FR-3 are
  wired — the stamped values and battery.
- One explicit **Print** confirm. Reuse the existing `preview_png` output at native
  resolution.
- **Why P1**: prevents the most expensive mistake (wrong label burned N times) with UI that
  already exists server-side.

---

## P2 — quality-of-life and polish

### FR-8 · Keyboard/gesture **duplicate-drag** (Alt/Option-drag to clone)
**Grounding**: the plan has Duplicate buttons; the canvas idiom is drag-with-modifier.

- `Alt`/`Option`+drag duplicates the selected element(s) at the drop point (Fabric clones the
  object(s), appends the scene element(s), snapshots once). Touch equivalent: a
  "duplicate" handle in the corner toolbar (Tier 0.6).
- **Why P2**: removes a round-trip to the inspector for the most common layout action.

### FR-9 · **Favorite / preset snippets** (user's own mini-catalogue)
**Grounding**: the vendor catalogue exists but is read-only; users build their own recurring
elements (an address block, a logo+barcode combo).

- Add "Save as snippet" on any selection → stored client-side (localStorage) → a "My
  snippets" tab next to Add that inserts the saved element(s).
- **Why P2**: the real asset of a label tool is the user's *own* repeatable blocks, more than
  the vendor's 1722 templates.

### FR-10 · **Long-press context menu** parity + **tap-drag lock**
**Grounding**: app.js already has a `contextmenu`/long-press menu; Fabric's `upper-canvas`
  does not emit it by default (Tier 3 note).

- Implement `mouse:down` + timer long-press → the same element menu (duplicate/centre/front/
  back/delete), plus a **two-finger drag to pan** and a "lock canvas movement while an
  element is selected" toggle to prevent accidental nudges on a phone.
- **Why P2**: phone-first ergonomics; single-finger drag of a 4.5 mm element on a 6 px/mm
  canvas already misfires.

### FR-11 · **Print-speed** control (feed rate)
**Grounding**: `10 FF 40` (speed) is queryable/settable.

- Expose a print-speed setting; slower = darker/longer head dwell, faster = lighter. Pairs
  naturally with FR-1 (density) on one "Print quality" card.
- Note the interaction with density and surface it as hints ("slow + high density may bleed").
- **Why P2**: cheap (protocol known), and it's the other half of the quality knob users ask
  for when density alone doesn't fix a faint or smeared print.

---

## P3 — nice-to-have / larger efforts (flag before starting)

### FR-12 · **Image auto-dither preview** in the editor (not just the placeholder box)
**Grounding**: `engine.py` already dithers images (threshold/Floyd) but the Fabric prototype
only shows a dashed placeholder for image elements — so a photo looks *wrong* on screen
(anti-aliased full-tone) vs. *right* on paper (1-bit dithered).

- Render a dithered thumbnail (call `/api/preview` on the image element in isolation or
  client-side Floyd) into the placeholder so the user sees the *actual* burn appearance
  before committing.
- **Why P3**: higher effort (needs a per-element render path or a JS dither), but it's the
  single biggest WYSIWYG gap for photo labels.

### FR-13 · **Cross-label copy/paste clipboard** (between projects/tabs)
**Grounding**: Fabric's clipboard is per-canvas; the real need is "copy this address block
  from project A into project B".

- A shared JSON clipboard (`scene.elements` fragments) with a paste that staples onto the
  current canvas, offset by +1 mm. Bridge to the OS clipboard where possible.
- **Why P3**: the plan lists it as Tier 2.6; the distinguishing value is *cross-project*
  persistence, which needs a small client store.

### FR-14 · **Print-job queue / repeat-last** with per-job density & copies memory
**Grounding**: `/api/jobs` already tracks history; the bridge serializes jobs through
  `io_lock`.

- A "repeat last" one-tap that re-sends the exact prior scene + settings, and a small queue
  so multiple labels can be staged and printed in sequence without UI babysitting.
- **Why P3**: nice for run-of-N printing; overlaps with FR-2's per-copy stamping.

### FR-15 · **Firmware/hardware info card** (SN / version / density / battery history)
**Grounding**: `10 FF 20 F0/F1/F2`, `10 FF 13`, `10 FF 50 F1` are all already decoded.

- A "⚙ Printer" flyout showing model, firmware version, serial, current density, shut-time,
  and a battery sparkline over the session.
- **Why P3**: diagnostic gold for the RE-hardware user, and it makes the *tool* feel
  trustworthy; but it's informational, not a print-path feature.

---

## The image-editing toolbar (vendor parity) — the "big image" tools

> **Context**: the vendor app (`com.lj.fichero`) ships an image-editing toolbar when you tap
> a placed image — **Crop · Adjust · Rotate · Text · Filter · Divide · Eraser** (plus a
> Sticker tool we deliberately skip — see note below). Our studio has **none** of these:
> today an image is dropped, fit/scaled/centred by `engine.py::_place_image`, and dithered —
> that's it. `audit/audit-web-editor-options.md` already flags this exact gap (*"the studio
> has no bitmap editing today"*). The tools below close it, with **Divide** as the headline
> because it's the only one that lets the user beat the 50 mm / 1648-dot hard head width.
>
> **Sticker is out of scope** for this pass — the sticker catalogue (66 packs) exists and
> placing a PNG is trivially an image element, but a searchable/sticker picker on the canvas
> is new UI and orthogonal to *editing* a bitmap. Revisit separately; do not bundle it here.

### FR-16 · Shared image-preview contract (all tools ride on this) ⚙️
**Grounding**: every tool below edits pixels; if each invents its own preview, the `#ink`
layer diverges from the paper and we re-introduce the exact bug §1 exists to prevent.

- **One preview path**: every image edit (crop/rotate/adjust/filter/eraser/text/divide)
  flows through `engine.py` and surfaces in `/api/preview` — **never** a second
  client-side render of the bitmap.
- `/api/preview` must show the **dithered 1-bit result** (`to_bitmap` output), not the
  greyscale source, so "what you see" is "what the head burns" — including after Crop /
  Rotate / Adjust / Filter / Eraser.
- Each tool updates the preview **live but debounced** (reuse the §2.7 `AbortController` +
  `previewSeq` guard; a slider drag must not fire a fetch per frame).
- Add a **per-image isolated preview** where useful (a tool's before/after), but the
  placing pipeline and the final `#ink` preview share the same `engine.py` code path.
- **Why this ships**: it's not a feature, it's the invariant that makes FR-17…FR-22 safe to
  ship at all — WYSIWYG is the product, and images are where divergence hurts most.

### FR-17 · **Divide / tile-print** (split an image into N parts, stitch into one big result) ⭐
**Grounding**: the head is **hard-capped at 50 mm wide / 1648 dots** — you can never print
wider than that in one pass. The only way to produce a bigger physical result (a poster,
a long banner, a sign) is to **cut one image into a grid of tiles, print each tile on its
own label, then tape/join them side-by-side**. This is the vendor "Divide" tool and it is
missing from our renderer entirely.

- **User flow**: drop a large image → choose `Divide` → specify a **grid** (columns × rows,
  e.g. `2×2`, `4×1`, `3×3`) **or a target tile size in mm** (e.g. "each tile ≤ 50 × 40 mm") →
  preview the cut → print.
- **Engine** (`engine.py`, the single renderer):
  - Slice `img` into R×C tiles with PIL (`img.crop`), each tile **clamped to one printable
    label** (≤ `MAX_WIDTH_MM` = 50 mm wide).
  - Each tile is emitted as its **own label/page** in a multi-page job (the bridge already
    takes `pages: [[bitmap, wBytes, h], …]` via `/print-pages` — no protocol change needed).
  - Scales tiles by `DOTS_PER_MM` so the finished, taped-together result is physically
    accurate — **1 mm in the image = 1 mm on paper**, no lossy resample of the cut.
- **Overlap / bleed** (essential for clean joins): an optional `overlap` in mm so adjacent
  tiles share an edge; when taping, you trim the overlap to avoid a visible seam. Without it,
  any slight alignment error shows a white gap between tiles.
- **Registration marks**: a tiny corner/cross mark + the tile's `row,col` index on the
  **print margin** (never in the image) so you know which piece goes where.
- **Preview** (per FR-16): show the cut grid as a non-persisted overlay on the canvas, and
  have `/api/preview` return a composed **contact sheet** ("all tiles laid out in a row")
  so the user verifies the full, *dithered* result before committing paper. Include the
  overlap and registration marks in the preview so a seam or mis-cut is visible *before* print.
- **Why this ships**: it's the *only* feature here that expands what the hardware can
  physically produce. Everything else edits pixels *inside* one label; Divide makes the
  output *bigger than the printer is allowed to be*.

### FR-18 · Crop (exact, lossless)
**Grounding**: `type: "image"` already carries `src` + `x/y/w/h`; a crop is the cheapest,
most-used bitmap edit and is pure PIL.

- Add optional `el.crop = {x, y, w, h}` in **source-pixel** units; `_decode_data_url` crops
  before fit. **Lossless** (`Image.crop`, no resample).
- Inspector/canvas shows a crop box with handles (on-canvas is best: drag to select the keep
  region on the placed image itself).
- **Preview** (per FR-16): `/api/preview` renders the cropped image dithered, so the user
  sees the exact keep-region. Update live as the crop box moves (debounced).
- **Why P1**: the single most-common bitmap action, exact by construction — zero
  WYSIWYG-divergence risk.

### FR-19 · Rotate (pixel-accurate, lossless)
**Grounding**: `type: "image"` should gain the first image-specific sibling to `el.angle`
(§2.2 covers shapes/text; images need a **pixel-accurate** variant because resampling smears
the eventual 1-bit dither).

- Add `el.angle` for images. Apply with `Image.rotate(..., expand=True, resample=NEAREST)`;
  for the 90°/180°/270° case use `Image.transpose` (**zero loss**, no resample).
- **NEAREST, never BICUBIC/BILINEAR** — any smooth resample destroys the dithered detail and
  the module widths of a photographed barcode.
- **Preview** (per FR-16): `/api/preview` shows the *rotated* image dithered; the user must
  be able to see that a 90° rotate kept edges crisp (no grey smear) before printing.
- **Why P1**: a must-have for scanned/photographed images, exact when restricted to
  quarter-turns, contained risk otherwise.

### FR-20 · Adjust — tone **curves** editor (gradient + draggable anchor points) — tone before dither
**Grounding**: the vendor ships an "Adjust" control. A fixed threshold means a photograph
needs a tone pass first or the 1-bit output loses the subject (shadows clip to black,
highlights blow out). Rather than fixed sliders, the highest-value form is a **curves**
editor — a single control that maps *input* tone (black 0 → grey 0.5 → white 1) to *output*
tone, letting the user reshape the whole tonal response with a few drags.

- **The control**: a square **gradient** (a left-to-right black→grey→white ramp) with a
  waveform-style **curve** overlaid on it. The curve maps input (horizontal) to output
  (vertical):
  - **Nodes/anchors**: the user can **add**, **remove**, **drag (move)**, and **position**
    anchor points on the curve — dynamically, any number, at any (input, output) location.
  - The curve passes through the anchors as a monotone cubic (or Catmull-Rom) spline, so the
    mapping is smooth and never folds over (no inversion).
  - Default is the identity diagonal (output = input). Moving the black/far-left anchor *up*
    lifts the blacks; moving the white/far-right anchor *down* crushes the whites; adding a
    mid-grey anchor lets the user pin the greys while reshaping shadows/highlights.
- **State (scene field, backward-compatible)**: store the curve as a small ordered list of
  anchor points — `el.image.curve = [[0,0], [0.5,0.5], [1,1], …]` (normalized `[in,out]` in
  `[0,1]`, monotone). This is the authoritative tone map; it round-trips `scene.elements`
  and drives the render, exactly like `density`/`crop`/`angle`.
- **Engine** (`engine.py`, the single renderer): build a 256-entry LUT from the spline and
  apply it with `Image.point(lut)` **before** `to_bitmap`. No `ImageEnhance` — the curve
  *is* the map, and it subsumes brightness/contrast/gamma/invert (a gamma is just a curve).
  Optionally *keep* `brightness/contrast/gamma` as preset shortcuts that seed a curve.
- **Preview** (per FR-16): **live** — every add/move/remove of an anchor re-renders the
  `#ink` layer (debounced, `AbortController` + `previewSeq` guard). The user drags the curve
  and watches the *dithered 1-bit* image respond in real time, tuning toward the actual burn,
  not toward a greyscale that will change once dithered.
- **UX**: show on the gradient, under the curve, the *input* distribution (a small histogram
  of the image's tones) so the user can see where the actual pixels sit before grabbing an
  anchor — this is what makes "adjust black/grey/white levels" intuitive on thermal stock.
- **Why P1**: highest impact for photos; the curve is the *right* abstraction (it generalises
  every fixed slider) and it's still fully in PIL with a single LUT — no protocol risk, and
  it keeps one render path through the FR-16 preview contract.

### FR-21 · Filter (presets + threshold/Floyd per-image)
**Grounding**: the vendor ships Filter presets (black & white, high contrast, etc.). Today
`dither` is a **label-level** setting (`threshold` vs `floyd`) applied to the whole scene.

- Add element-scoped `el.filter` presets (e.g. `none`, `bw`, `sharpen`, `posterize`, plus an
  explicit `dither: "threshold" | "floyd"` override) so one photo can dither differently from
  the label default without affecting the rest of the scene.
- A photographed barcode/logo gets `threshold` (crisp), a photo gets `floyd` (smooth) — and
  they can now coexist on one label.
- **Preview** (per FR-16): `/api/preview` shows each image with its *own* dither applied, so
  mixing threshold + floyd on one label is visually verifiable before print.
- **Why P2**: medium effort, big real-workflow win (photo + crisp logo on the same label),
  and it generalises the existing `dither` knob rather than adding a parallel render path.

### FR-22 · Eraser & Text-on-image (raster editing model) — deferred, size first
**Grounding**: these two add an *editing model* (a mask / a flattened overlay), not a
transform, so they're a larger size class than FR-18…21.

- **Eraser** — a per-image remove mask (`el.mask`, an alpha/PNG region) composited in
  `engine.py` before dither; needs a brush UI on the canvas. **Preview**: `#ink` shows the
  erased image dithered, live as you brush (debounced, per FR-16). **P3**.
- **Text-on-image** — an image-scoped text overlay. Agree on semantics first: is the text
  **flattened** into the bitmap (so it dithers with the photo) or stays a **live** element
  layered above? Flattened is simpler and matches the vendor; live reuses the existing text
  element. **Preview** (`#ink`) must resolve the same as whichever semantic is chosen. **P3**.
- **Why**: genuinely useful, but each is a stand-alone effort; size before committing rather
  than bundling with FR-17/18.

### FR-23 · "Edit this bitmap" modal (optional shortcut to FR-18…22)
**Grounding**: `audit-web-editor-options.md` specifically calls out TOAST UI Image Editor
(MIT, crop/rotate/filter/brushes) as a **modal** candidate — edit a dropped photo *before*
it's placed and dithered.

- If building FR-18…22 in-house feels too large as a first step, a contained modal wrapping
  TOAST UI (or a minimal canvas crop/rotate) is the fast path. Its output is a PNG that lands
  in `el.src`, so it composes with the existing image pipeline unchanged, and then flows
  through the FR-16 preview contract anyway.
- **Caveat**: TOAST UI is frozen since 2023 — accept that, or implement the small subset
  (crop/rotate/brightness/contrast) ourselves in `engine.py`.
- **Preview**: whatever the modal produces is what `/api/preview` renders — the modal is a
  *source editor*, not a second renderer, so WYSIWYG still holds end-to-end.
- **Why P2**: a pragmatic fallback that gets crop/rotate/filter shipped without a full
  in-canvas editor; decide between this and FR-18…21 rather than doing both.

---

## Suggested pickup order (aligns with the §1/§2 work)

```
FR-1 (density)  + FR-3 (status)      → do together; both are "make print trustworthy"
FR-2 (smart text / counters)          → the "this is now a real label machine" moment
FR-6 (live mm readout)                → rides on §2.1 alignment guides
FR-7 (print confirm)                  → rides on serial/status, tiny effort
FR-4 (N-up)                           → next highest workflow win
FR-16 (image-preview contract)        → PREREQ for every image tool below — land first
FR-17 (divide/tile) ⭐                 → the "print bigger than the printer" headline
FR-18 / FR-19 (crop / rotate)         → exact transforms, batch together after FR-16
FR-20 / FR-21 (adjust / filter)       → tone + per-image dither, after FR-16
FR-8 / FR-9 / FR-10                   → cheap polish, batch them
FR-22 / FR-23 (eraser / text / modal) → flag + size before committing
FR-12 / FR-13 / FR-14 / FR-15         → remaining, flag + size
```

## Cross-cutting rules for *all* new features

- `scene.elements` (mm) stays authoritative; any new field (`density`, `stamp`, `tile`,
  `crop`, `angle`, `image.*` including `image.curve`, `mask`, …) is **backward-compatible**
  and documented.
- `engine.py` is the single renderer — features affecting output (FR-1 density tone match,
  FR-4 N-up, FR-16 image-preview contract, FR-17…22 image edits) go through it, never a
  second render path that can diverge from the paper.
- **Image edits follow the FR-16 preview contract**: one code path (`engine.py` → `/api/preview`),
  always the *dithered 1-bit* result, live-but-debounced, and no client-side bitmap render.
- Any protocol command (density/speed/feed/status/SN) is already decoded in `NOTES.md` /
  the bridge; **no new reverse-engineering** is required — wire the existing endpoints.
- Every change keeps the jsdom harness green and extends it (`test_fabric_prototype.js`).
