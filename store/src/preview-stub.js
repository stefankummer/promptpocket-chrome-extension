// Store screenshots only — never shipped in the extension package.
// Fakes the chrome.* APIs and the PromptPocket API with demo data so the real
// popup (popup.js) and palette (content.js) can render in headless Chrome.

(function () {
    const params = new URLSearchParams(location.search);
    const LANG = params.get('lang') || 'en';
    const THEME = params.get('theme') || 'light';

    // Screenshots need to reach inside the palette's (normally closed) shadow root.
    // Transitions don't follow headless Chrome's virtual time: disable them.
    const attachShadow = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) {
        const shadow = attachShadow.call(this, { ...init, mode: 'open' });
        const style = document.createElement('style');
        style.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
        setTimeout(() => shadow.appendChild(style));
        return shadow;
    };

    const P = (id, title, content, extra = {}) => ({
        id,
        uuid: `00000000-0000-4000-8000-00000000000${id}`,
        title,
        content,
        description: '',
        tags: ['EN'],
        is_owner: true,
        is_favorite: false,
        ...extra,
    });

    const prompts = [
        P(1, 'Cold email that gets replies', 'Write a short cold email to {name}, {role} at {company}, about {offer}.\nKeep it under 120 words, friendly, with one clear call to action.\n\n{snippet:signature}', {
            description: 'Three-paragraph outreach email with a clear CTA',
            tags: ['Sales', 'Email', 'EN'],
            is_favorite: true,
        }),
        P(2, 'Code review like a senior engineer', 'Review the following {language} code like a senior engineer.\nPoint out bugs, security issues and readability problems, then suggest a refactored version.\n\n{code}', {
            description: 'Bugs, security and readability in one pass',
            tags: ['Dev', 'EN'],
            is_favorite: true,
        }),
        P(3, 'Summarize for a busy reader', 'Summarize the text below in {bullets} bullet points for a busy {audience}.\nEnd with one actionable takeaway.\n\n{text}', {
            description: 'Bullet summary with one takeaway',
            tags: ['Writing', 'EN'],
        }),
        P(4, 'Product shot, soft daylight', 'Studio product photo of {product}, soft daylight, minimal pastel background, 85mm lens, high detail --ar 4:5', {
            description: 'Image prompt for clean e-commerce visuals',
            tags: ['Image', 'EN'],
            is_favorite: true,
        }),
        P(5, 'Meeting notes → action items', 'Turn these meeting notes into a table of action items with owner, deadline and priority.\n\n{notes}', {
            description: 'Table with owners and deadlines',
            tags: ['Productivity', 'EN'],
        }),
        P(6, 'Explain it to a 10-year-old', 'Explain {topic} to a curious 10-year-old using one everyday analogy and no jargon.', { tags: ['Learning', 'EN'] }),
        P(7, 'LinkedIn post from bullet points', 'Turn these bullet points into a LinkedIn post. Hook in the first line, short paragraphs, no hashtags spam.\n\n{snippet:tone}\n\n{bullets}', {
            description: 'Hook, story, takeaway',
            tags: ['Social', 'EN'],
        }),
        P(8, 'Bug report → user story', 'Rewrite this bug report as a user story with acceptance criteria in Gherkin.\n\n{report}', { tags: ['Dev', 'EN'] }),
    ];
    const recentIds = [3, 1, 5, 2];

    const snippets = [
        { id: 1, name: 'signature', content: 'Best,\n{my_name}\nFounder, Atelier Lumen', description: 'Email signature' },
        { id: 2, name: 'tone', content: 'Use a warm, upbeat tone. Short sentences. No buzzwords.', description: 'House tone of voice' },
        { id: 3, name: 'brand-context', content: 'Atelier Lumen is a six-person design studio helping SaaS teams ship better onboarding.', description: 'Company context for every prompt' },
        { id: 4, name: 'json-only', content: 'Answer only with valid JSON. No prose before or after.', description: 'Force structured output' },
        { id: 5, name: 'persona-cto', content: 'You are a pragmatic CTO who values simple, boring technology.', description: '' },
    ];

    const skills = [
        {
            id: 1,
            uuid: '00000000-0000-4000-9000-000000000001',
            name: 'release-notes',
            title: 'Release notes writer',
            description: 'Turns merged pull requests into friendly, categorized release notes.',
            version: '1.2.0',
            tags: [{ name: 'Dev' }, { name: 'Writing' }],
            is_owner: true,
            files: [{ path: 'references/style-guide.md' }, { path: 'scripts/collect_prs.py' }],
            skill_md:
                '---\nname: release-notes\ndescription: Turns merged pull requests into friendly, categorized release notes.\n---\n\n# Release notes writer\n\n## Instructions\n\n1. Run `scripts/collect_prs.py` to list merged PRs since the last tag.\n2. Group them into Features, Fixes and Under the hood.\n3. Follow `references/style-guide.md`: plain words, one line per change.\n4. Thank first-time contributors by name.',
        },
        {
            id: 2,
            uuid: '00000000-0000-4000-9000-000000000002',
            name: 'pdf-processing',
            title: 'PDF processing',
            description: 'Extract text and tables from PDFs, fill forms and merge documents.',
            tags: [{ name: 'Files' }],
            is_owner: true,
            files: [{ path: 'scripts/extract.py' }],
            skill_md: '---\nname: pdf-processing\n---\n\n# PDF processing',
        },
        {
            id: 3,
            uuid: '00000000-0000-4000-9000-000000000003',
            name: 'brand-voice',
            title: 'Brand voice guardian',
            description: 'Rewrites any text in the Atelier Lumen tone and flags off-brand words.',
            tags: [{ name: 'Marketing' }],
            is_owner: true,
            files: [],
            skill_md: '---\nname: brand-voice\n---\n\n# Brand voice guardian',
        },
        {
            id: 4,
            uuid: '00000000-0000-4000-9000-000000000004',
            name: 'tdd-bugfix',
            title: 'Test-first bug fixing',
            description: 'Reproduce the bug with a failing test, then apply the smallest fix.',
            tags: [{ name: 'Dev' }],
            is_owner: true,
            files: [],
            skill_md: '---\nname: tdd-bugfix\n---\n\n# Test-first bug fixing',
        },
    ];

    const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
    const matches = (item, q) => !q || [item.title, item.name, item.description, item.content].some((v) => (v || '').toLowerCase().includes(q.toLowerCase()));

    function api(path, method, body) {
        const url = new URL(path, 'https://promptpocket.app');
        const route = url.pathname.replace('/api/v1', '');
        const q = url.searchParams.get('q') || '';

        if (route === '/user') return { data: { id: 1, name: 'Alex Martin', pseudo: 'Alex', email: 'alex@example.com' } };
        if (route === '/prompts' && method === 'GET') {
            const filter = url.searchParams.get('filter');
            let list = prompts;
            if (filter === 'favorites') list = prompts.filter((p) => p.is_favorite);
            if (filter === 'recent') list = recentIds.map((id) => prompts.find((p) => p.id === id));
            return { data: list.filter((p) => matches(p, q)) };
        }
        const copy = route.match(/^\/prompts\/(\d+)\/copy$/);
        if (copy) {
            const prompt = prompts.find((p) => p.id === Number(copy[1]));
            const filled = PPText.fillVariables(prompt.content, body?.variables || {});
            const { text, missing } = PPText.resolveSnippetsLocally(filled, snippets);
            return { data: { content: text, missing_snippets: missing } };
        }
        if (route === '/snippets') return { data: snippets };
        if (route === '/skills') return { data: url.searchParams.get('scope') === 'public' ? skills.slice().reverse() : skills.filter((s) => matches(s, q)) };
        const skill = route.match(/^\/skills\/(\d+)$/);
        if (skill) return { data: skills.find((s) => s.id === Number(skill[1])) };
        if (route === '/tags') return { data: ['Dev', 'Email', 'Image', 'Sales', 'Writing'].map((name, id) => ({ id, name })) };
        if (route === '/folders') return { data: [{ id: 1, name: 'Client work' }, { id: 2, name: 'Side projects' }] };
        return { data: {} };
    }

    window.fetch = async (input, init = {}) => {
        const body = init.body ? JSON.parse(init.body) : undefined;
        return json(api(String(input), init.method || 'GET', body));
    };

    const storage = {
        local: params.get('scene') === 'login' ? {} : { apiKey: 'ppk_demo' },
        sync: { settings: { language: LANG, theme: THEME, defaultStatus: 'published', autoGetSelection: false } },
    };
    const area = (name) => ({
        get: async (keys) => {
            const out = {};
            (Array.isArray(keys) ? keys : [keys]).forEach((k) => k in storage[name] && (out[k] = storage[name][k]));
            return out;
        },
        set: async (values) => Object.assign(storage[name], values),
        remove: async () => {},
        clear: async () => {},
    });
    const noopEvent = { addListener() {} };

    window.chrome = {
        storage: { local: area('local'), sync: area('sync'), onChanged: noopEvent },
        commands: { getAll: async () => [{ name: 'open-palette', shortcut: '⌥⇧P' }, { name: 'quick-save', shortcut: '⌥⇧S' }] },
        runtime: {
            id: 'preview',
            lastError: undefined,
            getManifest: () => ({ version: '1.1.2' }),
            onMessage: noopEvent,
            sendMessage: (message, callback) => {
                const reply = (data) => setTimeout(() => callback?.(data), 10);
                if (message.type === 'PP_STATE') return reply({ ok: true, connected: true });
                if (message.type === 'PP_SNIPPETS') return reply({ ok: true, data: snippets });
                if (message.type === 'PP_COPY_PROMPT') return reply({ ok: true, data: api(`/api/v1/prompts/${message.id}/copy`, 'POST', { variables: message.variables }).data });
                if (message.type === 'PP_PROMPTS') {
                    if (message.query) return reply({ ok: true, data: prompts.filter((p) => matches(p, message.query)) });
                    const tagged = [
                        ...prompts.filter((p) => p.is_favorite).map((p) => ({ ...p, _group: 'favorites' })),
                        ...recentIds.map((id) => prompts.find((p) => p.id === id)).filter((p) => !p.is_favorite).map((p) => ({ ...p, _group: 'recent' })),
                    ];
                    return reply({ ok: true, data: tagged });
                }
                return reply({ ok: false });
            },
        },
        tabs: { query: async () => [{ id: 1, url: 'https://example.com' }], create() {} },
        scripting: { executeScript: async () => [{ result: '' }] },
        permissions: { request: async () => true },
        windows: { getCurrent: async () => ({ id: 1 }) },
        sidePanel: { open: async () => {} },
    };

    navigator.clipboard.writeText = async () => {};

    // ---------- Scene drivers ----------

    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const typeInto = (input, value) => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    window.PPPreview = {
        prompts,
        snippets,
        wait,
        typeInto,

        async popupScene(scene) {
            await wait(400);
            const click = (selector) => document.querySelector(selector)?.click();

            if (scene === 'settings') {
                click('#settingsBtn');
            } else if (scene === 'prompts') {
                click('.tab[data-tab="prompts"]');
            } else if (scene === 'prompt-detail') {
                click('.tab[data-tab="prompts"]');
                await wait(300);
                click('#favoritesList .item');
                await wait(300);
                const values = { name: 'Sarah', role: 'Head of Growth', company: 'Fernway', offer: 'a two-week onboarding audit', my_name: 'Alex' };
                document.querySelectorAll('input[data-variable]').forEach((input) => (input.value = values[input.dataset.variable] || ''));
                document.activeElement?.blur();
            } else if (scene === 'snippets') {
                click('.tab[data-tab="snippets"]');
            } else if (scene === 'skills') {
                click('.tab[data-tab="skills"]');
            } else if (scene === 'skill-detail') {
                click('.tab[data-tab="skills"]');
                await wait(300);
                click('#skillsList .item');
            } else if (scene === 'add') {
                document.getElementById('promptTitle').value = 'Turn a bug report into a user story';
                document.getElementById('promptContent').value = 'Rewrite this bug report as a user story with acceptance criteria in Gherkin.\n\n{report}';
                document.getElementById('promptDescription').value = 'Clear stories for the backlog';
                document.activeElement?.blur();
            } else if (scene === 'add-snippet') {
                click('#addType [data-type="snippet"]');
                document.getElementById('snippetName').value = 'signature';
                document.getElementById('snippetContent').value = 'Best,\n{my_name}\nFounder, Atelier Lumen';
                document.getElementById('snippetDescription').value = 'Email signature';
                document.activeElement?.blur();
            }
            document.body.classList.add('ready');
        },
    };
})();
