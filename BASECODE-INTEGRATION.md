# Basecode integration into Omni Zenith

- Omni Zenith remains the sole entry point (`npm start` -> `index.js`).
- Basecode command modules and their `src/`, `lib/`, assets, and package manifest are vendored under `plugins/basebot/`.
- `plugins/zz-basecode-bridge.js` routes Basecode commands into Omni Zenith's plugin router.
- Basecode `index.js` is intentionally not started, so it does not open a second WhatsApp socket.
- Basecode commands appear in Omni Zenith's category and full menus. When a command is provided by both projects, Omni Zenith's native plugin remains the active handler and the duplicate is omitted from the menu.
- Commands requiring a separate clone-bot manager or Basecode-only runtime settings (clone control, no-prefix, auto-read/typing, quote style, and menu style) are not advertised. Requests to use those commands receive an explicit unsupported-feature reply instead of a success-shaped response.
- `setmode public|self` is wired to Omni Zenith's existing runtime mode setting.
- The root `package.json` includes the Basecode runtime dependencies, so the root `npm install` installs dependencies for both Omni Zenith and the bridge. The nested Basecode lockfile is not used by the root install.
- Commands with names already implemented by Omni Zenith are resolved by the existing Omni Zenith plugin first.
- The bridge is a compatibility layer; some Basecode commands may still need runtime-specific fixes, especially commands using clone/session state or specialized Baileys extensions.

Command case labels found by static scan:
- tools: 23 case labels
- owner: 87 case labels
- media: 13 case labels
- fun: 85 case labels
- extra: 22 case labels
- general: 15 case labels
- sample: 77 case labels
- downloader: 34 case labels
- iot: 37 case labels
- group: 49 case labels
- jadibot: 5 case labels
- menu: 5 case labels

Total case labels before duplicate removal: 452
Unique names: 452
