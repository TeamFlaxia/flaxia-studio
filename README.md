# Flaxia Studio

A Monaco-based browser IDE that keeps the Flaxia design language, previews web
projects in a sandboxed **Test Play** pane, and runs a **NextraOS** (Debian 13
aarch64) workspace through [unkernel](https://github.com/TeamFlaxia/unkernel)
(our fork: real Linux kernel → WebAssembly, aarch64 user-space emulation).

Flaxia Studio is an independent app (`studio.flaxia.app`) that inherits the
quiet-craft surface language of Flaxia: emerald accents, 1px hairlines,
8/12px radii, calm 150ms motion, dense sidebars, and a command palette.

## What works today

- Monaco editor with local workers (no CDN, no remote code)
- IndexedDB workspace with tabs, quick open, search, rename/delete, ZIP import/export
- Explorer sidebar with a draggable (and keyboard-operable) width
- **Timeline-first bottom panel** (switch back to Terminal in Settings)
- **Right-hand inspector** with paired sliders and numeric fields for picture
  adjustments (brightness, contrast, saturation, rotate, flip)
- **Media editor**: image/video/audio preview tabs, non-destructive adjustments,
  and a Premiere-style **timeline** in the bottom panel (trim, split, move, snap)
- **Preview monitor**: composites the timeline on a canvas with a transport,
  frame stepping, timecode and fullscreen
- Light / dark / system themes with FOUC-free boot
- **Test Play**: run the workspace `index.html` in a sandboxed preview **tab**,
  with a ~450 ms auto reload after every save
- unkernel NextraOS (Debian 13 aarch64) Linux on WebAssembly (a sub-feature, not the focus)
- A terminal that routes commands to Linux once it is booted
- A **persistent Linux session**: boot once, then commands run in the same guest
  (~0.7 s instead of ~3 s per command; gcc itself remains CPU-bound)
- `/workspace` sync between Monaco and the guest, including `gcc file.c && ./a.out`
- Compiled binaries are saved as binary workspace files (visible in the explorer,
  downloadable, and included in Export ZIP)

## Quick start

```bash
npm install
npm run dev
```

Open <http://localhost:4173>.

The editor works immediately. The Linux panel needs **NextraOS** (`nextra.erofs`, Debian 13 aarch64 + gcc),
built in the **[TeamFlaxia/nextraos](https://github.com/TeamFlaxia/nextraos)**
sub-service (not Flaxia proper) and hosted same-origin at `nextra.erofs`. See
[`docs/linux-image.md`](docs/linux-image.md). Requires JSPI; no server.

Then click **Boot Linux** in the top bar, or run `boot` in the terminal.

## Test Play

Test Play previews the workspace in the browser — no container, no build step.

1. Press <kbd>Ctrl/Cmd</kbd> + <kbd>Shift</kbd> + <kbd>Enter</kbd>, click the
   **Test Play** pill, or run `play` in the terminal.
2. The shell picks the shallowest `index.html` in the workspace and runs it in a
   sandboxed frame. The preview is a tab in the editor area: edit, then switch
   to the **Test Play** tab to look at it.
3. Every save re-runs the preview ~450 ms later (toggle with **Settings → Test
   Play → Auto reload**). Auto reload keeps the current tab, so saving never
   pulls you away from the editor.

## Media editor

The workspace also edits media. Binary files are stored as Blobs in IndexedDB
(no base64, up to 2 GB per file), so video does not inflate.

1. **Import media** from the explorer (or _Workspace: Import Media…_ in the
   command palette) to add images, video and audio.
2. Opening one shows a preview tab with the picture/video and transport controls.
   The **right-hand inspector** owns the non-destructive adjustments
   (brightness, contrast, saturation, rotate, flip): each row pairs a slider with
   a numeric field, so a value can be dragged or typed. The adjustments live in
   the timeline document.
3. **Add to timeline** places the source on its track at the playhead. The
   **Timeline** tab in the bottom panel is a Premiere-style editor: click the
   ruler to scrub, drag clips to move, drag an edge to trim, `S` to split at the
   playhead, `Delete` to remove. **Right-click** a clip for split/duplicate/open
   source/delete/track actions, or empty space for track, snapping and zoom
   commands. `Space` plays; audio clips play in sync and the playhead follows the
   frame clock.
4. The timeline is saved in `.flaxia/timeline.json`, so it survives reloads and
   is included in Export ZIP. Test Play and the Linux guest never see it.

Phase 1 is arrangement + preview. Encoding/export, a frame-accurate video
monitor, waveforms, transitions and image cropping are follow-ups.

## Preview monitor

The **Preview** tab is the program monitor for the timeline. It is deliberately
separate from Test Play:

| Tab       | What it shows                                                 |
| --------- | ------------------------------------------------------------- |
| Test Play | The workspace web project (`index.html`) in a sandboxed frame |
| Preview   | The timeline arrangement, composited on a canvas              |

Preview draws the clip under the playhead with the same adjustments as the
inspector, plays video/audio clips, and keeps the timeline playhead in sync.
The transport supports play/pause, frame stepping, go-to-start, loop and
fullscreen. It never loads media while the tab is hidden.

Test Play remains the right tool for a web project; Preview is the right tool
for reviewing a timeline edit.

## Test Play

Test Play previews the workspace in the browser — no container, no build step.

1. Press <kbd>Ctrl/Cmd</kbd> + <kbd>Shift</kbd> + <kbd>Enter</kbd>, click the
   **Test Play** pill, or run `play` in the terminal.
2. The shell picks the shallowest `index.html` in the workspace and runs it in a
   sandboxed frame. The preview is a tab in the editor area: edit, then switch
   to the **Test Play** tab to look at it.
3. Every save re-runs the preview ~450 ms later (toggle with **Settings → Test
   Play → Auto reload**). Auto reload keeps the current tab, so saving never
   pulls you away from the editor.

The preview follows the Flaxia Arcade execution policy (`src/play/policy.ts`
mirrors `flaxia/src/lib/file-extensions.ts`, `flaxia/src/lib/zip-constants.ts`
and `flaxia/sandbox/zip-preview.js`):

- Allowlist of web assets (no `.svg`, no nested ZIP), 1024 files, 100 MB
  extracted, 25 MB per run, path length 255, depth 10.
- Path rules from the Arcade validators: no traversal, no absolute paths, no
  dotfiles, no control characters, no duplicate entries.
- `allow-same-origin` is never granted, so the game frame keeps an opaque
  origin: `localStorage` and `document.cookie` throw there. The runtime bridges
  them — `localStorage` is seeded from a workspace-scoped save and every write
  is relayed back to the studio (`flaxia:studio:<workspace>`), and
  `document.cookie` degrades to an empty string instead of throwing.
- `<base>` and `<meta http-equiv>` elements are stripped from the game
  document, and archive assets answer only `GET`/`HEAD`.
- The strict production CSP stays on the studio page. The trusted shell keeps a
  minimal policy and the game document runs under the Arcade sandbox policy
  (including the `sandbox` directive that forces the opaque origin).

## Performance

Single persistent unkernel VM. Boot once; commands run in the same guest. The
real Linux kernel runs at native wasm speed; only aarch64 user space is emulated
(kwemu interpreter + wasm JIT tier). No per-command boot, no one-shot fallback.

## Scripts

```bash
npm run dev            # Vite dev server with COOP/COEP headers
npm run build          # typecheck + production build
npm run preview        # preview dist with COOP/COEP headers
npm run lint           # Biome
npm run typecheck      # tsc --noEmit
npm test               # node:test (path, zip, workspace)
npm run test:e2e       # Playwright workspace smoke test against the preview server
npm run test:linux     # Boot NextraOS and run gcc in the browser
npm run test:exec      # Compile and run a.out as two separate commands
npm run test:session   # Verify the persistent unkernel session (gcc → a.out)
npm run test:menu      # Verify Monaco context menu surfaces in light/dark
npm run test:csp       # Strict CSP smoke test against scripts/serve-dist.mjs (port 4174)
```

`test:e2e` expects `npm run preview -- --port 4173` to be running.

## Architecture

```
Main thread
  Flaxia Studio shell (vanilla TS)
  Monaco + language workers
  xterm.js terminal
  command palette / explorer / settings
        │ MessagePort (worker messages)
Dedicated module worker
  unkernel NextraOS image
  browser_wasi_shim (vendored)
  /workspace preopen (text files)
        │
R2 / static assets
  manifest.json + chunk-*.wasm.gz (<25 MB each)
```

- Linux runs in a module worker so the editor stays responsive.
- The workspace is a read-write `MemoryFs` mounted at `/workspace`. Commands run in a writable `/tmp/flaxia-work` copy so compiled
  binaries can execute, then the result is mirrored back.
- UTF-8 text files and binary artifacts (≤ 20 MiB each) are mirrored. Workspace
  binaries are stored as Blobs (so media is not base64); files above 20 MiB are
  not mirrored into the Linux guest. They are shown with a type icon and can be
  downloaded or exported in the ZIP. Empty directories are not preserved by
  command-mode sync.
- **No networking.** No server, no Wisp, no Fetch proxy; `net` is not passed.
  The workspace Linux is offline. Packages needed inside Linux must ship in
  NextraOS.

See [`docs/architecture.md`](docs/architecture.md),
[`docs/linux-image.md`](docs/linux-image.md), and
[`docs/design-language.md`](docs/design-language.md).

## Security notes

Production headers are in [`public/_headers`](public/_headers): COOP
`same-origin`, COEP `require-corp`, and a CSP without `unsafe-inline` scripts.
The Linux image is verified against the SHA-256 digest in its manifest before
compilation. Use same-origin image chunks (or a CORS/CORP-enabled host) so COEP
does not block them.

Test Play keeps the strict CSP on the studio page. The `/play/*` rule swaps in a
relaxed policy (`unsafe-inline`/`unsafe-eval`, `blob:`) and
`Cross-Origin-Embedder-Policy: credentialless`, because the studio page is
cross-origin isolated and a nested frame must opt in. The untrusted game only
ever runs in a sandboxed frame with an opaque origin — `allow-same-origin` is
never granted — and the studio page itself never embeds a `blob:` frame.

## Limitations

- Desktop Chromium is the primary target. Firefox may work without the Linux
  panel; Safari's COEP/worker behavior is not validated.
- The Test Play frame has an opaque origin, so `localStorage` and `document.cookie`
  are unavailable to the previewed code. Use `fetch()` for data instead.
- The MVP uses command-scoped workspace sync, not a live shared filesystem.
  The guest preopen does not persist POSIX mode bits, so each command copies the
  workspace to `/tmp/flaxia-work` and restores execute bits there. Long-running
  interactive TUI programs are not supported.
- The terminal panel is hidden on narrow mobile layouts; the editor and mobile
  sidebar drawer remain available.
- unkernel is experimental. Only aarch64 user space is emulated (with a wasm
  JIT); pure computation is behind native, but syscalls/fork are fast. Requires
  JSPI + cross-origin isolation.
