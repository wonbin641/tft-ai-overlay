const statusEl = document.getElementById('status');
const btnOpen = document.getElementById('btn-open');

function refreshStatus() {
  chrome.runtime.sendMessage({ type: 'POPUP_GET_STATUS' }, (res) => {
    if (!res) {
      statusEl.innerHTML = '<span class="err">● 브릿지 상태 확인 실패</span>';
      return;
    }
    const overlayTxt = res.overlayConnected
      ? '<span class="ok">● TFT 오버레이 연결됨 (127.0.0.1:47821)</span>'
      : '<span class="err">● TFT 오버레이 미실행</span>';
    const tabTxt = res.geminiTabOpen
      ? '<span class="ok">● Gemini 웹 앱 탭 열림</span>'
      : '<span class="warn">● Gemini 탭 없음 (F10 시 자동 열림)</span>';
    statusEl.innerHTML = `${overlayTxt}<br>${tabTxt}`;
  });
}

btnOpen.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'POPUP_OPEN_GEMINI' });
});

refreshStatus();
