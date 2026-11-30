// PromptPocket — offscreen document used by the service worker to write to
// the clipboard (service workers have no DOM / clipboard access).

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || message?.target !== 'offscreen' || message.type !== 'PP_OFFSCREEN_COPY') return false;

    const area = document.getElementById('clipboard');
    area.value = String(message.text ?? '');
    area.select();
    const ok = document.execCommand('copy');
    area.value = '';
    sendResponse({ ok });
    return false;
});
