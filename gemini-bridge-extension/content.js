(() => {
  if (window.__TFT_GEMINI_BRIDGE_LOADED__) return;
  window.__TFT_GEMINI_BRIDGE_LOADED__ = true;

  // MV3 Service Worker 절전 방지용 경량 Keepalive 포트 유지
  let keepalivePort = null;
  function connectKeepalive() {
    try {
      keepalivePort = chrome.runtime.connect({ name: 'tft-gemini-keepalive' });
      keepalivePort.onDisconnect.addListener(() => {
        keepalivePort = null;
        setTimeout(connectKeepalive, 2500);
      });
    } catch {
      setTimeout(connectKeepalive, 4000);
    }
  }
  connectKeepalive();
  setInterval(() => {
    try {
      if (keepalivePort) keepalivePort.postMessage({ ping: Date.now() });
    } catch {
      connectKeepalive();
    }
  }, 18000);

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

  function reportFinalResult(jobId, payload) {
    try {
      chrome.runtime.sendMessage({
        type: 'TFT_JOB_RESULT',
        jobId,
        ...payload,
      });
    } catch {
      // ignore
    }
  }

  /**
   * 1차로 빠른 Light DOM 검색을 수행하고, 결과가 없을 때만 Shadow DOM 탐색
   */
  function queryAllFast(selector, root = document, includeShadow = false) {
    if (!root || typeof root.querySelectorAll !== 'function') return [];
    const light = Array.from(root.querySelectorAll(selector));
    if (light.length > 0 && !includeShadow) {
      return light;
    }
    const results = [...light];
    const seen = new Set(light);
    const walkShadow = (node) => {
      if (!node || typeof node.querySelectorAll !== 'function') return;
      const all = node.querySelectorAll('*');
      for (let i = 0; i < all.length; i++) {
        const sr = all[i].shadowRoot;
        if (!sr) continue;
        for (const el of sr.querySelectorAll(selector)) {
          if (!seen.has(el)) {
            seen.add(el);
            results.push(el);
          }
        }
        walkShadow(sr);
      }
    };
    if (light.length === 0 || includeShadow) {
      walkShadow(root);
    }
    return results;
  }

  /**
   * 백그라운드/최소화 탭에서도 안전하게 DOM 가시성 확인
   */
  function isElRenderable(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    // 백그라운드 탭이나 애니메이션 직전 rect가 일시적으로 0일 수 있으므로 display 체크와 병행
    if (rect.width > 4 && rect.height > 4) return true;
    return !document.hidden ? false : true;
  }

  function isStrictlyVisible(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 4 && rect.height > 4;
  }

  /**
   * wall-clock(Date.now) 기반 + MutationObserver 즉시 반응 대기
   * - Edge/Chrome 백그라운드 탭 타이머 쓰로틀링(1000ms)에 걸려도 지정 maxMs를 절대 초과하지 않음
   */
  function waitUntil(predicate, maxMs, intervalMs = 200, observeTarget = null) {
    return new Promise((resolve) => {
      try {
        const immediate = predicate();
        if (immediate) {
          resolve(immediate);
          return;
        }
      } catch {
        // ignore
      }

      const deadline = Date.now() + maxMs;
      let settled = false;
      let observer = null;
      let timer = null;
      let lastCheck = 0;

      const finish = (val) => {
        if (settled) return;
        settled = true;
        if (observer) {
          try {
            observer.disconnect();
          } catch {
            // ignore
          }
        }
        if (timer) clearTimeout(timer);
        resolve(val);
      };

      const check = () => {
        if (settled) return;
        lastCheck = Date.now();
        try {
          const val = predicate();
          if (val) {
            finish(val);
            return;
          }
        } catch {
          // ignore
        }
        const remaining = deadline - Date.now();
        if (remaining <= 0) {
          finish(null);
          return;
        }
        if (timer) clearTimeout(timer);
        timer = setTimeout(check, Math.min(intervalMs, remaining));
      };

      if (observeTarget && typeof MutationObserver !== 'undefined') {
        try {
          observer = new MutationObserver(() => {
            if (Date.now() - lastCheck >= 70) {
              check();
            }
          });
          observer.observe(observeTarget, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['disabled', 'aria-disabled', 'aria-busy', 'class', 'src'],
          });
        } catch {
          observer = null;
        }
      }

      timer = setTimeout(check, Math.min(intervalMs, maxMs));
    });
  }

  function findComposer() {
    const selectors = [
      'rich-textarea .ql-editor[contenteditable="true"]',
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
      const strict = queryAllFast(sel).filter(isStrictlyVisible);
      if (strict.length > 0) return strict[strict.length - 1];
    }
    for (const sel of selectors) {
      const relaxed = queryAllFast(sel).filter(isElRenderable);
      if (relaxed.length > 0) return relaxed[relaxed.length - 1];
    }
    return null;
  }

  function getInputArea(composer) {
    if (!composer) return document.body || document;
    return (
      composer.closest(
        'input-container, input-area-v2, .input-area-container, .bottom-container, fieldset, form'
      ) ||
      document.querySelector('input-container, input-area-v2, .input-area-container') ||
      document.body ||
      document
    );
  }

  function isLoginOrChallengePage() {
    if (window.location.hostname.includes('accounts.google.com')) return true;
    if (findComposer()) return false;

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

  /**
   * 입력창 영역 내부에 첨부된 이미지 미리보기·삭제 버튼·파일명 개수를 측정
   * (과거 대화 내역의 이미지와 충돌하지 않도록 inputArea로 범위 한정)
   */
  function countAttachmentPreviews(inputArea, fileName) {
    const scope = inputArea || document;
    const selectors = [
      'uploader-file-preview',
      'file-preview',
      'xap-file-preview',
      '[data-test-id*="image-preview"]',
      '[data-test-id*="file-preview"]',
      '.file-preview-container img',
      'img[src^="blob:"]',
      'img[src^="data:image/"]',
      'img[src*="googleusercontent.com"]',
      'button[aria-label*="파일 삭제"]',
      'button[aria-label*="이미지 삭제"]',
      'button[aria-label*="제거"]',
      'button[aria-label*="Remove"]',
      'button[aria-label*="Delete"]',
      'button[data-test-id*="cancel"]',
    ];
    const seen = new Set();
    for (const sel of selectors) {
      for (const el of queryAllFast(sel, scope)) {
        if (isElRenderable(el)) seen.add(el);
      }
    }
    let count = seen.size;
    if (fileName && (scope.innerText || '').includes(fileName)) {
      count += 1;
    }
    return count;
  }

  /**
   * 실제 이미지 업로드 진행 스피너만 감지
   * 주의: [aria-label*="업로드"]는 Gemini의 상시 '+' 파일 업로드 버튼과 일치하므로 절대 사용 금지!
   */
  function hasUploadSpinner(inputArea) {
    const scope = inputArea || document;
    const spinners = queryAllFast(
      [
        'uploader-file-preview mat-progress-bar',
        'uploader-file-preview mat-spinner',
        'uploader-file-preview mat-progress-spinner',
        'uploader-file-preview [role="progressbar"]',
        'file-preview [role="progressbar"]',
        '.file-preview-container [role="progressbar"]',
        '.file-preview-container mat-progress-bar',
        '.file-preview-container mat-spinner',
        '[aria-label*="업로드 중"]',
        '[aria-label*="Uploading"]',
      ].join(', '),
      scope
    ).filter(isElRenderable);
    return spinners.length > 0;
  }

  function dispatchSyntheticPaste(target, file) {
    const dt = new DataTransfer();
    dt.items.add(file);

    try {
      const pasteEvent = new ClipboardEvent('paste', {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      });
      if (pasteEvent.clipboardData && pasteEvent.clipboardData.files && pasteEvent.clipboardData.files.length > 0) {
        target.dispatchEvent(pasteEvent);
        return true;
      }
    } catch {
      // fallback below
    }

    // 일부 브라우저 빌드에서 ClipboardEventInit.clipboardData가 비워질 경우 폴백
    try {
      const fallbackEv = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(fallbackEv, 'clipboardData', {
        value: dt,
        configurable: true,
      });
      target.dispatchEvent(fallbackEv);
      return true;
    } catch {
      return false;
    }
  }

  function dispatchSyntheticDrop(target, file) {
    const dt = new DataTransfer();
    dt.items.add(file);

    for (const type of ['dragenter', 'dragover', 'drop']) {
      let ev;
      try {
        ev = new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true });
        if (!ev.dataTransfer || ev.dataTransfer.files.length === 0) {
          throw new Error('empty dt');
        }
      } catch {
        ev = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(ev, 'dataTransfer', { value: dt, configurable: true });
      }
      target.dispatchEvent(ev);
    }
  }

  async function attachScreenshot(composer, inputArea, file, jobId) {
    const beforeCount = countAttachmentPreviews(inputArea, file.name);
    const hasAttached = () => countAttachmentPreviews(inputArea, file.name) > beforeCount;
    let attachMethod = '';

    // 방법 1: ClipboardEvent('paste') — Gemini 입력창에서 가장 빠르고 안정적
    try {
      composer.focus();
      dispatchSyntheticPaste(composer, file);
    } catch {
      // ignore
    }

    if (await waitUntil(hasAttached, 2600, 150, inputArea)) {
      attachMethod = 'paste';
    }

    // 방법 2: DragEvent('drop') 폴백 (xap-file-dropzone / input-area-v2 타깃)
    if (!attachMethod) {
      reportProgress(jobId, 'uploading', '드래그 앤 드롭 방식으로 캡처 첨부 재시도 중...');
      try {
        const dropTarget =
          document.querySelector('[xapfileselectordropzone], xap-file-dropzone') ||
          inputArea ||
          composer;
        dispatchSyntheticDrop(dropTarget, file);
      } catch {
        // ignore
      }
      if (await waitUntil(hasAttached, 2600, 150, inputArea)) {
        attachMethod = 'drop';
      }
    }

    // 방법 3: 숨겨진 <input type="file"> 폴백
    if (!attachMethod) {
      reportProgress(jobId, 'uploading', '파일 입력 요소로 캡처 첨부 재시도 중...');
      try {
        const inputs = queryAllFast('input[type="file"]', document, true);
        const imageInput =
          inputs.find((inp) => /image|\*/i.test(inp.getAttribute('accept') || '')) || inputs[0];
        if (imageInput) {
          const dt = new DataTransfer();
          dt.items.add(file);
          imageInput.files = dt.files;
          imageInput.dispatchEvent(new Event('input', { bubbles: true }));
          imageInput.dispatchEvent(new Event('change', { bubbles: true }));
          if (await waitUntil(hasAttached, 3000, 180, inputArea)) {
            attachMethod = 'file_input';
          }
        }
      } catch {
        // ignore
      }
    }

    if (!attachMethod) {
      return { attached: false, method: 'none' };
    }

    // 실제 첨부가 확인된 경우에만 업로드 프로그레스 완료 대기 (최대 12초, wall-clock 제한)
    await waitUntil(() => !hasUploadSpinner(inputArea), 12000, 200, inputArea);
    return { attached: true, method: attachMethod };
  }

  function insertPromptText(composer, promptText) {
    composer.focus();
    if (composer.tagName === 'TEXTAREA') {
      composer.value = promptText;
      composer.dispatchEvent(new Event('input', { bubbles: true }));
      composer.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    // 1) 기존 내용 확실히 비우기 (백그라운드 탭에서 execCommand('delete')가 실패해도 DOM을 직접 비움)
    if ((composer.innerText || '').trim()) {
      try {
        const sel = window.getSelection();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(composer);
          sel.removeAllRanges();
          sel.addRange(range);
          document.execCommand('delete', false);
        }
      } catch {
        // ignore
      }
      if ((composer.innerText || '').trim()) {
        composer.innerHTML = '';
      }
    }

    // 2) 브라우저 창이 실제 포커스된 경우에만 execCommand('insertText') 시도
    if (document.hasFocus()) {
      try {
        document.execCommand('insertText', false, promptText);
      } catch {
        // ignore
      }
    }

    // 3) 실제 DOM 텍스트가 비어 있을 때만 직접 <p> 주입 (execCommand 반환값만 보고 중복 삽입하는 버그 차단)
    //    주의: InputEvent(inputType:'insertText', data:promptText)를 쓰면 Quill/Angular가 data를 한 번 더 삽입하므로
    //    반드시 순수 Event('input')만 발행한다!
    if (!(composer.innerText || '').trim()) {
      composer.classList.remove('ql-blank');
      composer.innerHTML = '';
      const lines = promptText.split('\n');
      for (const line of lines) {
        const p = document.createElement('p');
        if (line.length > 0) {
          p.textContent = line;
        } else {
          p.appendChild(document.createElement('br'));
        }
        composer.appendChild(p);
      }
      composer.dispatchEvent(new Event('input', { bubbles: true }));
      composer.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // 4) Quill 모델 전환(Helium→Neon 등) 직후 텍스트가 2배로 중복 반영되었는지 최종 안전 검사
    const currentLen = (composer.innerText || '').trim().length;
    const expectedLen = promptText.trim().length;
    if (expectedLen > 20 && currentLen > expectedLen * 1.65) {
      composer.innerHTML = '';
      composer.textContent = promptText;
      composer.dispatchEvent(new Event('input', { bubbles: true }));
      composer.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function isStopButtonEl(btn) {
    if (!btn) return false;
    if (btn.classList.contains('stop') || btn.classList.contains('stop-button')) return true;
    const label = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('mattooltip') || ''} ${btn.getAttribute('data-test-id') || ''}`;
    return /중지|Stop/i.test(label);
  }

  function findSendButton(inputArea) {
    const selectors = [
      'button.send-button:not(.stop)',
      'button[data-test-id*="send"]',
      'button[aria-label*="메시지 보내기"]',
      'button[aria-label*="프롬프트 보내기"]',
      'button[aria-label*="보내기"]',
      'button[aria-label*="전송"]',
      'button[aria-label*="제출"]',
      'button[aria-label*="Send"]',
      'button[mattooltip*="전송"]',
      'button[mattooltip*="보내기"]',
      'button[mattooltip*="Send"]',
    ];
    const scopes = inputArea && inputArea !== document ? [inputArea, document] : [document];
    for (const scope of scopes) {
      for (const sel of selectors) {
        const btns = queryAllFast(sel, scope).filter(isElRenderable);
        for (const btn of btns) {
          if (isStopButtonEl(btn)) continue;
          const disabled =
            btn.disabled ||
            btn.getAttribute('aria-disabled') === 'true' ||
            btn.classList.contains('disabled');
          if (!disabled) return btn;
        }
      }
    }
    return null;
  }

  function isGeminiGenerating() {
    const stopSelectors = [
      'button.send-button.stop',
      'button.stop-button',
      'button[data-test-id="stop-button"]',
      'button[aria-label*="대답 중지"]',
      'button[aria-label*="응답 중지"]',
      'button[aria-label*="생성 중지"]',
      'button[aria-label*="Stop response"]',
      'button[aria-label*="Stop generating"]',
      'mat-icon[fonticon="stop"]',
    ];
    for (const sel of stopSelectors) {
      if (queryAllFast(sel).some(isElRenderable)) return true;
    }
    const busy = queryAllFast(
      'model-response [aria-busy="true"], .response-container [aria-busy="true"], pending-response'
    );
    return busy.length > 0;
  }

  function countUserQueries() {
    return queryAllFast('user-query, .user-query-container, [data-test-id="user-query"]').length;
  }

  function getModelResponseTexts() {
    const selectorGroups = [
      'model-response message-content .markdown',
      'model-response .model-response-text',
      'model-response message-content',
      'message-content.model-response-text',
      '.model-response-text',
      '[data-response-id] .markdown',
      'response-container message-content',
    ];
    for (const sel of selectorGroups) {
      const nodes = queryAllFast(sel).filter((el) => {
        if (el.closest('model-thoughts')) return false;
        const txt = (el.innerText || '').trim();
        return txt.length > 0;
      });
      if (nodes.length > 0) {
        return nodes.map((n) => (n.innerText || '').trim());
      }
    }
    return [];
  }

  async function waitForGeminiReply(prevTexts, jobId, timeoutMs = 95000) {
    const startedAt = Date.now();
    const prevCount = prevTexts.length;
    const prevLast = prevCount > 0 ? prevTexts[prevCount - 1] : '';

    let latestText = '';
    let lastReportedChars = 0;
    let lastTextChangeAt = 0;
    let sawNewResponse = false;
    let sawGenerating = false;
    let lastProgressReportAt = startedAt;

    while (Date.now() - startedAt < timeoutMs) {
      await sleep(300);
      const now = Date.now();
      const generating = isGeminiGenerating();
      if (generating) sawGenerating = true;

      const currentTexts = getModelResponseTexts();
      const curCount = currentTexts.length;
      const curLast = curCount > 0 ? currentTexts[curCount - 1] : '';

      if (curCount > prevCount || (curLast && curLast !== prevLast)) {
        sawNewResponse = true;
        if (curLast !== latestText) {
          latestText = curLast;
          lastTextChangeAt = now;
          if (latestText.length - lastReportedChars >= 20 || now - lastProgressReportAt >= 2000) {
            lastReportedChars = latestText.length;
            lastProgressReportAt = now;
            reportProgress(
              jobId,
              'generating',
              `Gemini가 화면을 보고 훈수 작성 중... (${latestText.length}자)`,
              latestText.length
            );
          }
        }
      } else if (sawGenerating && now - lastProgressReportAt >= 3000) {
        lastProgressReportAt = now;
        const sec = Math.round((now - startedAt) / 1000);
        reportProgress(
          jobId,
          'thinking',
          `Gemini가 캡처 이미지를 분석·사고 중... (${sec}초)`
        );
      }

      // 새 응답이 12자 이상 나왔고, 생성 중 표시가 사라졌으며, 1.2초 이상 텍스트가 안정화되면 완료
      if (
        sawNewResponse &&
        latestText.length >= 12 &&
        !generating &&
        lastTextChangeAt > 0 &&
        now - lastTextChangeAt >= 1200
      ) {
        return {
          ok: true,
          responseText: latestText,
          elapsedMs: now - startedAt,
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
      errorMessage: sawGenerating
        ? 'Gemini가 답변을 생성하는 도중 시간(95초)이 초과되었습니다. Gemini 탭에서 모델을 빠른 모델(Flash)로 바꿔보세요.'
        : 'Gemini에 메시지가 전송되지 않았거나 응답이 시작되지 않았습니다. Edge의 Gemini 탭 화면을 확인해 주세요.',
    };
  }

  let runningJobId = null;
  const startedJobIds = new Set();

  async function handleUploadAndAsk(job) {
    const startedAt = Date.now();
    runningJobId = job.jobId;

    try {
      if (isLoginOrChallengePage()) {
        return {
          ok: false,
          errorCode: 'LOGIN_REQUIRED',
          errorMessage:
            '브라우저의 Gemini 탭(gemini.google.com)에서 Google 로그인 또는 본인 확인을 완료한 뒤 다시 시도해 주세요.',
        };
      }

      reportProgress(job.jobId, 'finding_composer', 'Gemini 입력창 찾는 중...');
      const composer = await waitUntil(findComposer, 6000, 200, document.body);

      if (!composer) {
        return {
          ok: false,
          errorCode: 'COMPOSER_NOT_FOUND',
          errorMessage:
            'Gemini 입력창을 찾지 못했습니다. Edge의 Gemini 탭(gemini.google.com/app)이 로그인된 상태인지 확인해 주세요.',
        };
      }

      const inputArea = getInputArea(composer);
      const prevTexts = getModelResponseTexts();
      const prevUserQueries = countUserQueries();

      reportProgress(job.jobId, 'uploading', 'Gemini 앱에 원본 최고화질 캡처 첨부 중...');
      const file = base64ToFile(
        job.imageBase64,
        job.fileName || 'tft-capture.png',
        job.mimeType || 'image/png'
      );

      const attachRes = await attachScreenshot(composer, inputArea, file, job.jobId);
      if (!attachRes.attached) {
        return {
          ok: false,
          errorCode: 'IMAGE_ATTACH_FAILED',
          errorMessage:
            'Gemini 입력창에 스크린샷 자동 첨부에 실패했습니다. Edge의 Gemini 탭을 새로고침(F5)한 뒤 다시 시도해 주세요.',
        };
      }

      reportProgress(
        job.jobId,
        'sending',
        `캡처 첨부 완료(${attachRes.method}) · 세트 19 프롬프트 전송 중...`
      );
      insertPromptText(composer, job.promptText);

      // Send 버튼 활성화 대기 후 1회 클릭 (최대 8초, wall-clock 제한)
      const sendBtn = await waitUntil(() => findSendButton(inputArea), 8000, 150, inputArea);
      let clickedSendBtn = false;
      if (sendBtn) {
        sendBtn.click();
        clickedSendBtn = true;
      } else {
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

      // 실제 전송 시작 확인 (Neon 등 추론 모델 전환 직후 지연을 고려해 최대 6초 대기)
      // 첨부 미리보기가 사라졌거나 입력창이 비었거나 user-query가 늘었거나 생성 시작되면 전송 완료로 판단
      const checkSubmitted = () =>
        isGeminiGenerating() ||
        countUserQueries() > prevUserQueries ||
        !(composer.innerText || '').trim() ||
        countAttachmentPreviews(inputArea, file.name) === 0;

      let submitted = await waitUntil(checkSubmitted, 6000, 200, document.body);
      // 모든 신호가 전혀 변하지 않고 텍스트·첨부·활성 전송 버튼이 그대로 남아 있을 때만 1회 안전 재시도
      if (!submitted && (composer.innerText || '').trim()) {
        const retryBtn = findSendButton(inputArea);
        if (retryBtn) {
          retryBtn.click();
        } else if (!clickedSendBtn) {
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
        submitted = await waitUntil(checkSubmitted, 4000, 200, document.body);
      }

      reportProgress(job.jobId, 'waiting_reply', '전송 완료 · Gemini 응답 대기 중...');
      const result = await waitForGeminiReply(prevTexts, job.jobId, 95000);
      return {
        ...result,
        elapsedMs: Date.now() - startedAt,
      };
    } catch (err) {
      return {
        ok: false,
        errorCode: 'CONTENT_ERROR',
        errorMessage: err instanceof Error ? err.message : String(err),
        elapsedMs: Date.now() - startedAt,
      };
    } finally {
      if (runningJobId === job.jobId) {
        runningJobId = null;
      }
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return false;
    if (msg.type === 'TFT_PING') {
      sendResponse({ ok: true, url: window.location.href, busy: Boolean(runningJobId) });
      return false;
    }

    // v1.2.2+ 비동기 즉시 ACK 방식 (동일 jobId 중복 실행 방지)
    if (msg.type === 'TFT_START_JOB' && msg.job) {
      sendResponse({ accepted: true });
      if (startedJobIds.has(msg.job.jobId)) {
        return false;
      }
      startedJobIds.add(msg.job.jobId);
      if (startedJobIds.size > 40) {
        const first = startedJobIds.values().next().value;
        startedJobIds.delete(first);
      }
      void handleUploadAndAsk(msg.job).then((res) => {
        reportFinalResult(msg.job.jobId, res);
      });
      return false;
    }

    // 하위 호환용
    if (msg.type === 'TFT_UPLOAD_AND_ASK' && msg.job) {
      handleUploadAndAsk(msg.job).then((res) => sendResponse(res));
      return true;
    }

    return false;
  });
})();
