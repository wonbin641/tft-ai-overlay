(() => {
  // MV3 Service Worker 절전 방지용 경량 Keepalive 포트 유지
  let keepalivePort = null;
  function connectKeepalive() {
    try {
      keepalivePort = chrome.runtime.connect({ name: 'tft-gemini-keepalive' });
      keepalivePort.onDisconnect.addListener(() => {
        keepalivePort = null;
        setTimeout(connectKeepalive, 3000);
      });
    } catch {
      setTimeout(connectKeepalive, 5000);
    }
  }
  connectKeepalive();
  setInterval(() => {
    try {
      if (keepalivePort) keepalivePort.postMessage({ ping: Date.now() });
    } catch {
      connectKeepalive();
    }
  }, 20000);

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function reportProgress(jobId, stage, message, chars) {
    try {
      chrome.runtime.sendMessage({
        type: 'TFT_PROGRESS',
        jobId,
        stage,
        message,
        chars,
      });
    } catch {
      // ignore
    }
  }

  function queryAllDeep(selector, root = document) {
    const results = [];
    const seen = new Set();
    const visit = (node) => {
      if (!node || typeof node.querySelectorAll !== 'function') return;
      for (const el of node.querySelectorAll(selector)) {
        if (!seen.has(el)) {
          seen.add(el);
          results.push(el);
        }
      }
      for (const child of node.querySelectorAll('*')) {
        if (child.shadowRoot) visit(child.shadowRoot);
      }
    };
    visit(root);
    return results;
  }

  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 4 && rect.height > 4;
  }

  function findComposer() {
    const selectors = [
      'rich-textarea [contenteditable="true"]',
      '.ql-editor[contenteditable="true"]',
      'div[role="textbox"][contenteditable="true"]',
      '[contenteditable="true"][aria-label*="Gemini"]',
      '[contenteditable="true"][aria-label*="프롬프트"]',
      '[contenteditable="true"][aria-label*="물어"]',
      'textarea[aria-label*="Gemini"]',
      'textarea[aria-label*="프롬프트"]',
    ];
    for (const sel of selectors) {
      const candidates = queryAllDeep(sel).filter(isVisible);
      if (candidates.length > 0) return candidates[candidates.length - 1];
    }
    return null;
  }

  function isLoginOrChallengePage() {
    if (window.location.hostname.includes('accounts.google.com')) return true;
    const composer = findComposer();
    if (composer) return false;

    const bodyText = (document.body?.innerText || '').slice(0, 1500);
    if (/로그인|Sign in|Verify you are human|로봇이 아닙니다/i.test(bodyText)) {
      return true;
    }
    return false;
  }

  function base64ToFile(base64, fileName, mimeType) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], fileName, { type: mimeType });
  }

  function countAttachmentPreviews() {
    const selectors = [
      'uploader-file-preview',
      'file-preview',
      '[data-test-id*="image-preview"]',
      '[data-test-id*="file-preview"]',
      'img[src^="blob:"]',
      'img[src^="data:image/"]',
      '.file-preview-container img',
      '.input-area-container img[src^="blob:"]',
    ];
    let count = 0;
    for (const sel of selectors) {
      count += queryAllDeep(sel).filter(isVisible).length;
    }
    return count;
  }

  function hasUploadSpinner() {
    const spinners = queryAllDeep(
      'uploader-file-preview mat-progress-bar, uploader-file-preview mat-spinner, [aria-label*="업로드"], [aria-label*="Uploading"]'
    ).filter(isVisible);
    return spinners.length > 0;
  }

  async function attachScreenshot(composer, file) {
    const beforeCount = countAttachmentPreviews();

    // 방법 1: 표준 ClipboardEvent('paste') — Gemini 입력창에서 가장 자연스럽고 안정적
    try {
      composer.focus();
      const dt = new DataTransfer();
      dt.items.add(file);
      const pasteEvent = new ClipboardEvent('paste', {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      });
      composer.dispatchEvent(pasteEvent);
    } catch {
      // ignore
    }

    for (let i = 0; i < 8; i++) {
      await sleep(150);
      if (countAttachmentPreviews() > beforeCount) break;
    }

    // 방법 2: DragEvent('drop') 폴백
    if (countAttachmentPreviews() <= beforeCount) {
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        const dropTarget =
          composer.closest('.input-area-container, form, rich-textarea') || composer;
        dropTarget.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
        dropTarget.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
        dropTarget.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      } catch {
        // ignore
      }

      for (let i = 0; i < 8; i++) {
        await sleep(150);
        if (countAttachmentPreviews() > beforeCount) break;
      }
    }

    // 방법 3: 숨겨진 <input type="file"> 폴백
    if (countAttachmentPreviews() <= beforeCount) {
      const inputs = queryAllDeep('input[type="file"]');
      const imageInput =
        inputs.find((inp) => /image|\*/i.test(inp.getAttribute('accept') || '')) || inputs[0];
      if (imageInput) {
        const dt = new DataTransfer();
        dt.items.add(file);
        imageInput.files = dt.files;
        imageInput.dispatchEvent(new Event('input', { bubbles: true }));
        imageInput.dispatchEvent(new Event('change', { bubbles: true }));
        for (let i = 0; i < 10; i++) {
          await sleep(180);
          if (countAttachmentPreviews() > beforeCount) break;
        }
      }
    }

    // 대용량 최고화질 무손실 PNG 업로드 프로그레스 완료 대기 (최대 12초)
    for (let i = 0; i < 60; i++) {
      if (!hasUploadSpinner() && countAttachmentPreviews() > beforeCount) break;
      await sleep(200);
    }

    return countAttachmentPreviews() > beforeCount;
  }

  function insertPromptText(composer, promptText) {
    composer.focus();
    if (composer.tagName === 'TEXTAREA') {
      composer.value = promptText;
      composer.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    // 기존 입력 비우기
    try {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(composer);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('delete', false);
    } catch {
      composer.textContent = '';
    }

    // Angular/Quill 상태 동기화를 위해 execCommand('insertText') 우선 사용
    let inserted = false;
    try {
      inserted = document.execCommand('insertText', false, promptText);
    } catch {
      inserted = false;
    }

    if (!inserted || !(composer.innerText || '').trim()) {
      composer.innerText = promptText;
      composer.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: promptText,
        })
      );
    }
  }

  function findSendButton() {
    const selectors = [
      'button.send-button',
      'button[data-test-id*="send"]',
      'button[aria-label*="보내기"]',
      'button[aria-label*="전송"]',
      'button[aria-label*="제출"]',
      'button[aria-label*="Send"]',
      'button[mattooltip*="전송"]',
      'button[mattooltip*="보내기"]',
      'button[mattooltip*="Send"]',
    ];
    for (const sel of selectors) {
      const btns = queryAllDeep(sel).filter(isVisible);
      for (const btn of btns) {
        const disabled =
          btn.disabled ||
          btn.getAttribute('aria-disabled') === 'true' ||
          btn.classList.contains('disabled');
        if (!disabled) return btn;
      }
    }
    return null;
  }

  function isGeminiGenerating() {
    const stopSelectors = [
      'button[aria-label*="중지"]',
      'button[aria-label*="Stop"]',
      'button.stop-button',
      '[data-test-id*="stop"]',
      'mat-icon[fonticon="stop"]',
      '.stop-icon',
    ];
    for (const sel of stopSelectors) {
      if (queryAllDeep(sel).some(isVisible)) return true;
    }
    const busy = queryAllDeep('model-response [aria-busy="true"], .response-container [aria-busy="true"]');
    return busy.length > 0;
  }

  function getModelResponseTexts() {
    const selectorGroups = [
      'model-response message-content',
      'model-response .markdown',
      'message-content.model-response-text',
      '.model-response-text',
      '[data-response-id] .markdown',
      'response-container message-content',
    ];
    for (const sel of selectorGroups) {
      const nodes = queryAllDeep(sel).filter((el) => {
        const txt = (el.innerText || '').trim();
        return txt.length > 0;
      });
      if (nodes.length > 0) {
        return nodes.map((n) => (n.innerText || '').trim());
      }
    }
    return [];
  }

  async function waitForGeminiReply(prevTexts, jobId, timeoutMs = 75000) {
    const startedAt = Date.now();
    const prevCount = prevTexts.length;
    const prevLast = prevCount > 0 ? prevTexts[prevCount - 1] : '';

    let latestText = '';
    let lastReportedChars = 0;
    let stableTicks = 0;
    let sawNewResponse = false;

    while (Date.now() - startedAt < timeoutMs) {
      await sleep(350);
      const currentTexts = getModelResponseTexts();
      const curCount = currentTexts.length;
      const curLast = curCount > 0 ? currentTexts[curCount - 1] : '';

      if (curCount > prevCount || (curLast && curLast !== prevLast)) {
        sawNewResponse = true;
        if (curLast !== latestText) {
          latestText = curLast;
          stableTicks = 0;
          if (latestText.length - lastReportedChars >= 20) {
            lastReportedChars = latestText.length;
            reportProgress(
              jobId,
              'generating',
              `Gemini가 화면을 보고 훈수 작성 중... (${latestText.length}자)`,
              latestText.length
            );
          }
        } else {
          stableTicks += 1;
        }
      }

      const generating = isGeminiGenerating();
      // 새 응답이 최소 12자 이상 나왔고, 생성 중 표시가 사라졌으며, 1초 이상 텍스트 변화가 없으면 완료
      if (sawNewResponse && latestText.length >= 12 && !generating && stableTicks >= 3) {
        return {
          ok: true,
          responseText: latestText,
          elapsedMs: Date.now() - startedAt,
        };
      }
    }

    if (sawNewResponse && latestText.length >= 12) {
      return {
        ok: true,
        responseText: latestText,
        elapsedMs: Date.now() - startedAt,
      };
    }

    return {
      ok: false,
      errorCode: 'RESPONSE_TIMEOUT',
      errorMessage: 'Gemini 응답이 시간 내에 도착하지 않았습니다. 브라우저 Gemini 탭에서 전송 여부를 확인해 주세요.',
    };
  }

  async function handleUploadAndAsk(job) {
    const startedAt = Date.now();

    if (isLoginOrChallengePage()) {
      return {
        ok: false,
        errorCode: 'LOGIN_REQUIRED',
        errorMessage: '브라우저의 Gemini 탭(gemini.google.com)에서 Google 로그인 또는 본인 확인을 완료한 뒤 다시 F10을 눌러주세요.',
      };
    }

    // 입력창이 나타날 때까지 최대 6초 대기
    let composer = null;
    for (let i = 0; i < 20; i++) {
      composer = findComposer();
      if (composer) break;
      await sleep(300);
    }

    if (!composer) {
      return {
        ok: false,
        errorCode: 'COMPOSER_NOT_FOUND',
        errorMessage: 'Gemini 입력창을 찾지 못했습니다. https://gemini.google.com/app 에 로그인된 상태인지 확인해 주세요.',
      };
    }

    const prevTexts = getModelResponseTexts();

    reportProgress(job.jobId, 'uploading', 'Gemini 앱에 인게임 캡처 화면 업로드 중...');
    const file = base64ToFile(
      job.imageBase64,
      job.fileName || 'tft-capture.png',
      job.mimeType || 'image/png'
    );
    const attached = await attachScreenshot(composer, file);
    if (!attached) {
      return {
        ok: false,
        errorCode: 'IMAGE_ATTACH_FAILED',
        errorMessage: 'Gemini 입력창에 스크린샷 첨부에 실패했습니다. Gemini 탭이 정상 로그인 상태인지 확인해 주세요.',
      };
    }

    reportProgress(job.jobId, 'sending', '세트 19 메타 프롬프트 입력 및 전송 중...');
    insertPromptText(composer, job.promptText);

    // Send 버튼 활성화 대기 후 클릭 (최대 4초)
    let sent = false;
    for (let i = 0; i < 20; i++) {
      await sleep(200);
      const sendBtn = findSendButton();
      if (sendBtn) {
        sendBtn.click();
        sent = true;
        break;
      }
    }

    if (!sent) {
      composer.focus();
      composer.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
          cancelable: true,
        })
      );
    }

    reportProgress(job.jobId, 'generating', 'Gemini가 롤토체스 화면을 분석하는 중...');
    const result = await waitForGeminiReply(prevTexts, job.jobId, 75000);
    return {
      ...result,
      elapsedMs: Date.now() - startedAt,
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return false;
    if (msg.type === 'TFT_PING') {
      sendResponse({ ok: true, url: window.location.href });
      return false;
    }
    if (msg.type === 'TFT_UPLOAD_AND_ASK' && msg.job) {
      handleUploadAndAsk(msg.job)
        .then((res) => sendResponse(res))
        .catch((err) =>
          sendResponse({
            ok: false,
            errorCode: 'CONTENT_ERROR',
            errorMessage: err instanceof Error ? err.message : String(err),
          })
        );
      return true;
    }
    return false;
  });
})();
