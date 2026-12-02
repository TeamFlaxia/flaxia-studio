# Architecture

## Layout

```
┌─────────────────────────────────────────────────────────────┐
│ studio.flaxia.app (Cloudflare Pages)                        │
│                                                             │
│  Main thread                                                │
│  ├─ Flaxia Studio shell (vanilla TypeScript)                │
│  ├─ Monaco Editor + language workers                         │
│  ├─ xterm.js terminal                                        │
│  └─ command palette / explorer / settings                    │
└───────────────┬─────────────────────────────────────────────┘
                │ unkernel (TeamFlaxia/unkernel fork)            │
                │  real Linux kernel → wasm + aarch64 emulation  │
                │  unkernel.wasm (same-origin) + MemoryFs mount  │
┌───────────────▼─────────────────────────────────────────────┐
│ unkernel kernel worker(s) + MemoryFs "/workspace"           │
│  NextraOS distro (nextra.erofs, same-origin)                │
└─────────────────────────────────────────────────────────────┘

Same-origin static origin serves `unkernel.wasm` and `nextra.erofs`.
```

## Modules

| Path                       | Responsibility                                                   |
| -------------------------- | ---------------------------------------------------------------- |
| `src/app.ts`               | Shell, commands, state, keyboard, workspace/Linux orchestration  |
| `src/editor/monaco.ts`     | Monaco setup, workers, themes, models, dirty state               |
| `src/fs/`                  | Path rules, IndexedDB persistence, ZIP import/export             |
| `src/play/`                | Test Play policy, URL rewriting, host/shell bridge               |
| `src/lib/media.ts`         | Media classification, MIME map, duration/size probing            |
| `src/lib/timeline.ts`      | Timeline document and pure editing operations (trim/split/move)  |
| `src/ui/inspector.ts`      | Right-hand adjustment inspector (slider + numeric field rows)    |
| `src/ui/media-view.ts`     | Image/video/audio preview pane                                   |
| `src/ui/preview-view.ts`   | Canvas program monitor, transport and timeline compositing       |
| `src/ui/timeline-view.ts`  | Timeline panel: ruler, tracks, playhead, playback                |
| `src/ui/timeline-store.ts` | `.flaxia/timeline.json` persistence with debounced saves         |
| `src/linux/runtime.ts`     | Thin glue: boot unkernel, run on `/workspace`, sync back         |
| `src/terminal/shell.ts`    | xterm shell, local commands, Linux routing                       |
| `public/play/runtime.js`   | In-frame runtime: blob registry, asset placeholders, entry write |
| `src/ui/`                  | Palette, dialogs, toasts, context menu                           |

## Linux (unkernel)

`LinuxRuntime.boot()` boots a single persistent **unkernel** kernel on
**NextraOS** (`createKernel({ distro })`, no custom worker, no one-shot
fallback). The workspace is synced into a read-write `MemoryFs` mounted at
`/workspace`; commands run as `sh -c` in the guest; after each command the mount
is re-read to sync artifacts (incl. binaries) back to IndexedDB. No networking
is passed. No custom protocol.

## Workspace sync

1. `LinuxRuntime.run()` syncs the workspace into a read-write unkernel
   `MemoryFs` mounted at `/workspace` (no custom protocol; unkernel serves it
   over 9p; **unkernel is source-of-truth inside the guest**).
2. The command runs as `sh -c` in `/workspace`.
3. Afterward the mount is re-read: UTF-8 → text; otherwise base64 `binary:true`.
4. `App.syncGuestFiles()` applies creates/updates/deletes to IndexedDB, stores
   binaries with `writeBinaryFile()` (a Blob, not base64), prunes empty
   directories, refreshes Monaco. Media opens in preview; other binaries open a
   metadata/download dialog. No 20 MiB mirror limit; no `/tmp/flaxia-work`.

The sync is last-write-wins. A dirty editor is saved before a Linux command, and
the guest is authoritative for the command that just ran.

## Boot sequence

1. `loadManifest()` fetches `/linux/manifest.json`.
2. Chunks are downloaded with progress and optionally decompressed with
   `DecompressionStream('gzip')`.
3. The SHA-256 digest is checked against the compressed bytes.
4. `WebAssembly.compile()` produces a module.
5. The worker instantiates with `wasi_snapshot_preview1` and runs
   `uname -a` as a readiness check.
6. The compiled image is cached in the Cache API keyed by version/digest.

## Test Play

Test Play previews the workspace in the browser. The studio page keeps its
strict CSP and never embeds untrusted content directly; the preview runs
through two same-origin documents:

```
studio page (strict CSP, COEP: require-corp)
└─ /play/shell.html            trusted, same origin, relaxed CSP
   └─ /play/runtime.html       sandboxed frame, opaque origin
      └─ entry document        written by the runtime
```

1. The studio builds a payload from the workspace (`src/play/policy.ts`
   applies the Arcade allowlist and limits), then talks to the shell with a
   typed handshake: `ready → init → init-ack → execute → result`.
2. The shell re-validates the payload, rewrites local references in HTML and
   CSS to `blob:flaxia-play/<path>` placeholders (`src/play/rewrite.ts`,
   `src/play/placeholder.ts`) and forwards the bytes to the runtime.
3. The runtime runs **inside** the sandboxed frame, so it owns the blob
   registry: it replaces the placeholders with blob URLs it creates itself and
   writes the entry document. Chromium refuses to load a blob URL that was
   created by another origin, which is why the blobs can not live in the shell.
4. The shell relays the result to the studio, which marks the run as running
   or failed.

`allow-same-origin` is never granted, so the game frame has an opaque origin:
`localStorage` and cookies are unavailable to previewed code. `fetch()` for
workspace files is bridged by the runtime.

The preview is a **tab in the editor area**, not a split view: `App.setActiveView`
swaps the editor column for the preview pane, so editing and previewing never
share the space. Auto reload re-runs the preview in the background and keeps the
current tab — saving never pulls the user away from the editor.

### Rules (mirrored from Flaxia Arcade)

The studio runs the workspace under the same policy as a published game, so a
preview can not do anything Arcade would not allow.

| Rule                                                                                   | Where                                                                                               |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Allowlist, 1024 files, 100 MB extracted, 25 MB transfer, 255-char paths, depth 10      | `src/play/policy.ts`                                                                                |
| No traversal, absolute paths, dotfiles, control characters or duplicates               | `src/play/policy.ts` (`playPathProblem`)                                                            |
| `allow-scripts allow-pointer-lock allow-forms allow-popups`, never `allow-same-origin` | `src/play/policy.ts`, `src/play/shell.ts`                                                           |
| Shell policy (trusted wrapper) + game policy (CSP `sandbox` directive)                 | `vite.config.ts`, `scripts/serve-dist.mjs`, `public/_headers` — guarded by `tests/play-csp.test.ts` |
| `localStorage` seeded from `flaxia:studio:<workspace>` and writes relayed              | `src/play/storage.ts`, `public/play/runtime.js`                                                     |
| `document.cookie` degrades to an empty string                                          | `public/play/runtime.js`                                                                            |
| `<base>` / `<meta http-equiv>` stripped, `GET`/`HEAD` only for assets                  | `public/play/runtime.js`                                                                            |

The runtime frame has an opaque origin, so `src/play/runtime.js` creates the blob
URLs inside the frame (Chromium refuses a blob URL made by another origin). The
seed travels with the execute payload; writes travel back through the shell.

## Preview monitor and inspector

The timeline has its own program monitor, separate from Test Play:

- `src/ui/preview-view.ts` composites the clip under the playhead onto a
  `<canvas>` (`drawImage` plus `ctx.filter`/transform for the same brightness,
  contrast, saturation, rotate and flip values the inspector writes).
- The monitor owns a transport (play, frame step, start, loop, fullscreen) and
  reports its position to `App`, which calls `TimelineView.seekTo()`. Scrubbing
  the timeline moves the monitor the other way.
- Media elements are only created while the monitor is active or playing, so a
  hidden tab does not decode media.
- `src/ui/inspector.ts` is the single control surface for adjustments. Each row
  pairs a range input with a numeric input and writes through the existing
  `setAdjustments()` path into `.flaxia/timeline.json`.

Blob URLs for the monitor are created on the studio page (strict CSP, same
origin); the opaque-origin restriction only applies to the sandboxed Test Play
frame.

## Headers

The app needs cross-origin isolation only for the worker/SAB-friendly runtime:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
Content-Security-Policy: …
  script-src 'self' 'wasm-unsafe-eval';
  worker-src 'self' blob:;
  style-src 'self' 'unsafe-inline';
```

`style-src 'unsafe-inline'` is required by Monaco and xterm. Scripts stay strict:
the theme boot lives in `public/theme-boot.js` rather than an inline script.

The `/play/*` rule replaces the CSP with the relaxed game policy and swaps
COEP for `credentialless`, because a cross-origin isolated page may only embed
frames that opt in. The same CSP string is kept in `public/_headers`,
`scripts/serve-dist.mjs` and `vite.config.ts` — change all three together.
