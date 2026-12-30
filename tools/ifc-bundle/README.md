# web-ifc bundle

Makes `plugin/hermes_artifacts/types/vendor/web-ifc.bundle.js`: web-ifc 0.0.81 (MPL-2.0), unmodified, with its WebAssembly
inside as base64, as one classic script that sets `globalThis.WebIFC`. The 3D page asks for it only when an IFC file is
brought in and runs it in a worker; nothing is fetched.

Build it from the unpacked npm package and the esbuild that `tools/three-bundle` installs:

```
cd tools/three-bundle && npm ci && cd ../ifc-bundle
npm pack web-ifc@0.0.81          # unpack the .tgz: its folder "package" is the first argument
node build.mjs <folder>/package ../three-bundle/node_modules/esbuild
```

`build.mjs` stops when an upstream file is not the one below. The same input gives the same bytes.

| File | SHA-256 |
|---|---|
| `web-ifc-0.0.81.tgz` | `c16e089790de608d34bbe07c4a85ce115ee8877612e4ebb34632777e289a7c96` |
| `web-ifc-api.js` | `1de7dbdc6d21addb5ed617ecc0c932830fba8713b290505dd84c0d0836cdb494` |
| `web-ifc.wasm` | `401f95450d584a8ccacfa7f59572c520e92c87cac3c5842479a7af2a9ecb7569` |
| `web-ifc.bundle.js` (5,948,947 bytes) | `c711738447402d7e15fcd31811eb2ad0a3533e16b316f664413c14b1d941662c` |

The licence and where the source is: `types/vendor/web-ifc.LICENSE.md`.
