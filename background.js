// PromptPocket — background service worker.
// Context menus, keyboard commands, omnibox ("pp"), API access for the
// in-page palette, and clipboard writes through an offscreen document.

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

async function createMenus() {
    await chrome.contextMenus.removeAll();
    const enabled = !!(await PPApi.getApiKey());

    chrome.contextMenus.create({ id: MENU.insert, title: chrome.i18n.getMessage('contextMenuInsert'), contexts: ['editable'], enabled });
    chrome.contextMenus.create({ id: MENU.save, title: chrome.i18n.getMessage('contextMenuSave'), contexts: ['selection'], enabled });
    chrome.contextMenus.create({ id: MENU.quickSave, title: chrome.i18n.getMessage('contextMenuQuickSave'), contexts: ['selection'], enabled });
}

async function updateMenus() {
    const enabled = !!(await PPApi.getApiKey());
    Object.values(MENU).forEach((id) => chrome.contextMenus.update(id, { enabled }, () => void chrome.runtime.lastError));
}

chrome.runtime.onInstalled.addListener(() => {
    createMenus();
    chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: false }).catch(() => {});
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.apiKey) updateMenus();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId === MENU.insert) {
        await openPalette(tab, { frameId: info.frameId });
    } else if (info.menuItemId === MENU.save) {
        await chrome.storage.local.set({ pendingSelection: info.selectionText, sourceUrl: tab?.url, sourceTitle: tab?.title });
        chrome.action.openPopup().catch(() => {});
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
            // Restricted page (chrome://, Web Store…): fall back to the popup.
            chrome.action.openPopup().catch(() => {});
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
    if (sender.id !== chrome.runtime.id || message?.target === 'offscreen') return false;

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
        notify(chrome.i18n.getMessage('notificationConnect'));
        chrome.action.openPopup().catch(() => {});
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

// ---------- Omnibox: "pp <query>" ----------

const xml = (text) =>
    String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

const omnibox = { timer: null, results: new Map() };

chrome.omnibox.onInputStarted.addListener(async () => {
    const connected = !!(await PPApi.getApiKey());
    chrome.omnibox.setDefaultSuggestion({
        description: xml(connected ? chrome.i18n.getMessage('omniboxDefault') : chrome.i18n.getMessage('notificationConnect')),
    });
});

chrome.omnibox.onInputChanged.addListener((text, suggest) => {
    clearTimeout(omnibox.timer);
    omnibox.timer = setTimeout(async () => {
        if (!(await PPApi.getApiKey())) return suggest([]);
        try {
            const prompts = await palettePrompts(text.trim().slice(0, 100));
            omnibox.results.clear();
            suggest(
                prompts.slice(0, 8).map((prompt) => {
                    omnibox.results.set(prompt.id, prompt);
                    const summary = (prompt.description || prompt.content || '').replace(/\s+/g, ' ').slice(0, 80);
                    return {
                        content: `#${prompt.id} ${prompt.title}`.slice(0, 120),
                        description: `<match>${xml(prompt.title)}</match>${summary ? ` <dim>— ${xml(summary)}</dim>` : ''}`,
                    };
                }),
            );
        } catch (e) {
            suggest([]);
        }
    }, 200);
});

chrome.omnibox.onInputEntered.addListener(async (text) => {
    if (!(await PPApi.getApiKey())) {
        chrome.action.openPopup().catch(() => {});
        return;
    }

    let prompt = null;
    const match = text.match(/^#(\d+)\b/);
    if (match) prompt = omnibox.results.get(Number(match[1])) || null;
    if (!prompt) prompt = (await PPApi.prompts({ q: text.trim().slice(0, 100) }).catch(() => []))[0] || null;
    if (!prompt) {
        notify(await t('noResults'));
        return;
    }

    // Omnibox use grants activeTab: open the palette on the prompt (variables, insert).
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (await openPalette(tab, { prompt })) return;

    // New tab page or restricted page: copy straight to the clipboard.
    try {
        const result = await PPApi.copyPrompt(prompt.id, {});
        await copyToClipboard(result.content);
        notify(`${await t('copied')} · ${prompt.title}`);
    } catch (error) {
        notify(error.message || (await t('failedToCopy')));
    }
});

// ---------- Clipboard (offscreen document) ----------

async function copyToClipboard(text) {
    const exists = await chrome.offscreen.hasDocument();
    if (!exists) {
        await chrome.offscreen.createDocument({
            url: 'offscreen.html',
            reasons: ['CLIPBOARD'],
            justification: 'Copy the prompt chosen in the address bar to the clipboard.',
        });
    }
    await chrome.runtime.sendMessage({ target: 'offscreen', type: 'PP_OFFSCREEN_COPY', text });
}
