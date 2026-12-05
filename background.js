// PromptPocket — background service worker.
// Context menus, keyboard commands, API access for the in-page palette,
// opening mode (popup or side panel) and "Sign in with PromptPocket".

importScripts('locales.js', 'lib/text.js', 'lib/api.js');

const CONTENT_FILES = ['locales.js', 'lib/text.js', 'content.js'];
const MENU = {
    save: 'saveToPromptPocket',
    quickSave: 'quickSaveToPromptPocket',
    insert: 'insertFromPromptPocket',
};

async function getSettings() {
    const { settings } = await chrome.storage.sync.get(['settings']);
    return { defaultStatus: 'published', ...(settings || {}) };
}

async function t(key, params) {
    const settings = await getSettings();
    return PPLocales.translate(settings.language || PPLocales.detectLanguage(), key, params);
}

// ---------- Context menus ----------

// Calls are chained: two overlapping rebuilds (install + startup, quick
// reloads) would otherwise both create the same IDs ("duplicate id" errors).
let menuQueue = Promise.resolve();

function createMenus() {
    menuQueue = menuQueue.then(buildMenus, buildMenus);
    return menuQueue;
}

async function buildMenus() {
    await chrome.contextMenus.removeAll();
    const enabled = !!(await PPApi.getApiKey());
    const items = [
        { id: MENU.insert, title: chrome.i18n.getMessage('contextMenuInsert'), contexts: ['editable'] },
        { id: MENU.save, title: chrome.i18n.getMessage('contextMenuSave'), contexts: ['selection'] },
        { id: MENU.quickSave, title: chrome.i18n.getMessage('contextMenuQuickSave'), contexts: ['selection'] },
    ];
    await Promise.all(items.map((item) => upsertMenu({ ...item, enabled })));
}

/** Creates a menu item, or updates it when it already exists. */
function upsertMenu({ id, ...props }) {
    return new Promise((resolve) => {
        chrome.contextMenus.create({ id, ...props }, () => {
            if (!chrome.runtime.lastError) return resolve();
            chrome.contextMenus.update(id, props, () => resolve(void chrome.runtime.lastError));
        });
    });
}

async function updateMenus() {
    await menuQueue;
    const enabled = !!(await PPApi.getApiKey());
    Object.values(MENU).forEach((id) => chrome.contextMenus.update(id, { enabled }, () => void chrome.runtime.lastError));
}

chrome.runtime.onInstalled.addListener(() => {
    createMenus();
    applyOpenMode();
});

chrome.runtime.onStartup.addListener(() => applyOpenMode());

chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.apiKey) updateMenus();
    if (area === 'sync' && changes.settings) applyOpenMode();
});

// ---------- Opening mode: popup or side panel ----------

let openMode = 'popup';

/** Toolbar icon opens the popup or the side panel, as chosen in the settings. */
async function applyOpenMode() {
    openMode = (await getSettings()).openMode === 'panel' ? 'panel' : 'popup';
    const panel = openMode === 'panel';
    await chrome.action.setPopup({ popup: panel ? '' : 'popup.html' }).catch(() => {});
    await chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: panel }).catch(() => {});
}

applyOpenMode();

/** Opens the extension UI the preferred way (call it before any await to keep the user gesture). */
function openUi(tab) {
    if (openMode === 'panel' && chrome.sidePanel?.open && tab?.windowId) {
        return chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    }
    return chrome.action.openPopup().catch(() => {});
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId === MENU.insert) {
        await openPalette(tab, { frameId: info.frameId });
    } else if (info.menuItemId === MENU.save) {
        openUi(tab);
        await chrome.storage.local.set({ pendingSelection: info.selectionText, sourceUrl: tab?.url, sourceTitle: tab?.title });
    } else if (info.menuItemId === MENU.quickSave) {
        await quickSave(info.selectionText, tab);
    }
});

// ---------- Keyboard commands ----------

chrome.commands.onCommand.addListener(async (command, tab) => {
    tab = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    if (!tab?.id) return;

    if (command === 'open-palette') {
        if (!(await openPalette(tab))) {
            // Restricted page (chrome://, Web Store…): fall back to the popup or side panel.
            openUi(tab);
        }
    } else if (command === 'quick-save') {
        try {
            const [result] = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: () => window.getSelection()?.toString() || '',
            });
            const text = (result?.result || '').trim();
            if (text) await quickSave(text, tab);
            else notify(await t('quickSaveTip', { shortcut: 'Alt+Shift+S' }));
        } catch (e) {
            notify(chrome.i18n.getMessage('notificationFailed'));
        }
    }
});

// ---------- Palette ----------

async function injectContent(target) {
    await chrome.scripting.executeScript({ target, files: CONTENT_FILES });
}

/** Opens the in-page palette. Returns false when the page can't be scripted. */
async function openPalette(tab, { frameId, prompt } = {}) {
    if (!tab?.id) return false;
    const target = { tabId: tab.id, ...(frameId ? { frameIds: [frameId] } : {}) };
    try {
        await injectContent(target);
        await chrome.scripting.executeScript({
            target,
            args: [{ prompt: prompt || null }],
            func: (options) => globalThis.PPPalette?.open(options),
        });
        return true;
    } catch (e) {
        return false;
    }
}

async function toastInTab(tab, message, variant = 'success') {
    try {
        await injectContent({ tabId: tab.id });
        await chrome.tabs.sendMessage(tab.id, { type: 'PP_TOAST', message, variant });
        return true;
    } catch (e) {
        return false;
    }
}

/** Prompts for the palette: favorites, recent, then the rest when there is no query. */
async function palettePrompts(query) {
    if (query) return PPApi.prompts({ q: query });

    const [favorites, recent, latest] = await Promise.all([
        PPApi.prompts({ filter: 'favorites' }).catch(() => []),
        PPApi.prompts({ filter: 'recent' }).catch(() => []),
        PPApi.prompts().catch(() => []),
    ]);
    const seen = new Set();
    const merged = [];
    [
        [favorites, 'favorites'],
        [recent, 'recent'],
        [latest, 'prompts'],
    ].forEach(([list, group]) =>
        list.forEach((prompt) => {
            if (seen.has(prompt.id)) return;
            seen.add(prompt.id);
            merged.push({ ...prompt, _group: group });
        }),
    );
    return merged.slice(0, 30);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Only our own pages and content scripts can reach the API through here.
    if (sender.id !== chrome.runtime.id) return false;

    const reply = (promise) =>
        promise.then((data) => sendResponse({ ok: true, data })).catch((error) => sendResponse({ ok: false, error: error.message, status: error.status }));

    switch (message?.type) {
        case 'PP_STATE':
            PPApi.getApiKey().then((key) => sendResponse({ ok: true, connected: !!key }));
            return true;
        case 'PP_PROMPTS':
            reply(palettePrompts(String(message.query || '').slice(0, 100)));
            return true;
        case 'PP_SNIPPETS':
            reply(PPApi.snippets());
            return true;
        case 'PP_CONNECT_ACCOUNT':
            reply(connectAccount(String(message.lang || 'en'), message.from === 'panel'));
            return true;
        case 'PP_COPY_PROMPT':
            reply(PPApi.copyPrompt(Number(message.id), message.variables && typeof message.variables === 'object' ? message.variables : {}));
            return true;
        default:
            return false;
    }
});

// ---------- Quick save ----------

async function quickSave(content, tab) {
    if (!(await PPApi.getApiKey())) {
        openUi(tab);
        notify(chrome.i18n.getMessage('notificationConnect'));
        return;
    }

    const settings = await getSettings();
    const lang = (settings.language || PPLocales.detectLanguage()).toUpperCase();
    const firstLine = content.split('\n').find((line) => line.trim())?.trim() || 'Quick Save';

    try {
        await PPApi.createPrompt({
            title: firstLine.length > 60 ? `${firstLine.slice(0, 57)}…` : firstLine,
            content,
            status: settings.defaultStatus,
            is_public: false,
            tags: [lang],
            notes: tab?.url ? `Source: ${tab.url}` : undefined,
        });
        const message = await t('savedToPocket');
        if (!(tab && (await toastInTab(tab, message)))) notify(message);
    } catch (error) {
        notify(error.message || chrome.i18n.getMessage('notificationFailed'));
    }
}

function notify(message) {
    chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: 'PromptPocket',
        message,
        priority: 1,
    });
}

// ---------- Sign in with a PromptPocket account ----------
// The site shows a consent page and redirects to our chromiumapp.org URL
// with the account API token in the fragment. The flow runs here because the
// popup closes as soon as the sign-in window takes focus.

let connecting = null;

function randomState() {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function connectAccount(lang, fromPanel) {
    if (!connecting) {
        connecting = runConnectFlow(PPLocales.SUPPORTED.includes(lang) ? lang : 'en', fromPanel).finally(() => (connecting = null));
    }
    return connecting;
}

async function runConnectFlow(lang, fromPanel) {
    const state = randomState();
    const query = new URLSearchParams({ redirect_uri: chrome.identity.getRedirectURL('connect'), state });
    // Keep the service worker alive while the sign-in window is open.
    const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000);

    let responseUrl;
    try {
        responseUrl = await chrome.identity.launchWebAuthFlow({ url: `${PPApi.siteUrl(lang, '/extension/connect')}?${query}`, interactive: true });
    } catch (e) {
        return { cancelled: true }; // window closed by the user
    } finally {
        clearInterval(keepAlive);
    }

    const params = new URLSearchParams(new URL(responseUrl).hash.slice(1));
    if (params.get('state') !== state) throw new Error(PPLocales.translate(lang, 'connectFailed'));
    if (params.get('error')) return { cancelled: true };

    const token = params.get('token') || '';
    if (!/^ppk_[A-Za-z0-9-]{20,200}$/.test(token)) throw new Error(PPLocales.translate(lang, 'connectFailed'));
    await PPApi.user(token);
    await chrome.storage.local.set({ apiKey: token });

    // The popup closed when the sign-in window opened: bring it back.
    if (!fromPanel) chrome.action.openPopup().catch(() => notify(PPLocales.translate(lang, 'connectedSuccess')));
    return { connected: true };
}
