# Changelog

## 1.1.2 (2026-11-30)

- Sign in with your PromptPocket account (email, GitHub, Google, 2FA) instead of pasting an API key (manual API key sign-in removed)
- New in-page palette (`Alt+Shift+P` or right-click a text field): search prompts and snippets, fill variables, insert into the page
- Side panel mode, and a setting to choose what the toolbar icon opens (popup or side panel)
- Opens on "Add"; favorites and recently used prompts top the Prompts tab
- Snippets and skills: search, view, copy (SKILL.md), download ZIP, create from the extension
- Variables are asked when copying snippets, and for variables hidden inside snippets used by a prompt
- Prompt form aligned with the site: language field added, AI tools removed
- New design matching promptpocket.app (Material 3 teal and coral, Plus Jakarta Sans, new P-spark icon)
- Removed the AES-256 badge and the API endpoint setting
- Settings are saved as soon as they change (no Save button)
- Shortcuts Chrome could not assign are flagged, with a hint to pick them; the list refreshes after changing them
- Fixed "Cannot create item with duplicate id" errors for the context menus
- Chrome 116 or later required

## 1.1.1 (2026-03-09)

- Added link to [promptpocket.app](https://promptpocket.app) in the extension header
- Snippets are now automatically resolved when copying prompts
- Missing snippets prompt the user for replacement text instead of being silently skipped
- Snippets used in prompts can no longer be deleted (protection against broken references)

## 1.1.0

- Added prompt search with variable filling
- Added snippet resolution when copying prompts
- Added AES-256 encryption badge
- Added folder management (create, select)
- Added multi-language support (EN, FR, DE)
- Added dark/light/system theme support
- Added keyboard shortcut (Alt+Shift+S) for quick save
- Added context menu quick save

## 1.0.0

- Initial release
- Save prompts from any webpage
- API key authentication
- Basic prompt creation with title, content, description
- Tags and AI tools support
- Public/private visibility toggle
- Draft/published status
