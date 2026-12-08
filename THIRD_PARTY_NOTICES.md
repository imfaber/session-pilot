# Third-Party Notices

SessionPilot is licensed under the **GNU Affero General Public License, version 3 only**
(`AGPL-3.0-only`) — see [`LICENSE`](./LICENSE). This file records the third-party
software that ships with the production images.

Generated from `package-lock.json` by `npm run licenses`. Edit the generator, not this file.

This list covers every dependency resolved without `"dev": true`, i.e. exactly what
`npm ci --omit=dev` installs for the `api` and `web` images. TypeScript, Tailwind,
Vitest and the other build/test tools are not redistributed and are excluded.

## Components that need attention when you redistribute

| Component | Version | License | Obligation |
| --- | --- | --- | --- |
| `@fontsource-variable/manrope` | 5.3.2 | OFL-1.1 | Manrope typeface under the SIL Open Font License 1.1. The font (and its OFL text) is redistributed with the web bundle; it must not be sold on its own. |
| `@img/sharp-libvips-darwin-arm64` | 1.3.5 | LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-libvips-darwin-x64` | 1.3.5 | LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-libvips-linux-arm` | 1.3.5 | LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-libvips-linux-arm64` | 1.3.5 | LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-libvips-linux-ppc64` | 1.3.5 | LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-libvips-linux-riscv64` | 1.3.5 | LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-libvips-linux-s390x` | 1.3.5 | LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-libvips-linux-x64` | 1.3.5 | LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-libvips-linuxmusl-arm64` | 1.3.5 | LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-libvips-linuxmusl-x64` | 1.3.5 | LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-wasm32` | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later AND MIT | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-win32-arm64` | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-win32-ia32` | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `@img/sharp-win32-x64` | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later | Prebuilt sharp/libvips binaries (Apache-2.0 + LGPL-3.0-or-later). Only the single platform build matching the image is actually bundled; ship the LGPL notice alongside it. |
| `caniuse-lite` | 1.0.30001832 | CC-BY-4.0 | Browser-support data derived from caniuse.com. CC-BY-4.0 requires attribution — this file is that attribution. |

None of the production dependencies ship a `NOTICE` file that must be reproduced.

## Inventory (130 packages)

| Package | Version | License |
| --- | --- | --- |
| `@emnapi/runtime` | 1.11.3 | MIT |
| `@fastify/ajv-compiler` | 4.0.9 | MIT |
| `@fastify/cookie` | 11.1.5 | MIT |
| `@fastify/cors` | 11.4.3 | MIT |
| `@fastify/deepmerge` | 3.2.4 | MIT |
| `@fastify/error` | 4.3.0 | MIT |
| `@fastify/fast-json-stringify-compiler` | 5.2.0 | MIT |
| `@fastify/forwarded` | 3.1.2 | MIT |
| `@fastify/helmet` | 13.2.1 | MIT |
| `@fastify/merge-json-schemas` | 0.2.2 | MIT |
| `@fastify/proxy-addr` | 5.1.3 | MIT |
| `@fastify/rate-limit` | 11.3.0 | MIT |
| `@fontsource-variable/manrope` | 5.3.2 | OFL-1.1 |
| `@img/colour` | 1.1.0 | MIT |
| `@img/sharp-darwin-arm64` | 0.35.6 | Apache-2.0 |
| `@img/sharp-darwin-x64` | 0.35.6 | Apache-2.0 |
| `@img/sharp-freebsd-wasm32` | 0.35.6 | Apache-2.0 |
| `@img/sharp-libvips-darwin-arm64` | 1.3.5 | LGPL-3.0-or-later |
| `@img/sharp-libvips-darwin-x64` | 1.3.5 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-arm` | 1.3.5 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-arm64` | 1.3.5 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-ppc64` | 1.3.5 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-riscv64` | 1.3.5 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-s390x` | 1.3.5 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-x64` | 1.3.5 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linuxmusl-arm64` | 1.3.5 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linuxmusl-x64` | 1.3.5 | LGPL-3.0-or-later |
| `@img/sharp-linux-arm` | 0.35.6 | Apache-2.0 |
| `@img/sharp-linux-arm64` | 0.35.6 | Apache-2.0 |
| `@img/sharp-linux-ppc64` | 0.35.6 | Apache-2.0 |
| `@img/sharp-linux-riscv64` | 0.35.6 | Apache-2.0 |
| `@img/sharp-linux-s390x` | 0.35.6 | Apache-2.0 |
| `@img/sharp-linux-x64` | 0.35.6 | Apache-2.0 |
| `@img/sharp-linuxmusl-arm64` | 0.35.6 | Apache-2.0 |
| `@img/sharp-linuxmusl-x64` | 0.35.6 | Apache-2.0 |
| `@img/sharp-wasm32` | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later AND MIT |
| `@img/sharp-webcontainers-wasm32` | 0.35.6 | Apache-2.0 |
| `@img/sharp-win32-arm64` | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later |
| `@img/sharp-win32-ia32` | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later |
| `@img/sharp-win32-x64` | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later |
| `@lukeed/ms` | 2.0.2 | MIT |
| `@next/env` | 15.5.29 | MIT |
| `@next/swc-darwin-arm64` | 15.5.29 | MIT |
| `@next/swc-darwin-x64` | 15.5.29 | MIT |
| `@next/swc-linux-arm64-gnu` | 15.5.29 | MIT |
| `@next/swc-linux-arm64-musl` | 15.5.29 | MIT |
| `@next/swc-linux-x64-gnu` | 15.5.29 | MIT |
| `@next/swc-linux-x64-musl` | 15.5.29 | MIT |
| `@next/swc-win32-arm64-msvc` | 15.5.29 | MIT |
| `@next/swc-win32-x64-msvc` | 15.5.29 | MIT |
| `@pinojs/redact` | 0.4.0 | MIT |
| `@swc/helpers` | 0.5.15 | Apache-2.0 |
| `@types/react` | 19.3.3 | MIT |
| `abstract-logging` | 2.0.1 | MIT |
| `ajv` | 8.20.0 | MIT |
| `ajv-formats` | 3.0.1 | MIT |
| `atomic-sleep` | 1.0.0 | MIT |
| `avvio` | 9.3.1 | MIT |
| `caniuse-lite` | 1.0.30001832 | CC-BY-4.0 |
| `client-only` | 0.0.1 | MIT |
| `clsx` | 2.1.1 | MIT |
| `cookie` | 2.0.2 | MIT |
| `csstype` | 3.2.4 | MIT |
| `dequal` | 2.0.3 | MIT |
| `detect-libc` | 2.1.2 | Apache-2.0 |
| `dotenv` | 17.4.2 | BSD-2-Clause |
| `fast-decode-uri-component` | 1.0.1 | MIT |
| `fast-deep-equal` | 3.1.3 | MIT |
| `fast-json-stringify` | 7.4.1 | MIT |
| `fast-querystring` | 1.1.2 | MIT |
| `fast-uri` | 4.2.4 | BSD-3-Clause |
| `fastify` | 5.12.8 | MIT |
| `fastify-plugin` | 6.0.1 | MIT |
| `fastq` | 1.20.3 | ISC |
| `find-my-way` | 9.10.2 | MIT |
| `helmet` | 8.3.0 | MIT |
| `ip-address` | 10.7.7 | MIT |
| `ipaddr.js` | 2.5.0 | MIT |
| `json-schema-ref-resolver` | 3.0.1 | MIT |
| `json-schema-traverse` | 1.0.0 | MIT |
| `light-my-request` | 6.8.1 | BSD-3-Clause |
| `lucide-react` | 1.89.0 | ISC |
| `luxon` | 3.7.2 | MIT |
| `nanoid` | 3.3.20 | MIT |
| `next` | 15.5.29 | MIT |
| `on-exit-leak-free` | 2.1.2 | MIT |
| `pg` | 8.23.1 | MIT |
| `pg-cloudflare` | 1.4.1 | MIT |
| `pg-connection-string` | 2.14.1 | MIT |
| `pg-int8` | 1.0.1 | ISC |
| `pg-pool` | 3.14.0 | MIT |
| `pg-protocol` | 1.16.1 | MIT |
| `pg-types` | 2.2.0 | MIT |
| `pgpass` | 1.0.5 | MIT |
| `picocolors` | 1.1.1 | ISC |
| `pino` | 10.4.0 | MIT |
| `pino-abstract-transport` | 3.0.0 | MIT |
| `pino-std-serializers` | 7.1.0 | MIT |
| `postcss` | 8.4.31 | MIT |
| `postgres-array` | 2.0.0 | MIT |
| `postgres-bytea` | 1.0.1 | MIT |
| `postgres-date` | 1.0.7 | MIT |
| `postgres-interval` | 1.2.0 | MIT |
| `process-warning` | 5.1.1 | MIT |
| `quick-format-unescaped` | 4.0.4 | MIT |
| `react` | 19.3.1 | MIT |
| `react-dom` | 19.3.1 | MIT |
| `real-require` | 1.0.0 | MIT |
| `require-from-string` | 2.0.2 | MIT |
| `ret` | 0.5.1 | MIT |
| `reusify` | 1.1.0 | MIT |
| `rfdc` | 1.4.1 | MIT |
| `safe-regex2` | 5.1.2 | MIT |
| `safe-stable-stringify` | 2.5.0 | MIT |
| `scheduler` | 0.28.0 | MIT |
| `secure-json-parse` | 4.1.1 | BSD-3-Clause |
| `semver` | 7.8.6 | ISC |
| `set-cookie-parser` | 3.2.3 | MIT |
| `sharp` | 0.35.6 | Apache-2.0 |
| `sonic-boom` | 4.2.1 | MIT |
| `source-map-js` | 1.3.0 | BSD-3-Clause |
| `split2` | 4.2.0 | ISC |
| `styled-jsx` | 5.1.6 | MIT |
| `swr` | 2.5.1 | MIT |
| `thread-stream` | 4.2.1 | MIT |
| `toad-cache` | 3.7.4 | MIT |
| `tslib` | 2.9.1 | 0BSD |
| `use-sync-external-store` | 1.7.0 | MIT |
| `xtend` | 4.0.2 | MIT |
| `zod` | 4.6.7 | MIT |
