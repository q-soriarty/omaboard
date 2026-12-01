# omaboard: the recipes. `just ci` is what .github/workflows/ci.yml runs, in the same order.
# Run `npm ci` once first; the e2e smoke test needs `npx playwright install chromium` once.

default:
    @just --list

# The gate: asset pins, lint, typecheck, unit tests with coverage, build, e2e smoke test.
ci: assets lint typecheck coverage build smoke

# Check the pinned asset files against .config/assets.toml.
assets:
    npm run assets

lint:
    npm run lint

typecheck:
    npm run typecheck

# Unit tests.
test:
    npm test

# Unit tests with coverage (coverage/lcov.info) and JUnit output (test-results/junit.xml).
coverage:
    npm run test:coverage

# Build every package; the unpacked extension lands in packages/host-extension/dist/.
build:
    npm run build

# The Playwright smoke test against the built extension (no build).
smoke:
    npm run e2e

# Build, then the Playwright smoke test.
e2e: build smoke

# The page in the browser with hot reload.
dev:
    npm run dev

# Install omaboard the Omarchy way: the extension and the theme host under ~/.local/share/omaboard/, the extension on the
# --load-extension line of each installed browser (Chromium, Helium, Brave), the host manifests and a post-update hook.
# Builds the extension first when packages/host-extension/dist/ is missing; an optional folder installs that build.
install *extension_folder:
    bash packages/host-native/bin/install.sh {{extension_folder}}

# Take away exactly what `just install` added.
uninstall:
    bash packages/host-native/bin/uninstall.sh
