// Companion Web Bridge (v2.3.14)
if (!window.__ROLEPILOT_BRIDGE_READY_V2314__) {
  window.__ROLEPILOT_BRIDGE_READY_V2314__ = true;

  function announceStatusToPage(payload) {
    window.postMessage(
      {
        type: 'ROLEPILOT_EXTENSION_STATUS',
        connected: true,
        version: '2.3.14',
        ...(payload || {}),
      },
      window.location.origin
    );
  }

  async function pullAndAnnounceStatus(confirmedWebApp = false) {
    try {
      const resp = await chrome.runtime.sendMessage({
        type: 'BRIDGE_GET_STATUS',
        confirmedAppOrigin: confirmedWebApp ? window.location.origin : '',
      });
      if (resp?.ok) {
        announceStatusToPage(resp.status);
      } else {
        announceStatusToPage({});
      }
    } catch {
      // extension reloading
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'EXT_BRIDGE_PING') {
      sendResponse({ ready: true, version: '2.3.14' });
      return false;
    }

    if (msg?.type === 'EXT_STATUS_UPDATE') {
      announceStatusToPage(msg.status || {});
      sendResponse({ ok: true });
      return false;
    }

    if (msg?.type !== 'EXT_REQUEST_AUTH') return false;

    const handler = (event) => {
      if (event.source !== window) return;
      if (event.data?.type !== 'ROLEPILOT_AUTH_RESPONSE') return;
      window.removeEventListener('message', handler);
      sendResponse(event.data);
    };

    window.addEventListener('message', handler);
    window.postMessage({ type: 'ROLEPILOT_REQUEST_AUTH' }, window.location.origin);

    setTimeout(() => {
      window.removeEventListener('message', handler);
    }, 4000);

    return true;
  });

  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const t = event.data?.type;
    if (!t) return;

    if (t === 'ROLEPILOT_PING_EXTENSION') {
      await pullAndAnnounceStatus(true);
      return;
    }

    if (t === 'ROLEPILOT_START_BROWSER_AUTOSCAN') {
      const resp = await chrome.runtime.sendMessage({
        type: 'WEB_START_BROWSER_AUTOSCAN',
        portals: event.data?.portals || null,
      });
      if (!resp?.ok && resp?.error) {
        announceStatusToPage({
          autoScanRunning: false,
          autoScanMessage: resp.error,
          autoScanError: true,
        });
      }
      return;
    }

    if (t === 'ROLEPILOT_STOP_BROWSER_AUTOSCAN') {
      await chrome.runtime.sendMessage({ type: 'WEB_STOP_BROWSER_AUTOSCAN' });
      return;
    }

    if (t === 'ROLEPILOT_START_AUTO_APPLY') {
      const resp = await chrome.runtime.sendMessage({
        type: 'POPUP_START_BATCH',
      });
      if (!resp?.ok && resp?.error) {
        announceStatusToPage({
          batchRunning: false,
          batchMessage: resp.error,
          autoScanError: true,
        });
      }
      return;
    }

    if (t === 'ROLEPILOT_STOP_AUTO_APPLY') {
      await chrome.runtime.sendMessage({ type: 'POPUP_STOP_BATCH' });
      return;
    }

    if (t === 'ROLEPILOT_RESET_ATTEMPTED_QUEUE') {
      await chrome.runtime.sendMessage({ type: 'WEB_RESET_ATTEMPTED_QUEUE' });
    }
  });

  void pullAndAnnounceStatus();
}
