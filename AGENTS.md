# AGENTS.md — Ruuvi Gateway Web UI

## Project Overview
Web configurator UI for Ruuvi Gateway (ESP-based IoT gateway). Configures Wi-Fi, Ethernet, HTTP/MQTT data forwarding, Bluetooth scanning, NTP, firmware updates, and remote configuration. Served from a FATFS partition on the ESP32.

## Tech Stack
- ES modules (`.mjs`) with jQuery for DOM manipulation
- Webpack (dev/prod configs) with Babel (targeting Safari 12)
- Mocha + Chai + Sinon + fetch-mock for testing
- Python 3.10 gateway simulator (`scripts/ruuvi_gw_http_server.py`)

## Commands
Run `./scripts/check.sh` from the Web UI root for a new worktree or a full local check.
It installs dependencies, runs the source and UI automation unit tests, then runs
all tests matching `tests/browser/**/*.test.js` against each Webpack build. The browser tests mock
all HTTP requests. No Gateway or simulator is needed. CI uses `./scripts/check.sh --ci`
for a clean install with `npm ci`.

To use the system Chrome and skip the browser download, set the executable
path for the whole check. On Ubuntu, run

```bash
PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome ./scripts/check.sh
```

If the path is unset or empty, Puppeteer downloads missing browser builds
during npm installation or when `check.sh` runs `puppeteer browsers install`.
It reuses cached builds. This applies with and without `--ci`.

For individual steps, see [Build and test](README.md#build-and-test).

```bash
npm install           # Install dependencies
npm test              # Run unit tests (Mocha/Chai/Sinon)
npm run build-dev     # Webpack dev build
npm run build-prod    # Webpack prod build
```

### Gateway Simulator
```bash
cd scripts && python3 -m venv .venv
source scripts/.venv/bin/activate
pip install --upgrade pip && pip install -r requirements.txt
python3 scripts/ruuvi_gw_http_server.py
# Open http://127.0.0.1:8001, password: 00:11:22:33:44:55:66:77
# Wi-Fi test: network 'Pantum-AP-A6D49F', password '12345678'
```

## Project Structure
- `src/` — All source files
  - `gw_cfg.mjs` — Main config class (`GwCfg`), orchestrates fetch/save of all config sections
  - `gw_cfg_*.mjs` — Config section modules (http, mqtt, ntp, scan, eth, info, etc.)
  - `page_*.mjs` — UI page controllers (custom_server, wifi_connection, scanning, etc.)
  - `gui_*.mjs` — Reusable GUI components (input, checkbox, button, div, etc.)
  - `network.mjs` — HTTP client (`Network` class with static methods)
  - `utils.mjs` — Shared utilities (`fetchBoolKeyFromData`, `validate_url`, etc.)
  - `*.test.js` — Unit tests alongside the modules they test
- `tests/browser/` — Offline Puppeteer tests for the built UI, including [wizard navigation](tests/browser/navigation.test.js)
- `tests/*.yaml` — Separate Gateway integration scenarios

## Code Conventions
- ES module imports/exports (`.mjs` extension)
- Classes with private fields (`#field`) for encapsulation
- Config parsing uses `utils.fetchBoolKeyFromData(data, key, required, default)` pattern which deletes consumed keys from `data` object (for detecting unhandled keys)
- GUI components extend `GuiObj` base class
- `Network` class methods: `httpGetJson`, `httpGetPlainText`, `httpPostJson`, `httpEncryptAndPostJson`, `httpDeleteJson`
- `log_wrap(msg)` prepends ISO timestamp to log messages

## Testing Patterns
- See [Wizard navigation](docs/wizard-navigation.md) for page lifecycle, browser test coverage and manual verification.
- Each `gw_cfg_*.mjs` has a corresponding `gw_cfg_*.test.js`
- Tests use `describe`/`it` blocks, `sinon.createSandbox()`, and stub `console.log` in `beforeEach`
- Tests verify parsing by checking field values after `parse(data)` and that consumed keys are removed (`Object.keys(data).length === 0`)
- Integration tests in `gw_cfg.test.js` use `fetch-mock` to mock `/ruuvi.json` endpoint
- `GwCfg` exposes `testPrepConfig()`, `testPrepNetworkConfig()`, etc. for testing serialization

