import { upsertCaptured, prune } from './db.js';
import { loadProfiles, loadSettings } from './profiles.js';

const DASHBOARD = 'dashboard/dashboard.html';

// ---------- status (shared with the dashboard through chrome.storage) ----------

async function getStatus() {
  const { status = {} } = await chrome.storage.local.get('status');
  return status;
}

async function setStatus(changes) {
  const status = { ...(await getStatus()), ...changes };
  await chrome.storage.local.set({ status });
  return status;
}

// ---------- lifecycle ----------

async function setup() {
  await scheduleCollector();
  chrome.alarms.create('prune', { delayInMinutes: 1, periodInMinutes: 360 });
}

chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);

async function scheduleCollector() {
  const { collector } = await loadSettings();
  await chrome.alarms.clear('collect');
  if (collector.enabled) {
    chrome.alarms.create('collect', {
      delayInMinutes: 0.1,
      periodInMinutes: Math.max(2, Number(collector.intervalMin) || 4),
    });
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'collect') await collect();
  if (alarm.name === 'prune') {
    const { retentionDays } = await loadSettings();
    await prune(retentionDays);
  }
});

// ---------- opening the dashboard ----------

async function openDashboard() {
  const url = chrome.runtime.getURL(DASHBOARD);
  const [tab] = await chrome.tabs.query({ url });
  if (tab) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
}

chrome.action.onClicked.addListener(openDashboard);
chrome.commands.onCommand.addListener((cmd) => {
  if (cmd === 'open-dashboard') openDashboard();
});

// ---------- the collector ----------
// One pinned, inactive X tab. Each run points it at the next source (a search or a List);
// the content script in that tab scrolls a few times, slowly, and sends back what it saw.

async function collect({ force = false } = {}) {
  const settings = await loadSettings();
  if (!settings.collector.enabled && !force) return;

  const profiles = await loadProfiles();
  const scope = settings.collector.scope === 'active'
    ? profiles.filter((p) => p.id === settings.activeProfile)
    : profiles;
  const sources = scope.flatMap((p) => (p.sources || []).filter((s) => s?.url).map((s) => ({ ...s, profileId: p.id })));
  if (!sources.length) return;

  const status = await getStatus();
  const index = (status.cursor || 0) % sources.length;
  const src = sources[index];
  await runJob(
    { kind: 'source', url: src.url, name: src.name, profileId: src.profileId, scrolls: settings.collector.scrollsPerVisit },
    { cursor: index + 1 },
  );
}

async function runJob(job, extra = {}) {
  job.startedAt = Date.now();
  // Save the job before the tab navigates, so the page finds it when it asks.
  await setStatus({ job, lastRun: job.startedAt, ...extra });
  await pointCollectorTab(job.url);
}

async function pointCollectorTab(url) {
  const { collectorTabId } = await getStatus();
  if (collectorTabId != null) {
    try {
      await chrome.tabs.get(collectorTabId);
      await chrome.tabs.update(collectorTabId, { url, autoDiscardable: false });
      return;
    } catch {
      // The tab was closed; make a new one.
    }
  }
  const tab = await chrome.tabs.create({ url, pinned: true, active: false });
  await setStatus({ collectorTabId: tab.id });
  chrome.tabs.update(tab.id, { autoDiscardable: false }).catch(() => {});
}

// ---------- capture ----------

async function ingest(posts, job) {
  const now = Date.now();
  const rootAuthor = job?.kind === 'thread' ? (job.author || '').toLowerCase() : null;
  const prepared = posts
    .filter((p) => p && p.id && p.author)
    .map((p) => ({
      ...p,
      firstSeen: now,
      sourceProfiles: job?.kind === 'source' ? [job.profileId] : [],
      threadOf: rootAuthor && p.author.toLowerCase() === rootAuthor ? job.threadId : undefined,
    }));
  await upsertCaptured(prepared);
}

let notifyTimer = null;
function notifyDashboards() {
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    chrome.runtime.sendMessage({ type: 'updated' }).catch(() => {});
  }, 1200);
}

function setBadge(text) {
  chrome.action.setBadgeText({ text });
  if (text) chrome.action.setBadgeBackgroundColor({ color: '#a33b2b' });
}

// ---------- messages ----------

async function handle(msg, sender) {
  const fromTab = sender.tab?.id;
  switch (msg?.type) {
    case 'hello': {
      const status = await getStatus();
      const isCollector = fromTab != null && fromTab === status.collectorTabId;
      return { collector: isCollector, job: isCollector ? status.job : null };
    }
    case 'posts': {
      const status = await getStatus();
      const isCollector = fromTab != null && fromTab === status.collectorTabId;
      await ingest(msg.posts || [], isCollector ? status.job : null);
      if (isCollector && status.loggedOut) {
        await setStatus({ loggedOut: false });
        setBadge('');
      }
      notifyDashboards();
      return { ok: true };
    }
    case 'jobDone':
      await setStatus({ lastDone: Date.now(), lastFound: msg.count ?? 0 });
      notifyDashboards();
      return { ok: true };
    case 'loggedOut':
      await setStatus({ loggedOut: true, lastDone: Date.now(), lastFound: 0 });
      setBadge('!');
      return { ok: true };
    case 'loadThread':
      await runJob({ kind: 'thread', url: msg.url, threadId: msg.id, author: msg.author, name: 'Thread', scrolls: 3 });
      return { ok: true };
    case 'collectNow':
      await collect({ force: true });
      return { ok: true };
    case 'settingsChanged':
      await scheduleCollector();
      return { ok: true };
    default:
      return null;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  handle(msg, sender).then(sendResponse, (err) => sendResponse({ error: String(err) }));
  return true;
});
