# Third-party notices

Flaxia Studio is a separate application that reuses Flaxia design tokens and
builds on the following projects.

| Project                                                                                                                | License                           | Use                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------- |
| [unkernel](https://github.com/TeamFlaxia/unkernel) (fork of [pithings/unkernel](https://github.com/pithings/unkernel)) | MIT (SDK) + GPL-2.0-only (kernel) | Real Linux kernel → WebAssembly + aarch64 user-space emulation; NextraOS image source |
| [Monaco Editor](https://github.com/microsoft/monaco-editor)                                                            | MIT                               | Editor and language services                                                          |
| [xterm.js](https://github.com/xtermjs/xterm.js)                                                                        | MIT                               | Terminal UI                                                                           |
| [lucide](https://github.com/lucide-icons/lucide)                                                                       | ISC                               | Icons                                                                                 |
| [fflate](https://github.com/101arrowz/fflate)                                                                          | MIT                               | ZIP import/export                                                                     |

unkernel runs a real Linux kernel compiled to WebAssembly; only aarch64 user
programs are emulated. The bundled `unkernel.wasm` kernel is GPL-2.0-only, the
JavaScript SDK is MIT. The NextraOS image (Debian 13 aarch64 + additions) ships
its own package licenses (`/usr/share/doc/*/copyright`). Keep this notice when
redistributing.

See [docs/linux-image.md](docs/linux-image.md).
