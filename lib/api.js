// PromptPocket - API client shared by the popup / side panel and the
// background service worker (loaded with importScripts there).

(function (root) {
    if (root.PPApi) return;

    const BASE_URL = 'https://promptpocket.app/api/v1';
    const SITE_URL = 'https://promptpocket.app';

    class ApiError extends Error {
        constructor(message, status, details = null) {
            super(message);
            this.status = status;
            this.details = details;
        }
    }

    async function getApiKey() {
        const { apiKey } = await chrome.storage.local.get(['apiKey']);
        return apiKey || null;
    }

    /** First validation message of a 422 response, if any. */
    function firstValidationMessage(data) {
        const messages = data?.messages;
        if (!messages || typeof messages !== 'object') return null;
        const first = Object.values(messages)[0];
        return Array.isArray(first) ? first[0] : null;
    }

    async function request(endpoint, { method = 'GET', body, apiKey, raw = false } = {}) {
        const key = apiKey ?? (await getApiKey());
        const response = await fetch(`${BASE_URL}${endpoint}`, {
            method,
            headers: {
                Accept: raw ? '*/*' : 'application/json',
                ...(body !== undefined && { 'Content-Type': 'application/json' }),
                ...(key && { Authorization: `Bearer ${key}` }),
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });

        if (raw && response.ok) return response;

        let data = null;
        try {
            data = await response.json();
        } catch (e) {
            data = null;
        }

        if (!response.ok) {
            throw new ApiError(
                firstValidationMessage(data) || data?.message || `HTTP error ${response.status}`,
                response.status,
                data,
            );
        }

        return data;
    }

    const query = (params) => {
        const search = new URLSearchParams();
        Object.entries(params).forEach(([k, v]) => {
            if (v !== undefined && v !== null && v !== '') search.set(k, v);
        });
        const str = search.toString();
        return str ? `?${str}` : '';
    };

    root.PPApi = {
        BASE_URL,
        SITE_URL,
        ApiError,
        getApiKey,
        request,

        user: (apiKey) => request('/user', { apiKey }).then((r) => r.data),

        prompts: ({ q, filter } = {}) => request(`/prompts${query({ q, filter })}`).then((r) => r.data || []),
        createPrompt: (data) => request('/prompts', { method: 'POST', body: data }).then((r) => r.data),
        copyPrompt: (id, variables = {}) =>
            request(`/prompts/${encodeURIComponent(id)}/copy`, { method: 'POST', body: { variables } }).then((r) => r.data),

        snippets: () => request('/snippets').then((r) => r.data || []),
        createSnippet: (data) => request('/snippets', { method: 'POST', body: data }).then((r) => r.data),

        skills: ({ q, scope } = {}) => request(`/skills${query({ q, scope })}`).then((r) => r.data || []),
        skill: (id) => request(`/skills/${encodeURIComponent(id)}`).then((r) => r.data),
        createSkill: (data) => request('/skills', { method: 'POST', body: data }).then((r) => r.data),
        downloadSkill: (id) => request(`/skills/${encodeURIComponent(id)}/download`, { raw: true }),

        tags: () => request('/tags').then((r) => r.data || []),
        folders: () => request('/folders').then((r) => r.data || []),
        createFolder: (name) => request('/folders', { method: 'POST', body: { name } }).then((r) => r.data),

        siteUrl: (lang, path = '') => `${SITE_URL}/${lang || 'en'}${path}`,
    };
})(typeof globalThis !== 'undefined' ? globalThis : self);
