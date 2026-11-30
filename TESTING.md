# ASCEND automated checks

## Run locally

Install the exact dependency graph from `bun.lock` and run the checks:

```bash
bun install --frozen-lockfile
bun run lint
bun run test
bun run build
```

- `bun run lint` syntax-checks JavaScript under `server/`, `scripts/`, `ASCEND/js/`, `ASCEND/tests/`, and `benchmark/`.
- `bun run test` runs the deterministic offline regression suites sequentially. The runner removes Gemini, Cloudflare, and Upstash credentials from each test environment, so test runs cannot make paid provider requests.
- `bun run build` runs the deployment's focused regression checks and rebuilds the public static output.

## GitHub Actions

The `ASCEND CI` workflow runs on every pull request targeting `main`, every push to `main`, and manual dispatch. It performs syntax checks, the offline regression suites, and the production build using Node.js 22 and the pinned Bun version from the Vercel build environment.

## Browser suites not yet in CI

The legacy Playwright suites `stage-a.test.js`, `stage-b.test.js`, `stage-c-batch1.test.js`, and `stage-chat-stage2.test.js` require a separate Chromium/Playwright setup. The migration suite `stage-a.test.js` also requires the historical LOOKSMAX source tree via `OLD_ROOT`. They are intentionally not included in the default CI job until those fixtures and browser dependencies are made self-contained.
