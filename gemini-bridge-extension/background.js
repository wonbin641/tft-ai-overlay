const BRIDGE_BASE = 'http://127.0.0.1:47821';
const GEMINI_APP_URL = 'https://gemini.google.com/app';
const WATCHDOG_ALARM = 'tft-gemini-bridge-watchdog';

let pollLoopRunning = false;
let activeJobId = null;
let lastOverlayConnected = false;

function detectBrowserName() {
  const ua = navigator.userAgent || '';
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/Chrome\//i.test(ua)) return 'Chrome';
  return 'Browser';
}

function setBadge(text, color) {
  try {
    chrome.action.setBadgeText({ text });
    chrome.action.setBadgeBackgroundColor({ color });
  } catch {
    // ignore
  }
}

async function findGeminiTabs() {
  try {
    return await chrome.tabs.query({ url: ['https://gemini.google.com/*'] });
  } catch {
    return [];
  }
}

async function postBridge(path, payload) {
  try {
    await fetch(`${BRIDGE_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // 오버레이 종료 등 일시적 네트워크 오류 무시
  }
}

function waitForTabComplete(tabId, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      clearTimeout(timer);
      resolve();
    };
    const onUpdated = (id, info) => {
      if (id === tabId && info.status === 'complete') {
        setTimeout(done, 700);
      }
    };
    const timer = setTimeout(done, timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);

    chrome.tabs.get(tabId).then((tab) => {
      if (tab && tab.status === 'complete') {
        setTimeout(done, 500);
      }
    }).catch(() => done());
  });
}

async function pingContentScript(tabId) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'TFT_PING' });
    return Boolean(res && res.ok);
  } catch {
    return false;
  }
}

async function ensureGeminiTab(startNewChat) {
  const tabs = await findGeminiTabs();
  let targetTab = tabs.find((t) => t.url && t.url.includes('/app')) || tabs[0] || null;

  if (!targetTab) {
    // 게임 포커스를 빼앗지 않도록 백그라운드 탭으로 오픈
    targetTab = await chrome.tabs.create({ url: GEMINI_APP_URL, active: false });
    await waitForTabComplete(targetTab.id, 15000);
  } else if (startNewChat) {
    await chrome.tabs.update(targetTab.id, { url: GEMINI_APP_URL });
    await waitForTabComplete(targetTab.id, 15000);
  }

  // 기존에 이미 열려있던 탭이라 content.js가 아직 주입되지 않았을 경우 1회 새로고침
  let alive = await pingContentScript(targetTab.id);
  if (!alive) {
    await chrome.tabs.reload(targetTab.id);
    await waitForTabComplete(targetTab.id, 15000);
    alive = await pingContentScript(targetTab.id);
  }

  return { tab: targetTab, alive };
}

async function handleJob(job) {
  activeJobId = job.jobId;
  setBadge('...', '#0ac8b9');

  await postBridge('/api/bridge/progress', {
    jobId: job.jobId,
    stage: 'preparing',
    message: '브라우저 Gemini 앱 탭 연결 중...',
  });

  try {
    const { tab, alive } = await ensureGeminiTab(Boolean(job.startNewChat));
    if (!tab || !alive) {
      await postBridge('/api/bridge/result', {
        jobId: job.jobId,
        ok: false,
        errorCode: 'TAB_NOT_READY',
        errorMessage: 'Gemini 웹 앱 탭에 연결하지 못했습니다. https://gemini.google.com/app 을 열고 로그인 상태를 확인해 주세요.',
      });
      return;
    }

    const res = await chrome.tabs.sendMessage(tab.id, {
      type: 'TFT_UPLOAD_AND_ASK',
      job,
    });

    if (res && res.ok) {
      await postBridge('/api/bridge/result', {
        jobId: job.jobId,
        ok: true,
        responseText: res.responseText || '',
        elapsedMs: res.elapsedMs || 0,
      });
    } else {
      await postBridge('/api/bridge/result', {
        jobId: job.jobId,
        ok: false,
        errorCode: res?.errorCode || 'GEMINI_ERROR',
        errorMessage: res?.errorMessage || 'Gemini 앱에서 답변을 가져오지 못했습니다.',
      });
    }
  } catch (err) {
    await postBridge('/api/bridge/result', {
      jobId: job.jobId,
      ok: false,
      errorCode: 'BRIDGE_EXCEPTION',
      errorMessage: err instanceof Error ? err.message : String(err),
    });
  } finally {
    activeJobId = null;
    setBadge(lastOverlayConnected ? 'ON' : 'OFF', lastOverlayConnected ? '#22c55e' : '#64748b');
  }
}

async function pollLoop() {
  if (pollLoopRunning) return;
  pollLoopRunning = true;

  const browser = encodeURIComponent(detectBrowserName());

  while (pollLoopRunning) {
    try {
      const geminiTabs = await findGeminiTabs();
      const tabOpen = geminiTabs.length > 0 ? '1' : '0';
      const controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), 30000);

      let res;
      try {
        res = await fetch(
          `${BRIDGE_BASE}/api/bridge/poll?tabOpen=${tabOpen}&browser=${browser}`,
          { signal: controller.signal, cache: 'no-store' }
        );
      } finally {
        clearTimeout(abortTimer);
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      lastOverlayConnected = true;
      if (!activeJobId) {
        setBadge(tabOpen === '1' ? 'ON' : 'WAIT', tabOpen === '1' ? '#22c55e' : '#eab308');
      }

      const data = await res.json();
      if (data && data.job) {
        void handleJob(data.job);
      }
    } catch {
      lastOverlayConnected = false;
      if (!activeJobId) {
        setBadge('OFF', '#64748b');
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
}

// content.js에서 보내는 진행률 및 Keepalive 수신
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'TFT_PROGRESS' && msg.jobId) {
    void postBridge('/api/bridge/progress', {
      jobId: msg.jobId,
      stage: msg.stage || 'generating',
      message: msg.message || 'Gemini가 답변 생성 중...',
      chars: msg.chars,
      preview: msg.preview,
    });
    sendResponse({ ok: true });
    return false;
  }

  if (msg && msg.type === 'POPUP_GET_STATUS') {
    findGeminiTabs().then((tabs) => {
      sendResponse({
        overlayConnected: lastOverlayConnected,
        geminiTabOpen: tabs.length > 0,
        activeJobId,
        bridgeBase: BRIDGE_BASE,
      });
    });
    return true;
  }

  if (msg && msg.type === 'POPUP_OPEN_GEMINI') {
    findGeminiTabs().then(async (tabs) => {
      if (tabs.length > 0) {
        await chrome.tabs.update(tabs[0].id, { active: true });
        await chrome.windows.update(tabs[0].windowId, { focused: true });
      } else {
        await chrome.tabs.create({ url: GEMINI_APP_URL, active: true });
      }
      sendResponse({ ok: true });
    });
    return true;
  }

  return false;
});

// 열린 Gemini 탭의 content.js가 포트를 유지해 MV3 워커 절전 방지
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'tft-gemini-keepalive') return;
  void pollLoop();
  port.onMessage.addListener(() => {
    void pollLoop();
  });
});

chrome.alarms.create(WATCHDOG_ALARM, { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === WATCHDOG_ALARM) {
    void pollLoop();
  }
});

chrome.runtime.onInstalled.addListener(() => {
  void pollLoop();
});

chrome.runtime.onStartup.addListener(() => {
  void pollLoop();
});

void pollLoop();
