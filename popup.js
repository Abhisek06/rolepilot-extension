import { DEFAULT_APP_ORIGIN } from './config.js';

const statusLine = document.getElementById('status-line');
const msgBox = document.getElementById('message-box');
const queueCountEl = document.getElementById('queue-count');
const queueListEl = document.getElementById('queue-list');
const btnAutoScout = document.getElementById('btn-autoscout-all');
const btnStartBatch = document.getElementById('btn-start-batch');
const btnRequeueAll = document.getElementById('btn-requeue-all');

function showMessage(text, isError = false) {
  if (!text) {
    msgBox.classList.add('hidden');
    return;
  }
  msgBox.textContent = text;
  msgBox.className = isError ? 'msg error' : 'msg info';
  msgBox.classList.remove('hidden');
}

function renderState(stored) {
  const queue = stored.queue || [];
  const email = stored.userEmail || '';
  const pendingForms = queue.filter((q) => q.status === 'queued_form');
  const pausedForms = queue.filter(
    (q) => q.status === 'needs_human_click' || q.status === 'skipped_portal_limit'
  );
  queueCountEl.textContent = String(pendingForms.length);
  statusLine.textContent = email ? `Connected: ${email}` : 'Open signed-in web app tab once';

  if (stored.autoScanRunning) {
    btnAutoScout.textContent = 'Stop Background Sync';
    btnAutoScout.className = 'btn btn-dark';
  } else {
    btnAutoScout.textContent = '1. Auto-Sync Portals';
    btnAutoScout.className = 'btn btn-primary';
  }

  btnStartBatch.textContent = stored.batchRunning
    ? 'Running Batch...'
    : `2. Run Queue (${pendingForms.length})`;

  if (btnRequeueAll) {
    btnRequeueAll.textContent = `↻ Requeue Pending (${pausedForms.length})`;
    btnRequeueAll.disabled = pausedForms.length === 0 && pendingForms.length === 0;
  }

  const activeMsg = stored.batchRunning
    ? stored.batchMessage || stored.autoScanMessage
    : stored.autoScanMessage || stored.batchMessage;
  if (activeMsg) {
    showMessage(activeMsg, Boolean(stored.autoScanError && !stored.batchRunning));
  }

  queueListEl.innerHTML = '';
  if (pendingForms.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = email
      ? 'No pending items in queue.'
      : 'Open your signed-in web app tab in Chrome — this extension pairs automatically.';
    queueListEl.appendChild(empty);
    return;
  }

  for (const item of pendingForms.slice(0, 12)) {
    const card = document.createElement('div');
    card.className = 'queue-card';

    const info = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'q-title';
    title.textContent = item.roleTitle;

    const meta = document.createElement('div');
    meta.className = 'q-meta';
    meta.textContent = `${item.company} • ${item.sourcePortal} • ~${item.estimatedCompLpa} LPA`;

    info.appendChild(title);
    info.appendChild(meta);

    const openBtn = document.createElement('button');
    openBtn.className = 'btn btn-sm';
    openBtn.textContent = 'Open';
    openBtn.addEventListener('click', async () => {
      await chrome.tabs.create({ url: item.jobUrl, active: true });
    });

    card.appendChild(info);
    card.appendChild(openBtn);
    queueListEl.appendChild(card);
  }
}

async function refreshFromStorage() {
  const stored = await chrome.storage.local.get([
    'appOrigin',
    'queue',
    'userEmail',
    'profile',
    'autoScanRunning',
    'autoScanMessage',
    'autoScanError',
    'batchRunning',
    'batchMessage',
  ]);
  renderState(stored);
  return stored;
}

async function initPopup() {
  await refreshFromStorage();
  const resp = await chrome.runtime.sendMessage({ type: 'POPUP_SYNC_QUEUE' });
  if (!resp?.ok && resp?.error) {
    showMessage(resp.error, true);
  } else {
    await refreshFromStorage();
  }
}

chrome.storage.onChanged.addListener(() => {
  void refreshFromStorage();
});

document.getElementById('btn-open-dashboard').addEventListener('click', async () => {
  const stored = await chrome.storage.local.get(['appOrigin']);
  const origin = stored.appOrigin || DEFAULT_APP_ORIGIN;
  if (!origin) {
    showMessage('Open your web app link once in Chrome to pair automatically.', true);
    return;
  }
  await chrome.tabs.create({ url: origin, active: true });
});

btnAutoScout.addEventListener('click', async () => {
  const stored = await chrome.storage.local.get(['autoScanRunning']);
  if (stored.autoScanRunning) {
    await chrome.runtime.sendMessage({ type: 'POPUP_STOP_AUTOSCAN' });
    return;
  }
  showMessage('Starting automatic background scan across Naukri, LinkedIn, Indeed & Target Sites...');
  const resp = await chrome.runtime.sendMessage({ type: 'POPUP_START_AUTOSCAN' });
  if (!resp?.ok) {
    showMessage(resp?.error || 'Failed to start Auto-Scout', true);
  }
});

btnStartBatch.addEventListener('click', async () => {
  showMessage('Launching parallel Auto-Apply across site groups...');
  const resp = await chrome.runtime.sendMessage({
    type: 'POPUP_START_BATCH',
  });
  if (!resp?.ok) {
    showMessage(resp?.error || 'Could not start Parallel Auto-Apply', true);
  }
});

document.getElementById('btn-stop-batch').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'POPUP_STOP_BATCH' });
  showMessage('Stopped Parallel Auto-Apply.');
});

if (btnRequeueAll) {
  btnRequeueAll.addEventListener('click', async () => {
    showMessage('Re-queueing all paused / pending applications...');
    const resp = await chrome.runtime.sendMessage({ type: 'POPUP_REQUEUE_ALL_PENDING' });
    if (!resp?.ok) {
      showMessage(resp?.error || 'Could not requeue pending applications', true);
      return;
    }
    await refreshFromStorage();
    const count = resp.requeuedCount || 0;
    const dupNote = resp.duplicatesRemoved > 0 ? ` (cleaned ${resp.duplicatesRemoved} duplicate(s))` : '';
    showMessage(
      count > 0
        ? `Re-queued ${count} pending job(s)${dupNote} — click Parallel Auto-Apply to run!`
        : `Queue refreshed & reset${dupNote} — ready for Parallel Auto-Apply!`
    );
  });
}

document.getElementById('btn-fill-tab').addEventListener('click', async () => {
  showMessage('Running autonomous Apply & Submit on current tab...');
  const resp = await chrome.runtime.sendMessage({ type: 'POPUP_FILL_ACTIVE_TAB' });
  if (!resp?.ok) {
    showMessage(resp?.error || 'Auto-apply failed', true);
    return;
  }
  const r = resp.result || {};
  showMessage(r.notes || `Status: ${r.status || 'completed'}`);
});

document.getElementById('btn-scan-page').addEventListener('click', async () => {
  showMessage('Scanning all job cards on current tab with Gemini AI...');
  const resp = await chrome.runtime.sendMessage({ type: 'POPUP_SCAN_PAGE_LIST' });
  if (!resp?.ok) {
    showMessage(resp?.error || 'Page scan failed', true);
    return;
  }
  showMessage(resp.data?.summary || `Added ${resp.data?.queuedCount || 0} matches.`);
});

document.getElementById('btn-capture-tab').addEventListener('click', async () => {
  showMessage('Evaluating single job / post with Gemini AI...');
  const resp = await chrome.runtime.sendMessage({ type: 'POPUP_CAPTURE_CURRENT_TAB' });
  if (!resp?.ok) {
    showMessage(resp?.error || 'Rejected by AI / Hard Blockers', true);
    return;
  }
  showMessage(
    `Queued: ${resp.data?.application?.roleTitle || 'Role'} @ ${
      resp.data?.application?.company || 'Company'
    }`
  );
});

const btnCaptureDiag = document.getElementById('btn-capture-diagnostics');
if (btnCaptureDiag) {
  btnCaptureDiag.addEventListener('click', async () => {
    showMessage('Capturing DOM snapshot, iframe tree & screenshot of active tab...');
    const resp = await chrome.runtime.sendMessage({ type: 'POPUP_CAPTURE_TAB_DIAGNOSTICS' });
    if (!resp?.ok) {
      showMessage(resp?.error || 'Could not capture tab diagnostics', true);
      return;
    }
    showMessage('Saved tab diagnostic snapshot! Download it from the Diagnostics panel in your web app.');
  });
}

void initPopup();
