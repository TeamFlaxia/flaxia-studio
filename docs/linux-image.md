# Linux image (NextraOS on unkernel)

Flaxia Studio runs a real Linux kernel, not a WASI shim. The emulation layer is
[unkernel](https://github.com/TeamFlaxia/unkernel) (our fork of
`pithings/unkernel`), updated via **`TeamFlaxia/unkernel`** tags — never
upstream, never a wrapper, no container2wasm compatibility.

## What runs

- **unkernel**: real Linux 7.x kernel compiled to a single `unkernel.wasm`
  (native wasm, real MMU, ext4/overlayfs, TCP/IP). Only **aarch64** user
  programs are emulated (kwemu + wasm JIT).
- **NextraOS** (`nextra.erofs`, source `TeamFlaxia/nextraos`):
  **Debian 13 (trixie) aarch64** + `build-essential`, `gcc`, `g++`, `make`,
  `binutils`, `python3`, `python3-pip`, `git`, `pkg-config`, plus unkernel's
  base (curl, wget, sudo, procps, …). Offline; no network passed.
- **No server, no Wisp, no Fetch proxy.** Offline by default.

## Requirements

- Cross-origin isolation (COOP `same-origin` + COEP `require-corp`) — Flaxia
  sets this.
- **JSPI** (`WebAssembly.Suspending` / `promising`). Browser lower bound is
  **unkernel's** (`checkSupport()`): Chrome/Edge 137+, Firefox 153+, Safari
  27+. Flaxia adds nothing.
- CSP `script-src 'wasm-unsafe-eval'`, `worker-src 'self' blob:`, same-origin
  assets.
- **Node ≥24** for building.

## Producing `nextra.erofs`

Built in **TeamFlaxia/nextraos** (sub-service, not Flaxia/Flaxia Studio/unkernel):

```sh
# in TeamFlaxia/nextraos
UNKERNEL_DIR=../unkernel ./build.sh   # -> nextra.erofs
```

Host `nextra.erofs` **same-origin** at `${BASE_URL}nextra.erofs` with **HTTP
Range** support (or CORS/CORP + Range). `scripts/serve-dist.mjs` serves Range.
The kernel `unkernel.wasm` ships in the `unkernel` package and is emitted as a
same-origin asset.

## Workspace

The editor workspace (IndexedDB) is synced to a read-write unkernel `MemoryFs`
mounted at `/workspace`. **unkernel is source-of-truth inside the guest;** after
each command the mount is re-read to sync generated/binary artifacts back.
There is no custom sync protocol, no 20 MiB mirror limit, no `/tmp/flaxia-work`.

## Commands

- `npm run test:linux` / `test:exec` / `test:session` (Playwright; needs a
  built `nextra.erofs`, JSPI Chromium, `npm run preview -- --port 4173`)
- `gcc file.c && ./a.out`, `g++`, `make`, `python3`, `git` inside NextraOS.

## Networking

Removed. No server, no `net`, no `c2w-net-proxy`. Offline. (To add networking
later, use unkernel `net` + a Wisp proxy you run yourself; not bundled.)
