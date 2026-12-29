const BRIDGE_BASE = 'http://127.0.0.1:47821';
const GEMINI_APP_URL = 'https://gemini.google.com/app';
const WATCHDOG_ALARM = 'tft-gemini-bridge-watchdog';
const EXT_VERSION = (chrome.runtime.getManifest && chrome.runtime.getManifest().version) || '2.0.1';

let pollLoopRunning = false;
let activeJobId = null;
let activeJobTimer = null;
let lastOverlayConnected = false;
const completedJobs = new Set();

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

function finishActiveJob(jobId) {
  if (activeJobId === jobId) {
    activeJobId = null;
    if (activeJobTimer) {
      clearTimeout(activeJobTimer);
      activeJobTimer = null;
    }
    setBadge(lastOverlayConnected ? 'ON' : 'OFF', lastOverlayConnected ? '#22c55e' : '#64748b');
  }
}

async function sendFinalResultOnce(jobId, payload) {
  if (!jobId || completedJobs.has(jobId)) return;
  completedJobs.add(jobId);
  if (completedJobs.size > 40) {
    const first = completedJobs.values().next().value;
    completedJobs.delete(first);
  }
  finishActiveJob(jobId);
  await postBridge('/api/bridge/result', { jobId, ...payload });
}

/**
 * 탭 로딩/새로고침 완료 대기
 * - expectReload=true일 때는 기존 status='complete'에 조기 종료되지 않도록 'loading' 전환을 기다림
 */
function waitForTabComplete(tabId, timeoutMs = 15000, expectReload = false) {
  return new Promise((resolve) => {
    let settled = false;
    let sawLoading = !expectReload;

    const done = () => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      clearTimeout(timer);
      resolve();
    };

    const onUpdated = (id, info) => {
      if (id !== tabId) return;
      if (info.status === 'loading') {
        sawLoading = true;
      } else if (info.status === 'complete' && sawLoading) {
        setTimeout(done, 500);
      }
    };

    const timer = setTimeout(done, timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);

    if (!expectReload) {
      chrome.tabs
        .get(tabId)
        .then((tab) => {
          if (tab && tab.status === 'complete') {
            setTimeout(done, 350);
          }
        })
        .catch(() => done());
    }
  });
}

async function pingContentScript(tabId) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'TFT_PING' });
    if (!res || !res.ok) return { alive: false, version: '' };
    return { alive: true, version: String(res.version || '') };
  } catch {
    return { alive: false, version: '' };
  }
}

async function waitForContentScriptReady(tabId, maxMs = 10000) {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    const ping = await pingContentScript(tabId);
    if (ping.alive && ping.version === EXT_VERSION) return true;
    await new Promise((r) => setTimeout(r, 350));
  }
  const finalPing = await pingContentScript(tabId);
  return finalPing.alive;
}

async function ensureGeminiTab(startNewChat) {
  const tabs = await findGeminiTabs();
  let targetTab = tabs.find((t) => t.url && t.url.includes('/app')) || tabs[0] || null;

  if (!targetTab) {
    // 게임 창 포커스를 빼앗지 않도록 새 탭 생성 (창 focus 호출 안 함)
    targetTab = await chrome.tabs.create({ url: GEMINI_APP_URL, active: true });
    await waitForTabComplete(targetTab.id, 15000, true);
  } else {
    // Edge 절전 탭(Sleeping Tabs) 및 백그라운드 쓰로틀링 방지를 위해
    // 브라우저 창 포커스는 건드리지 않고 탭만 활성화 상태로 전환
    try {
      if (!targetTab.active) {
        await chrome.tabs.update(targetTab.id, { active: true });
      }
    } catch {
      // ignore
    }

    if (startNewChat) {
      await chrome.tabs.update(targetTab.id, { url: GEMINI_APP_URL, active: true });
      await waitForTabComplete(targetTab.id, 15000, true);
    } else if (targetTab.discarded) {
      await chrome.tabs.reload(targetTab.id);
      await waitForTabComplete(targetTab.id, 15000, true);
    }
  }

  const ping = await pingContentScript(targetTab.id);
  let alive = ping.alive;
  // 확장 새로고침 후 기존 열린 Gemini 탭에 구버전 content.js가 남아 있으면 자동 1회 새로고침해 교체
  if (!alive || ping.version !== EXT_VERSION) {
    await chrome.tabs.reload(targetTab.id);
    await waitForTabComplete(targetTab.id, 15000, true);
    alive = await waitForContentScriptReady(targetTab.id, 8000);
  }

  return { tab: targetTab, alive };
}

async function handleJob(job) {
  if (!job || !job.jobId || completedJobs.has(job.jobId)) return;

  activeJobId = job.jobId;
  setBadge('...', '#0ac8b9');

  if (activeJobTimer) clearTimeout(activeJobTimer);
  activeJobTimer = setTimeout(() => {
    void sendFinalResultOnce(job.jobId, {
      ok: false,
      errorCode: 'EXTENSION_WATCHDOG_TIMEOUT',
      errorMessage:
        'Gemini 탭에서 105초 동안 응답 신호가 오지 않았습니다. Edge의 Gemini 탭을 새로고침(F5)하거나 로그인 상태를 확인해 주세요.',
    });
  }, 105000);

  await postBridge('/api/bridge/progress', {
    jobId: job.jobId,
    stage: 'preparing',
    message: '브라우저 Gemini 앱 탭 연결 중...',
  });

  try {
    const { tab, alive } = await ensureGeminiTab(Boolean(job.startNewChat));
    if (!tab || !alive) {
      await sendFinalResultOnce(job.jobId, {
        ok: false,
        errorCode: 'TAB_NOT_READY',
        errorMessage:
          'Gemini 웹 앱 탭에 연결하지 못했습니다. https://gemini.google.com/app 을 열고 새로고침(F5) 후 다시 시도해 주세요.',
      });
      return;
    }

    // 비동기 ACK 방식(TFT_START_JOB)으로 전송해 sendMessage 장기 대기 타임아웃 원천 차단
    const ack = await chrome.tabs.sendMessage(tab.id, {
      type: 'TFT_START_JOB',
      job,
    });

    if (!ack || !ack.accepted) {
      await sendFinalResultOnce(job.jobId, {
        ok: false,
        errorCode: 'START_REJECTED',
        errorMessage: 'Gemini 탭에서 작업 시작 확인을 받지 못했습니다. 탭을 새로고침(F5)해 주세요.',
      });
    }
  } catch (err) {
    await sendFinalResultOnce(job.jobId, {
      ok: false,
      errorCode: 'BRIDGE_EXCEPTION',
      errorMessage: err instanceof Error ? err.message : String(err),
    });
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
          `${BRIDGE_BASE}/api/bridge/poll?tabOpen=${tabOpen}&browser=${browser}&extVersion=${encodeURIComponent(EXT_VERSION)}`,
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

// content.js에서 보내는 진행률·최종 결과 및 팝업 요청 수신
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

  if (msg && msg.type === 'TFT_JOB_RESULT' && msg.jobId) {
    void sendFinalResultOnce(msg.jobId, {
      ok: Boolean(msg.ok),
      responseText: msg.responseText || '',
      errorCode: msg.errorCode,
      errorMessage: msg.errorMessage,
      elapsedMs: msg.elapsedMs || 0,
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
