// PromptPocket - text helpers shared by the popup, the side panel and the
// in-page palette. Loaded as a classic script (popup) or injected as a content
// script, possibly several times: keep it idempotent.

(function (root) {
    if (root.PPText) return;

    // {variable} — but not {snippet:name}, and no line breaks / nested braces
    // so JSON or code blocks are not mistaken for variables.
    const VARIABLE_RE = /\{(?!snippet:)([^{}\n]{1,60})\}/g;
    const SNIPPET_RE = /\{snippet:([a-zA-Z0-9_-]+)\}/g;

    const unique = (items) => [...new Set(items)];

    function extractVariables(text) {
        if (!text) return [];
        return unique([...text.matchAll(VARIABLE_RE)].map((m) => m[1].trim())).filter(Boolean);
    }

    function extractSnippetNames(text) {
        if (!text) return [];
        return unique([...text.matchAll(SNIPPET_RE)].map((m) => m[1]));
    }

    function findSnippet(snippets, name) {
        const lower = name.toLowerCase();
        return (snippets || []).find((s) => s.name.toLowerCase() === lower) || null;
    }

    /**
     * Variables of a text, including the ones hidden inside the snippets it
     * references (one level deep, like the server-side resolution).
     */
    function collectVariables(text, snippets = []) {
        const vars = extractVariables(text);
        extractSnippetNames(text).forEach((name) => {
            const snippet = findSnippet(snippets, name);
            if (snippet) vars.push(...extractVariables(snippet.content));
        });
        return unique(vars);
    }

    /** Replace {snippet:name} with the matching snippet content (local resolution). */
    function resolveSnippetsLocally(text, snippets = []) {
        const missing = [];
        const resolved = text.replace(SNIPPET_RE, (match, name) => {
            const snippet = findSnippet(snippets, name);
            if (!snippet) {
                missing.push(name);
                return match;
            }
            return snippet.content;
        });
        return { text: resolved, missing: unique(missing) };
    }

    /** Replace {variable} with the provided values; empty values keep the placeholder. */
    function fillVariables(text, values = {}) {
        return text.replace(VARIABLE_RE, (match, name) => {
            const value = values[name.trim()];
            return typeof value === 'string' && value !== '' ? value : match;
        });
    }

    function humanize(name) {
        return name.replace(/[_-]+/g, ' ').trim();
    }

    function slugify(text) {
        return (text || '')
            .normalize('NFD')
            .replace(/[̀-ͯ]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 64);
    }

    function escapeHtml(text) {
        return String(text ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /**
     * Insert text into an editable element (input, textarea, contenteditable —
     * including ProseMirror/Lexical editors used by ChatGPT, Claude, Gemini…).
     * Returns true when the text landed in the page.
     */
    function insertIntoElement(el, text) {
        if (!el || !text) return false;
        const doc = el.ownerDocument || document;

        el.focus({ preventScroll: true });

        const isField = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(text|search|url|email|)$/i.test(el.type));

        // execCommand keeps the editor's undo stack and fires native input
        // events that frameworks (React, ProseMirror…) listen to.
        try {
            if (doc.execCommand('insertText', false, text)) return true;
        } catch (e) {
            // fall through
        }

        if (isField) {
            const start = el.selectionStart ?? el.value.length;
            const end = el.selectionEnd ?? el.value.length;
            const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
            const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
            const next = el.value.slice(0, start) + text + el.value.slice(end);
            setter ? setter.call(el, next) : (el.value = next);
            el.selectionStart = el.selectionEnd = start + text.length;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            return true;
        }

        if (el.isContentEditable) {
            // Rich editors handle paste events reliably.
            const data = new DataTransfer();
            data.setData('text/plain', text);
            const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
            el.dispatchEvent(event);
            return event.defaultPrevented;
        }

        return false;
    }

    /** The focused editable element of a document, looking through shadow roots. */
    function findEditableTarget(doc = document) {
        let el = doc.activeElement;
        while (el && el.shadowRoot && el.shadowRoot.activeElement) {
            el = el.shadowRoot.activeElement;
        }
        if (!el) return null;
        if (el instanceof HTMLTextAreaElement) return el;
        if (el instanceof HTMLInputElement && /^(text|search|url|email|)$/i.test(el.type)) return el;
        if (el.isContentEditable) return el;
        return null;
    }

    root.PPText = {
        extractVariables,
        extractSnippetNames,
        collectVariables,
        resolveSnippetsLocally,
        fillVariables,
        findSnippet,
        humanize,
        slugify,
        escapeHtml,
        insertIntoElement,
        findEditableTarget,
    };
})(typeof globalThis !== 'undefined' ? globalThis : self);
