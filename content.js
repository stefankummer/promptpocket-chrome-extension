// PromptPocket — in-page palette and toasts.
// Injected on demand (activeTab + scripting) after locales.js and lib/text.js.
// It may be injected several times in the same page: keep it idempotent.

(function (root) {
    if (root.PPPalette) return;

    const { escapeHtml } = root.PPText;
    const ICONS = {
        search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
        prompt: '<rect width="8" height="18" x="3" y="3" rx="1"/><path d="M7 3v18"/><path d="M20.4 18.9c.2.5-.1 1.1-.6 1.3l-1.9.7c-.5.2-1.1-.1-1.3-.6L11.1 5.1c-.2-.5.1-1.1.6-1.3l1.9-.7c.5-.2 1.1.1 1.3.6Z"/>',
        snippet: '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
        star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
        back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
        insert: '<path d="M5 4h1a3 3 0 0 1 3 3 3 3 0 0 1 3-3h1"/><path d="M13 20h-1a3 3 0 0 1-3-3 3 3 0 0 1-3 3H5"/><path d="M5 16H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h1"/><path d="M13 8h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-7"/><path d="M9 7v10"/>',
        copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
        check: '<path d="M20 6 9 17l-5-5"/>',
        alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    };
    const icon = (name, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
    const MARK =
        '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 37V11h10.5a9.5 9.5 0 0 1 0 19H14" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M24.5 16.75c.45 2.4 1.35 3.3 3.75 3.75-2.4.45-3.3 1.35-3.75 3.75-.45-2.4-1.35-3.3-3.75-3.75 2.4-.45 3.3-1.35 3.75-3.75z" fill="#ff8a70"/></svg>';

    const STYLE = `
        :host { all: initial; }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        .wrap {
            --primary: #00777a; --on-primary: #fff; --primary-container: #9ff0ea; --on-primary-container: #002021;
            --secondary-container: #d3e6e4; --on-secondary-container: #051f1e;
            --tertiary-container: #ffdad2; --on-tertiary-container: #3c0800;
            --error-container: #ffdad6; --on-error-container: #410002;
            --surface: #f6fbfa; --surface-low: #eff5f4; --surface-high: #e3e9e8; --on-surface: #171d1c; --on-surface-variant: #3f4947;
            --outline: #6f7977; --outline-variant: #bec9c7; --inverse-surface: #2b3231; --inverse-on-surface: #ecf2f1;
            font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
            font-size: 14px; line-height: 1.45; color: var(--on-surface);
        }
        .wrap.dark {
            --primary: #5fdad4; --on-primary: #003738; --primary-container: #00575a; --on-primary-container: #9ff0ea;
            --secondary-container: #324b4a; --on-secondary-container: #cce8e6;
            --tertiary-container: #862513; --on-tertiary-container: #ffdad2;
            --error-container: #93000a; --on-error-container: #ffdad6;
            --surface: #0e1514; --surface-low: #171d1c; --surface-high: #252b2b; --on-surface: #dde4e3; --on-surface-variant: #bec9c7;
            --outline: #899391; --outline-variant: #3f4947; --inverse-surface: #dde4e3; --inverse-on-surface: #2b3231;
        }
        .icon { width: 18px; height: 18px; flex-shrink: 0; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

        .backdrop { position: fixed; inset: 0; z-index: 2147483646; background: rgba(0, 0, 0, 0.32); animation: fade 120ms ease-out; }
        .palette {
            position: fixed; z-index: 2147483647; top: 12vh; left: 50%; transform: translateX(-50%);
            width: min(600px, calc(100vw - 32px)); max-height: 70vh; display: flex; flex-direction: column;
            background: var(--surface); border-radius: 28px; overflow: hidden;
            box-shadow: 0 1px 3px rgba(0,0,0,.3), 0 8px 24px 6px rgba(0,0,0,.2);
            animation: pop 160ms cubic-bezier(0.2, 0, 0, 1);
        }
        @keyframes fade { from { opacity: 0; } }
        @keyframes pop { from { opacity: 0; transform: translate(-50%, -8px) scale(.98); } }

        .head { display: flex; align-items: center; gap: 12px; padding: 16px 20px 12px; }
        .mark { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 9px; background: #00777a; color: #fff; flex-shrink: 0; }
        .mark svg { width: 100%; height: 100%; }
        .search { flex: 1; display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 16px; border-radius: 999px; background: var(--surface-high); color: var(--on-surface-variant); }
        .search input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; color: var(--on-surface); font: inherit; font-size: 15px; }
        .filters { display: flex; gap: 8px; padding: 0 20px 12px; }
        .filter { height: 32px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--outline); background: transparent; color: var(--on-surface-variant); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
        .filter.active { background: var(--secondary-container); border-color: transparent; color: var(--on-secondary-container); }

        .list { flex: 1; overflow-y: auto; padding: 4px 12px 12px; border-top: 1px solid var(--outline-variant); }
        .row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 12px; border: none; border-radius: 16px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
        .row.active { background: var(--surface-high); }
        .row-icon { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 8px; background: var(--primary-container); color: var(--on-primary-container); flex-shrink: 0; }
        .row-icon.snippet { background: var(--secondary-container); color: var(--on-secondary-container); }
        .row-body { display: block; flex: 1; min-width: 0; }
        .row-title > span:last-child { overflow: hidden; text-overflow: ellipsis; }
        .row-title { display: flex; align-items: center; gap: 6px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .row-title .star { width: 14px; height: 14px; fill: #ff8a70; stroke: #ff8a70; }
        .row-sub { display: block; font-size: 12px; color: var(--on-surface-variant); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
        .badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--tertiary-container); color: var(--on-tertiary-container); flex-shrink: 0; }
        .group { padding: 12px 12px 4px; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--on-surface-variant); }
        .empty { padding: 32px 16px; text-align: center; color: var(--on-surface-variant); }

        .detail { flex: 1; overflow-y: auto; padding: 4px 20px 16px; border-top: 1px solid var(--outline-variant); }
        .back { display: inline-flex; align-items: center; gap: 6px; height: 32px; margin: 8px 0 4px -8px; padding: 0 12px 0 8px; border: none; border-radius: 999px; background: transparent; color: var(--primary); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
        .title { font-size: 17px; font-weight: 700; }
        .preview { margin-top: 10px; padding: 12px; max-height: 160px; overflow: auto; border-radius: 8px; background: var(--surface-low); font-size: 12px; white-space: pre-wrap; word-break: break-word; }
        .var-token { padding: 0 2px; border-radius: 4px; background: var(--tertiary-container); color: var(--on-tertiary-container); font-weight: 600; }
        .vars { display: grid; gap: 10px; margin-top: 14px; }
        .field { display: grid; gap: 4px; }
        .field span { font-size: 13px; font-weight: 600; color: var(--on-surface-variant); }
        .field input, .field textarea { width: 100%; min-height: 40px; padding: 9px 12px; border: 1px solid var(--outline); border-radius: 8px; background: var(--surface); color: var(--on-surface); font: inherit; outline: none; }
        .field textarea { resize: vertical; min-height: 64px; }
        .field input:focus, .field textarea:focus { border-color: var(--primary); box-shadow: inset 0 0 0 1px var(--primary); }
        .actions { display: flex; gap: 8px; margin-top: 16px; }
        .btn { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 40px; padding: 0 20px; border: none; border-radius: 999px; font: inherit; font-weight: 600; cursor: pointer; }
        .btn-filled { background: var(--primary); color: var(--on-primary); }
        .btn-tonal { background: var(--secondary-container); color: var(--on-secondary-container); }

        .foot { display: flex; gap: 16px; justify-content: flex-end; padding: 10px 20px; border-top: 1px solid var(--outline-variant); background: var(--surface-low); font-size: 12px; color: var(--on-surface-variant); }
        kbd { font-family: inherit; font-size: 11px; font-weight: 700; padding: 1px 6px; border: 1px solid var(--outline); border-bottom-width: 2px; border-radius: 4px; margin-right: 4px; }

        .toasts { position: fixed; top: 20px; right: 20px; z-index: 2147483647; display: grid; gap: 8px; pointer-events: none; }
        .toast { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-radius: 8px; background: var(--inverse-surface); color: var(--inverse-on-surface); box-shadow: 0 4px 12px rgba(0,0,0,.25); font-weight: 500; opacity: 0; transform: translateY(-8px); transition: all 200ms ease; }
        .toast.show { opacity: 1; transform: none; }
        .toast.error { background: var(--error-container); color: var(--on-error-container); }
    `;

    const state = {
        host: null,
        shadow: null,
        wrap: null,
        open: false,
        lang: 'en',
        target: null,
        range: null,
        filter: 'all',
        query: '',
        prompts: [],
        snippets: null,
        rows: [],
        active: 0,
        current: null,
        searchTimer: null,
        requestId: 0,
    };

    const t = (key, params) => root.PPLocales.translate(state.lang, key, params);
    const send = (message) =>
        new Promise((resolve) => {
            try {
                chrome.runtime.sendMessage(message, (response) => {
                    void chrome.runtime.lastError;
                    resolve(response || { ok: false });
                });
            } catch (e) {
                resolve({ ok: false }); // extension reloaded: context invalidated
            }
        });

    async function loadPreferences() {
        try {
            const { settings } = await chrome.storage.sync.get(['settings']);
            state.lang = settings?.language || root.PPLocales.detectLanguage();
            const theme = settings?.theme || 'system';
            const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
            state.wrap.classList.toggle('dark', dark);
        } catch (e) {
            state.lang = root.PPLocales.detectLanguage();
        }
    }

    function ensureHost() {
        if (state.host && state.host.isConnected) return;
        state.host = document.createElement('promptpocket-root');
        state.shadow = state.host.attachShadow({ mode: 'closed' });
        state.shadow.innerHTML = `<style>${STYLE}</style><div class="wrap"><div class="toasts"></div><div class="layer"></div></div>`;
        state.wrap = state.shadow.querySelector('.wrap');
        // Keep the page's own shortcuts from reacting while typing in the palette.
        ['keydown', 'keyup', 'keypress', 'input', 'paste'].forEach((type) => state.host.addEventListener(type, (e) => e.stopPropagation()));
        (document.body || document.documentElement).appendChild(state.host);
    }

    // ---------- Toasts ----------

    async function toast(message, type = 'success') {
        ensureHost();
        await loadPreferences();
        const container = state.shadow.querySelector('.toasts');
        const el = document.createElement('div');
        el.className = `toast ${type}`;
        el.innerHTML = `${icon(type === 'error' ? 'alert' : 'check')}<span></span>`;
        el.querySelector('span').textContent = message;
        container.appendChild(el);
        requestAnimationFrame(() => el.classList.add('show'));
        setTimeout(() => {
            el.classList.remove('show');
            setTimeout(() => el.remove(), 250);
        }, 3000);
    }

    // ---------- Palette ----------

    function layer() {
        return state.shadow.querySelector('.layer');
    }

    function captureTarget() {
        state.target = root.PPText.findEditableTarget(document);
        state.range = null;
        const selection = window.getSelection();
        if (state.target?.isContentEditable && selection && selection.rangeCount) {
            state.range = selection.getRangeAt(0).cloneRange();
        }
    }

    function restoreTarget() {
        const el = state.target;
        if (!el || !el.isConnected) return null;
        el.focus({ preventScroll: true });
        if (state.range) {
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(state.range);
        }
        return el;
    }

    async function open(options = {}) {
        ensureHost();
        if (state.open) {
            layer().querySelector('input')?.focus();
            return;
        }
        captureTarget();
        await loadPreferences();
        state.open = true;
        state.filter = 'all';
        state.query = '';
        state.current = null;

        layer().innerHTML = `
            <div class="backdrop"></div>
            <div class="palette" role="dialog" aria-modal="true" aria-label="PromptPocket">
                <div class="head">
                    <span class="mark">${MARK}</span>
                    <label class="search">${icon('search')}<input type="text" autocomplete="off" spellcheck="false" placeholder="${escapeHtml(t('paletteSearch'))}"/></label>
                </div>
                <div class="filters">
                    <button type="button" class="filter active" data-filter="all">${escapeHtml(t('paletteAll'))}</button>
                    <button type="button" class="filter" data-filter="prompt">${escapeHtml(t('navPrompts'))}</button>
                    <button type="button" class="filter" data-filter="snippet">${escapeHtml(t('navSnippets'))}</button>
                </div>
                <div class="list"></div>
                <div class="foot"><span><kbd>↑</kbd><kbd>↓</kbd>${escapeHtml(t('paletteNavigate'))}</span><span><kbd>↵</kbd>${escapeHtml(t('paletteSelect'))}</span><span><kbd>esc</kbd>${escapeHtml(t('paletteClose'))}</span></div>
            </div>`;

        const palette = layer().querySelector('.palette');
        const input = palette.querySelector('input');
        layer().querySelector('.backdrop').addEventListener('mousedown', close);
        palette.addEventListener('keydown', onKeydown);
        input.addEventListener('input', () => {
            state.query = input.value.trim();
            clearTimeout(state.searchTimer);
            state.searchTimer = setTimeout(loadPrompts, 180);
            render();
        });
        palette.querySelectorAll('.filter').forEach((btn) =>
            btn.addEventListener('click', () => {
                setFilter(btn.dataset.filter);
                input.focus();
            }),
        );
        palette.querySelector('.list').addEventListener('click', (e) => {
            const row = e.target.closest('.row');
            if (row) select(Number(row.dataset.index));
        });
        input.focus();

        const status = await send({ type: 'PP_STATE' });
        if (!status.connected) {
            palette.querySelector('.list').innerHTML = `<div class="empty">${escapeHtml(t('paletteConnect'))}</div>`;
            return;
        }

        const [snippets] = await Promise.all([send({ type: 'PP_SNIPPETS' }), loadPrompts()]);
        state.snippets = snippets.ok ? snippets.data : [];
        render();

        if (options.prompt) showDetail({ kind: 'prompt', item: options.prompt });
    }

    function close() {
        if (!state.open) return;
        state.open = false;
        layer().innerHTML = '';
        restoreTarget();
    }

    async function loadPrompts() {
        const id = ++state.requestId;
        const response = await send({ type: 'PP_PROMPTS', query: state.query });
        if (id !== state.requestId || !state.open) return;
        state.prompts = response.ok ? response.data : [];
        render();
    }

    function setFilter(filter) {
        state.filter = filter;
        layer()
            .querySelectorAll('.filter')
            .forEach((btn) => btn.classList.toggle('active', btn.dataset.filter === filter));
        render();
    }

    function snippetMatches() {
        const query = state.query.toLowerCase();
        const snippets = state.snippets || [];
        if (!query) return snippets.slice(0, 8);
        return snippets.filter((s) => [s.name, s.description, s.content].some((v) => (v || '').toLowerCase().includes(query))).slice(0, 12);
    }

    function render() {
        const list = layer().querySelector('.list');
        if (!list || state.current) return;

        const rows = [];
        if (state.filter !== 'snippet') state.prompts.forEach((item) => rows.push({ kind: 'prompt', item }));
        if (state.filter !== 'prompt') snippetMatches().forEach((item) => rows.push({ kind: 'snippet', item }));
        state.rows = rows;
        state.active = Math.min(state.active, Math.max(rows.length - 1, 0));

        if (!rows.length) {
            list.innerHTML = state.snippets === null ? '' : `<div class="empty">${escapeHtml(t('noResults'))}</div>`;
            return;
        }

        let lastGroup = null;
        list.innerHTML = rows
            .map((row, index) => {
                const { kind, item } = row;
                const groupKey = kind === 'snippet' ? 'navSnippets' : !state.query && ['favorites', 'recent'].includes(item._group) ? item._group : 'navPrompts';
                const group = t(groupKey);
                const header = group !== lastGroup ? `<div class="group">${escapeHtml(group)}</div>` : '';
                lastGroup = group;
                const title = kind === 'snippet' ? item.name : item.title;
                const sub = item.description || item.content || '';
                const star = item.is_favorite ? icon('star', 'icon star') : '';
                const vars = root.PPText.collectVariables(item.content, state.snippets).length;
                return `${header}<button type="button" class="row${index === state.active ? ' active' : ''}" data-index="${index}">
                    <span class="row-icon ${kind}">${icon(kind)}</span>
                    <span class="row-body"><span class="row-title">${star}<span>${escapeHtml(title)}</span></span><span class="row-sub${item.description ? '' : ' mono'}">${escapeHtml(sub.slice(0, 140))}</span></span>
                    ${vars ? `<span class="badge">{${vars}}</span>` : ''}
                </button>`;
            })
            .join('');
        list.querySelector('.row.active')?.scrollIntoView({ block: 'nearest' });
    }

    function move(delta) {
        if (!state.rows.length) return;
        state.active = (state.active + delta + state.rows.length) % state.rows.length;
        layer()
            .querySelectorAll('.row')
            .forEach((row) => row.classList.toggle('active', Number(row.dataset.index) === state.active));
        layer().querySelector('.row.active')?.scrollIntoView({ block: 'nearest' });
    }

    function select(index) {
        const row = state.rows[index];
        if (!row) return;
        const variables = root.PPText.collectVariables(row.item.content, state.snippets);
        if (variables.length) {
            showDetail(row);
        } else {
            deliver(row, {}, state.target ? 'insert' : 'copy');
        }
    }

    function highlight(content) {
        return escapeHtml(content).replace(/\{(?!snippet:)([^{}\n]{1,60})\}/g, '<span class="var-token">{$1}</span>');
    }

    function showDetail(row) {
        state.current = row;
        const { kind, item } = row;
        const variables = root.PPText.collectVariables(item.content, state.snippets);
        const palette = layer().querySelector('.palette');
        palette.querySelector('.filters').style.display = 'none';
        palette.querySelector('.head').style.display = 'none';

        const container = palette.querySelector('.list');
        container.className = 'detail';
        container.innerHTML = `
            <button type="button" class="back">${icon('back')}${escapeHtml(t('back'))}</button>
            <p class="title">${escapeHtml(kind === 'snippet' ? item.name : item.title)}</p>
            <div class="preview mono">${highlight(item.content || '')}</div>
            ${
                variables.length
                    ? `<div class="vars">${variables
                          .map((name) => {
                              const label = root.PPText.humanize(name);
                              return `<label class="field"><span>${escapeHtml(label)}</span><input type="text" data-variable="${escapeHtml(name)}" placeholder="${escapeHtml(label)}…" autocomplete="off"/></label>`;
                          })
                          .join('')}</div>`
                    : ''
            }
            <div class="actions">
                <button type="button" class="btn btn-filled" data-action="insert">${icon('insert')}${escapeHtml(t('insert'))}</button>
                <button type="button" class="btn btn-tonal" data-action="copy">${icon('copy')}${escapeHtml(t('copy'))}</button>
            </div>`;

        const values = () => {
            const result = {};
            container.querySelectorAll('input[data-variable]').forEach((input) => (result[input.dataset.variable] = input.value));
            return result;
        };
        container.querySelector('.back').addEventListener('click', backToList);
        container.querySelectorAll('[data-action]').forEach((btn) => btn.addEventListener('click', () => deliver(row, values(), btn.dataset.action)));
        container.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.target.matches('input[data-variable]')) {
                e.preventDefault();
                e.stopPropagation();
                const inputs = [...container.querySelectorAll('input[data-variable]')];
                const next = inputs[inputs.indexOf(e.target) + 1];
                if (next && !(e.metaKey || e.ctrlKey)) next.focus();
                else deliver(row, values(), state.target ? 'insert' : 'copy');
            }
        });
        (container.querySelector('input[data-variable]') || container.querySelector('[data-action="insert"]')).focus();
    }

    function backToList() {
        state.current = null;
        const palette = layer().querySelector('.palette');
        palette.querySelector('.filters').style.display = '';
        palette.querySelector('.head').style.display = '';
        const container = palette.querySelector('.detail');
        container.className = 'list';
        render();
        palette.querySelector('input').focus();
    }

    async function resolve(row, values) {
        const { kind, item } = row;
        if (kind === 'prompt') {
            const response = await send({ type: 'PP_COPY_PROMPT', id: item.id, variables: values });
            if (!response.ok) throw new Error(response.error || t('failedToCopy'));
            return root.PPText.fillVariables(response.data.content, values);
        }
        const { text } = root.PPText.resolveSnippetsLocally(item.content, state.snippets);
        return root.PPText.fillVariables(text, values);
    }

    async function deliver(row, values, action) {
        let text;
        try {
            text = await resolve(row, values);
        } catch (error) {
            toast(error.message, 'error');
            return;
        }

        close(); // restores focus and caret in the original field

        if (action === 'insert') {
            const el = state.target && state.target.isConnected ? state.target : null;
            if (el && root.PPText.insertIntoElement(el, text)) {
                toast(t('inserted'));
                return;
            }
        }

        try {
            await navigator.clipboard.writeText(text);
            toast(action === 'insert' ? t('insertFailed') : t('paletteCopied'), action === 'insert' ? 'error' : 'success');
        } catch (e) {
            toast(t('failedToCopy'), 'error');
        }
    }

    function onKeydown(e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            state.current ? backToList() : close();
            return;
        }
        if (state.current) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            move(1);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            move(-1);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            select(state.active);
        } else if (e.key === 'Tab' && e.target.matches('.search input')) {
            e.preventDefault();
            const order = ['all', 'prompt', 'snippet'];
            setFilter(order[(order.indexOf(state.filter) + (e.shiftKey ? 2 : 1)) % 3]);
        }
    }

    chrome.runtime.onMessage.addListener((message) => {
        if (message?.type === 'PP_TOAST') toast(message.message, message.variant || 'success');
    });

    root.PPPalette = { open, close, toast };
})(globalThis);
