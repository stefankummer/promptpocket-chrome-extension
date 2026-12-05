# PromptPocket Chrome Extension

Your prompts, snippets and skills in one pocket — and one shortcut away from any text field.

## Features

- **In-page palette** (`Alt+Shift+P`, or right-click a text field → *Insert a prompt or snippet…*): search your prompts and snippets, fill in `{variables}`, and insert the result straight into ChatGPT, Claude, Gemini, an email or any other field.
- **Popup or side panel**: choose in the settings what the toolbar icon opens; the side panel keeps your library next to the page.
- **Add first**: the extension opens on the add form (prefilled with the selected text); favorites and recently used prompts top the Prompts tab.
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

1. Click the PromptPocket icon, then **Sign in with PromptPocket**.
2. Log in to promptpocket.app if needed (email, GitHub, Google, 2FA) and click **Allow**.
3. Open any page with a text field and press `Alt+Shift+P`.

Shortcuts can be changed in `chrome://extensions/shortcuts` (link in the extension settings). Chrome only assigns the suggested keys on a fresh install and skips keys already used by another extension: the settings flag a missing shortcut.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | API key (local only, never synced) and preferences |
| `activeTab`, `scripting` | Read the selection and show the palette on the current tab, only after you click, use a shortcut or the context menu |
| `contextMenus` | *Save to PromptPocket*, *Quick save*, *Insert a prompt or snippet* |
| `notifications` | Confirmation when saving from the context menu or shortcut |
| `sidePanel` | Library in Chrome's side panel |
| `identity` | *Sign in with PromptPocket*: opens the promptpocket.app sign-in page and receives your account API key |
| `https://promptpocket.app/*` | Talk to the PromptPocket API |
| Optional: all sites | Asked only the first time you use *Insert into page* from the side panel (the side panel does not get `activeTab`) |

## Files

```
chrome-extension/
├── manifest.json        # MV3 manifest (commands, side panel)
├── background.js        # Service worker: menus, shortcuts, sign-in, opening mode, API for the palette
├── content.js           # In-page palette and toasts (injected on demand)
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

Sign-in: `https://promptpocket.app/{lang}/extension/connect` (web consent page, redirects to `https://<extension-id>.chromiumapp.org/connect#token=…&state=…`).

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
