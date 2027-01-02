import { DEFAULT_APP_ORIGIN } from './config.js';

const EXTENSION_VERSION = '2.3.15';
const MAX_PARALLEL_PORTAL_LANES = 3;
const MAX_PARALLEL_SCAN_LANES = 4;
const MAX_CONCURRENT_SCAN_INGEST = 2;
const MAX_JOB_APPLY_ATTEMPTS = 3;
const DAILY_PORTAL_APPLY_CAP = 9;
const DAILY_COMPANY_APPLY_CAP = 4;
const PER_JOB_WATCHDOG_MS = 115000;
const DEBUGGER_IDLE_DETACH_MS = 16000;

let autoScanCancelled = false;
const activeAutoScanTabIds = new Set();
let internalTabCreationsInFlight = 0;

async function closeAllAutoScanTabs() {
  const tabIds = Array.from(activeAutoScanTabIds);
  activeAutoScanTabIds.clear();
  for (const tid of tabIds) {
    try {
      await chrome.tabs.remove(tid);
    } catch {
      // already closed
    }
  }
}

const activeWorkers = new Map();
const attemptedInCurrentBatch = new Set();
const rateLimitedBucketsToday = new Set();
const bucketNextAllowedAt = new Map();
const attachedDebuggers = new Set();
const debuggerDetachTimers = new Map();
let dispatchTimer = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomBetween(minMs, maxMs) {
  return minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
}

function clearDebuggerStateForClosedTab(tabId) {
  if (!tabId) return;
  const t = debuggerDetachTimers.get(tabId);
  if (t) {
    clearTimeout(t);
    debuggerDetachTimers.delete(tabId);
  }
  attachedDebuggers.delete(tabId);
}

if (chrome.debugger?.onDetach) {
  chrome.debugger.onDetach.addListener((source) => {
    if (source?.tabId) {
      clearDebuggerStateForClosedTab(source.tabId);
    }
  });
}

function scheduleDebuggerIdleDetach(tabId, delayMs = DEBUGGER_IDLE_DETACH_MS) {
  if (!tabId) return;
  const prev = debuggerDetachTimers.get(tabId);
  if (prev) clearTimeout(prev);
  const timer = setTimeout(() => {
    debuggerDetachTimers.delete(tabId);
    void detachTabDebugger(tabId);
  }, delayMs);
  debuggerDetachTimers.set(tabId, timer);
}

async function detachTabDebugger(tabId) {
  if (!tabId || !chrome.debugger) return;
  const prev = debuggerDetachTimers.get(tabId);
  if (prev) {
    clearTimeout(prev);
    debuggerDetachTimers.delete(tabId);
  }
  if (!attachedDebuggers.has(tabId)) return;
  attachedDebuggers.delete(tabId);
  try {
    await chrome.debugger.detach({ tabId });
  } catch {
    // already detached or tab closed
  }
}

async function detachAllDebuggers() {
  const ids = Array.from(attachedDebuggers);
  for (const id of ids) {
    await detachTabDebugger(id);
  }
}

async function ensureTabDebuggerAttached(tabId) {
  if (!tabId || !chrome.debugger) return false;
  scheduleDebuggerIdleDetach(tabId);
  if (attachedDebuggers.has(tabId)) return true;
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
    attachedDebuggers.add(tabId);
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/already attached/i.test(msg)) {
      attachedDebuggers.add(tabId);
      return true;
    }
    return false;
  }
}

async function performCdpTrustedClick(tabId, x, y, doubleClick = false) {
  const cx = Math.round(Number(x));
  const cy = Math.round(Number(y));
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || cx < 1 || cy < 1) return false;
  const attached = await ensureTabDebuggerAttached(tabId);
  if (!attached) return false;
  try {
    await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: cx,
      y: cy,
      button: 'none',
      buttons: 0,
    });
    await sleep(30);
    const clicks = doubleClick ? 2 : 1;
    for (let c = 1; c <= clicks; c += 1) {
      await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: cx,
        y: cy,
        button: 'left',
        buttons: 1,
        clickCount: c,
      });
      await sleep(42);
      await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: cx,
        y: cy,
        button: 'left',
        buttons: 0,
        clickCount: c,
      });
      if (clicks > 1 && c < clicks) await sleep(40);
    }
    scheduleDebuggerIdleDetach(tabId);
    return true;
  } catch {
    clearDebuggerStateForClosedTab(tabId);
    return false;
  }
}

async function performCdpTrustedType(
  tabId,
  { x, y, text, clearExisting = true, pressEnter = false, pressTab = false }
) {
  const str = String(text ?? '');
  const attached = await ensureTabDebuggerAttached(tabId);
  if (!attached) return false;
  try {
    const cx = Math.round(Number(x));
    const cy = Math.round(Number(y));
    if (Number.isFinite(cx) && Number.isFinite(cy) && cx >= 1 && cy >= 1) {
      await performCdpTrustedClick(tabId, cx, cy, false);
      await sleep(35);
    }
    if (clearExisting) {
      await chrome.scripting
        .executeScript({
          target: { tabId },
          func: () => {
            const a = document.activeElement;
            if (!a) return;
            if (typeof a.select === 'function') {
              a.select();
            } else if (a.isContentEditable) {
              try {
                document.execCommand('selectAll', false, null);
              } catch {
                // ignore
              }
            }
          },
        })
        .catch(() => {});
      await sleep(20);
      await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        windowsVirtualKeyCode: 8,
        nativeVirtualKeyCode: 8,
        key: 'Backspace',
        code: 'Backspace',
      });
      await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchKeyEvent', {
        type: 'keyUp',
        windowsVirtualKeyCode: 8,
        nativeVirtualKeyCode: 8,
        key: 'Backspace',
        code: 'Backspace',
      });
      await sleep(25);
    }
    if (str.length > 0) {
      await chrome.debugger.sendCommand({ tabId }, 'Input.insertText', { text: str });
      await sleep(30);
    }
    if (pressEnter) {
      await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
        key: 'Enter',
        code: 'Enter',
      });
      await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchKeyEvent', {
        type: 'keyUp',
        windowsVirtualKeyCode: 13,
        nativeVirtualKeyCode: 13,
        key: 'Enter',
        code: 'Enter',
      });
    }
    if (pressTab) {
      await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        windowsVirtualKeyCode: 9,
        nativeVirtualKeyCode: 9,
        key: 'Tab',
        code: 'Tab',
      });
      await chrome.debugger.sendCommand({ tabId }, 'Input.dispatchKeyEvent', {
        type: 'keyUp',
        windowsVirtualKeyCode: 9,
        nativeVirtualKeyCode: 9,
        key: 'Tab',
        code: 'Tab',
      });
    }
    scheduleDebuggerIdleDetach(tabId);
    return true;
  } catch {
    clearDebuggerStateForClosedTab(tabId);
    return false;
  }
}

async function captureActiveTabScreenshotIfVisible(tabId) {
  if (!tabId) return '';
  try {
    const tab = await chrome.tabs.get(tabId);
    // Privacy & accuracy guard: ONLY capture screenshot if this target tab is currently visible/active in its browser window!
    if (!tab || !tab.active || typeof tab.windowId !== 'number') return '';
    if (isRolePilotTabUrl(tab.url || '')) return '';
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: 'jpeg',
      quality: 36,
    });
    return typeof dataUrl === 'string' && dataUrl.length <= 240000 ? dataUrl : '';
  } catch {
    return '';
  }
}

async function uploadFlightRecorderDiagnostic(rawReport, tabId = null, worker = null) {
  if (!rawReport || typeof rawReport !== 'object') return;
  try {
    const authInfo = await findRolePilotAuth();
    if (!authInfo?.idToken || !authInfo?.appOrigin) return;

    const screenshotDataUrl =
      rawReport.outcomeStatus !== 'applied_form' && tabId
        ? await captureActiveTabScreenshotIfVisible(tabId)
        : '';

    const rawTimeline = Array.isArray(rawReport.timeline) ? rawReport.timeline : [];
    const accTimeline = Array.isArray(worker?.accumulatedTimeline)
      ? worker.accumulatedTimeline
      : [];
    const mergedTimeline =
      accTimeline.length > rawTimeline.length ? accTimeline.slice(0, 75) : rawTimeline;

    const payload = {
      ...rawReport,
      extensionVersion: EXTENSION_VERSION,
      timeline: mergedTimeline,
      redirectChain:
        Array.isArray(worker?.redirectChain) && worker.redirectChain.length > 0
          ? worker.redirectChain
          : rawReport.redirectChain || (rawReport.finalUrl ? [rawReport.finalUrl] : []),
      ...(screenshotDataUrl ? { screenshotDataUrl } : {}),
    };

    await fetch(`${authInfo.appOrigin}/api/extension/diagnostics`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authInfo.idToken}`,
      },
      body: JSON.stringify({ report: payload }),
    });
  } catch {
    // non-fatal diagnostic upload
  }
}

function computeHumanPortalCooldownMs(bucketKey = '') {
  if (
    bucketKey === 'indeed' ||
    bucketKey === 'linkedin' ||
    bucketKey === 'naukri' ||
    bucketKey.startsWith('workday:')
  ) {
    return randomBetween(28000, 52000);
  }
  return randomBetween(18000, 34000);
}

function currentIstDateKey() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

const GENERIC_PORTAL_COMPANIES = new Set([
  'unknown',
  'linkedin',
  'linkedin jobs',
  'linkedin post',
  'linkedin hiring post',
  'naukri',
  'indeed',
  'indeed india',
  'instahyre',
  'wellfound',
  'remotive',
  'remote tech',
  'hiring company',
  'career page',
  'career board',
  'browser scan',
  'target site',
]);

function deriveCompanyQuotaKey(job = {}) {
  const raw = String(job.company || '').trim().toLowerCase();
  if (!raw || GENERIC_PORTAL_COMPANIES.has(raw)) return '';
  return raw
    .replace(/\b(private|pvt|limited|ltd|inc|corp|corporation|technologies|technology|software|solutions|india)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 48);
}

function extractHostKey(rawUrl = '') {
  try {
    const u = new URL(String(rawUrl).trim());
    if (!/^https?:$/i.test(u.protocol)) return '';
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function normalizeUrlForTabMatch(rawUrl = '') {
  try {
    const u = new URL(String(rawUrl).trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const path = u.pathname.replace(/\/+$/, '').toLowerCase();
    const jk = u.searchParams.get('jk') || u.searchParams.get('currentJobId') || '';
    return jk ? `${host}${path}?id=${jk}` : `${host}${path}`;
  } catch {
    return String(rawUrl || '').split('#')[0].trim().toLowerCase();
  }
}

function isRolePilotTabUrl(rawUrl, preferredOrigin = DEFAULT_APP_ORIGIN) {
  const u = String(rawUrl || '');
  if (!u) return false;
  if (preferredOrigin && u.startsWith(preferredOrigin)) return true;
  return (
    u.includes('.cloud.run') ||
    u.includes('.run.app') ||
    u.startsWith('http://localhost:8080') ||
    u.startsWith('http://localhost:5173')
  );
}

// Group jobs by site/portal so different sites run in parallel while same site never fires concurrent tabs
function derivePortalBucketKey(job) {
  try {
    const host = new URL(job.jobUrl).hostname.toLowerCase().replace(/^www\./, '');
    if (host.includes('naukri.com')) return 'naukri';
    if (host.includes('linkedin.com')) return 'linkedin';
    if (host.includes('greenhouse.io')) return 'greenhouse';
    if (host.includes('ashbyhq.com')) return 'ashby';
    if (host.includes('lever.co')) return 'lever';
    if (host.includes('indeed.com')) return 'indeed';
    if (host.includes('instahyre.com')) return 'instahyre';
    if (host.includes('wellfound.com')) return 'wellfound';
    if (host.includes('smartrecruiters.com')) return 'smartrecruiters';
    if (host.includes('myworkdayjobs.com')) return `workday:${host.split('.')[0]}`;
    const parts = host.split('.');
    const rootDomain = parts.length >= 2 ? parts.slice(-2).join('.') : host;
    return `site:${rootDomain}`;
  } catch {
    return `portal:${String(job.sourcePortal || 'other').toLowerCase()}`;
  }
}

async function getStoredState() {
  return chrome.storage.local.get([
    'appOrigin',
    'userEmail',
    'geminiApiKey',
    'geminiKeyVerified',
    'profile',
    'queue',
    'jobAttemptCounts',
    'dailyApplyLedger',
    'batchRunning',
    'batchMessage',
    'autoScanRunning',
    'autoScanMessage',
    'autoScanError',
    'autoScanProgress',
  ]);
}

async function getPublicStatusSnapshot() {
  const state = await getStoredState();
  const queue = state.queue || [];
  const pendingFormCount = queue.filter((q) => q.status === 'queued_form').length;
  const activeLanes = Array.from(activeWorkers.values()).map((w) => ({
    bucket: w.bucketKey,
    company: w.application?.company || '',
    roleTitle: w.application?.roleTitle || '',
  }));
  return {
    connected: true,
    version: EXTENSION_VERSION,
    userEmail: state.userEmail || '',
    pendingFormCount,
    batchRunning: Boolean(state.batchRunning),
    batchMessage: state.batchMessage || '',
    activeLanes,
    activeLaneCount: activeLanes.length,
    autoScanRunning: Boolean(state.autoScanRunning),
    autoScanMessage: state.autoScanMessage || '',
    autoScanError: Boolean(state.autoScanError),
    autoScanProgress: state.autoScanProgress || null,
  };
}

async function ensureAppBridgeReady(tabId) {
  try {
    const ping = await chrome.tabs.sendMessage(tabId, { type: 'EXT_BRIDGE_PING' });
    if (ping?.ready && ping?.version === EXTENSION_VERSION) return true;
  } catch {
    // inject fresh bridge
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['app_bridge.js'],
    });
    return true;
  } catch {
    return false;
  }
}

async function attachBridgeToOpenAppTabs() {
  const stored = await getStoredState();
  const preferredOrigin = stored.appOrigin || DEFAULT_APP_ORIGIN;
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id && isRolePilotTabUrl(tab.url, preferredOrigin)) {
      await ensureAppBridgeReady(tab.id);
    }
  }
}

async function broadcastStatusToWebTabs() {
  const stored = await getStoredState();
  const preferredOrigin = stored.appOrigin || DEFAULT_APP_ORIGIN;
  const snapshot = await getPublicStatusSnapshot();
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id && isRolePilotTabUrl(tab.url, preferredOrigin)) {
      try {
        await ensureAppBridgeReady(tab.id);
        await chrome.tabs.sendMessage(tab.id, {
          type: 'EXT_STATUS_UPDATE',
          status: snapshot,
        });
      } catch {
        // ignore closed tab
      }
    }
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void chrome.storage.local.set({
    autoScanRunning: false,
    batchRunning: false,
    batchMessage: '',
  });
  void attachBridgeToOpenAppTabs();
});

chrome.runtime.onStartup.addListener(() => {
  void chrome.storage.local.set({
    autoScanRunning: false,
    batchRunning: false,
  });
  void attachBridgeToOpenAppTabs();
});

async function findRolePilotAuth() {
  const stored = await getStoredState();
  const preferredOrigin = stored.appOrigin || DEFAULT_APP_ORIGIN;
  const tabs = await chrome.tabs.query({});
  const candidateTabs = tabs
    .filter((t) => isRolePilotTabUrl(t.url, preferredOrigin))
    .sort((a, b) => {
      const aMatch = preferredOrigin && String(a.url || '').startsWith(preferredOrigin) ? 1 : 0;
      const bMatch = preferredOrigin && String(b.url || '').startsWith(preferredOrigin) ? 1 : 0;
      return bMatch - aMatch;
    });

  for (const tab of candidateTabs) {
    if (!tab.id) continue;
    try {
      await ensureAppBridgeReady(tab.id);
      const resp = await chrome.tabs.sendMessage(tab.id, { type: 'EXT_REQUEST_AUTH' });
      if (resp?.signedIn && resp.idToken) {
        let tabOrigin = '';
        try {
          tabOrigin = tab.url ? new URL(tab.url).origin : '';
        } catch {
          tabOrigin = '';
        }
        const appOrigin = resp.appOrigin || tabOrigin || preferredOrigin;
        const geminiApiKey = String(resp.geminiApiKey || '').trim();
        const geminiKeyVerified = Boolean(resp.geminiKeyVerified && geminiApiKey);
        await chrome.storage.local.set({
          appOrigin,
          userEmail: resp.email || '',
          geminiApiKey,
          geminiKeyVerified,
        });
        return {
          idToken: resp.idToken,
          appOrigin,
          email: resp.email || '',
          geminiApiKey,
          geminiKeyVerified,
          hasSavedProfile: Boolean(resp.hasSavedProfile),
        };
      }
    } catch {
      // try next tab
    }
  }
  throw new Error(
    'Keep your signed-in web app tab open in Chrome so the extension stays connected.'
  );
}

async function syncQueueFromServer() {
  const authInfo = await findRolePilotAuth();
  if (!authInfo.geminiKeyVerified || !authInfo.geminiApiKey) {
    throw new Error(
      'Step 2 Required: Add & verify your free Gemini AI Key in the web app first.'
    );
  }
  const { idToken, appOrigin } = authInfo;
  const existingState = await getStoredState();
  const cachedResumeFile =
    existingState.profile?.resumeBase64 && existingState.profile?.resumeFileName
      ? String(existingState.profile.resumeFileName)
      : '';
  const querySuffix = cachedResumeFile
    ? `?cachedResumeFile=${encodeURIComponent(cachedResumeFile)}`
    : '';
  const res = await fetch(`${appOrigin}/api/extension/queue${querySuffix}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to sync queue');
  }
  if (!data.profile) {
    throw new Error(
      'Step 3 Required: Upload your Resume PDF and save your Hard Blockers first.'
    );
  }

  const mergedProfile =
    data.resumeUnchanged && existingState.profile?.resumeBase64
      ? { ...data.profile, resumeBase64: existingState.profile.resumeBase64 }
      : data.profile;

  const queue = data.queue || [];
  const todayKey = data.dailyApplyStats?.dateKey || currentIstDateKey();
  if (existingState.dailyApplyLedger?.dateKey && existingState.dailyApplyLedger.dateKey !== todayKey) {
    rateLimitedBucketsToday.clear();
  }
  const prevLedger =
    existingState.dailyApplyLedger?.dateKey === todayKey
      ? existingState.dailyApplyLedger
      : { dateKey: todayKey, portalCounts: {}, companyCounts: {} };

  const mergedPortalCounts = { ...(prevLedger.portalCounts || {}) };
  for (const [k, v] of Object.entries(data.dailyApplyStats?.portalCounts || {})) {
    mergedPortalCounts[k] = Math.max(Number(mergedPortalCounts[k] || 0), Number(v || 0));
  }
  const mergedCompanyCounts = { ...(prevLedger.companyCounts || {}) };
  for (const [k, v] of Object.entries(data.dailyApplyStats?.companyCounts || {})) {
    mergedCompanyCounts[k] = Math.max(Number(mergedCompanyCounts[k] || 0), Number(v || 0));
  }
  const dailyApplyLedger = {
    dateKey: todayKey,
    portalCounts: mergedPortalCounts,
    companyCounts: mergedCompanyCounts,
  };

  await chrome.storage.local.set({
    profile: mergedProfile,
    queue,
    dailyApplyLedger,
    userEmail: data.userEmail || '',
  });

  const pendingCount = queue.filter((q) => q.status === 'queued_form').length;
  await chrome.action.setBadgeText({ text: pendingCount > 0 ? String(pendingCount) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#126e51' });
  await broadcastStatusToWebTabs();

  return {
    queue,
    profile: mergedProfile,
    dailyApplyLedger,
    userEmail: data.userEmail,
    appOrigin,
    authInfo,
  };
}

async function ensureContentScriptReady(tabId) {
  try {
    const ping = await chrome.tabs.sendMessage(tabId, { type: 'EXT_PING' });
    if (ping?.ready && ping?.version === EXTENSION_VERSION) return;
  } catch {
    // inject into custom career domain
  }
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['formAdapters.js', 'content.js'],
  });
}

async function reportApplicationStatus(
  applicationId,
  status,
  notes = '',
  missingQuestions = null
) {
  try {
    const { idToken, appOrigin } = await findRolePilotAuth();
    await fetch(`${appOrigin}/api/extension/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        applicationId,
        status,
        notes,
        ...(Array.isArray(missingQuestions) ? { missingQuestions } : {}),
      }),
    });
  } catch {
    // best-effort status update
  }
  try {
    const existingState = await getStoredState();
    const prevQueue = Array.isArray(existingState.queue) ? existingState.queue : [];
    const nextQueue = prevQueue
      .map((item) =>
        item.id === applicationId
          ? {
              ...item,
              status,
              notes: notes || item.notes || '',
            }
          : item
      )
      .filter(
        (item) =>
          item.status === 'queued_form' ||
          item.status === 'needs_human_click' ||
          item.status === 'skipped_portal_limit'
      );
    await chrome.storage.local.set({ queue: nextQueue });
    const pendingCount = nextQueue.filter((q) => q.status === 'queued_form').length;
    await chrome.action.setBadgeText({ text: pendingCount > 0 ? String(pendingCount) : '' });
    await broadcastStatusToWebTabs();
  } catch {
    // ignore transient storage update failure
  }
}

function findWorkerByTabId(tabId) {
  for (const worker of activeWorkers.values()) {
    if (worker.tabId === tabId) return worker;
  }
  return null;
}

function findWorkerByOauthPopupTabId(tabId) {
  for (const worker of activeWorkers.values()) {
    if (worker.oauthPopupTabId === tabId) return worker;
  }
  return null;
}

function findWorkerByAppId(applicationId) {
  for (const worker of activeWorkers.values()) {
    if (worker.application?.id === applicationId) return worker;
  }
  return null;
}

async function setBatchMessage(text) {
  await chrome.storage.local.set({ batchMessage: text });
  await broadcastStatusToWebTabs();
}

function scheduleParallelDispatch(delayMs = 300) {
  if (dispatchTimer) clearTimeout(dispatchTimer);
  dispatchTimer = setTimeout(() => {
    dispatchTimer = null;
    void fillParallelPortalLanes();
  }, delayMs);
}

async function recordSuccessfulDailyApply(job, bucketKey) {
  const state = await getStoredState();
  const todayKey = currentIstDateKey();
  const ledger =
    state.dailyApplyLedger?.dateKey === todayKey
      ? state.dailyApplyLedger
      : { dateKey: todayKey, portalCounts: {}, companyCounts: {} };
  ledger.portalCounts[bucketKey] = (ledger.portalCounts[bucketKey] || 0) + 1;
  const cKey = deriveCompanyQuotaKey(job);
  if (cKey) {
    ledger.companyCounts[cKey] = (ledger.companyCounts[cKey] || 0) + 1;
  }
  await chrome.storage.local.set({ dailyApplyLedger: ledger });
}

async function captureWatchdogDiagnosticSnapshot(
  worker,
  failureCategory = 'watchdog_timeout',
  summaryNotes = 'Timed out after 115s on portal.'
) {
  if (!worker || !worker.tabId) return;
  try {
    await ensureContentScriptReady(worker.tabId);
    const snap = await chrome.tabs.sendMessage(worker.tabId, {
      type: 'EXT_CAPTURE_DIAGNOSTICS',
      manualSnapshot: false,
      application: worker.application || null,
      failureCategory,
      summaryNotes,
    });
    if (snap?.report) {
      await uploadFlightRecorderDiagnostic(snap.report, worker.tabId, worker);
    }
  } catch {
    // best-effort snapshot before watchdog settles
  }
}

// Extend watchdog while a worker is actively filling fields / talking to CDP so multi-step forms never die at 115s,
// capped at 240s total wall-clock time from worker creation so stuck loops still terminate cleanly.
function noteWorkerProgressHeartbeat(worker) {
  if (!worker || worker.settled || !worker.watchdogTimer) return;
  const now = Date.now();
  if (!worker.startedAt) worker.startedAt = now;
  if (now - Number(worker.lastHeartbeatResetAt || 0) < 12000) return;
  const maxDeadline = worker.startedAt + 240000;
  const remainingCeiling = maxDeadline - now;
  if (remainingCeiling <= 15000) return;
  worker.lastHeartbeatResetAt = now;
  clearTimeout(worker.watchdogTimer);
  const nextTimeoutMs = Math.min(PER_JOB_WATCHDOG_MS, remainingCeiling);
  worker.watchdogTimer = setTimeout(() => {
    if (!worker.settled) {
      void (async () => {
        await captureWatchdogDiagnosticSnapshot(
          worker,
          'watchdog_timeout',
          'Timed out after inactivity on career portal.'
        );
        await finishWorkerAndAdvance(worker, {
          status: 'needs_human_click',
          notes: `Timed out after ${Math.round((Date.now() - worker.startedAt) / 1000)}s on portal (attempt ${worker.attemptNumber || 1}/${MAX_JOB_APPLY_ATTEMPTS}) — kept 1 tab open for your action & moved on.`,
          closeTab: false,
          skipServerUpdate: Boolean(worker.isManualRun && !worker.application?.id),
        });
      })();
    }
  }, nextTimeoutMs);
}

// Translate (x, y) from an embedded cross-origin ATS iframe (e.g. MongoDB/Databricks #grnhse_iframe) into top-window
// viewport coordinates, scrolling the top page first if the target inside a tall iframe is off-screen.
async function resolveSubframeCdpPoint(tabId, sender, localX, localY) {
  if (!sender || !sender.frameId || sender.frameId === 0) {
    return { ok: true, x: localX, y: localY };
  }
  if (localX === null || localY === null || localX === undefined || localY === undefined) {
    return { ok: true, x: null, y: null };
  }
  const lx = Number(localX);
  const ly = Number(localY);
  if (!Number.isFinite(lx) || !Number.isFinite(ly)) {
    return { ok: false };
  }
  try {
    const probes = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      args: [String(sender.url || ''), lx, ly],
      func: (frameUrl, fx, fy) => {
        const iframes = Array.from(document.querySelectorAll('iframe'));
        if (iframes.length === 0) return { ok: false };
        let frameHost = '';
        let framePath = '';
        try {
          const u = new URL(frameUrl);
          frameHost = u.hostname.toLowerCase();
          framePath = u.pathname;
        } catch {
          // ignore
        }
        let best = null;
        let bestScore = -1;
        for (const ifr of iframes) {
          const r = ifr.getBoundingClientRect();
          if (r.width < 80 || r.height < 60) continue;
          const src = String(ifr.getAttribute('src') || ifr.src || '');
          let score = Math.min(40, Math.round((r.width * Math.min(r.height, 1200)) / 20000));
          if (frameUrl && src === frameUrl) score += 200;
          else if (frameHost && src.toLowerCase().includes(frameHost)) {
            score += 100;
            if (framePath && framePath.length > 1 && src.includes(framePath)) score += 40;
          } else if (/(greenhouse|grnhse|indeed|ashby|lever|workday|smartrecruiters|icims|workable|bamboohr)/i.test(`${ifr.id} ${ifr.name} ${src}`)) {
            score += 60;
          }
          if (score > bestScore) {
            bestScore = score;
            best = ifr;
          }
        }
        if (!best) return { ok: false };
        let rect = best.getBoundingClientRect();
        const cs = window.getComputedStyle(best);
        const padL = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0);
        const padT = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.paddingTop) || 0);
        let topY = rect.top + padT + fy;
        let scrolled = false;
        if (topY < 16 || topY > window.innerHeight - 16) {
          const deltaY = topY - Math.round(window.innerHeight * 0.48);
          window.scrollBy({ top: deltaY, behavior: 'instant' });
          scrolled = true;
          rect = best.getBoundingClientRect();
          topY = rect.top + padT + fy;
        }
        const topX = rect.left + padL + fx;
        if (topX < 1 || topY < 1 || topX > window.innerWidth - 1 || topY > window.innerHeight - 1) {
          return { ok: false, scrolled };
        }
        return { ok: true, x: Math.round(topX), y: Math.round(topY), scrolled };
      },
    });
    const res = probes?.[0]?.result;
    if (res?.ok) {
      if (res.scrolled) await sleep(65);
      return { ok: true, x: res.x, y: res.y };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

function refreshWorkerWatchdog(worker) {
  if (!worker || worker.settled) return;
  if ((worker.redirectWatchdogResets || 0) >= 2) return;
  worker.redirectWatchdogResets = (worker.redirectWatchdogResets || 0) + 1;
  if (worker.watchdogTimer) clearTimeout(worker.watchdogTimer);
  worker.watchdogTimer = setTimeout(() => {
    if (!worker.settled) {
      void (async () => {
        await captureWatchdogDiagnosticSnapshot(
          worker,
          'watchdog_timeout',
          'Timed out after 115s on redirected career site.'
        );
        await finishWorkerAndAdvance(worker, {
          status: 'needs_human_click',
          notes: `Timed out after 115s on redirected career site (attempt ${worker.attemptNumber || 1}/${MAX_JOB_APPLY_ATTEMPTS}) — kept 1 tab open for your action & moved on.`,
          closeTab: false,
          skipServerUpdate: Boolean(worker.isManualRun && !worker.application?.id),
        });
      })();
    }
  }, PER_JOB_WATCHDOG_MS);
}

async function finishWorkerAndAdvance(
  worker,
  {
    status,
    notes = '',
    missingQuestions = null,
    closeTab = false,
    skipServerUpdate = false,
    capEmployerToken = '',
  }
) {
  if (!worker || worker.settled) return;
  worker.settled = true;

  if (capEmployerToken && status === 'skipped_portal_limit') {
    try {
      const st = await chrome.storage.local.get(['cappedEmployers']);
      const map = st.cappedEmployers && typeof st.cappedEmployers === 'object' ? st.cappedEmployers : {};
      map[String(capEmployerToken).toLowerCase().slice(0, 40)] = Date.now() + 3 * 86400000;
      await chrome.storage.local.set({ cappedEmployers: map });
    } catch {
      // ignore
    }
  }

  if (worker.watchdogTimer) clearTimeout(worker.watchdogTimer);
  if (worker.triggerTimer) clearTimeout(worker.triggerTimer);
  if (worker.pendingOldTabCloseTimer) {
    clearTimeout(worker.pendingOldTabCloseTimer);
    worker.pendingOldTabCloseTimer = null;
  }
  if (worker.tabId) {
    void detachTabDebugger(worker.tabId);
  }
  if (worker.oauthPopupTabId) {
    void detachTabDebugger(worker.oauthPopupTabId);
  }

  activeWorkers.delete(worker.bucketKey);
  if (!worker.isManualRun) {
    bucketNextAllowedAt.set(
      worker.bucketKey,
      Date.now() + computeHumanPortalCooldownMs(worker.bucketKey)
    );
  }

  // If portal showed HTTP 429 / "Too Many Requests", pause this portal for the rest of today & leave job queued for tomorrow!
  if (status === 'rate_limited_cooldown') {
    if (!worker.isManualRun) {
      rateLimitedBucketsToday.add(worker.bucketKey);
    }
    if (worker.tabId) {
      setTimeout(async () => {
        try {
          await chrome.tabs.remove(worker.tabId);
        } catch {
          // ignore
        }
      }, 1500);
    }
    if (!worker.isManualRun) {
      await setBatchMessage(
        `Rate-limit shield activated on ${worker.bucketKey}: paused remaining ${worker.bucketKey} applications for today (kept queued for tomorrow).`
      );
      scheduleParallelDispatch(randomBetween(1200, 2600));
    }
    return;
  }

  if (status === 'applied_form' && !worker.isManualRun) {
    await recordSuccessfulDailyApply(worker.application, worker.bucketKey);
  }

  if (skipServerUpdate) {
    try {
      await syncQueueFromServer();
    } catch {
      // ignore transient sync failure
    }
  } else if (worker.application?.id) {
    await reportApplicationStatus(worker.application.id, status, notes, missingQuestions);
  }

  if (closeTab && (worker.tabId || worker.oauthPopupTabId)) {
    const tA = worker.tabId;
    const tB = worker.oauthPopupTabId;
    setTimeout(async () => {
      if (tB) {
        try {
          await chrome.tabs.remove(tB);
        } catch {
          // already closed
        }
      }
      if (tA) {
        try {
          await chrome.tabs.remove(tA);
        } catch {
          // tab already closed
        }
      }
    }, 1500);
  }

  if (!worker.isManualRun) {
    const labelSummary =
      status === 'applied_form'
        ? `Verified Applied: ${worker.application?.roleTitle || 'Role'} @ ${worker.application?.company || ''}`
        : status === 'email_draft_ready'
          ? `Converted to Recruiter Email Outreach: ${worker.application?.roleTitle || 'Role'} @ ${worker.application?.company || ''}`
          : status === 'archived'
            ? `Removed job (${worker.application?.company || ''}) — moving to next jobs`
            : `Paused (${worker.application?.company || worker.bucketKey}): ${notes || status} — kept 1 tab open & moving on`;
    await setBatchMessage(labelSummary);
    scheduleParallelDispatch(randomBetween(900, 2200));
  }
}

function triggerAutofillOnWorkerTab(worker, overrideDelayMs = null, opts = {}) {
  if (!worker || worker.settled || !worker.tabId) return;
  if (worker.triggerTimer) clearTimeout(worker.triggerTimer);
  const allowInteractiveLoading = Boolean(opts?.allowInteractiveLoading);

  const waitMs =
    typeof overrideDelayMs === 'number' && overrideDelayMs >= 0
      ? overrideDelayMs
      : randomBetween(1900, 3200);

  // Human-like reading pause (1.9s - 3.2s, or crisp post-SSO delay) before interacting with tab
  worker.triggerTimer = setTimeout(async () => {
    worker.triggerTimer = null;
    if (worker.settled || !worker.tabId) return;
    const sentTabId = worker.tabId;
    try {
      const targetTab = await chrome.tabs.get(sentTabId).catch(() => null);
      if (
        !targetTab ||
        (!allowInteractiveLoading && targetTab.status === 'loading') ||
        !/^https?:\/\//i.test(targetTab.url || '')
      ) {
        // Tab is still navigating or on transient about:blank — onUpdated will fire once the target career site loads!
        return;
      }

      const latestState = await getStoredState();
      if (isRolePilotTabUrl(targetTab.url || '', latestState.appOrigin || DEFAULT_APP_ORIGIN)) {
        await finishWorkerAndAdvance(worker, {
          status: 'needs_human_click',
          notes: 'Skipped web app dashboard URL.',
          closeTab: false,
          skipServerUpdate: Boolean(worker.isManualRun && !worker.application?.id),
        });
        return;
      }
      const profile = latestState.profile;
      if (!profile) {
        await finishWorkerAndAdvance(worker, {
          status: 'needs_human_click',
          notes: 'Missing profile data in extension storage.',
          closeTab: false,
        });
        return;
      }
      await ensureContentScriptReady(sentTabId);
      await chrome.tabs.sendMessage(sentTabId, {
        type: 'EXT_AUTOFILL_FORM',
        profile,
        application: worker.application,
        attemptNumber: worker.attemptNumber || 1,
        maxAttempts: MAX_JOB_APPLY_ATTEMPTS,
        manualFillOnly: false,
      });
    } catch (err) {
      if (worker.settled || !worker.tabId) return;
      // If worker already transferred to a newly opened company career tab, ignore errors from the old portal tab!
      if (worker.tabId !== sentTabId) return;

      const errMsg = err instanceof Error ? err.message : String(err);
      // Cross-site navigation after clicking Apply/Submit closes the previous page's message port — NEVER kill the worker during a redirect!
      if (
        /(message port closed|message channel closed|receiving end does not exist|frame with id .* was removed|frame was removed|cannot access contents of url "about:blank"|tab was closed|no tab with id|interrupted|navigation|execution context was destroyed)/i.test(
          errMsg
        )
      ) {
        try {
          const liveTab = await chrome.tabs.get(worker.tabId);
          if (liveTab && liveTab.status === 'complete' && /^https?:\/\//i.test(liveTab.url || '')) {
            const liveNorm = normalizeUrlForTabMatch(liveTab.url);
            if (liveNorm && liveNorm !== worker.lastTriggeredUrl && !worker.triggerTimer) {
              const newHost = extractHostKey(liveTab.url);
              if (
                newHost &&
                worker.currentHost &&
                newHost !== worker.currentHost &&
                !newHost.includes('accounts.google.com')
              ) {
                worker.currentHost = newHost;
                worker.phaseCount = 1;
                worker.sameUrlRetries = 1;
                refreshWorkerWatchdog(worker);
              }
              worker.lastTriggeredUrl = liveNorm;
              triggerAutofillOnWorkerTab(worker);
            }
          }
        } catch {
          // Tab closed or replaced; onRemoved / onCreated handles lifecycle
        }
        return;
      }

      // Only fail if tab finished loading on a genuinely restricted page
      try {
        const curTab = await chrome.tabs.get(worker.tabId);
        if (!curTab || curTab.status === 'loading') return;
        if (
          /^https?:\/\//i.test(curTab.url || '') &&
          Date.now() < Number(worker.expectingChildTabUntil || 0)
        ) {
          return;
        }
      } catch {
        return;
      }

      if (!worker.settled && worker.phaseCount >= 1) {
        await finishWorkerAndAdvance(worker, {
          status: 'needs_human_click',
          notes: `Could not access portal tab (${errMsg.slice(0, 120)}) — marked & skipped.`,
          closeTab: false,
        });
      }
    }
  }, waitMs);
}

function readServerAttemptCount(job = {}) {
  try {
    const parsed = job.screeningAnswersJson ? JSON.parse(job.screeningAnswersJson) : {};
    return Number(parsed?.autoApplyAttempts || 0);
  } catch {
    return 0;
  }
}

async function findExistingOpenTabForJobUrl(jobUrl) {
  if (!jobUrl) return null;
  const targetNorm = normalizeUrlForTabMatch(jobUrl);
  if (!targetNorm) return null;
  const activeTabIds = new Set(Array.from(activeWorkers.values()).map((w) => w.tabId).filter(Boolean));
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    if (!t.id || !t.url || activeTabIds.has(t.id)) continue;
    if (normalizeUrlForTabMatch(t.url) === targetNorm) {
      return t;
    }
  }
  return null;
}

async function launchWorkerForBucket(bucketKey, job, nextAttemptNum) {
  attemptedInCurrentBatch.add(job.id);
  const state = await getStoredState();
  const counts = { ...(state.jobAttemptCounts || {}) };
  counts[job.id] = nextAttemptNum;
  await chrome.storage.local.set({ jobAttemptCounts: counts });

  const worker = {
    bucketKey,
    isManualRun: false,
    application: job,
    attemptNumber: nextAttemptNum,
    tabId: null,
    redirectedFromTabId: null,
    currentHost: extractHostKey(job.jobUrl),
    redirectChain: job.jobUrl ? [String(job.jobUrl).split('#')[0].slice(0, 350)] : [],
    accumulatedTimeline: [],
    redirectWatchdogResets: 0,
    expectingChildTabUntil: 0,
    lastClickAt: 0,
    startedAt: Date.now(),
    lastHeartbeatResetAt: 0,
    phaseCount: 0,
    sameUrlRetries: 0,
    lastTriggeredUrl: '',
    settled: false,
    watchdogTimer: null,
    triggerTimer: null,
  };
  activeWorkers.set(bucketKey, worker);

  // Hard 115s watchdog so NO portal can ever block the queue (leaves 1 tab open with note)
  worker.watchdogTimer = setTimeout(() => {
    if (!worker.settled) {
      void (async () => {
        await captureWatchdogDiagnosticSnapshot(
          worker,
          'watchdog_timeout',
          `Timed out after 115s on portal (attempt ${nextAttemptNum}/${MAX_JOB_APPLY_ATTEMPTS}).`
        );
        await finishWorkerAndAdvance(worker, {
          status: 'needs_human_click',
          notes: `Timed out after 115s on portal (attempt ${nextAttemptNum}/${MAX_JOB_APPLY_ATTEMPTS}) — kept 1 tab open for your action & moved on.`,
          closeTab: false,
        });
      })();
    }
  }, PER_JOB_WATCHDOG_MS);

  try {
    // Reuse existing open tab for this job if present so we NEVER open duplicate tabs for the same job!
    const existingTab = await findExistingOpenTabForJobUrl(job.jobUrl);
    if (existingTab?.id) {
      worker.tabId = existingTab.id;
      worker.currentHost = extractHostKey(existingTab.url || job.jobUrl) || worker.currentHost;
      worker.phaseCount = 1;
      worker.sameUrlRetries = 1;
      worker.lastTriggeredUrl = normalizeUrlForTabMatch(existingTab.url || job.jobUrl);
      triggerAutofillOnWorkerTab(worker);
      return;
    }

    let tab = null;
    internalTabCreationsInFlight += 1;
    try {
      tab = await chrome.tabs.create({ url: job.jobUrl, active: false });
    } finally {
      internalTabCreationsInFlight = Math.max(0, internalTabCreationsInFlight - 1);
    }
    worker.tabId = tab?.id || null;
    if (worker.tabId) {
      const createdTabId = worker.tabId;
      if (tab?.status === 'complete' && /^https?:\/\//i.test(tab.url || '')) {
        worker.phaseCount = 1;
        worker.sameUrlRetries = 1;
        worker.lastTriggeredUrl = normalizeUrlForTabMatch(tab.url);
        triggerAutofillOnWorkerTab(worker);
      } else {
        // Fallback if slow ad/tracking pixels (DoubleClick / Adsrvr on LinkedIn & Databricks) keep tab.status === 'loading'
        setTimeout(async () => {
          if (worker.settled || worker.tabId !== createdTabId || worker.lastTriggeredUrl) return;
          const liveTab = await chrome.tabs.get(createdTabId).catch(() => null);
          const lUrl = String(liveTab?.url || '');
          if (!liveTab || !/^https?:\/\//i.test(lUrl) || isGoogleOauthUrl(lUrl) || isIntermediateOauthHopUrl(lUrl)) {
            return;
          }
          worker.currentHost = extractHostKey(lUrl) || worker.currentHost;
          worker.phaseCount = 1;
          worker.sameUrlRetries = 1;
          worker.lastTriggeredUrl = normalizeUrlForTabMatch(lUrl);
          triggerAutofillOnWorkerTab(worker, 400, { allowInteractiveLoading: true });
        }, 9000);
      }
    }
    if (!worker.tabId) {
      await finishWorkerAndAdvance(worker, {
        status: 'needs_human_click',
        notes: 'Failed to open browser tab for job URL.',
        closeTab: false,
      });
    }
  } catch (err) {
    await finishWorkerAndAdvance(worker, {
      status: 'needs_human_click',
      notes: `Invalid or blocked job URL: ${err instanceof Error ? err.message : String(err)}`,
      closeTab: false,
    });
  }
}

async function delegateAutofillToAtsIframe(tabId, application) {
  if (!tabId) return false;
  try {
    const latestState = await getStoredState();
    const profile = latestState.profile;
    if (!profile) return false;

    const frameProbes = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => ({
        isTop: window === window.top,
        href: window.location.href,
        host: window.location.hostname.toLowerCase(),
        formInputCount: document.querySelectorAll(
          'input:not([type="hidden"]), textarea, select, [role="combobox"], [contenteditable="true"]'
        ).length,
        controlCount: document.querySelectorAll('input, textarea, select, button').length,
      }),
    });

    const candidateFrames = (frameProbes || [])
      .filter((f) => {
        if (!f.result || f.result.isTop || typeof f.frameId !== 'number') return false;
        const h = `${f.result.host || ''} ${f.result.href || ''}`.toLowerCase();
        if (
          /(recaptcha|hcaptcha|turnstile|challenges\.cloudflare|googletagmanager|doubleclick|googlesyndication|youtube\.com|vimeo\.com|facebook\.com|analytics|hotjar|intercom)/i.test(
            h
          )
        ) {
          return false;
        }
        return (
          /(indeed\.com|greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|smartrecruiters\.com|successfactors|sap\.com|icims\.com|taleo\.net|workable\.com|bamboohr\.com|recruitee\.com|applytojob\.com|darwinbox|personio|zohorecruit|freshteam)/i.test(
            h
          ) ||
          f.result.formInputCount >= 2 ||
          f.result.controlCount >= 3
        );
      })
      .sort(
        (a, b) =>
          (b.result.formInputCount || 0) - (a.result.formInputCount || 0) ||
          (b.result.controlCount || 0) - (a.result.controlCount || 0)
      );

    const atsFrame = candidateFrames[0];
    if (!atsFrame) return false;

    await chrome.scripting.executeScript({
      target: { tabId, frameIds: [atsFrame.frameId] },
      files: ['formAdapters.js', 'content.js'],
    });

    await chrome.tabs.sendMessage(
      tabId,
      {
        type: 'EXT_AUTOFILL_FORM',
        profile,
        application,
        manualFillOnly: false,
      },
      { frameId: atsFrame.frameId }
    );
    return true;
  } catch {
    return false;
  }
}

function readJobPostedAtMs(job = {}) {
  if (typeof job.postedAtMs === 'number' && job.postedAtMs > 0) return job.postedAtMs;
  if (job.screeningAnswersJson) {
    try {
      const parsed = JSON.parse(job.screeningAnswersJson);
      if (typeof parsed?.postedAtMs === 'number' && parsed.postedAtMs > 0) {
        return parsed.postedAtMs;
      }
    } catch {
      // ignore
    }
  }
  if (typeof job.createdAt?._seconds === 'number') return job.createdAt._seconds * 1000;
  return 0;
}

async function fillParallelPortalLanes() {
  const state = await getStoredState();
  if (!state.batchRunning) return;

  const todayKey = currentIstDateKey();
  const ledger =
    state.dailyApplyLedger?.dateKey === todayKey
      ? state.dailyApplyLedger
      : { dateKey: todayKey, portalCounts: {}, companyCounts: {} };
  const attemptCounts = state.jobAttemptCounts || {};
  let activeCappedTokens = [];
  try {
    const capSt = await chrome.storage.local.get(['cappedEmployers']);
    const capMap = capSt.cappedEmployers && typeof capSt.cappedEmployers === 'object' ? capSt.cappedEmployers : {};
    const nowMs = Date.now();
    activeCappedTokens = Object.entries(capMap)
      .filter(([tok, until]) => tok && tok.length >= 3 && Number(until) > nowMs)
      .map(([tok]) => tok);
  } catch {
    activeCappedTokens = [];
  }

  const SIX_HOURS_MS = 6 * 3600 * 1000;
  const rawCandidates = (state.queue || [])
    .filter((j) => j.status === 'queued_form' && j.jobUrl && !attemptedInCurrentBatch.has(j.id))
    .sort((a, b) => {
      const tsA = readJobPostedAtMs(a);
      const tsB = readJobPostedAtMs(b);
      const bucketA = Math.floor(tsA / SIX_HOURS_MS);
      const bucketB = Math.floor(tsB / SIX_HOURS_MS);
      if (bucketB !== bucketA) return bucketB - bucketA;
      return (b.matchScore || 0) - (a.matchScore || 0) || tsB - tsA;
    });

  let deferredForDailyCapCount = 0;
  const eligibleQueue = [];

  for (const job of rawCandidates) {
    const bucketKey = derivePortalBucketKey(job);
    const companyKey = deriveCompanyQuotaKey(job);
    const priorTries = Math.max(
      Number(attemptCounts[job.id] || 0),
      readServerAttemptCount(job)
    );

    // 1. Strict 3-attempt bound: never retry the same job a 4th time automatically
    if (priorTries >= MAX_JOB_APPLY_ATTEMPTS) {
      attemptedInCurrentBatch.add(job.id);
      await reportApplicationStatus(
        job.id,
        'needs_human_click',
        `Stopped after ${MAX_JOB_APPLY_ATTEMPTS} automatic attempts — skipped (or check open tab) so queue moves forward.`
      );
      continue;
    }

    // 2. Daily human rate-limit shield: max 9/day per job portal (8-10) & max 4/day per company (3-5)
    const portalToday = Number(ledger.portalCounts?.[bucketKey] || 0);
    const companyToday = companyKey ? Number(ledger.companyCounts?.[companyKey] || 0) : 0;
    if (
      rateLimitedBucketsToday.has(bucketKey) ||
      portalToday >= DAILY_PORTAL_APPLY_CAP ||
      (companyKey && companyToday >= DAILY_COMPANY_APPLY_CAP)
    ) {
      deferredForDailyCapCount += 1;
      continue;
    }

    eligibleQueue.push({ job, bucketKey, nextAttemptNum: priorTries + 1 });
  }

  if (eligibleQueue.length === 0 && activeWorkers.size === 0) {
    const capNote =
      deferredForDailyCapCount > 0
        ? ` Kept ${deferredForDailyCapCount} remaining job(s) safely queued for tomorrow (human daily limits: ${DAILY_PORTAL_APPLY_CAP}/day per portal, ${DAILY_COMPANY_APPLY_CAP}/day per company).`
        : '';
    await chrome.storage.local.set({
      batchRunning: false,
      batchMessage: `Parallel Auto-Apply complete for today!${capNote}`,
    });
    await broadcastStatusToWebTabs();
    return;
  }

  const now = Date.now();
  let earliestCooldownWaitMs = null;
  let launchedInThisTick = 0;

  for (const { job, bucketKey, nextAttemptNum } of eligibleQueue) {
    if (activeWorkers.size >= MAX_PARALLEL_PORTAL_LANES) break;
    if (activeWorkers.has(bucketKey)) {
      continue;
    }
    const nextAllowed = bucketNextAllowedAt.get(bucketKey) || 0;
    if (now < nextAllowed) {
      const waitMs = nextAllowed - now;
      if (earliestCooldownWaitMs === null || waitMs < earliestCooldownWaitMs) {
        earliestCooldownWaitMs = waitMs;
      }
      continue;
    }

    // Stagger parallel lane launches by 1.6s-3.0s so tabs open naturally like a human
    if (launchedInThisTick > 0) {
      await sleep(randomBetween(1600, 3000));
    }
    await launchWorkerForBucket(bucketKey, job, nextAttemptNum);
    launchedInThisTick += 1;
  }

  const activeNames = Array.from(activeWorkers.values())
    .map(
      (w) =>
        `${w.application?.company || w.bucketKey} (${w.bucketKey}, try ${w.attemptNumber || 1}/${MAX_JOB_APPLY_ATTEMPTS})`
    )
    .join(' • ');
  if (activeWorkers.size > 0) {
    await setBatchMessage(
      `Human-paced Parallel Apply (${activeWorkers.size} site group(s), max ${DAILY_PORTAL_APPLY_CAP}/portal & ${DAILY_COMPANY_APPLY_CAP}/company/day): ${activeNames}`
    );
  } else if (earliestCooldownWaitMs !== null) {
    const waitSec = Math.ceil(earliestCooldownWaitMs / 1000);
    await setBatchMessage(
      `Human pacing cooldown (~${waitSec}s before next application on same portal to prevent rate limits)...`
    );
    scheduleParallelDispatch(earliestCooldownWaitMs + 250);
  }
}

function isGoogleOauthUrl(rawUrl = '') {
  const u = String(rawUrl || '').toLowerCase();
  if (!u) return false;
  return (
    u.includes('accounts.google.com') ||
    /\/(oauth2?|auth\/google|google_auth|google_login|google-oauth|accounts\/google\/login|sso\/google|oauth2\/authorization\/google)\b/.test(
      u
    ) ||
    /[?&](provider|idp|connection)=google\b/.test(u)
  );
}

function isIntermediateOauthHopUrl(rawUrl = '') {
  const u = String(rawUrl || '').toLowerCase();
  if (!u || !/^https?:\/\//.test(u)) return true;
  if (isGoogleOauthUrl(u)) return true;
  return (
    u.includes('accounts.youtube.com') ||
    /\/(oauth2?|auth\/|callback|sso\/|career_signup\/|login_callback|signin-google|auth0|cognito|okta)\b/.test(
      u
    ) ||
    /[?&](code|state|id_token|access_token|oauth_token)=/.test(u)
  );
}

async function waitUntilTabFinishedLoading(tabId, maxWaitMs = 7000) {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t) return null;
    if (t.status === 'complete') return t;
    await sleep(350);
  }
  return chrome.tabs.get(tabId).catch(() => null);
}

async function resumeParentWorkerAfterGoogleSso(ssoWorker) {
  if (!ssoWorker || ssoWorker.settled || !ssoWorker.tabId) return;
  ssoWorker.oauthPopupTabId = null;
  ssoWorker.expectingGoogleSsoUntil = 0;
  ssoWorker.sameUrlRetries = 0;
  ssoWorker.phaseCount = 0;
  ssoWorker.lastTriggeredUrl = '';
  refreshWorkerWatchdog(ssoWorker);

  // Focus the original career tab so React/Eightfold SPAs immediately unthrottle and hydrate the logged-in application form!
  try {
    await chrome.tabs.update(ssoWorker.tabId, { active: true });
  } catch {
    // ignore
  }

  const pollStart = Date.now();
  while (Date.now() - pollStart < 8500) {
    await sleep(1250);
    if (ssoWorker.settled || !ssoWorker.tabId) return;

    const parentTab = await waitUntilTabFinishedLoading(ssoWorker.tabId, 6000);
    if (!parentTab || ssoWorker.settled || !ssoWorker.tabId) return;

    let inspectRes = null;
    try {
      await ensureContentScriptReady(ssoWorker.tabId);
      inspectRes = await chrome.tabs.sendMessage(ssoWorker.tabId, {
        type: 'EXT_INSPECT_POST_SSO_TAB',
      });
    } catch {
      // content script reloading during navigation
    }

    if (inspectRes?.activeApplyRunInProgress) {
      return;
    }

    // Form mounted and login gate gone -> immediately start filling!
    if (
      inspectRes?.ok &&
      !inspectRes.isLoginGate &&
      (inspectRes.hasGenuineForm || Number(inspectRes.inputCount || 0) >= 2)
    ) {
      triggerAutofillOnWorkerTab(ssoWorker, 450);
      return;
    }

    // If 3.8s elapsed after Google SSO closed and the career tab still hasn't mounted the form (either still showing login screen or stale job page), reload once with the newly set Google SSO session cookies!
    if (
      Date.now() - pollStart >= 3800 &&
      !ssoWorker.reloadedAfterSso &&
      (Boolean(inspectRes?.isLoginGate) || Number(inspectRes?.inputCount || 0) < 2)
    ) {
      ssoWorker.reloadedAfterSso = true;
      ssoWorker.sameUrlRetries = 0;
      ssoWorker.lastTriggeredUrl = '';
      try {
        await chrome.tabs.reload(ssoWorker.tabId);
        await waitUntilTabFinishedLoading(ssoWorker.tabId, 11000);
        await sleep(1600);
      } catch {
        // ignore
      }
      if (!ssoWorker.settled && ssoWorker.tabId) {
        triggerAutofillOnWorkerTab(ssoWorker, 500);
      }
      return;
    }
  }

  if (!ssoWorker.settled && ssoWorker.tabId) {
    triggerAutofillOnWorkerTab(ssoWorker, 450);
  }
}

// Track same-tab navigations, cross-site redirects & Google OAuth tabs/popups while capping same-URL retries strictly at 3!
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  const liveAnyUrl = String(info.url || tab?.url || '');

  // Auto-rescue: if a newly opened child tab was tentatively assigned to worker.tabId (when initialUrl was about:blank
  // or clicked via AI fallback) and its redirect hop hits Google OAuth / SSO / career_signup, IMMEDIATELY restore the
  // original career tab (worker.redirectedFromTabId) as worker.tabId and convert this tab into worker.oauthPopupTabId!
  const maybeTransferredWorker = findWorkerByTabId(tabId);
  if (
    maybeTransferredWorker &&
    !maybeTransferredWorker.settled &&
    maybeTransferredWorker.redirectedFromTabId &&
    maybeTransferredWorker.redirectedFromTabId !== tabId &&
    /^https?:\/\//i.test(liveAnyUrl) &&
    (isGoogleOauthUrl(liveAnyUrl) || isIntermediateOauthHopUrl(liveAnyUrl))
  ) {
    const origCareerTabId = maybeTransferredWorker.redirectedFromTabId;
    if (maybeTransferredWorker.pendingOldTabCloseTimer) {
      clearTimeout(maybeTransferredWorker.pendingOldTabCloseTimer);
      maybeTransferredWorker.pendingOldTabCloseTimer = null;
    }
    const origAlive = await chrome.tabs.get(origCareerTabId).catch(() => null);
    if (origAlive) {
      maybeTransferredWorker.redirectedFromTabId = null;
      maybeTransferredWorker.tabId = origCareerTabId;
      maybeTransferredWorker.oauthPopupTabId = tabId;
      maybeTransferredWorker.sawGoogleOauthHop = true;
      maybeTransferredWorker.sameUrlRetries = 0;
      maybeTransferredWorker.phaseCount = 0;
      maybeTransferredWorker.lastTriggeredUrl = '';
      refreshWorkerWatchdog(maybeTransferredWorker);
    }
  }

  const earlyPopupWorker = findWorkerByOauthPopupTabId(tabId);
  if (earlyPopupWorker && !earlyPopupWorker.settled) {
    if (isGoogleOauthUrl(liveAnyUrl)) {
      earlyPopupWorker.sawGoogleOauthHop = true;
    }
  }

  if (info.status !== 'complete') return;

  // 1. Is this an active Google OAuth child tab or popup window opened by one of our workers?
  const popupWorker = findWorkerByOauthPopupTabId(tabId);
  if (popupWorker && !popupWorker.settled) {
    const popupUrl = String(tab?.url || '');
    if (popupUrl.includes('accounts.google.com')) {
      popupWorker.sawGoogleOauthHop = true;
      refreshWorkerWatchdog(popupWorker);
      try {
        const state = await getStoredState();
        const preferredEmail = state.profile?.email || state.userEmail || '';
        await ensureContentScriptReady(tabId);
        const assistRes = await chrome.tabs.sendMessage(tabId, {
          type: 'EXT_GOOGLE_OAUTH_ASSIST',
          email: preferredEmail,
        });
        void detachTabDebugger(tabId);
        if (assistRes?.reason === 'human_verification_needed') {
          // NEVER kill/settle popupWorker here! Keep popupWorker alive so as soon as Google Sign-In finishes, RolePilot automatically resumes & fills the original career form tab!
          refreshWorkerWatchdog(popupWorker);
          await setBatchMessage(
            'Complete quick Google Sign-In confirmation in open tab — RolePilot will automatically fill the application form right after...'
          );
        }
      } catch {
        void detachTabDebugger(tabId);
      }
      return;
    }

    // If the Google OAuth tab already visited Google OAuth and finished loading a post-OAuth URL:
    if (popupWorker.sawGoogleOauthHop && /^https?:\/\//i.test(popupUrl)) {
      if (!isIntermediateOauthHopUrl(popupUrl)) {
        // Landed on a non-OAuth URL instead of auto-closing! Wait 2.4s to see if window.close() fires first
        setTimeout(async () => {
          if (popupWorker.settled || popupWorker.oauthPopupTabId !== tabId) return;
          const stillTab = await waitUntilTabFinishedLoading(tabId, 6000);
          if (!stillTab || popupWorker.settled || popupWorker.oauthPopupTabId !== tabId) return;
          const stillUrl = String(stillTab.url || '');
          if (stillUrl.includes('accounts.google.com')) return;

          let inspectB = null;
          try {
            await ensureContentScriptReady(tabId);
            inspectB = await chrome.tabs.sendMessage(tabId, {
              type: 'EXT_INSPECT_POST_SSO_TAB',
            });
          } catch {
            // ignore
          }

          if (popupWorker.settled || popupWorker.oauthPopupTabId !== tabId) return;

          // STRICT DOM PROOF ONLY: Only promote the new tab if it genuinely rendered an application form or primary Apply trigger
          const looksLikeLiveCareerPage =
            !inspectB?.isLoginGate &&
            (Boolean(inspectB?.hasGenuineForm) ||
              Boolean(inspectB?.hasApplyTrigger) ||
              Number(inspectB?.inputCount || 0) >= 2);

          if (looksLikeLiveCareerPage) {
            const oldParentTabId = popupWorker.tabId;
            if (oldParentTabId) void detachTabDebugger(oldParentTabId);
            popupWorker.oauthPopupTabId = null;
            popupWorker.expectingGoogleSsoUntil = 0;
            popupWorker.redirectedFromTabId = oldParentTabId;
            popupWorker.tabId = tabId;
            const h = extractHostKey(stillUrl);
            if (h) popupWorker.currentHost = h;
            popupWorker.phaseCount = 1;
            popupWorker.sameUrlRetries = 1;
            popupWorker.lastTriggeredUrl = normalizeUrlForTabMatch(stillUrl);
            refreshWorkerWatchdog(popupWorker);
            triggerAutofillOnWorkerTab(popupWorker, 500);

            if (oldParentTabId && oldParentTabId !== tabId) {
              setTimeout(async () => {
                try {
                  await chrome.tabs.remove(oldParentTabId);
                } catch {
                  // ignore
                }
              }, 1500);
            }
          } else if (!inspectB?.hasPassword && !inspectB?.hasCaptchaOrOtp) {
            // Post-login callback / profile / blank page -> close THIS child tab so onRemoved resumes the original career tab!
            try {
              await chrome.tabs.remove(tabId);
            } catch {
              // ignore
            }
          }
        }, 2400);
      } else {
        // Intermediate OAuth callback URL (e.g. /api/career_signup/google_auth?code=...): if it fails to auto-close after 5.5s, close it cleanly so parent tab resumes
        setTimeout(async () => {
          if (popupWorker.settled || popupWorker.oauthPopupTabId !== tabId) return;
          const stillCbTab = await waitUntilTabFinishedLoading(tabId, 6000);
          if (!stillCbTab || popupWorker.settled || popupWorker.oauthPopupTabId !== tabId) return;
          const cbUrl = String(stillCbTab.url || '');
          if (cbUrl.includes('accounts.google.com')) return;

          let inspectCb = null;
          try {
            await ensureContentScriptReady(tabId);
            inspectCb = await chrome.tabs.sendMessage(tabId, {
              type: 'EXT_INSPECT_POST_SSO_TAB',
            });
          } catch {
            // ignore
          }
          if (
            !popupWorker.settled &&
            popupWorker.oauthPopupTabId === tabId &&
            !inspectCb?.hasPassword &&
            !inspectCb?.hasCaptchaOrOtp &&
            !inspectCb?.hasGenuineForm
          ) {
            try {
              await chrome.tabs.remove(tabId);
            } catch {
              // ignore
            }
          }
        }, 5500);
      }
    }
    return;
  }

  // 2. Normal worker tab navigation (including cross-site redirects to company career portals!)
  const worker = findWorkerByTabId(tabId);
  if (!worker || worker.settled) return;

  const tabUrl = String(tab?.url || '');
  if (!/^https?:\/\//i.test(tabUrl)) return;

  if (!Array.isArray(worker.redirectChain)) worker.redirectChain = [];
  const cleanStepUrl = tabUrl.split('#')[0].slice(0, 350);
  if (
    cleanStepUrl &&
    worker.redirectChain[worker.redirectChain.length - 1] !== cleanStepUrl &&
    worker.redirectChain.length < 12
  ) {
    worker.redirectChain.push(cleanStepUrl);
  }

  const newHost = extractHostKey(tabUrl);
  if (
    newHost &&
    worker.currentHost &&
    newHost !== worker.currentHost &&
    !newHost.includes('accounts.google.com')
  ) {
    worker.currentHost = newHost;
    worker.phaseCount = 0;
    worker.sameUrlRetries = 0;
    worker.lastTriggeredUrl = '';
    worker.expectingChildTabUntil = 0;
    refreshWorkerWatchdog(worker);
  } else if (newHost && !worker.currentHost) {
    worker.currentHost = newHost;
  }

  const normUrl = normalizeUrlForTabMatch(tabUrl);
  if (normUrl && normUrl === worker.lastTriggeredUrl) {
    worker.sameUrlRetries = (worker.sameUrlRetries || 0) + 1;
  } else {
    worker.lastTriggeredUrl = normUrl;
    worker.sameUrlRetries = 1;
  }

  worker.phaseCount += 1;

  if (worker.sameUrlRetries > MAX_JOB_APPLY_ATTEMPTS || worker.phaseCount > 14) {
    await captureWatchdogDiagnosticSnapshot(
      worker,
      'button_click_stalled',
      `Tried ${MAX_JOB_APPLY_ATTEMPTS} times on this page without completing.`
    );
    await finishWorkerAndAdvance(worker, {
      status: 'needs_human_click',
      notes: `Tried ${MAX_JOB_APPLY_ATTEMPTS} times on this page without completing — kept this 1 tab open for your action & moved on.`,
      closeTab: false,
    });
    return;
  }

  triggerAutofillOnWorkerTab(worker);
});

// Track child tabs/popups: keep worker on original career tab whenever Google OAuth opens (whether as a popup window OR a normal new tab!), or transfer worker when an external company career/ATS tab opens!
chrome.tabs.onCreated.addListener(async (newTab) => {
  if (!newTab.id) return;
  if (activeAutoScanTabIds.has(newTab.id) || findWorkerByTabId(newTab.id)) return;

  const initialUrl = String(newTab.pendingUrl || newTab.url || '');
  if (/^(chrome(-extension)?|edge|devtools|view-source):\/\//i.test(initialUrl)) return;
  if (initialUrl && isRolePilotTabUrl(initialUrl)) return;

  let worker = newTab.openerTabId ? findWorkerByTabId(newTab.openerTabId) : null;

  if (!worker && (isGoogleOauthUrl(initialUrl) || isIntermediateOauthHopUrl(initialUrl))) {
    for (const w of activeWorkers.values()) {
      if (!w.settled && Date.now() < Number(w.expectingGoogleSsoUntil || 0)) {
        worker = w;
        break;
      }
    }
  }

  // Fallback for <a target="_blank" rel="noopener"> & window.open(..., 'noopener') where Chrome omits openerTabId
  if (!worker && !newTab.openerTabId && internalTabCreationsInFlight === 0) {
    const now = Date.now();
    let bestCandidate = null;
    for (const w of activeWorkers.values()) {
      if (w.settled) continue;
      if (
        now < Number(w.expectingGoogleSsoUntil || 0) ||
        now < Number(w.expectingChildTabUntil || 0)
      ) {
        if (!bestCandidate || Number(w.lastClickAt || 0) > Number(bestCandidate.lastClickAt || 0)) {
          bestCandidate = w;
        }
      }
    }
    worker = bestCandidate;
  }

  if (!worker || worker.settled) {
    // If a launcher tab (e.g. LinkedIn) already opened & transferred a child career tab (e.g. Ashby) within the last
    // 12s and a second duplicate tab opens from the same launcher, close the duplicate tab immediately.
    if (newTab.openerTabId) {
      for (const w of activeWorkers.values()) {
        if (
          !w.settled &&
          w.redirectedFromTabId === newTab.openerTabId &&
          w.tabId &&
          w.tabId !== newTab.id &&
          Date.now() - Number(w.childAdoptedAt || 0) < 12000
        ) {
          const dupNorm = initialUrl ? normalizeUrlForTabMatch(initialUrl) : '';
          const curTab = await chrome.tabs.get(w.tabId).catch(() => null);
          const curNorm = normalizeUrlForTabMatch(curTab?.url || curTab?.pendingUrl || '');
          if (!dupNorm || !curNorm || dupNorm === curNorm) {
            try {
              await chrome.tabs.remove(newTab.id);
            } catch {
              // ignore
            }
            return;
          }
        }
      }
    }
    rememberUnclaimedTab(newTab, initialUrl);
    return;
  }

  const expectingSso = Date.now() < Number(worker.expectingGoogleSsoUntil || 0);
  if (
    expectingSso ||
    (initialUrl &&
      /^https?:\/\//i.test(initialUrl) &&
      (isGoogleOauthUrl(initialUrl) || isIntermediateOauthHopUrl(initialUrl)))
  ) {
    // Google SSO tab or popup window! NEVER close or replace worker.tabId (the original career tab) because OAuth needs window.opener alive!
    worker.oauthPopupTabId = newTab.id;
    worker.sawGoogleOauthHop = isGoogleOauthUrl(initialUrl);
    worker.expectingChildTabUntil = 0;
    refreshWorkerWatchdog(worker);
    return;
  }

  adoptChildTabForWorker(worker, newTab, initialUrl);
});

function adoptChildTabForWorker(worker, newTab, initialUrl) {
  if (!worker || worker.settled || !newTab?.id) return false;
  removeRecentUnclaimedTab(newTab.id);
  const oldTabId = worker.tabId;
  if (oldTabId) {
    void detachTabDebugger(oldTabId);
  }
  if (worker.pendingOldTabCloseTimer) {
    clearTimeout(worker.pendingOldTabCloseTimer);
    worker.pendingOldTabCloseTimer = null;
  }
  worker.redirectedFromTabId = oldTabId;
  worker.childAdoptedAt = Date.now();
  worker.tabId = newTab.id;
  worker.expectingChildTabUntil = 0;
  worker.phaseCount = 0;
  worker.sameUrlRetries = 0;
  worker.lastTriggeredUrl = '';
  if (!Array.isArray(worker.redirectChain)) worker.redirectChain = [];
  if (initialUrl && /^https?:\/\//i.test(initialUrl) && worker.redirectChain.length < 12) {
    worker.redirectChain.push(initialUrl.split('#')[0].slice(0, 350));
  }
  const initHost = extractHostKey(initialUrl);
  if (initHost) worker.currentHost = initHost;
  refreshWorkerWatchdog(worker);

  const transferredTabId = newTab.id;
  if (newTab.status === 'complete' && /^https?:\/\//i.test(newTab.url || '')) {
    worker.phaseCount = 1;
    worker.sameUrlRetries = 1;
    worker.lastTriggeredUrl = normalizeUrlForTabMatch(newTab.url);
    triggerAutofillOnWorkerTab(worker);
  } else {
    setTimeout(async () => {
      if (worker.settled || worker.tabId !== transferredTabId || worker.lastTriggeredUrl) return;
      try {
        const liveTab = await chrome.tabs.get(transferredTabId);
        if (liveTab && /^https?:\/\//i.test(liveTab.url || '')) {
          const lUrl = String(liveTab.url || '');
          if (isGoogleOauthUrl(lUrl) || isIntermediateOauthHopUrl(lUrl)) return;
          const h = extractHostKey(lUrl);
          if (h) worker.currentHost = h;
          worker.phaseCount = 1;
          worker.sameUrlRetries = 1;
          worker.lastTriggeredUrl = normalizeUrlForTabMatch(lUrl);
          triggerAutofillOnWorkerTab(worker, 500, { allowInteractiveLoading: true });
        }
      } catch {
        // tab closed or still loading
      }
    }, 4500);
  }

  // NEVER close oldTabId blindly after 2.2s! Only clean up oldTabId after 9s IF the new tab has loaded a confirmed non-OAuth career page (never accounts.google.com or an OAuth redirect!)
  if (oldTabId && oldTabId !== transferredTabId) {
    worker.pendingOldTabCloseTimer = setTimeout(async () => {
      worker.pendingOldTabCloseTimer = null;
      if (worker.settled || worker.tabId !== transferredTabId) return;
      try {
        const confirmedTab = await chrome.tabs.get(transferredTabId).catch(() => null);
        if (!confirmedTab || confirmedTab.status !== 'complete') return;
        const confirmedUrl = String(confirmedTab.url || '');
        if (
          !/^https?:\/\//i.test(confirmedUrl) ||
          isGoogleOauthUrl(confirmedUrl) ||
          isIntermediateOauthHopUrl(confirmedUrl)
        ) {
          return;
        }
        worker.redirectedFromTabId = null;
        await chrome.tabs.remove(oldTabId);
      } catch {
        // ignore
      }
    }, 9000);
  }
  return true;
}

// Child tabs that opened while no worker claimed them (e.g. Chrome omitted openerTabId or another worker was
// creating a tab at that instant). A worker that just clicked "Apply on company site" can claim them later.
const recentUnclaimedTabs = [];

function rememberUnclaimedTab(tab, initialUrl) {
  if (!tab?.id) return;
  removeRecentUnclaimedTab(tab.id);
  recentUnclaimedTabs.push({
    id: tab.id,
    openerTabId: tab.openerTabId || null,
    createdAt: Date.now(),
    url: String(initialUrl || ''),
  });
  while (recentUnclaimedTabs.length > 20) recentUnclaimedTabs.shift();
}

function removeRecentUnclaimedTab(tabId) {
  const idx = recentUnclaimedTabs.findIndex((t) => t.id === tabId);
  if (idx >= 0) recentUnclaimedTabs.splice(idx, 1);
}

function isTabOwnedByAnyWorker(tabId) {
  if (!tabId) return false;
  if (activeAutoScanTabIds.has(tabId)) return true;
  for (const w of activeWorkers.values()) {
    if (w.settled) continue;
    if (w.tabId === tabId || w.oauthPopupTabId === tabId || w.redirectedFromTabId === tabId) return true;
  }
  return false;
}

function isAdoptableCareerUrl(url) {
  const u = String(url || '');
  if (!u) return true; // still loading (about:blank / pending) — onUpdated will validate once it commits
  if (/^about:blank/i.test(u)) return true;
  if (!/^https?:\/\//i.test(u)) return false;
  if (isRolePilotTabUrl(u) || isGoogleOauthUrl(u) || isIntermediateOauthHopUrl(u)) return false;
  return true;
}

// Called when the worker's page clicked an external "Apply" and no child tab was adopted yet.
async function tryAdoptPendingChildTab(worker, senderTabId) {
  if (!worker || worker.settled || !senderTabId || worker.tabId !== senderTabId) return false;
  const clickAt = Number(worker.lastClickAt || 0);
  if (!clickAt || Date.now() - clickAt > 45000) return false;
  const since = clickAt - 1500;

  const candidates = recentUnclaimedTabs
    .filter(
      (t) =>
        t.createdAt >= since &&
        (t.openerTabId === senderTabId || (!t.openerTabId && t.createdAt <= clickAt + 20000)) &&
        !isTabOwnedByAnyWorker(t.id)
    )
    .sort((a, b) => {
      const ao = a.openerTabId === senderTabId ? 1 : 0;
      const bo = b.openerTabId === senderTabId ? 1 : 0;
      return bo - ao || b.createdAt - a.createdAt;
    });

  for (const c of candidates) {
    const live = await chrome.tabs.get(c.id).catch(() => null);
    if (!live) {
      removeRecentUnclaimedTab(c.id);
      continue;
    }
    const liveUrl = String(live.url || live.pendingUrl || c.url || '');
    if (!isAdoptableCareerUrl(liveUrl)) continue;
    return adoptChildTabForWorker(worker, live, liveUrl);
  }

  // Direct opener scan (covers tabs created before this service worker woke up).
  try {
    const all = await chrome.tabs.query({});
    const direct = all
      .filter((t) => t.id && t.openerTabId === senderTabId && !isTabOwnedByAnyWorker(t.id))
      .filter((t) => isAdoptableCareerUrl(t.url || t.pendingUrl || ''))
      .sort((a, b) => Number(b.id) - Number(a.id));
    if (direct[0]) {
      return adoptChildTabForWorker(worker, direct[0], String(direct[0].url || direct[0].pendingUrl || ''));
    }
  } catch {
    // ignore
  }
  return false;
}

// The page reported it clicked an external Apply and is waiting for the company-site tab. Instead of waiting
// for the 115s watchdog, actively look for the child tab, and settle with a clear note if nothing ever opened.
function scheduleAwaitingPopupTabFollowUp(worker, senderTabId, info = {}) {
  if (!worker || worker.settled || !senderTabId) return;
  const startTabId = worker.tabId;
  const startUrl = normalizeUrlForTabMatch(String(info.pageUrl || ''));
  const token = Date.now();
  worker.awaitingPopupToken = token;
  const checkpoints = [1500, 4000, 8000, 14000, 22000];
  checkpoints.forEach((delay, idx) => {
    setTimeout(async () => {
      if (worker.settled || worker.awaitingPopupToken !== token || worker.tabId !== startTabId) return;
      if (await tryAdoptPendingChildTab(worker, senderTabId)) return;
      if (idx < checkpoints.length - 1) return;
      const live = await chrome.tabs.get(startTabId).catch(() => null);
      if (!live) return;
      const liveUrl = normalizeUrlForTabMatch(String(live.url || ''));
      if (live.status !== 'complete' || (startUrl && liveUrl && liveUrl !== startUrl)) return; // navigated — onUpdated drives it
      const href = String(info.href || '');
      if (!worker.awaitingSameTabFallbackUsed && /^https?:\/\//i.test(href) && !isRolePilotTabUrl(href)) {
        worker.awaitingSameTabFallbackUsed = true;
        worker.lastTriggeredUrl = '';
        worker.sameUrlRetries = 0;
        refreshWorkerWatchdog(worker);
        try {
          await chrome.tabs.update(startTabId, { url: href });
          return;
        } catch {
          // fall through to settle
        }
      }
      await finishWorkerAndAdvance(worker, {
        status: 'needs_human_click',
        notes:
          'Clicked "Apply on company site" but no company career tab opened (popup may be blocked) — tab left open for a manual click.',
        closeTab: false,
        skipServerUpdate: Boolean(worker.isManualRun && !worker.application?.id),
      });
    }, delay);
  });
}

// Resume original career tab when Google OAuth tab/popup closes, or advance cleanly if user closes worker tab
chrome.tabs.onRemoved.addListener(async (tabId) => {
  clearDebuggerStateForClosedTab(tabId);

  const ssoWorker = findWorkerByOauthPopupTabId(tabId);
  if (ssoWorker && !ssoWorker.settled) {
    void resumeParentWorkerAfterGoogleSso(ssoWorker);
    return;
  }

  const worker = findWorkerByTabId(tabId);
  if (!worker || worker.settled) return;

  // If a tentatively-transferred child tab closed itself (like an instant OAuth popup) while the original career tab is still open, resume the original career tab!
  if (worker.redirectedFromTabId && worker.redirectedFromTabId !== tabId) {
    if (worker.pendingOldTabCloseTimer) {
      clearTimeout(worker.pendingOldTabCloseTimer);
      worker.pendingOldTabCloseTimer = null;
    }
    const parentAlive = await chrome.tabs.get(worker.redirectedFromTabId).catch(() => null);
    if (parentAlive) {
      worker.tabId = worker.redirectedFromTabId;
      worker.redirectedFromTabId = null;
      void resumeParentWorkerAfterGoogleSso(worker);
      return;
    }
  }

  worker.tabId = null;
  void finishWorkerAndAdvance(worker, {
    status: 'needs_human_click',
    notes: 'Application tab closed before submit finished — skipped to next jobs.',
    closeTab: false,
  });
});

// Background multi-portal Auto-Scout (searches ALL comma-separated targetRoles)
function normalizeAutoScanRoles(rawRoles, maxCount = 10) {
  const list = Array.isArray(rawRoles)
    ? rawRoles
    : typeof rawRoles === 'string'
      ? [rawRoles]
      : [];
  const seen = new Set();
  const out = [];
  for (const entry of list) {
    for (const part of String(entry || '').split(/[,;|]+/)) {
      const cleaned = part.replace(/"/g, '').trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
      if (out.length >= maxCount) return out;
    }
  }
  return out.length > 0 ? out : ['Software Engineer'];
}

function buildAutoScanPortalList(profile) {
  const allRoles = normalizeAutoScanRoles(profile?.targetRoles, 10);
  const rawLocs = Array.isArray(profile?.allowedLocations) ? profile.allowedLocations : [];
  const nonRemoteCities = rawLocs
    .flatMap((l) => String(l || '').split(/[,;|]+/))
    .map((l) => l.trim())
    .filter((l) => l && l.toLowerCase() !== 'remote');
  const onlyRemote =
    nonRemoteCities.length === 0 &&
    rawLocs.some((l) => String(l || '').trim().toLowerCase() === 'remote');

  const primaryCity = onlyRemote ? 'India' : (nonRemoteCities[0] || 'Bengaluru').trim();
  const citySlug =
    (nonRemoteCities[0] || 'bengaluru')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'bengaluru';
  const naukriCityParam = nonRemoteCities.slice(0, 4).join(', ');
  const linkedInRemoteParam = onlyRemote ? '&f_WT=2' : '';

  const portals = [];
  const postPortals = [];

  // 1. Dedicated per-role searches for up to the first 4 saved job titles so each title gets full page-1 depth on Naukri & LinkedIn Jobs
  const dedicatedRoles = allRoles.slice(0, 4);
  for (const role of dedicatedRoles) {
    const roleSlug =
      role
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'software-engineer';
    const naukriParams = new URLSearchParams();
    naukriParams.set('k', role);
    if (naukriCityParam) naukriParams.set('l', naukriCityParam);
    naukriParams.set('sort', 'f');
    naukriParams.set('jobAge', '7');

    portals.push({
      label: allRoles.length > 1 ? `Naukri — ${role}` : 'Naukri',
      url: `https://www.naukri.com/${roleSlug}-jobs-in-${citySlug}?${naukriParams.toString()}`,
    });

    portals.push({
      label: allRoles.length > 1 ? `LinkedIn Jobs — ${role}` : 'LinkedIn Jobs',
      url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(
        `"${role}"`
      )}&location=${encodeURIComponent(primaryCity)}&f_TPR=r604800&sortBy=DD${linkedInRemoteParam}`,
    });
  }

  // 2. If user saved 5+ comma-separated job titles, scan remaining titles via combined multi-keyword / Boolean OR pass so zero titles are dropped
  const overflowRoles = allRoles.slice(4);
  if (overflowRoles.length > 0) {
    const overflowSlug =
      overflowRoles[0]
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'software-engineer';
    const overflowNaukriParams = new URLSearchParams();
    overflowNaukriParams.set('k', overflowRoles.join(', '));
    if (naukriCityParam) overflowNaukriParams.set('l', naukriCityParam);
    overflowNaukriParams.set('sort', 'f');
    overflowNaukriParams.set('jobAge', '7');

    portals.push({
      label: `Naukri — ${overflowRoles.join(', ')}`,
      url: `https://www.naukri.com/${overflowSlug}-jobs-in-${citySlug}?${overflowNaukriParams.toString()}`,
    });

    const overflowBooleanOr =
      overflowRoles.length > 1
        ? `(${overflowRoles.map((r) => `"${r}"`).join(' OR ')})`
        : `"${overflowRoles[0]}"`;
    portals.push({
      label: `LinkedIn Jobs — ${overflowRoles.join(' / ')}`,
      url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(
        overflowBooleanOr
      )}&location=${encodeURIComponent(primaryCity)}&f_TPR=r604800&sortBy=DD${linkedInRemoteParam}`,
    });
  }

  // 3. LinkedIn Hiring Posts across all saved titles (sorted by Latest date_posted + Past 1 Week!)
  //    Two passes per title chunk: (a) general "hiring" posts, (b) posts asking candidates to email/share a resume
  //    (main source of recruiter emails for Outreach). These always run FIRST in the LinkedIn lane.
  const postLocationTerm = onlyRemote ? 'remote' : primaryCity;
  for (let i = 0; i < allRoles.length; i += 5) {
    const chunk = allRoles.slice(i, i + 5);
    const orExpr =
      chunk.length > 1 ? `(${chunk.map((r) => `"${r}"`).join(' OR ')})` : `"${chunk[0]}"`;
    const chunkLabel = allRoles.length > 1 ? ` (${chunk.join(' / ')})` : '';
    postPortals.push({
      label: `LinkedIn Hiring Posts${chunkLabel}`,
      url: `https://www.linkedin.com/search/results/content/?keywords=${encodeURIComponent(
        `"hiring" ${orExpr} "${postLocationTerm}"`
      )}&sortBy=%22date_posted%22&datePosted=%22past-week%22&origin=GLOBAL_SEARCH_HEADER`,
    });
    postPortals.push({
      label: `LinkedIn Email Posts${chunkLabel}`,
      url: `https://www.linkedin.com/search/results/content/?keywords=${encodeURIComponent(
        `${orExpr} ("send your resume" OR "share your resume" OR "share your CV" OR "drop your resume" OR "email your resume" OR "mail your CV")`
      )}&sortBy=%22date_posted%22&datePosted=%22past-week%22&origin=GLOBAL_SEARCH_HEADER`,
    });
  }

  // 4. Indeed India: single combined Boolean OR search sorted by Date (Newest First) + Last 7 Days (fromage=7)
  const indeedRoles = allRoles.slice(0, 6);
  const indeedOrExpr =
    indeedRoles.length > 1
      ? `(${indeedRoles.map((r) => `"${r}"`).join(' OR ')})`
      : `"${indeedRoles[0]}"`;
  portals.push({
    label:
      indeedRoles.length > 1
        ? `Indeed India (${indeedRoles.length} titles)`
        : 'Indeed India',
    url: `https://in.indeed.com/jobs?q=${encodeURIComponent(
      indeedOrExpr
    )}&l=${encodeURIComponent(onlyRemote ? 'Remote' : primaryCity)}&sort=date&fromage=7`,
  });

  // 5. Instahyre
  portals.push({
    label: 'Instahyre',
    url: 'https://www.instahyre.com/search-jobs/',
  });

  // 6. Saved Target Career Sites (non-Greenhouse/Lever/Ashby JS career portals)
  const customUrls = Array.isArray(profile?.targetCareerUrls) ? profile.targetCareerUrls : [];
  for (const rawUrl of customUrls.slice(0, 10)) {
    try {
      const u = new URL(rawUrl);
      const h = u.hostname.toLowerCase();
      if (
        h.includes('boards.greenhouse.io') ||
        h.includes('job-boards.greenhouse.io') ||
        h.includes('jobs.lever.co') ||
        h.includes('jobs.ashbyhq.com')
      ) {
        continue;
      }
      const cleanName =
        h
          .replace(
            /^(?:(?:www|apply|careers|career|jobs|search|join|work|talent|recruiting|hire|hiring|boards|job-boards|global)\.)+/i,
            ''
          )
          .replace(/\.eightfold\.ai$/i, '')
          .split('.')[0] || 'Career Site';
      portals.push({
        label: `Career Site (${cleanName.charAt(0).toUpperCase() + cleanName.slice(1)})`,
        url: rawUrl,
      });
    } catch {
      // ignore invalid URL
    }
  }

  // LinkedIn posts lead the list so the LinkedIn lane always scans them first (consistent every run)
  return [...postPortals, ...portals];
}

// Per-portal depth plan: how many result pages to walk and how far to scroll each page
function deriveScanPagePlan(rawUrl = '') {
  const u = String(rawUrl || '').toLowerCase();
  // LinkedIn posts have no URL pagination, so they get a much deeper infinite scroll (and tolerate 3 idle steps while
  // LinkedIn lazy-loads the next batch) instead of stopping after the first screen.
  // Idle = no new post cards AND the feed stopped growing (not "no new email posts"), with a floor of 12 steps.
  if (u.includes('linkedin.com/search/results/content') || /linkedin\.com\/feed\/?(\?|$)/.test(u)) {
    return { maxPages: 1, scrollSteps: 32, maxOut: 140, idleStepLimit: 4, minSteps: 12, scrollFactor: 1.5 };
  }
  if (u.includes('linkedin.com/jobs/search')) return { maxPages: 3, scrollSteps: 8, maxOut: 40, idleStepLimit: 2 };
  if (u.includes('naukri.com')) return { maxPages: 3, scrollSteps: 4, maxOut: 30, idleStepLimit: 2 };
  if (u.includes('indeed.com')) return { maxPages: 3, scrollSteps: 4, maxOut: 30, idleStepLimit: 2 };
  if (u.includes('instahyre.com')) return { maxPages: 1, scrollSteps: 10, maxOut: 45, idleStepLimit: 3 };
  return { maxPages: 1, scrollSteps: 6, maxOut: 35, idleStepLimit: 2 };
}

// Next-page URL for portals with URL-based pagination (LinkedIn Jobs &start=, Naukri -N path suffix, Indeed &start=)
function buildPaginatedScanUrl(rawUrl = '', pageIdx = 1) {
  try {
    const u = new URL(rawUrl);
    const h = u.hostname.toLowerCase();
    if (h.includes('linkedin.com') && u.pathname.startsWith('/jobs/search')) {
      u.searchParams.set('start', String(25 * pageIdx));
      return u.toString();
    }
    if (h.includes('indeed.com') && u.pathname.startsWith('/jobs')) {
      u.searchParams.set('start', String(10 * pageIdx));
      return u.toString();
    }
    if (h.includes('naukri.com')) {
      const segs = u.pathname.split('/').filter(Boolean);
      if (segs.length === 0) return null;
      const last = segs[segs.length - 1].replace(/-\d+$/, '');
      segs[segs.length - 1] = `${last}-${pageIdx + 1}`;
      u.pathname = `/${segs.join('/')}`;
      return u.toString();
    }
  } catch {
    // ignore
  }
  return null;
}

function deriveScanDomainBucket(rawUrl = '') {
  try {
    const h = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    if (h.includes('naukri.com')) return 'naukri.com';
    if (h.includes('linkedin.com')) return 'linkedin.com';
    if (h.includes('indeed.com')) return 'indeed.com';
    if (h.includes('instahyre.com')) return 'instahyre.com';
    if (h.includes('eightfold.ai')) return h; // distinct company subdomains on eightfold.ai
    const parts = h.split('.');
    return parts.length >= 2 ? parts.slice(-2).join('.') : h;
  } catch {
    return 'generic';
  }
}

function partitionPortalsIntoDomainLanes(portals, maxLanes = MAX_PARALLEL_SCAN_LANES) {
  const domainGroups = new Map();
  for (const item of portals) {
    const key = deriveScanDomainBucket(item?.url || '');
    if (!domainGroups.has(key)) {
      domainGroups.set(key, []);
    }
    domainGroups.get(key).push(item);
  }

  const sortedGroups = Array.from(domainGroups.values()).sort((a, b) => b.length - a.length);
  const laneCount = Math.max(1, Math.min(maxLanes, sortedGroups.length || 1));
  const lanes = Array.from({ length: laneCount }, () => []);

  for (const group of sortedGroups) {
    let lightestIdx = 0;
    for (let i = 1; i < lanes.length; i += 1) {
      if (lanes[i].length < lanes[lightestIdx].length) {
        lightestIdx = i;
      }
    }
    lanes[lightestIdx].push(...group);
  }

  return lanes.filter((l) => l.length > 0);
}

function waitForTabComplete(tabId, timeoutMs = 12000) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };
    const listener = (updatedId, info) => {
      if (updatedId === tabId && info.status === 'complete') {
        finish();
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function setAutoScanState(patch) {
  await chrome.storage.local.set(patch);
  await broadcastStatusToWebTabs();
}

async function runBackgroundPortalAutoScan(explicitPortals = null) {
  const existing = await getStoredState();
  if (existing.autoScanRunning) return;

  autoScanCancelled = false;
  let synced;
  try {
    synced = await syncQueueFromServer();
  } catch (err) {
    await setAutoScanState({
      autoScanRunning: false,
      autoScanError: true,
      autoScanMessage: err instanceof Error ? err.message : String(err),
      autoScanProgress: null,
    });
    throw err;
  }

  const portals =
    Array.isArray(explicitPortals) && explicitPortals.length > 0
      ? explicitPortals.slice(0, 28)
      : buildAutoScanPortalList(synced.profile);
  const roleCount = normalizeAutoScanRoles(synced.profile?.targetRoles, 10).length;
  const lanes = partitionPortalsIntoDomainLanes(portals, MAX_PARALLEL_SCAN_LANES);

  await setAutoScanState({
    autoScanRunning: true,
    autoScanError: false,
    autoScanMessage: `Starting parallel scan across ${portals.length} portal searches in ${lanes.length} domain lanes (${roleCount} saved job title${roleCount === 1 ? '' : 's'})...`,
    autoScanProgress: { current: 0, total: portals.length, totalScanned: 0, totalQueued: 0 },
  });

  let completedPortals = 0;
  let totalScanned = 0;
  let totalQueued = 0;
  const skippedNotes = [];

  // Pipelined async Gemini batch filter queue so browser lanes never sit idle waiting on Gemini HTTP calls
  const ingestQueue = [];
  let scanningFinished = false;
  let ingestWaiters = [];

  const wakeAllIngestWorkers = () => {
    const waiters = ingestWaiters;
    ingestWaiters = [];
    for (const resolve of waiters) {
      resolve();
    }
  };

  const waitForNextIngestItem = () =>
    new Promise((resolve) => {
      if (autoScanCancelled || scanningFinished || ingestQueue.length > 0) {
        resolve();
        return;
      }
      ingestWaiters.push(resolve);
    });

  const runIngestWorker = async () => {
    while (!autoScanCancelled) {
      if (ingestQueue.length === 0) {
        if (scanningFinished) break;
        await waitForNextIngestItem();
        continue;
      }
      const batchItem = ingestQueue.shift();
      if (!batchItem || autoScanCancelled) continue;

      try {
        const freshAuth = await findRolePilotAuth();
        const resp = await fetch(`${freshAuth.appOrigin}/api/ingest/batch`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${freshAuth.idToken}`,
            'X-Gemini-Api-Key': freshAuth.geminiApiKey,
          },
          body: JSON.stringify({
            portal: batchItem.portal,
            pageUrl: batchItem.pageUrl,
            jobs: batchItem.jobs,
          }),
        });
        const data = await resp.json();
        if (resp.ok) {
          totalQueued += Number(data.queuedCount || 0);
          if (!autoScanCancelled) {
            await setAutoScanState({
              autoScanRunning: true,
              autoScanError: false,
              autoScanMessage: `Parallel Auto-Scan (${completedPortals}/${portals.length}): checked ${totalScanned} listings -> +${totalQueued} AI-verified matches queued...`,
              autoScanProgress: {
                current: completedPortals,
                total: portals.length,
                portal: batchItem.label,
                totalScanned,
                totalQueued,
              },
            });
          }
        }
      } catch {
        // non-fatal per-batch ingest failure
      }
    }
  };

  const scanTargetRoles = normalizeAutoScanRoles(synced.profile?.targetRoles, 10);
  const runSeenJobKeys = new Set();
  let totalPagesScanned = 0;

  const enqueueScrapedJobs = (target, scrapedList, pageIdx) => {
    const jobs = Array.isArray(scrapedList?.jobs) ? scrapedList.jobs : [];
    const fresh = [];
    for (const job of jobs) {
      const key = String(job?.jobUrl || '').split('#')[0].toLowerCase().replace(/\/+$/, '');
      if (!key || runSeenJobKeys.has(key)) continue;
      runSeenJobKeys.add(key);
      fresh.push(job);
    }
    if (fresh.length === 0) return 0;
    totalScanned += fresh.length;
    // Chunk so each server batch stays within its 30-listing Gemini filter window
    for (let i = 0; i < fresh.length; i += 30) {
      ingestQueue.push({
        label: pageIdx > 0 ? `${target.label} (page ${pageIdx + 1})` : target.label,
        portal: scrapedList.portal || target.label,
        pageUrl: scrapedList.pageUrl || target.url,
        jobs: fresh.slice(i, i + 30),
      });
    }
    wakeAllIngestWorkers();
    return fresh.length;
  };

  const loadAndDeepScrape = async (tabId, url, plan, isLinkedInSearch, alreadyNavigated = false) => {
    if (!alreadyNavigated) {
      await chrome.tabs.update(tabId, { url });
    }
    await waitForTabComplete(tabId, 11000);
    if (autoScanCancelled) return null;
    await sleep(randomBetween(2300, 3300));
    if (autoScanCancelled) return null;

    // LinkedIn sometimes bounces a search URL to /feed/ (session refresh / soft throttle): retry the search once
    if (isLinkedInSearch) {
      try {
        const t = await chrome.tabs.get(tabId);
        if (/linkedin\.com\/feed\/?(\?|$)/i.test(t?.url || '')) {
          await sleep(randomBetween(2500, 4000));
          await chrome.tabs.update(tabId, { url });
          await waitForTabComplete(tabId, 11000);
          await sleep(randomBetween(2300, 3300));
        }
      } catch {
        // ignore
      }
    }

    await ensureContentScriptReady(tabId);
    try {
      return await chrome.tabs.sendMessage(tabId, {
        type: 'EXT_SCRAPE_JOB_LIST',
        silent: true,
        deepScroll: true,
        maxScrollSteps: plan.scrollSteps,
        maxOut: plan.maxOut,
        idleStepLimit: plan.idleStepLimit,
        minSteps: plan.minSteps || 0,
        scrollFactor: plan.scrollFactor || 1,
        targetRoles: scanTargetRoles,
      });
    } catch {
      // Older content script fallback (single shallow scroll)
      return await chrome.tabs.sendMessage(tabId, {
        type: 'EXT_SCRAPE_JOB_LIST',
        silent: true,
        autoScroll: true,
      });
    }
  };

  const runSingleDomainLane = async (lanePortals, laneIdx) => {
    if (laneIdx > 0) {
      await sleep(laneIdx * 380);
    }
    for (let j = 0; j < lanePortals.length; j += 1) {
      if (autoScanCancelled) break;
      const target = lanePortals[j];
      const plan = deriveScanPagePlan(target.url);
      const isLinkedInSearch = /linkedin\.com\/(search|jobs\/search)/i.test(target.url);

      let tab = null;
      try {
        internalTabCreationsInFlight += 1;
        try {
          tab = await chrome.tabs.create({ url: target.url, active: false });
        } finally {
          internalTabCreationsInFlight = Math.max(0, internalTabCreationsInFlight - 1);
        }
        if (!tab?.id) {
          completedPortals += 1;
          continue;
        }
        activeAutoScanTabIds.add(tab.id);

        let targetNewJobs = 0;
        let stopReason = '';
        for (let pageIdx = 0; pageIdx < plan.maxPages; pageIdx += 1) {
          if (autoScanCancelled) break;
          const pageUrl = pageIdx === 0 ? target.url : buildPaginatedScanUrl(target.url, pageIdx);
          if (!pageUrl) break;

          await setAutoScanState({
            autoScanRunning: true,
            autoScanError: false,
            autoScanMessage: `Parallel Auto-Scan (${completedPortals}/${portals.length}, ${lanes.length} lanes): scanning ${target.label}${plan.maxPages > 1 ? ` — page ${pageIdx + 1}/${plan.maxPages}` : ''} (scrolling for more roles)...`,
            autoScanProgress: {
              current: completedPortals,
              total: portals.length,
              portal: target.label,
              totalScanned,
              totalQueued,
            },
          });

          let scrapedList = await loadAndDeepScrape(
            tab.id,
            pageUrl,
            plan,
            isLinkedInSearch,
            pageIdx === 0
          );
          if (autoScanCancelled) break;

          if (
            pageIdx === 0 &&
            scrapedList?.portalErrorPage &&
            target.url.includes('naukri.com')
          ) {
            try {
              const fallbackUrl = new URL(target.url);
              fallbackUrl.searchParams.delete('sort');
              scrapedList = await loadAndDeepScrape(tab.id, fallbackUrl.toString(), plan, false);
            } catch {
              // ignore fallback failure
            }
          }
          totalPagesScanned += 1;

          if (scrapedList?.loginRequired) {
            skippedNotes.push(`${target.label} (sign in once in Chrome)`);
            stopReason = 'login';
            break;
          }
          if (scrapedList?.captchaBlocked) {
            skippedNotes.push(`${target.label} (verification wall)`);
            stopReason = 'captcha';
            break;
          }

          const pageJobs = Array.isArray(scrapedList?.jobs) ? scrapedList.jobs : [];
          const addedNow = enqueueScrapedJobs(target, scrapedList || {}, pageIdx);
          targetNewJobs += addedNow;

          await setAutoScanState({
            autoScanRunning: true,
            autoScanError: false,
            autoScanMessage: `Parallel Auto-Scan (${completedPortals}/${portals.length}): +${addedNow} new roles from ${target.label}${plan.maxPages > 1 ? ` page ${pageIdx + 1}` : ''} (Gemini AI filtering in parallel)...`,
            autoScanProgress: {
              current: completedPortals,
              total: portals.length,
              portal: target.label,
              totalScanned,
              totalQueued,
            },
          });

          // Stop paging once results run dry or mostly repeat what we've already seen
          if (pageJobs.length < 5 || addedNow < 3) {
            stopReason = 'exhausted';
            break;
          }
          if (pageIdx < plan.maxPages - 1) {
            await sleep(randomBetween(2600, 4300));
          }
        }
        void targetNewJobs;
        void stopReason;

        activeAutoScanTabIds.delete(tab.id);
        try {
          await chrome.tabs.remove(tab.id);
        } catch {
          // already closed
        }
        tab = null;
        completedPortals += 1;
      } catch {
        completedPortals += 1;
        if (tab?.id) {
          activeAutoScanTabIds.delete(tab.id);
          try {
            await chrome.tabs.remove(tab.id);
          } catch {
            // ignore
          }
        }
      }

      // Per-domain human pacing inside this domain lane (max 1 active tab per domain!)
      if (!autoScanCancelled && j < lanePortals.length - 1) {
        await sleep(randomBetween(2100, 3300));
      }
    }
  };

  try {
    const ingestWorkers = Array.from({ length: MAX_CONCURRENT_SCAN_INGEST }, () =>
      runIngestWorker()
    );
    await Promise.all(lanes.map((lanePortals, idx) => runSingleDomainLane(lanePortals, idx)));
    scanningFinished = true;
    wakeAllIngestWorkers();
    await Promise.all(ingestWorkers);

    await closeAllAutoScanTabs();
    await syncQueueFromServer();
    const uniqueSkipped = Array.from(new Set(skippedNotes));
    const skippedSuffix =
      uniqueSkipped.length > 0 ? ` • Skipped: ${uniqueSkipped.join(', ')}` : '';
    const finalMsg = autoScanCancelled
      ? `Parallel Auto-Scan stopped (${totalScanned} checked, +${totalQueued} queued).`
      : `Parallel Auto-Scan complete! Checked ${totalScanned} unique listings across ${portals.length} portal searches (${totalPagesScanned} pages scrolled, ${lanes.length} parallel domain lanes) -> +${totalQueued} AI-verified matches added to queue.${skippedSuffix}`;

    await setAutoScanState({
      autoScanRunning: false,
      autoScanError: false,
      autoScanMessage: finalMsg,
      autoScanProgress: {
        current: portals.length,
        total: portals.length,
        totalScanned,
        totalQueued,
      },
    });
  } catch (err) {
    scanningFinished = true;
    wakeAllIngestWorkers();
    await closeAllAutoScanTabs();
    await setAutoScanState({
      autoScanRunning: false,
      autoScanError: true,
      autoScanMessage: err instanceof Error ? err.message : String(err),
    });
  }
}

async function stopAllParallelWorkers() {
  if (dispatchTimer) {
    clearTimeout(dispatchTimer);
    dispatchTimer = null;
  }
  for (const worker of activeWorkers.values()) {
    worker.settled = true;
    if (worker.watchdogTimer) clearTimeout(worker.watchdogTimer);
    if (worker.triggerTimer) clearTimeout(worker.triggerTimer);
  }
  activeWorkers.clear();
  attemptedInCurrentBatch.clear();
  await detachAllDebuggers();
  await chrome.storage.local.set({
    batchRunning: false,
    batchMessage: 'Parallel Auto-Apply stopped.',
  });
  await broadcastStatusToWebTabs();
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg?.type === 'BRIDGE_GET_STATUS') {
        if (msg.confirmedAppOrigin && /^https?:\/\//i.test(String(msg.confirmedAppOrigin))) {
          await chrome.storage.local.set({ appOrigin: String(msg.confirmedAppOrigin).trim() });
        }
        const status = await getPublicStatusSnapshot();
        sendResponse({ ok: true, status });
        return;
      }

      if (msg?.type === 'POPUP_SYNC_QUEUE') {
        const synced = await syncQueueFromServer();
        const status = await getPublicStatusSnapshot();
        sendResponse({ ok: true, ...synced, status });
        return;
      }

      if (msg?.type === 'CONTENT_RESOLVE_FIELDS') {
        const authInfo = await findRolePilotAuth();
        const resp = await fetch(`${authInfo.appOrigin}/api/extension/resolve-fields`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authInfo.idToken}`,
            'X-Gemini-Api-Key': authInfo.geminiApiKey,
          },
          body: JSON.stringify({
            company: msg.company || '',
            roleTitle: msg.roleTitle || '',
            sourcePortal: msg.sourcePortal || '',
            jobLocation: msg.jobLocation || '',
            pageUrl: msg.pageUrl || '',
            fields: msg.fields || [],
          }),
        });
        const data = await resp.json();
        sendResponse({
          ok: resp.ok,
          resolved: data.resolved || [],
          error: data.error || '',
        });
        return;
      }

      if (msg?.type === 'CONTENT_ANALYZE_PAGE_STATE') {
        const authInfo = await findRolePilotAuth();
        const resp = await fetch(`${authInfo.appOrigin}/api/extension/analyze-page-state`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authInfo.idToken}`,
            'X-Gemini-Api-Key': authInfo.geminiApiKey,
          },
          body: JSON.stringify(msg.payload || {}),
        });
        const data = await resp.json();
        sendResponse({
          ok: resp.ok,
          analysis: resp.ok ? data : null,
          error: data.error || '',
        });
        return;
      }

      if (msg?.type === 'CONTENT_CONVERT_TO_EMAIL') {
        const authInfo = await findRolePilotAuth();
        const resp = await fetch(`${authInfo.appOrigin}/api/extension/convert-to-email`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authInfo.idToken}`,
            'X-Gemini-Api-Key': authInfo.geminiApiKey,
          },
          body: JSON.stringify(msg.payload || {}),
        });
        const data = await resp.json();
        try {
          await syncQueueFromServer();
        } catch {
          // ignore transient sync failure
        }
        sendResponse({
          ok: resp.ok,
          data,
          error: data.error || '',
        });
        return;
      }

      if (msg?.type === 'CONTENT_SAVE_ANSWERS_AND_RETRY') {
        const authInfo = await findRolePilotAuth();
        const appId = msg.application?.id ? [msg.application.id] : [];
        const resp = await fetch(`${authInfo.appOrigin}/api/extension/save-answers`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authInfo.idToken}`,
          },
          body: JSON.stringify({
            answers: msg.answers || {},
            requeueApplicationIds: appId,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Failed to save answers');

        const synced = await syncQueueFromServer();
        if (sender?.tab?.id) {
          setTimeout(async () => {
            try {
              await ensureContentScriptReady(sender.tab.id);
              await chrome.tabs.sendMessage(sender.tab.id, {
                type: 'EXT_AUTOFILL_FORM',
                profile: synced.profile,
                application: msg.application || null,
                manualFillOnly: false,
              });
            } catch {
              // ignore closed tab
            }
          }, 300);
        }
        sendResponse({ ok: true, customAnswers: data.customAnswers });
        return;
      }

      if (msg?.type === 'WEB_START_BROWSER_AUTOSCAN' || msg?.type === 'POPUP_START_AUTOSCAN') {
        const state = await getStoredState();
        if (state.autoScanRunning) {
          sendResponse({ ok: true, alreadyRunning: true });
          return;
        }
        await syncQueueFromServer();
        void runBackgroundPortalAutoScan(msg?.portals || null);
        sendResponse({ ok: true, started: true });
        return;
      }

      if (msg?.type === 'WEB_STOP_BROWSER_AUTOSCAN' || msg?.type === 'POPUP_STOP_AUTOSCAN') {
        autoScanCancelled = true;
        await closeAllAutoScanTabs();
        await setAutoScanState({
          autoScanRunning: false,
          autoScanMessage: 'Browser Auto-Scan stopped.',
        });
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'POPUP_START_BATCH') {
        await syncQueueFromServer();
        attemptedInCurrentBatch.clear();
        bucketNextAllowedAt.clear();
        await chrome.storage.local.set({
          batchRunning: true,
          batchMessage: 'Starting Verified Parallel Auto-Apply across site groups...',
        });
        await broadcastStatusToWebTabs();
        await fillParallelPortalLanes();
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'POPUP_STOP_BATCH') {
        await stopAllParallelWorkers();
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'WEB_RESET_ATTEMPTED_QUEUE') {
        attemptedInCurrentBatch.clear();
        bucketNextAllowedAt.clear();
        await chrome.storage.local.set({ jobAttemptCounts: {} });
        try {
          await syncQueueFromServer();
        } catch {
          // ignore transient sync error
        }
        await broadcastStatusToWebTabs();
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'POPUP_REQUEUE_ALL_PENDING') {
        const authInfo = await findRolePilotAuth();
        const resp = await fetch(`${authInfo.appOrigin}/api/applications/requeue-pending`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authInfo.idToken}`,
          },
          body: JSON.stringify({}),
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.error || 'Failed to requeue pending applications');
        }
        attemptedInCurrentBatch.clear();
        bucketNextAllowedAt.clear();
        await chrome.storage.local.set({ jobAttemptCounts: {} });
        await syncQueueFromServer();
        await broadcastStatusToWebTabs();
        sendResponse({
          ok: true,
          requeuedCount: data.requeuedCount || 0,
          duplicatesRemoved: data.duplicatesRemoved || 0,
        });
        return;
      }

      if (msg?.type === 'CONTENT_ARCHIVE_APPLICATION') {
        const appId = String(msg.applicationId || '').trim();
        if (appId) {
          const authInfo = await findRolePilotAuth();
          await fetch(`${authInfo.appOrigin}/api/applications/archive`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authInfo.idToken}`,
            },
            body: JSON.stringify({
              applicationIds: [appId],
              reason: 'Skipped & removed by user (not interested in mandatory question).',
            }),
          });
          const worker = findWorkerByAppId(appId);
          if (worker) {
            await finishWorkerAndAdvance(worker, {
              status: 'archived',
              notes: 'Removed by user.',
              closeTab: true,
              skipServerUpdate: true,
            });
          } else {
            await syncQueueFromServer();
            if (sender?.tab?.id) {
              setTimeout(async () => {
                try {
                  await chrome.tabs.remove(sender.tab.id);
                } catch {
                  // ignore
                }
              }, 800);
            }
          }
        }
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'CONTENT_RECORD_FLIGHT_EVENT') {
        const worker =
          (msg.applicationId ? findWorkerByAppId(msg.applicationId) : null) ||
          (sender?.tab?.id ? findWorkerByTabId(sender.tab.id) : null);
        if (worker && !worker.settled && msg.entry && typeof msg.entry === 'object') {
          if (!Array.isArray(worker.accumulatedTimeline)) {
            worker.accumulatedTimeline = [];
          }
          if (worker.accumulatedTimeline.length < 75) {
            worker.accumulatedTimeline.push({
              ...msg.entry,
              detail: {
                ...(msg.entry.detail || {}),
                ...(worker.currentHost ? { workerHost: worker.currentHost } : {}),
              },
            });
          }
        }
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'CONTENT_STARTING_GOOGLE_SSO') {
        const worker =
          (msg.applicationId ? findWorkerByAppId(msg.applicationId) : null) ||
          (sender?.tab?.id ? findWorkerByTabId(sender.tab.id) : null);
        if (worker && !worker.settled) {
          worker.expectingGoogleSsoUntil = Date.now() + 45000;
          worker.reloadedAfterSso = false;
          worker.lastClickAt = Date.now();
          worker.sameUrlRetries = 0;
          refreshWorkerWatchdog(worker);
        }
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'CONTENT_EXPECTING_NAVIGATION_OR_POPUP') {
        const worker =
          (msg.applicationId ? findWorkerByAppId(msg.applicationId) : null) ||
          (sender?.tab?.id ? findWorkerByTabId(sender.tab.id) : null);
        if (worker && !worker.settled) {
          worker.expectingChildTabUntil = Date.now() + 20000;
          worker.lastClickAt = Date.now();
        }
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'CONTENT_CHECK_POPUP_TRANSFERRED') {
        let worker = msg.applicationId ? findWorkerByAppId(msg.applicationId) : null;
        if (!worker && sender?.tab?.id) {
          for (const w of activeWorkers.values()) {
            if (
              !w.settled &&
              w.redirectedFromTabId === sender.tab.id &&
              w.tabId &&
              w.tabId !== sender.tab.id
            ) {
              worker = w;
              break;
            }
          }
        }
        let transferred = Boolean(
          worker && sender?.tab?.id && worker.tabId && worker.tabId !== sender.tab.id
        );
        if (!transferred && sender?.tab?.id) {
          const selfWorker = worker || findWorkerByTabId(sender.tab.id);
          if (selfWorker && selfWorker.tabId === sender.tab.id) {
            transferred = await tryAdoptPendingChildTab(selfWorker, sender.tab.id);
          }
        }
        sendResponse({ ok: true, transferred });
        return;
      }

      if (msg?.type === 'CONTENT_AWAITING_POPUP_TAB') {
        const tabId = sender?.tab?.id || null;
        const worker =
          (msg.applicationId ? findWorkerByAppId(msg.applicationId) : null) ||
          (tabId ? findWorkerByTabId(tabId) : null);
        if (worker && !worker.settled && tabId && worker.tabId === tabId) {
          if (!worker.lastClickAt) worker.lastClickAt = Date.now();
          scheduleAwaitingPopupTabFollowUp(worker, tabId, {
            href: String(msg.href || ''),
            pageUrl: String(msg.pageUrl || sender?.tab?.url || ''),
          });
        }
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'CONTENT_UNTHROTTLED_SLEEP') {
        const waitMs = Math.max(0, Math.min(15000, Number(msg.ms) || 0));
        if (sender?.tab?.id) {
          const w = findWorkerByTabId(sender.tab.id);
          if (w && !w.settled) noteWorkerProgressHeartbeat(w);
        }
        await sleep(waitMs);
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'CONTENT_CDP_TRUSTED_CLICK') {
        const tabId = sender?.tab?.id;
        if (!tabId) {
          sendResponse({ ok: false, error: 'Missing sender tabId' });
          return;
        }
        const w = findWorkerByTabId(tabId);
        if (w && !w.settled) noteWorkerProgressHeartbeat(w);
        if (chrome.debugger && !attachedDebuggers.has(tabId)) {
          // First attach shows a browser-wide debugging infobar that shrinks the viewport, so coordinates the
          // page probed a moment ago are now shifted. Attach, let layout settle, and ask the page to re-probe.
          const attachedNow = await ensureTabDebuggerAttached(tabId);
          if (attachedNow) {
            await sleep(450);
            sendResponse({ ok: false, retry: true });
            return;
          }
        }
        const mapped = await resolveSubframeCdpPoint(tabId, sender, msg.x, msg.y);
        if (!mapped.ok) {
          sendResponse({ ok: false, error: 'Subframe offscreen or unmapped' });
          return;
        }
        const ok = await performCdpTrustedClick(tabId, mapped.x, mapped.y, Boolean(msg.doubleClick));
        sendResponse({ ok });
        return;
      }

      if (msg?.type === 'CONTENT_CDP_TRUSTED_TYPE') {
        const tabId = sender?.tab?.id;
        if (!tabId) {
          sendResponse({ ok: false, error: 'Missing sender tabId' });
          return;
        }
        const w = findWorkerByTabId(tabId);
        if (w && !w.settled) noteWorkerProgressHeartbeat(w);
        const mapped = await resolveSubframeCdpPoint(tabId, sender, msg.x, msg.y);
        const ok = await performCdpTrustedType(tabId, {
          x: mapped.ok ? mapped.x : null,
          y: mapped.ok ? mapped.y : null,
          text: msg.text,
          clearExisting: msg.clearExisting !== false,
          pressEnter: Boolean(msg.pressEnter),
          pressTab: Boolean(msg.pressTab),
        });
        sendResponse({ ok });
        return;
      }

      if (msg?.type === 'CONTENT_SUBMIT_DIAGNOSTICS') {
        const tabId = sender?.tab?.id || null;
        const worker =
          (msg.report?.applicationId ? findWorkerByAppId(msg.report.applicationId) : null) ||
          (tabId ? findWorkerByTabId(tabId) : null);
        await uploadFlightRecorderDiagnostic(msg.report, tabId, worker);
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'CONTENT_DELEGATE_TO_IFRAME') {
        const tabId = sender?.tab?.id;
        const delegated = tabId
          ? await delegateAutofillToAtsIframe(tabId, msg.application || null)
          : false;
        if (!delegated && msg.application?.id) {
          const worker = findWorkerByAppId(msg.application.id);
          if (worker) {
            if (msg.diagnosticReport) {
              msg.diagnosticReport.failureCategory = 'cross_origin_iframe_blocked';
              await uploadFlightRecorderDiagnostic(msg.diagnosticReport, tabId, worker);
            }
            await finishWorkerAndAdvance(worker, {
              status: 'needs_human_click',
              notes: 'Embedded portal iframe could not be accessed — tab left open.',
              closeTab: false,
            });
          }
        }
        sendResponse({ ok: true, delegated });
        return;
      }

      if (msg?.type === 'CONTENT_REPORT_STATUS') {
        const worker =
          (msg.applicationId ? findWorkerByAppId(msg.applicationId) : null) ||
          (sender?.tab?.id ? findWorkerByTabId(sender.tab.id) : null);
        if (msg.diagnosticReport) {
          void uploadFlightRecorderDiagnostic(msg.diagnosticReport, sender?.tab?.id || null, worker);
        }
        if (worker) {
          // Ignore stale reports from an old launcher tab (e.g. LinkedIn/Naukri) after worker moved to a child ATS popup tab!
          if (sender?.tab?.id && worker.tabId && sender.tab.id !== worker.tabId) {
            sendResponse({ ok: true, ignoredStaleTab: true });
            return;
          }
          await finishWorkerAndAdvance(worker, {
            status: msg.status,
            notes: msg.notes || '',
            missingQuestions: msg.missingQuestions || null,
            // Never auto-close the tab the user manually ran "apply current tab" on.
            closeTab: Boolean(msg.closeTab) && !worker.isManualRun,
            skipServerUpdate: Boolean(
              msg.skipServerUpdate || (worker.isManualRun && !worker.application?.id)
            ),
            capEmployerToken: String(msg.capEmployerToken || ''),
          });
        } else if (msg.applicationId) {
          if (msg.skipServerUpdate) {
            try {
              await syncQueueFromServer();
            } catch {
              // ignore
            }
          } else {
            await reportApplicationStatus(
              msg.applicationId,
              msg.status,
              msg.notes || '',
              msg.missingQuestions || null
            );
          }
          if (sender?.tab?.id) {
            void detachTabDebugger(sender.tab.id);
          }
          if (msg.closeTab && sender?.tab?.id) {
            setTimeout(async () => {
              try {
                await chrome.tabs.remove(sender.tab.id);
              } catch {
                // ignore
              }
            }, 1400);
          }
        }
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'POPUP_FILL_ACTIVE_TAB') {
        const storedBefore = await getStoredState();
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!activeTab?.id) throw new Error('No active tab found');
        if (
          !/^https?:\/\//i.test(activeTab.url || '') ||
          isRolePilotTabUrl(activeTab.url || '', storedBefore.appOrigin || DEFAULT_APP_ORIGIN)
        ) {
          throw new Error('Switch to an open job posting or career portal tab first (cannot autofill the dashboard tab).');
        }
        const synced = await syncQueueFromServer();

        await ensureContentScriptReady(activeTab.id);
        const matchedApp = (synced.queue || []).find((q) => {
          try {
            return q.jobUrl && activeTab.url && activeTab.url.includes(new URL(q.jobUrl).pathname);
          } catch {
            return false;
          }
        });

        // Register a lightweight worker for manual active-tab runs so cross-site redirects & child tabs are tracked automatically too!
        if (!findWorkerByTabId(activeTab.id)) {
          const manualKey = `manual:${activeTab.id}`;
          const manualWorker = {
            bucketKey: manualKey,
            isManualRun: true,
            application: matchedApp || {
              id: '',
              company: '',
              roleTitle: activeTab.title || '',
              jobUrl: activeTab.url || '',
            },
            attemptNumber: 1,
            tabId: activeTab.id,
            redirectedFromTabId: null,
            currentHost: extractHostKey(activeTab.url || ''),
            redirectChain: activeTab.url ? [activeTab.url] : [],
            accumulatedTimeline: [],
            redirectWatchdogResets: 0,
            expectingChildTabUntil: 0,
            lastClickAt: 0,
            startedAt: Date.now(),
            lastHeartbeatResetAt: 0,
            phaseCount: 1,
            sameUrlRetries: 1,
            lastTriggeredUrl: normalizeUrlForTabMatch(activeTab.url || ''),
            settled: false,
            watchdogTimer: null,
            triggerTimer: null,
          };
          manualWorker.watchdogTimer = setTimeout(() => {
            if (!manualWorker.settled) {
              void (async () => {
                await captureWatchdogDiagnosticSnapshot(manualWorker);
                await finishWorkerAndAdvance(manualWorker, {
                  status: 'needs_human_click',
                  notes: 'Manual tab run timed out — left open.',
                  closeTab: false,
                  skipServerUpdate: !manualWorker.application?.id,
                });
              })();
            }
          }, PER_JOB_WATCHDOG_MS);
          activeWorkers.set(manualKey, manualWorker);
        }

        const result = await chrome.tabs.sendMessage(activeTab.id, {
          type: 'EXT_AUTOFILL_FORM',
          profile: synced.profile,
          application: matchedApp || null,
          manualFillOnly: false,
        });
        sendResponse({ ok: true, result });
        return;
      }

      if (msg?.type === 'POPUP_CAPTURE_TAB_DIAGNOSTICS') {
        const authInfo = await findRolePilotAuth();
        if (!authInfo.idToken) {
          throw new Error('Sign in on the web app tab first.');
        }
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!activeTab?.id) throw new Error('No active browser tab found');
        if (!/^https?:\/\//i.test(activeTab.url || '')) {
          throw new Error('Switch to an http/https job or career tab first.');
        }

        await ensureContentScriptReady(activeTab.id);
        const snapResp = await chrome.tabs.sendMessage(activeTab.id, {
          type: 'EXT_CAPTURE_DIAGNOSTICS',
          manualSnapshot: true,
        });
        if (!snapResp?.report) {
          throw new Error('Failed to capture DOM snapshot from active tab.');
        }
        const worker = findWorkerByTabId(activeTab.id);
        await uploadFlightRecorderDiagnostic(snapResp.report, activeTab.id, worker);
        sendResponse({ ok: true });
        return;
      }

      if (msg?.type === 'POPUP_CAPTURE_CURRENT_TAB') {
        const authInfo = await findRolePilotAuth();
        if (!authInfo.geminiKeyVerified || !authInfo.geminiApiKey) {
          throw new Error('Step 2 Required: Add & verify your Gemini AI Key first.');
        }
        const { idToken, appOrigin, geminiApiKey } = authInfo;
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!activeTab?.id) throw new Error('No active tab found');

        await ensureContentScriptReady(activeTab.id);
        const scraped = await chrome.tabs.sendMessage(activeTab.id, {
          type: 'EXT_SCRAPE_JOB_OR_POST',
        });

        const resp = await fetch(`${appOrigin}/api/ingest/manual`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
            'X-Gemini-Api-Key': geminiApiKey,
          },
          body: JSON.stringify({
            jobUrl: activeTab.url || '',
            rawPostOrJdText: scraped?.text || '',
            company: scraped?.company || '',
            roleTitle: scraped?.roleTitle || '',
            sourcePortal: scraped?.portal || 'Captured Tab',
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Capture rejected');
        await syncQueueFromServer();
        sendResponse({ ok: true, data });
        return;
      }

      if (msg?.type === 'POPUP_SCAN_PAGE_LIST') {
        const authInfo = await findRolePilotAuth();
        if (!authInfo.geminiKeyVerified || !authInfo.geminiApiKey) {
          throw new Error('Step 2 Required: Add & verify your Gemini AI Key first.');
        }
        const { idToken, appOrigin, geminiApiKey } = authInfo;
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!activeTab?.id) throw new Error('No active tab found');

        await ensureContentScriptReady(activeTab.id);
        const scrapedList = await chrome.tabs.sendMessage(activeTab.id, {
          type: 'EXT_SCRAPE_JOB_LIST',
          autoScroll: true,
        });
        if (!scrapedList?.jobs || scrapedList.jobs.length === 0) {
          throw new Error('No job list detected on this tab.');
        }

        const resp = await fetch(`${appOrigin}/api/ingest/batch`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
            'X-Gemini-Api-Key': geminiApiKey,
          },
          body: JSON.stringify({
            portal: scrapedList.portal || 'Career Portal',
            pageUrl: scrapedList.pageUrl || activeTab.url || '',
            jobs: scrapedList.jobs,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Page scan failed');
        await syncQueueFromServer();
        sendResponse({ ok: true, data });
        return;
      }

      sendResponse({ ok: false, error: 'Unknown message type' });
    } catch (err) {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  })();
  return true;
});
