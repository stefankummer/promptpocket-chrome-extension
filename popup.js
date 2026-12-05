// PromptPocket extension — popup and side panel (same page, ?mode=panel).

const LANGUAGE_TAGS = ['FR', 'EN', 'DE', 'ES', 'IT', 'PT', 'NL', 'PL', 'RU', 'JA', 'ZH'];
const PROMPT_LANGUAGES = ['EN', 'FR', 'DE', 'ES', 'IT', 'PT'];
const DEFAULT_SETTINGS = {
    defaultStatus: 'published',
    autoGetSelection: true,
    language: null,
    theme: 'system',
    openMode: 'popup',
};

const $ = (id) => document.getElementById(id);
const { escapeHtml } = PPText;

/** Small tag editor: chips + free text input with datalist suggestions. */
class ChipsInput {
    constructor(container, t) {
        this.container = container;
        this.input = container.querySelector('input');
        this.t = t;
        this.values = [];

        this.input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                this.add(this.input.value);
            } else if (e.key === 'Backspace' && !this.input.value && this.values.length) {
                this.values.pop();
                this.render();
            }
        });
        this.input.addEventListener('change', () => this.add(this.input.value));
        this.input.addEventListener('blur', () => this.add(this.input.value));
        container.addEventListener('click', (e) => {
            const remove = e.target.closest('[data-remove]');
            if (remove) {
                this.values.splice(Number(remove.dataset.remove), 1);
                this.render();
            } else {
                this.input.focus();
            }
        });
    }

    add(raw) {
        const value = (raw || '').replace(/,/g, '').trim().slice(0, 50);
        this.input.value = '';
        if (!value || this.values.some((v) => v.toLowerCase() === value.toLowerCase()) || this.values.length >= 20) return;
        this.values.push(value);
        this.render();
    }

    reset() {
        this.values = [];
        this.input.value = '';
        this.render();
    }

    render() {
        this.container.querySelectorAll('.chip').forEach((chip) => chip.remove());
        const html = this.values
            .map(
                (value, index) =>
                    `<span class="chip">${escapeHtml(value)}<button type="button" data-remove="${index}" title="${escapeHtml(this.t('remove'))}"><svg class="icon"><use href="#i-x"/></svg></button></span>`,
            )
            .join('');
        this.input.insertAdjacentHTML('beforebegin', html);
    }
}

class PopupApp {
    constructor() {
        this.isPanel = new URLSearchParams(location.search).get('mode') === 'panel';
        this.settings = { ...DEFAULT_SETTINGS };
        this.lang = 'en';
        this.apiKey = null;
        this.user = null;
        this.shortcuts = { palette: '', quickSave: '' };

        this.currentTab = 'add';
        this.items = new Map();
        this.snippets = null;
        this.tags = null;
        this.folders = null;
        this.skillsScope = 'mine';
        this.addType = 'prompt';
        this.skillNameTouched = false;
        this.toastTimer = null;
        this.searchTimers = {};
        this.loaded = {};
    }

    // ---------- Bootstrap ----------

    async init() {
        if (this.isPanel) document.documentElement.classList.add('panel');

        await this.loadSettings();
        this.applyTheme();
        await this.loadShortcuts();
        this.applyLanguage();

        this.promptTags = new ChipsInput(document.querySelector('[data-chips="promptTags"]'), (k) => this.t(k));
        this.skillTags = new ChipsInput(document.querySelector('[data-chips="skillTags"]'), (k) => this.t(k));

        this.bindEvents();
        chrome.windows.getCurrent().then((win) => (this.windowId = win.id)).catch(() => {});

        this.apiKey = await PPApi.getApiKey();
        if (this.apiKey) {
            await this.enterMain();
        } else {
            this.showView('loginView');
        }

        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local') return;
            // Keep the side panel in sync when the key changes elsewhere (popup, sign-in flow).
            if (changes.apiKey) {
                const next = changes.apiKey.newValue || null;
                if (next === this.apiKey) return;
                this.apiKey = next;
                this.resetCaches();
                next ? this.enterMain() : this.showView('loginView');
            } else if (changes.pendingSelection?.newValue && this.user) {
                // "Save to PromptPocket" while the side panel is already open.
                this.consumePendingSelection();
            }
        });
    }

    t(key, params) {
        return PPLocales.translate(this.lang, key, params);
    }

    async loadSettings() {
        const { settings } = await chrome.storage.sync.get(['settings']);
        this.settings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
        delete this.settings.apiEndpoint; // removed in 1.1.2: the endpoint is fixed
    }

    async saveSettings() {
        await chrome.storage.sync.set({ settings: this.settings });
    }

    async loadShortcuts() {
        try {
            const commands = await chrome.commands.getAll();
            const find = (name) => commands.find((c) => c.name === name)?.shortcut || '';
            this.shortcuts = { palette: find('open-palette'), quickSave: find('quick-save') };
        } catch (e) {
            // commands API unavailable: keep defaults
        }
    }

    applyTheme() {
        const theme = this.settings.theme || 'system';
        const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
        document.documentElement.classList.toggle('dark', dark);
    }

    applyLanguage() {
        this.lang = this.settings.language || PPLocales.detectLanguage();
        document.documentElement.lang = this.lang;

        document.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = this.t(el.dataset.i18n)));
        document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => (el.placeholder = this.t(el.dataset.i18nPlaceholder)));
        document.querySelectorAll('[data-i18n-title]').forEach((el) => (el.title = this.t(el.dataset.i18nTitle)));
        document.querySelectorAll('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', this.t(el.dataset.i18nAria)));

        $('registerLink').href = PPApi.siteUrl(this.lang, '/register');
        $('privacyPolicyLink').href = PPApi.siteUrl(this.lang, '/privacy');

        this.renderShortcuts();
    }

    /**
     * Chrome only assigns the suggested keys on a fresh install, and skips any
     * key already taken by another extension: say so instead of a bare "Not set".
     */
    renderShortcuts() {
        const paletteKey = this.shortcuts.palette || this.t('notSet');
        const quickKey = this.shortcuts.quickSave || this.t('notSet');
        $('paletteTip').innerHTML = this.htmlWithKbd('paletteTipText', 'shortcut', paletteKey);
        $('quickSaveTip').innerHTML = this.htmlWithKbd('quickSaveTip', 'shortcut', quickKey);
        $('shortcutPalette').textContent = paletteKey;
        $('shortcutQuickSave').textContent = quickKey;
        $('shortcutPalette').classList.toggle('unset', !this.shortcuts.palette);
        $('shortcutQuickSave').classList.toggle('unset', !this.shortcuts.quickSave);
        $('shortcutsHint').classList.toggle('hidden', !!(this.shortcuts.palette && this.shortcuts.quickSave));
    }

    /** Shortcuts may have been changed in chrome://extensions/shortcuts meanwhile. */
    async refreshShortcuts() {
        await this.loadShortcuts();
        this.renderShortcuts();
    }

    /** Translated text where one placeholder becomes a <kbd>. */
    htmlWithKbd(key, param, value) {
        const marker = '\u0000';
        return escapeHtml(this.t(key, { [param]: marker })).replace(marker, `<kbd>${escapeHtml(value)}</kbd>`);
    }

    resetCaches() {
        this.items.clear();
        this.snippets = null;
        this.tags = null;
        this.folders = null;
        this.loaded = {};
    }

    // ---------- Views ----------

    showView(id) {
        document.querySelectorAll('.view').forEach((v) => v.classList.toggle('hidden', v.id !== id));
    }

    async enterMain() {
        this.showLoading();
        try {
            this.user = await PPApi.user();
        } catch (error) {
            this.hideLoading();
            if (error.status === 401) {
                await chrome.storage.local.remove(['apiKey']);
                this.apiKey = null;
                this.showView('loginView');
                this.toast(this.t('sessionExpired'), 'error');
            } else {
                this.showView('mainView');
                this.toast(this.t('loadFailed'), 'error');
            }
            return;
        }
        this.hideLoading();

        this.showView('mainView');
        this.ensureSnippets(); // needed to detect variables hidden in snippets

        // The extension opens on "Add"; a selection saved from the context menu prefills it.
        if (!(await this.consumePendingSelection())) this.openAdd(this.addType);
    }

    async consumePendingSelection() {
        const pending = await chrome.storage.local.get(['pendingSelection', 'sourceUrl']);
        if (!pending.pendingSelection) return false;
        await chrome.storage.local.remove(['pendingSelection', 'sourceUrl', 'sourceTitle']);
        this.showView('mainView');
        this.openAdd('prompt', { content: pending.pendingSelection, sourceUrl: pending.sourceUrl });
        return true;
    }

    showTab(tab) {
        if (tab === 'add') {
            this.openAdd(this.addType);
            return;
        }
        this.setActiveTab(tab);
        this.showPane(`${tab}Pane`);

        if (tab === 'prompts') {
            const query = $('promptsSearch').value.trim();
            if (!this.loaded.prompts) this.searchPrompts(query);
            else if (this.recentStale && !query) this.loadPromptsHome();
        }
        if (tab === 'snippets') this.renderSnippets();
        if (tab === 'skills' && !this.loaded.skills) this.searchSkills('');
    }

    setActiveTab(tab) {
        this.currentTab = tab;
        document.querySelectorAll('.tab').forEach((el) => el.classList.toggle('active', el.dataset.tab === tab));
    }

    showPane(id) {
        document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('active', p.id === id));
        $(id).scrollTop = 0;
    }

    // ---------- Data ----------

    async ensureSnippets(force = false) {
        if (this.snippets && !force) return this.snippets;
        try {
            this.snippets = await PPApi.snippets();
        } catch (e) {
            this.snippets = this.snippets || [];
        }
        return this.snippets;
    }

    remember(kind, item) {
        this.items.set(`${kind}:${item.id}`, item);
    }

    // ---------- Lists ----------

    skeleton(container, count = 3) {
        container.innerHTML = '<div class="skeleton"></div>'.repeat(count);
    }

    empty(container, message) {
        container.innerHTML = `<div class="empty">${escapeHtml(message)}</div>`;
    }

    itemHtml(kind, item) {
        const icons = { prompt: 'i-prompts', snippet: 'i-snippets', skill: 'i-skills' };
        let title = item.title;
        let sub = item.description || '';
        let mono = false;

        if (kind === 'snippet') {
            title = item.name;
            sub = item.description || item.content;
            mono = !item.description;
        } else if (kind === 'skill') {
            sub = item.description || item.name;
            mono = !item.description;
        } else if (!sub) {
            sub = item.content;
            mono = true;
        }

        const star = item.is_favorite ? '<svg class="icon star"><use href="#i-star"/></svg>' : '';
        const quickCopy =
            kind === 'skill'
                ? ''
                : `<span class="icon-btn icon-btn-sm" role="button" tabindex="0" data-action="copy" title="${escapeHtml(this.t('copy'))}"><svg class="icon"><use href="#i-copy"/></svg></span>`;

        return `<button type="button" class="item" data-kind="${kind}" data-id="${escapeHtml(item.id)}">
            <span class="item-icon ${kind}"><svg class="icon"><use href="#${icons[kind]}"/></svg></span>
            <span class="item-body">
                <span class="item-title">${star}<span>${escapeHtml(title)}</span></span>
                <span class="item-sub${mono ? ' mono' : ''}">${escapeHtml((sub || '').slice(0, 160))}</span>
            </span>
            ${quickCopy}
        </button>`;
    }

    renderList(container, kind, items, emptyMessage) {
        if (!items.length) {
            this.empty(container, emptyMessage);
            return;
        }
        items.forEach((item) => this.remember(kind, item));
        container.innerHTML = items.map((item) => this.itemHtml(kind, item)).join('');
    }

    /** Favorites and recently used prompts, shown above the library when there is no search. */
    async loadPromptsHome() {
        const favorites = $('favoritesList');
        const recent = $('recentList');
        if (!this.loaded.promptsHome) {
            this.skeleton(favorites, 2);
            this.skeleton(recent, 2);
        }

        const [favs, recents] = await Promise.allSettled([PPApi.prompts({ filter: 'favorites' }), PPApi.prompts({ filter: 'recent' })]);
        this.loaded.promptsHome = true;
        this.recentStale = false;

        if (favs.status === 'fulfilled') this.renderList(favorites, 'prompt', favs.value.slice(0, 5), this.t('noFavorites'));
        else this.empty(favorites, this.t('loadFailed'));

        if (recents.status === 'fulfilled') this.renderList(recent, 'prompt', recents.value.slice(0, 5), this.t('noRecent'));
        else this.empty(recent, this.t('loadFailed'));
    }

    debounce(key, fn, delay = 250) {
        clearTimeout(this.searchTimers[key]);
        this.searchTimers[key] = setTimeout(fn, delay);
    }

    async searchPrompts(query) {
        const list = $('promptsList');
        $('promptsHome').classList.toggle('hidden', !!query);
        $('promptsTips').classList.toggle('hidden', !!query);
        if (!query) this.loadPromptsHome();
        if (!this.loaded.prompts) this.skeleton(list);
        try {
            const prompts = await PPApi.prompts({ q: query });
            this.loaded.prompts = true;
            this.renderList(list, 'prompt', prompts, query ? this.t('noResults') : this.t('noPromptsYet'));
        } catch (e) {
            this.empty(list, this.t('loadFailed'));
        }
    }

    async renderSnippets() {
        const list = $('snippetsList');
        if (!this.snippets) this.skeleton(list);
        await this.ensureSnippets();
        const query = $('snippetsSearch').value.trim().toLowerCase();
        const filtered = query
            ? this.snippets.filter((s) => [s.name, s.description, s.content].some((v) => (v || '').toLowerCase().includes(query)))
            : this.snippets;
        this.renderList(list, 'snippet', filtered, query ? this.t('noResults') : this.t('noSnippetsYet'));
    }

    async searchSkills(query) {
        const list = $('skillsList');
        if (!this.loaded.skills) this.skeleton(list);
        try {
            const skills = await PPApi.skills({ q: query, scope: this.skillsScope === 'public' ? 'public' : undefined });
            this.loaded.skills = true;
            this.renderList(list, 'skill', skills, query || this.skillsScope === 'public' ? this.t('noResults') : this.t('noSkillsYet'));
        } catch (e) {
            this.empty(list, this.t('loadFailed'));
        }
    }

    onListClick(event) {
        const row = event.target.closest('.item');
        if (!row) return;
        const item = this.items.get(`${row.dataset.kind}:${row.dataset.id}`);
        if (!item) return;

        if (event.target.closest('[data-action="copy"]')) {
            event.stopPropagation();
            this.quickCopy(row.dataset.kind, item);
        } else {
            this.openDetail(row.dataset.kind, item);
        }
    }

    async quickCopy(kind, item) {
        await this.ensureSnippets();
        if (PPText.collectVariables(item.content, this.snippets).length) {
            this.openDetail(kind, item);
            return;
        }
        const text = await this.resolveText(kind, item, {});
        if (text !== null) await this.copyText(text);
    }

    // ---------- Detail ----------

    highlight(content) {
        return escapeHtml(content)
            .replace(/\{snippet:([a-zA-Z0-9_-]+)\}/g, '<span class="snippet-token">{snippet:$1}</span>')
            .replace(/\{(?!snippet:)([^{}\n]{1,60})\}/g, '<span class="var-token">{$1}</span>');
    }

    async openDetail(kind, item) {
        this.returnTab = this.currentTab;
        this.showPane('detailPane');
        const container = $('detailContent');

        if (kind === 'skill') {
            this.skeleton(container, 3);
            try {
                const skill = await PPApi.skill(item.id);
                this.renderSkillDetail(skill);
            } catch (e) {
                this.empty(container, this.t('loadFailed'));
            }
            return;
        }

        await this.ensureSnippets();
        this.renderTextDetail(kind, item);
    }

    renderTextDetail(kind, item) {
        const container = $('detailContent');
        const content = item.content || '';
        const variables = PPText.collectVariables(content, this.snippets);
        const snippetNames = PPText.extractSnippetNames(content);

        const title = kind === 'snippet' ? item.name : item.title;
        const sub = kind === 'snippet' ? `{snippet:${item.name}}` : '';
        const tags = (item.tags || []).filter((tag) => !LANGUAGE_TAGS.includes(String(tag).toUpperCase()));
        const author = item.is_owner === false && item.author ? this.t('byAuthor', { name: item.author.pseudo || item.author.name }) : '';

        let html = `<h2 class="detail-title">${escapeHtml(title)}</h2>`;
        if (sub) html += `<p class="detail-sub mono">${escapeHtml(sub)}</p>`;
        if (item.description) html += `<p class="detail-sub">${escapeHtml(item.description)}</p>`;
        if (author) html += `<p class="detail-sub">${escapeHtml(author)}</p>`;
        if (tags.length) html += `<div class="chips">${tags.map((tag) => `<span class="chip">#${escapeHtml(tag)}</span>`).join('')}</div>`;
        html += `<div class="content-preview">${this.highlight(content)}</div>`;
        if (snippetNames.length) html += `<p class="info-line">${escapeHtml(this.t('usesSnippets'))}: ${snippetNames.map((n) => `<code>${escapeHtml(n)}</code>`).join(', ')}</p>`;

        if (variables.length) {
            html += `<div class="variables"><p class="variables-title">${escapeHtml(this.t('fillVariables'))}</p>`;
            variables.forEach((name, index) => {
                const label = PPText.humanize(name);
                html += `<label class="field"><span class="field-label">${escapeHtml(label)}</span><input type="text" data-variable="${escapeHtml(name)}" placeholder="${escapeHtml(label)}…" autocomplete="off" ${index === 0 ? 'autofocus' : ''}/></label>`;
            });
            html += '</div>';
        }

        html += `<div class="detail-actions">
            <button type="button" class="btn btn-filled" data-detail="copy"><svg class="icon"><use href="#i-copy"/></svg>${escapeHtml(this.t('copy'))}</button>
            <button type="button" class="btn btn-tonal" data-detail="insert"><svg class="icon"><use href="#i-insert"/></svg>${escapeHtml(this.t('insert'))}</button>
        </div>`;

        const link = kind === 'prompt' && item.uuid ? PPApi.siteUrl(this.lang, `/p/${item.uuid}`) : PPApi.siteUrl(this.lang, '/snippets');
        html += `<a class="detail-link" href="${escapeHtml(link)}" target="_blank" rel="noopener"><svg class="icon"><use href="#i-external"/></svg>${escapeHtml(this.t('openOnSite'))}</a>`;

        container.innerHTML = html;
        container.querySelector('input[data-variable]')?.focus();

        const run = async (action) => {
            // Must start inside the click: the permission prompt needs the user gesture.
            const access = action === 'insert' ? this.requestPageAccess() : null;
            const values = {};
            container.querySelectorAll('input[data-variable]').forEach((input) => (values[input.dataset.variable] = input.value));
            const text = await this.resolveText(kind, item, values);
            if (text === null) return;
            action === 'insert' ? await this.insertText(text, access) : await this.copyText(text);
        };

        container.querySelectorAll('[data-detail]').forEach((btn) => btn.addEventListener('click', () => run(btn.dataset.detail)));
        container.querySelectorAll('input[data-variable]').forEach((input) =>
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    run(e.metaKey || e.ctrlKey ? 'insert' : 'copy');
                }
            }),
        );
    }

    renderSkillDetail(skill) {
        this.remember('skill', skill);
        const container = $('detailContent');
        const tags = (skill.tags || []).map((tag) => tag.name || tag);
        const author = skill.is_owner === false && skill.user ? this.t('byAuthor', { name: skill.user.pseudo || skill.user.name }) : '';
        const files = skill.files || [];

        let html = `<h2 class="detail-title">${escapeHtml(skill.title)}</h2>`;
        html += `<p class="detail-sub mono">${escapeHtml(skill.name)}${skill.version ? ` · v${escapeHtml(skill.version)}` : ''}</p>`;
        if (skill.description) html += `<p class="detail-sub">${escapeHtml(skill.description)}</p>`;
        if (author) html += `<p class="detail-sub">${escapeHtml(author)}</p>`;
        if (tags.length) html += `<div class="chips">${tags.map((tag) => `<span class="chip">#${escapeHtml(tag)}</span>`).join('')}</div>`;
        html += `<div class="content-preview">${escapeHtml(skill.skill_md || skill.content || '')}</div>`;
        if (files.length) {
            html += `<p class="info-line"><svg class="icon" style="width:14px;height:14px;vertical-align:-2px"><use href="#i-file"/></svg> ${escapeHtml(this.t('filesCount', { count: files.length + 1 }))}: SKILL.md, ${files
                .slice(0, 6)
                .map((f) => `<code>${escapeHtml(f.path)}</code>`)
                .join(', ')}${files.length > 6 ? '…' : ''}</p>`;
        }
        html += `<div class="detail-actions">
            <button type="button" class="btn btn-filled" data-detail="copy-md"><svg class="icon"><use href="#i-copy"/></svg>${escapeHtml(this.t('copySkillMd'))}</button>
            <button type="button" class="btn btn-tonal" data-detail="zip"><svg class="icon"><use href="#i-download"/></svg>${escapeHtml(this.t('downloadZip'))}</button>
        </div>`;
        if (skill.uuid) {
            html += `<a class="detail-link" href="${escapeHtml(PPApi.siteUrl(this.lang, `/s/${skill.uuid}`))}" target="_blank" rel="noopener"><svg class="icon"><use href="#i-external"/></svg>${escapeHtml(this.t('openOnSite'))}</a>`;
        }

        container.innerHTML = html;
        container.querySelector('[data-detail="copy-md"]').addEventListener('click', () => this.copyText(skill.skill_md || skill.content || ''));
        container.querySelector('[data-detail="zip"]').addEventListener('click', () => this.downloadSkill(skill));
    }

    closeDetail() {
        this.showTab(this.returnTab || 'prompts');
    }

    /** Final text of a prompt (server-side copy: snippets + tracking) or snippet (local). */
    async resolveText(kind, item, values) {
        try {
            if (kind === 'prompt') {
                const result = await PPApi.copyPrompt(item.id, values);
                // Variables that only appear inside snippets are filled locally.
                const text = PPText.fillVariables(result.content, values);
                if (result.missing_snippets?.length) {
                    setTimeout(() => this.toast(`${this.t('missingSnippets')}: ${result.missing_snippets.join(', ')}`, 'error'), 1600);
                }
                this.recentStale = true; // refresh "Recently used" next time
                return text;
            }
            const { text, missing } = PPText.resolveSnippetsLocally(item.content, this.snippets);
            if (missing.length) {
                setTimeout(() => this.toast(`${this.t('missingSnippets')}: ${missing.join(', ')}`, 'error'), 1600);
            }
            return PPText.fillVariables(text, values);
        } catch (error) {
            this.toast(error.message || this.t('failedToCopy'), 'error');
            return null;
        }
    }

    async copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
            this.toast(this.t('copied'));
        } catch (e) {
            this.toast(this.t('failedToCopy'), 'error');
        }
    }

    /**
     * The popup gets activeTab when it opens; the side panel does not, so it
     * asks once for the optional host permissions (no prompt once granted).
     */
    requestPageAccess() {
        if (!this.isPanel) return Promise.resolve(true);
        return chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] }).catch(() => false);
    }

    /** Insert into the focused field of the active tab; copies as a fallback. */
    async insertText(text, access = Promise.resolve(true)) {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        const allowed = await access;
        const inserted = tab?.id && allowed ? await this.tryInsert(tab, text) : false;

        if (inserted) {
            this.toast(this.t('inserted'));
            if (!this.isPanel) setTimeout(() => window.close(), 600);
        } else {
            await navigator.clipboard.writeText(text).catch(() => {});
            this.toast(this.t('insertFailed'), 'error');
        }
    }

    /** true when the text landed in the page's focused field. */
    async tryInsert(tab, text) {
        try {
            await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['lib/text.js'] });
            const [result] = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                args: [text],
                func: (value) => {
                    const el = PPText.findEditableTarget(document);
                    return el ? PPText.insertIntoElement(el, value) : false;
                },
            });
            return result?.result === true;
        } catch (e) {
            return false; // chrome:// pages, the Web Store, or no access
        }
    }

    async downloadSkill(skill) {
        this.showLoading();
        try {
            const response = await PPApi.downloadSkill(skill.id);
            const blob = await response.blob();
            const disposition = response.headers.get('Content-Disposition') || '';
            const match = disposition.match(/filename="?([^";]+)"?/i);
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = match ? match[1] : `${skill.name}.zip`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
            this.toast(this.t('downloaded'));
        } catch (error) {
            this.toast(error.message || this.t('loadFailed'), 'error');
        } finally {
            this.hideLoading();
        }
    }

    // ---------- Add ----------

    async openAdd(type = 'prompt', prefill = {}) {
        this.setActiveTab('add');
        this.showPane('addPane');
        this.setAddType(type);

        if (type === 'prompt') {
            if (prefill.content) {
                $('promptContent').value = prefill.content;
                if (!$('promptTitle').value) $('promptTitle').value = this.titleFrom(prefill.content);
                if (prefill.sourceUrl && !$('promptNotes').value) $('promptNotes').value = `Source: ${prefill.sourceUrl}`;
            } else if (this.settings.autoGetSelection && !$('promptContent').value) {
                this.useSelection();
            }
        }

        this.loadFormData();
    }

    titleFrom(content) {
        const firstLine = content.split('\n').find((line) => line.trim()) || '';
        const clean = firstLine.trim();
        return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean;
    }

    setAddType(type) {
        this.addType = type;
        document.querySelectorAll('#addType .segment').forEach((el) => el.classList.toggle('active', el.dataset.type === type));
        $('promptForm').hidden = type !== 'prompt';
        $('snippetForm').hidden = type !== 'snippet';
        $('skillForm').hidden = type !== 'skill';
    }

    async loadFormData() {
        const lang = this.lang.toUpperCase();
        if (!$('promptLanguage').dataset.touched) {
            $('promptLanguage').value = PROMPT_LANGUAGES.includes(lang) ? lang : 'EN';
        }
        $('promptPublished').checked = this.settings.defaultStatus !== 'draft';

        if (!this.tags) {
            this.tags = await PPApi.tags().catch(() => []);
            $('tagSuggestions').innerHTML = this.tags
                .filter((tag) => !LANGUAGE_TAGS.includes(String(tag.name).toUpperCase()))
                .map((tag) => `<option value="${escapeHtml(tag.name)}"></option>`)
                .join('');
        }
        if (!this.folders) {
            this.folders = await PPApi.folders().catch(() => []);
            this.renderFolderOptions();
        }
    }

    renderFolderOptions(selectedId = '') {
        $('promptFolder').innerHTML =
            `<option value="">${escapeHtml(this.t('noFolder'))}</option>` +
            (this.folders || []).map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)}</option>`).join('') +
            `<option value="__new">＋ ${escapeHtml(this.t('createFolder'))}…</option>`;
        $('promptFolder').value = String(selectedId);
    }

    async onFolderChange() {
        if ($('promptFolder').value !== '__new') return;
        const name = (window.prompt(this.t('createFolder')) || '').trim();
        if (!name) {
            $('promptFolder').value = '';
            return;
        }
        try {
            const folder = await PPApi.createFolder(name);
            this.folders.push(folder);
            this.renderFolderOptions(folder.id);
        } catch (error) {
            this.renderFolderOptions();
            this.toast(error.message || this.t('failedToSave'), 'error');
        }
    }

    async useSelection() {
        try {
            const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
            if (!tab?.id) return;
            const [result] = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: () => window.getSelection()?.toString() || '',
            });
            const text = (result?.result || '').trim();
            if (text) {
                $('promptContent').value = text;
                if (!$('promptTitle').value) $('promptTitle').value = this.titleFrom(text);
            }
        } catch (e) {
            // No access to this page (chrome://, store, side panel without permission)
        }
    }

    markInvalid(ids) {
        let ok = true;
        ids.forEach((id) => {
            const el = $(id);
            const invalid = !el.value.trim() || (el.pattern && !new RegExp(`^${el.pattern}$`).test(el.value.trim()));
            el.setAttribute('aria-invalid', invalid ? 'true' : 'false');
            if (invalid) ok = false;
        });
        if (!ok) this.toast(this.t('requiredFields'), 'error');
        return ok;
    }

    async submit(type) {
        const forms = {
            prompt: {
                required: ['promptTitle', 'promptContent'],
                send: () => {
                    this.promptTags.add(this.promptTags.input.value);
                    const folderId = $('promptFolder').value;
                    return PPApi.createPrompt({
                        title: $('promptTitle').value.trim(),
                        content: $('promptContent').value.trim(),
                        description: $('promptDescription').value.trim() || undefined,
                        notes: $('promptNotes').value.trim() || undefined,
                        status: $('promptPublished').checked ? 'published' : 'draft',
                        is_public: $('promptPublic').checked,
                        tags: [...this.promptTags.values, $('promptLanguage').value],
                        folder_id: folderId && folderId !== '__new' ? Number(folderId) : undefined,
                    });
                },
                done: () => {
                    $('promptForm').reset();
                    this.promptTags.reset();
                    this.renderFolderOptions();
                    this.loaded.prompts = false;
                    this.tags = null;
                    return { message: 'promptSaved', tab: 'prompts' };
                },
            },
            snippet: {
                required: ['snippetName', 'snippetContent'],
                send: () =>
                    PPApi.createSnippet({
                        name: $('snippetName').value.trim(),
                        content: $('snippetContent').value,
                        description: $('snippetDescription').value.trim() || undefined,
                    }),
                done: (snippet) => {
                    $('snippetForm').reset();
                    if (this.snippets) this.snippets.push(snippet);
                    return { message: 'snippetSaved', tab: 'snippets' };
                },
            },
            skill: {
                required: ['skillTitle', 'skillName', 'skillContent'],
                send: () => {
                    this.skillTags.add(this.skillTags.input.value);
                    return PPApi.createSkill({
                        title: $('skillTitle').value.trim(),
                        name: $('skillName').value.trim().toLowerCase(),
                        description: $('skillDescription').value.trim() || undefined,
                        content: $('skillContent').value,
                        tags: this.skillTags.values,
                        status: $('skillPublished').checked ? 'published' : 'draft',
                        is_public: $('skillPublic').checked,
                    });
                },
                done: () => {
                    $('skillForm').reset();
                    this.skillTags.reset();
                    this.skillNameTouched = false;
                    this.skillsScope = 'mine';
                    this.loaded.skills = false;
                    return { message: 'skillSaved', tab: 'skills' };
                },
            },
        };

        const form = forms[type];
        if (!this.markInvalid(form.required)) return;

        this.showLoading();
        try {
            const created = await form.send();
            const { message, tab } = form.done(created);
            this.toast(this.t(message));
            this.showTab(tab);
        } catch (error) {
            this.toast(error.message || this.t('failedToSave'), 'error');
        } finally {
            this.hideLoading();
        }
    }

    // ---------- Settings ----------

    openSettings() {
        this.refreshShortcuts();
        $('languageSelect').value = this.lang;
        $('themeSelect').value = this.settings.theme || 'system';
        $('defaultStatus').value = this.settings.defaultStatus;
        $('openModeSelect').value = this.settings.openMode === 'panel' ? 'panel' : 'popup';
        $('autoGetSelection').checked = !!this.settings.autoGetSelection;
        $('versionLabel').textContent = `v${chrome.runtime.getManifest().version}`;

        const signedIn = !!(this.apiKey && this.user);
        $('accountCard').classList.toggle('hidden', !signedIn);
        if (signedIn) {
            const name = this.user.pseudo || this.user.name || this.user.email;
            $('userName').textContent = name;
            $('userAvatar').textContent = (name || 'U').charAt(0).toUpperCase();
        }
        this.showView('settingsView');
    }

    leaveSettings() {
        this.showView(this.apiKey ? 'mainView' : 'loginView');
    }

    async updateSettings() {
        this.settings.openMode = $('openModeSelect').value === 'panel' ? 'panel' : 'popup';
        this.settings.language = $('languageSelect').value;
        this.settings.theme = $('themeSelect').value;
        this.settings.defaultStatus = $('defaultStatus').value;
        this.settings.autoGetSelection = $('autoGetSelection').checked;
        await this.saveSettings();
        this.applyTheme();
        this.applyLanguage();
        if (this.folders) this.renderFolderOptions($('promptFolder').value);
        this.toast(this.t('settingsSaved'));
    }

    // ---------- UI helpers ----------

    toast(message, type = 'info') {
        const el = $('toast');
        el.textContent = message;
        el.className = `toast show ${type === 'error' ? 'error' : ''}`;
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
    }

    showLoading() {
        $('loading').classList.remove('hidden');
    }

    hideLoading() {
        $('loading').classList.add('hidden');
    }

    // ---------- Events ----------

    bindEvents() {
        matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyTheme());

        // Login
        $('signInBtn').addEventListener('click', () => this.signIn());

        // Header
        $('settingsBtn').addEventListener('click', () => this.openSettings());
        $('panelBtn').addEventListener('click', async () => {
            try {
                const win = await chrome.windows.getCurrent();
                await chrome.sidePanel.open({ windowId: win.id });
                window.close();
            } catch (e) {
                this.toast(e.message, 'error');
            }
        });

        // Navigation
        document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => this.showTab(tab.dataset.tab)));
        ['favoritesList', 'recentList', 'promptsList', 'snippetsList', 'skillsList'].forEach((id) =>
            $(id).addEventListener('click', (e) => this.onListClick(e)),
        );
        $('detailBack').addEventListener('click', () => this.closeDetail());

        // Search
        $('promptsSearch').addEventListener('input', (e) => this.debounce('prompts', () => this.searchPrompts(e.target.value.trim())));
        $('snippetsSearch').addEventListener('input', () => this.renderSnippets());
        $('skillsSearch').addEventListener('input', (e) => this.debounce('skills', () => this.searchSkills(e.target.value.trim())));
        document.querySelectorAll('#skillsScope .segment').forEach((btn) =>
            btn.addEventListener('click', () => {
                this.skillsScope = btn.dataset.scope;
                document.querySelectorAll('#skillsScope .segment').forEach((el) => el.classList.toggle('active', el === btn));
                this.loaded.skills = false;
                this.searchSkills($('skillsSearch').value.trim());
            }),
        );

        // Add
        document.querySelectorAll('#addType .segment').forEach((btn) => btn.addEventListener('click', () => this.setAddType(btn.dataset.type)));
        $('useSelectionBtn').addEventListener('click', () => this.useSelection());
        $('promptFolder').addEventListener('change', () => this.onFolderChange());
        $('promptLanguage').addEventListener('change', (e) => (e.target.dataset.touched = '1'));
        $('skillTitle').addEventListener('input', () => {
            if (!this.skillNameTouched) $('skillName').value = PPText.slugify($('skillTitle').value);
        });
        $('skillName').addEventListener('input', () => (this.skillNameTouched = true));
        ['promptForm', 'snippetForm', 'skillForm'].forEach((id) =>
            $(id).addEventListener('submit', (e) => {
                e.preventDefault();
                this.submit(id.replace('Form', ''));
            }),
        );
        document.querySelectorAll('.form input, .form textarea').forEach((el) => el.addEventListener('input', () => el.removeAttribute('aria-invalid')));

        // Settings
        $('settingsBack').addEventListener('click', () => this.leaveSettings());
        $('shortcutsBtn').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
        // Settings are saved as soon as they change.
        ['languageSelect', 'themeSelect', 'defaultStatus', 'autoGetSelection'].forEach((id) =>
            $(id).addEventListener('change', () => this.updateSettings()),
        );
        $('openModeSelect').addEventListener('change', () => {
            const openMode = $('openModeSelect').value === 'panel' ? 'panel' : 'popup';
            const switchToPanel = openMode === 'panel' && !this.isPanel;
            // Must run inside the user gesture, before any await.
            if (switchToPanel && this.windowId) chrome.sidePanel.open({ windowId: this.windowId }).catch(() => {});
            this.updateSettings().then(() => switchToPanel && window.close());
        });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') this.refreshShortcuts();
        });
        $('logoutBtn').addEventListener('click', async () => {
            await chrome.storage.local.remove(['apiKey']);
            this.apiKey = null;
            this.user = null;
            this.resetCaches();
            this.showView('loginView');
            this.toast(this.t('loggedOut'));
        });
        $('clearDataBtn').addEventListener('click', async () => {
            if (!confirm(this.t('clearDataConfirm'))) return;
            await chrome.storage.sync.clear();
            await chrome.storage.local.clear();
            this.apiKey = null;
            this.user = null;
            this.settings = { ...DEFAULT_SETTINGS };
            this.resetCaches();
            this.applyTheme();
            this.applyLanguage();
            this.showView('loginView');
            this.toast(this.t('dataCleaned'));
        });
    }

    /** "Sign in with PromptPocket": the background runs the web sign-in flow and stores the key. */
    async signIn() {
        const button = $('signInBtn');
        button.disabled = true;
        try {
            const response = await chrome.runtime.sendMessage({ type: 'PP_CONNECT_ACCOUNT', lang: this.lang, from: this.isPanel ? 'panel' : 'popup' });
            if (!response?.ok) this.toast(response?.error || this.t('connectFailed'), 'error');
            else if (response.data?.connected) this.toast(this.t('connectedSuccess'));
        } catch (e) {
            // The popup is closing: the background brings it back once connected.
        } finally {
            button.disabled = false;
        }
    }
}

document.addEventListener('DOMContentLoaded', () => new PopupApp().init());
