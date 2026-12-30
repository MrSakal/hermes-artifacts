# web-ifc

The 3D page reads .ifc files with web-ifc 0.0.81 (MPL-2.0), in two halves, both npm's own files, byte for byte:

- `web-ifc-api-iife.js` is shipped in `plugin/hermes_artifacts/types/vendor/`. Nothing is built, minified or left out, so it can be
  compared with upstream.
- `web-ifc.wasm` is not shipped: a plugin holds no binary. `plugin/hermes_artifacts/ifc_reader.py` downloads the package from
  npm to the machine Hermes runs on, once, after the user agreed in the page, and checks both hashes below.

To copy the script again, here:

```
npm pack web-ifc@0.0.81; tar -xzf web-ifc-0.0.81.tgz
node build.mjs package
```

`build.mjs` stops when the script is not the one below. The IFC tests take the WebAssembly from that `.tgz` in this folder (git
ignores it) and are skipped without it; no test uses the network.

| File | SHA-256 |
|---|---|
| `web-ifc-0.0.81.tgz` (3,660,141 bytes) | `c16e089790de608d34bbe07c4a85ce115ee8877612e4ebb34632777e289a7c96` |
| `web-ifc-api-iife.js` (6,337,028 bytes) | `01d02b57c72c4c6559cfdf95f61b6e8d0a54b42fb8efae8e11b89b4f9c3ad3e4` |
| `web-ifc.wasm` (1,721,836 bytes) | `401f95450d584a8ccacfa7f59572c520e92c87cac3c5842479a7af2a9ecb7569` |

The licence and where the source is: `types/vendor/web-ifc.LICENSE.md`.
