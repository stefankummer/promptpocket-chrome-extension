# PromptPocket Chrome Extension

Your prompts, snippets and skills in one pocket — and one shortcut away from any text field.

## Features

- **In-page palette** (`Alt+Shift+P`, or right-click a text field → *Insert a prompt or snippet…*): search your prompts and snippets, fill in `{variables}`, and insert the result straight into ChatGPT, Claude, Gemini, an email or any other field.
- **Address bar**: type `pp` + space, then a few words, to find a prompt from the omnibox.
- **Side panel**: keep your library open next to the page (panel icon in the popup header).
- **Home**: favorites and recently used prompts, copied or inserted in one click.
- **Prompts, snippets and skills**: search, view, copy, insert; skills show their `SKILL.md`, copy it or download the ZIP.
- **Add from the extension**: prompts (title, content, description, language, folder, tags, private notes, published/public), snippets and skills.
- **Quick save**: select text, then right-click or press `Alt+Shift+S`.
- **Variables everywhere**: `{variable}` placeholders in prompts *and* in the snippets they use are asked before copying or inserting; `{snippet:name}` is resolved for you.
- English, French and German; light, dark or system theme, aligned with promptpocket.app.

## Installation

### From the Chrome Web Store

[PromptPocket on the Chrome Web Store](https://chromewebstore.google.com/detail/PromptPocket/glghleflbchdjgmpmkaojbknplmgkoip)

### From source (developer mode)

1. Clone this repository.
2. Open `chrome://extensions/` and enable **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. Pin the PromptPocket icon to your toolbar.

## Getting started

1. Click the PromptPocket icon.
2. Paste your API key (promptpocket.app → Settings → API key) and click **Connect**.
3. Open any page with a text field and press `Alt+Shift+P`.

Shortcuts can be changed in `chrome://extensions/shortcuts` (link in the extension settings).

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | API key (local only, never synced) and preferences |
| `activeTab`, `scripting` | Read the selection and show the palette on the current tab, only after you click, use a shortcut, the context menu or the omnibox |
| `contextMenus` | *Save to PromptPocket*, *Quick save*, *Insert a prompt or snippet* |
| `notifications` | Confirmation when saving from the context menu or shortcut |
| `sidePanel` | Library in Chrome's side panel |
| `offscreen` | Copy a prompt chosen in the address bar to the clipboard |
| `https://promptpocket.app/*` | Talk to the PromptPocket API |
| Optional: all sites | Asked only the first time you use *Insert into page* from the side panel (the side panel does not get `activeTab`) |

## Files

```
chrome-extension/
├── manifest.json        # MV3 manifest (commands, omnibox, side panel)
├── background.js        # Service worker: menus, shortcuts, omnibox, API for the palette
├── content.js           # In-page palette and toasts (injected on demand)
├── offscreen.html/.js   # Clipboard writes for the service worker
├── popup.html/.css/.js  # Popup and side panel (popup.html?mode=panel)
├── locales.js           # UI translations (EN, FR, DE)
├── lib/api.js           # PromptPocket API client
├── lib/text.js          # Variables, snippets, insertion helpers
├── _locales/            # Store name, description, menu titles
├── fonts/               # Plus Jakarta Sans (SIL OFL 1.1)
├── icons/
└── store/               # Chrome Web Store visuals (not part of the package)
```

## API endpoints used

- `GET /api/v1/user`
- `GET /api/v1/prompts` (`q`, `filter=favorites|recent`), `POST /api/v1/prompts`, `POST /api/v1/prompts/{id}/copy`
- `GET /api/v1/snippets`, `POST /api/v1/snippets`
- `GET /api/v1/skills` (`q`, `scope=public`), `GET /api/v1/skills/{id}`, `GET /api/v1/skills/{id}/download`, `POST /api/v1/skills`
- `GET /api/v1/tags`, `GET /api/v1/folders`, `POST /api/v1/folders`

## Privacy

- The API key stays in Chrome's local storage on this device.
- The extension only talks to promptpocket.app. Nothing is sent to third parties, no analytics.
- The palette runs only when you open it, in an isolated shadow DOM.

## Packaging

See [store/README.md](store/README.md).

## License

MIT — part of the PromptPocket application.
