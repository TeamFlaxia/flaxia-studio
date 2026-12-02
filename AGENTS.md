# Flaxia Studio — agent notes

## Commands

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run preview -- --port 4173
npm run test:e2e
```

## Rules

- Keep the Flaxia design language: tokens in `src/styles/tokens.css` are the
  single source of truth. Do not introduce gradients, glass, or glow.
- Scripts stay strict. `public/theme-boot.js` exists because inline scripts are
  blocked by the production CSP.
- Do not add CDN dependencies for Monaco, workers, fonts, or images. The Linux
  image must be same-origin or CORS/CORP-enabled; `unkernel.wasm` + `nextra.erofs`
  are served same-origin.
- No networking. No server, no Wisp, no Fetch proxy; `net` is not passed to
  unkernel. Keep normal edit/build commands offline.
- Monaco workers are bundled with Vite `?worker` imports. Do not switch to the
  AMD loader.
- `/workspace` sync (unkernel MemoryFs) handles UTF-8 text and binary artifacts.
  Workspace binaries are stored as Blobs in IndexedDB (never base64) and must
  not be opened in Monaco; media opens in the media preview pane instead.
- Linux is unkernel + NextraOS (TeamFlaxia/unkernel fork); no container2wasm,
  no custom worker, no compat shims. Browser lower bound is unkernel's (JSPI).
- Test Play has two CSPs. The studio page keeps the strict policy; `/play/*`
  uses the trusted shell policy and `/play/runtime.html` uses the game policy
  (with the `sandbox` directive). Both strings live in three places —
  `public/_headers`, `scripts/serve-dist.mjs`, and `vite.config.ts` — and all
  three must stay identical (`tests/play-csp.test.ts` guards it).
- The game frame is sandboxed without `allow-same-origin`, so it has an opaque
  origin. Chromium refuses to load blob URLs created by another origin, which
  is why `public/play/runtime.js` creates the blobs inside the frame and the
  shell hands over `blob:flaxia-play/…` placeholders instead.
- Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`
  before handing work back.
