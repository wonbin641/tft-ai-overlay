(() => {
  const CONTENT_SCRIPT_VERSION = '2.0.1';
  if (window.__TFT_GEMINI_BRIDGE_LOADED__ === CONTENT_SCRIPT_VERSION) return;
  window.__TFT_GEMINI_BRIDGE_LOADED__ = CONTENT_SCRIPT_VERSION;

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

  function isHiddenByAncestor(el) {
    if (!el || !el.isConnected) return true;
    // 주의: Angular Material의 mat-icon·img·spinner에는 접근성용 aria-hidden="true"가 흔히 붙으므로 제외하지 않음
    if (el.closest('[hidden], .ng-hide')) return true;
    const style = window.getComputedStyle(el);
    return (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.opacity === '0'
    );
  }

  /**
   * 요소가 실제 화면에 크기를 가지고 표시 중인지 엄격 검증
   * (백그라운드 탭에서 0x0 숨겨진 stop 아이콘 등을 오탐하지 않음)
   */
  function isStrictlyVisible(el) {
    if (isHiddenByAncestor(el)) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 4 && rect.height > 4;
  }

  /**
   * 입력창/프리뷰 탐색용 가시성 확인
   * (애니메이션 직전 작은 요소라도 display/visibility가 살아있고 레이아웃에 참여 중이면 허용하되,
   *  document.hidden일 때 0x0 숨은 요소를 무조건 true로 통과시키던 기존 버그 제거)
   */
  function isElRenderable(el) {
    if (isHiddenByAncestor(el)) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width > 2 && rect.height > 2) return true;
    const style = window.getComputedStyle(el);
    if (style.position === 'fixed') return false;
    return el.offsetParent !== null;
  }

  function isInsideConversationTurn(el) {
    if (!el || typeof el.closest !== 'function') return false;
    return Boolean(
      el.closest('user-query, model-response, .conversation-turn, response-container')
    );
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

  /**
   * 가장 바깥쪽 입력 컨테이너(input-container / .input-area-container / .bottom-container)를 우선 선택
   * 주의: closest('input-container, input-area-v2')로 합치면 더 안쪽의 input-area-v2가 반환되어
   * 형제 요소에 붙는 uploader-file-preview를 놓치는 버그가 발생하므로 반드시 바깥쪽부터 순차 조회
   */
  function getInputArea(composer) {
    if (!composer) return document.body || document;
    return (
      composer.closest('input-container') ||
      composer.closest('.input-area-container') ||
      composer.closest('.bottom-container') ||
      composer.closest('fieldset') ||
      composer.closest('form') ||
      composer.closest('input-area-v2') ||
      document.querySelector('input-container, .input-area-container, input-area-v2') ||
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
   * 입력창 영역 및 페이지 하단 업로더의 첨부 미리보기 개수를 측정
   * (대화 내역 user-query / model-response 내부 이미지는 제외)
   */
  function countAttachmentPreviews(inputArea, fileName) {
    const scope = inputArea || document;
    const globalPreviewSelectors = [
      'uploader-file-preview',
      'file-preview',
      'xap-file-preview',
      '[data-test-id*="image-preview"]',
      '[data-test-id*="file-preview"]',
      '.file-preview-container',
    ];
    const localSelectors = [
      '.file-preview-container img',
      'uploader-file-preview img',
      'file-preview img',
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
    for (const sel of globalPreviewSelectors) {
      for (const el of queryAllFast(sel, document)) {
        if (!isInsideConversationTurn(el) && isElRenderable(el)) {
          seen.add(el);
        }
      }
    }
    for (const sel of localSelectors) {
      for (const el of queryAllFast(sel, scope)) {
        if (!isInsideConversationTurn(el) && isElRenderable(el)) {
          seen.add(el);
        }
      }
    }
    let count = seen.size;
    if (fileName && (scope.innerText || '').includes(fileName)) {
      count += 1;
    }
    return count;
  }

  /**
   * 직전 실패로 입력창에 남아 있는 미전송 첨부 파일을 제거해 2장 중복 누적을 방지
   */
  async function clearStaleAttachments(inputArea) {
    const scope = inputArea || document;
    const removeSelectors = [
      'uploader-file-preview button[aria-label*="삭제"]',
      'uploader-file-preview button[aria-label*="제거"]',
      'uploader-file-preview button[aria-label*="Remove"]',
      'uploader-file-preview button[aria-label*="Delete"]',
      'uploader-file-preview button[data-test-id*="cancel"]',
      'file-preview button[aria-label*="삭제"]',
      'file-preview button[aria-label*="제거"]',
      'file-preview button[aria-label*="Remove"]',
      'file-preview button[aria-label*="Delete"]',
      'xap-file-preview button',
      'button[aria-label*="파일 삭제"]',
      'button[aria-label*="이미지 삭제"]',
      'button[aria-label*="Remove file"]',
      'button[aria-label*="Remove image"]',
    ];

    let clicked = 0;
    for (let pass = 0; pass < 3; pass++) {
      const buttons = [];
      const seen = new Set();
      for (const sel of removeSelectors) {
        for (const btn of queryAllFast(sel, scope)) {
          if (!seen.has(btn) && !isInsideConversationTurn(btn) && isElRenderable(btn)) {
            seen.add(btn);
            buttons.push(btn);
          }
        }
      }
      if (buttons.length === 0) break;
      for (const btn of buttons) {
        try {
          btn.click();
          clicked += 1;
        } catch {
          // ignore
        }
      }
      await sleep(220);
    }
    return clicked;
  }

  /**
   * 실제 이미지 업로드 진행 스피너만 감지
   * 주의: [aria-label*="업로드"]는 Gemini의 상시 '+' 파일 업로드 버튼과 일치하므로 절대 사용 금지!
   */
  function hasUploadSpinner(inputArea) {
    const scope = inputArea || document;
    const spinnerSelectors = [
      'uploader-file-preview mat-progress-bar',
      'uploader-file-preview mat-spinner',
      'uploader-file-preview mat-progress-spinner',
      'uploader-file-preview [role="progressbar"]',
      'uploader-file-preview [aria-busy="true"]',
      'file-preview mat-progress-bar',
      'file-preview mat-spinner',
      'file-preview mat-progress-spinner',
      'file-preview [role="progressbar"]',
      'xap-file-preview [role="progressbar"]',
      '.file-preview-container [role="progressbar"]',
      '.file-preview-container mat-progress-bar',
      '.file-preview-container mat-spinner',
      '.file-preview-container mat-progress-spinner',
      '[aria-label*="업로드 중"]',
      '[aria-label*="Uploading"]',
    ];
    for (const sel of spinnerSelectors) {
      for (const el of queryAllFast(sel, scope)) {
        if (!isInsideConversationTurn(el) && isElRenderable(el)) {
          return true;
        }
      }
    }
    // inputArea 바깥(document)에 붙는 업로더 프리뷰의 진행 바도 추가 검사
    for (const sel of [
      'uploader-file-preview [role="progressbar"]',
      'uploader-file-preview mat-progress-spinner',
      'uploader-file-preview mat-progress-bar',
    ]) {
      for (const el of queryAllFast(sel, document)) {
        if (!isInsideConversationTurn(el) && isElRenderable(el)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Synthetic paste 이벤트 발행
   * 반환값 prevented=true 이면 Gemini/Quill 리스너가 preventDefault()를 호출해 이미 파일을 접수한 상태이므로
   * 절대로 drop / file_input 폴백을 중복 실행하면 안 됨!
   */
  function dispatchSyntheticPaste(target, file) {
    const dt = new DataTransfer();
    dt.items.add(file);

    try {
      const pasteEvent = new ClipboardEvent('paste', {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      });
      if (
        pasteEvent.clipboardData &&
        pasteEvent.clipboardData.files &&
        pasteEvent.clipboardData.files.length > 0
      ) {
        const notCancelled = target.dispatchEvent(pasteEvent);
        return { dispatched: true, prevented: !notCancelled || pasteEvent.defaultPrevented };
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
      const notCancelled = target.dispatchEvent(fallbackEv);
      return { dispatched: true, prevented: !notCancelled || fallbackEv.defaultPrevented };
    } catch {
      return { dispatched: false, prevented: false };
    }
  }

  function dispatchSyntheticDrop(target, file) {
    const dt = new DataTransfer();
    dt.items.add(file);

    let dropPrevented = false;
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
      const notCancelled = target.dispatchEvent(ev);
      if (type === 'drop' && (!notCancelled || ev.defaultPrevented)) {
        dropPrevented = true;
      }
    }
    return { dispatched: true, prevented: dropPrevented };
  }

  async function attachScreenshot(composer, inputArea, file, jobId) {
    // 0) 직전 실패로 입력창에 잔류한 미전송 이미지가 있으면 먼저 정리 (2장 누적 차단)
    const cleared = await clearStaleAttachments(inputArea);
    if (cleared > 0) {
      reportProgress(jobId, 'uploading', `이전 미전송 첨부 ${cleared}건 정리 후 새 캡처 첨부 중...`);
    }

    const beforeCount = countAttachmentPreviews(inputArea, file.name);
    const hasAttachedOrUploading = () =>
      countAttachmentPreviews(inputArea, file.name) > beforeCount || hasUploadSpinner(inputArea);
    let attachMethod = '';

    // 방법 1: ClipboardEvent('paste') — Gemini 입력창에서 가장 빠르고 안정적
    let pasteRes = { dispatched: false, prevented: false };
    try {
      composer.focus();
      pasteRes = dispatchSyntheticPaste(composer, file);
    } catch {
      // ignore
    }

    // 3~4MB 원본 QHD PNG는 백그라운드 탭에서 미리보기 생성까지 3~6초 걸릴 수 있음
    // paste 이벤트가 preventDefault()로 접수된 경우 최대 9초까지 기다리며 절대로 drop을 중복 발사하지 않음!
    const pasteWaitMs = pasteRes.prevented ? 9000 : 5500;
    if (await waitUntil(hasAttachedOrUploading, pasteWaitMs, 160, document.body)) {
      attachMethod = 'paste';
    }

    // 방법 2: DragEvent('drop') 폴백 — 오직 paste가 접수되지 않았고(prevented=false) 아무 반응도 없을 때만 1회 시도
    if (!attachMethod && !pasteRes.prevented) {
      reportProgress(jobId, 'uploading', '드래그 앤 드롭 방식으로 캡처 첨부 재시도 중...');
      let dropRes = { dispatched: false, prevented: false };
      try {
        const dropTarget =
          document.querySelector('[xapfileselectordropzone], xap-file-dropzone') ||
          inputArea ||
          composer;
        dropRes = dispatchSyntheticDrop(dropTarget, file);
      } catch {
        // ignore
      }
      const dropWaitMs = dropRes.prevented ? 8500 : 5500;
      if (await waitUntil(hasAttachedOrUploading, dropWaitMs, 160, document.body)) {
        attachMethod = 'drop';
      }

      // 방법 3: 숨겨진 <input type="file"> 폴백 (drop도 전혀 접수되지 않았을 때만)
      if (!attachMethod && !dropRes.prevented) {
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
            if (await waitUntil(hasAttachedOrUploading, 6000, 180, document.body)) {
              attachMethod = 'file_input';
            }
          }
        } catch {
          // ignore
        }
      }
    }

    if (!attachMethod) {
      return { attached: false, method: 'none' };
    }

    // 첨부 직후 스피너가 DOM에 마운트될 찰나 대기 후, 실제 업로드 완료까지 충분히 대기(최대 25초)
    await sleep(450);
    await waitUntil(() => !hasUploadSpinner(inputArea), 25000, 220, document.body);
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
    if (/중지|Stop/i.test(label)) return true;
    if (btn.querySelector('mat-icon[fonticon="stop"], mat-icon[data-mat-icon-name="stop"]')) {
      return true;
    }
    return false;
  }

  function isButtonEnabled(btn) {
    if (!btn || !btn.isConnected) return false;
    if (isStopButtonEl(btn)) return false;
    return !(
      btn.disabled ||
      btn.getAttribute('aria-disabled') === 'true' ||
      btn.classList.contains('disabled')
    );
  }

  function findSendButton(inputArea) {
    const selectors = [
      'button.send-button:not(.stop)',
      'button.submit:not(.stop)',
      'button[data-test-id*="send"]',
      'button[data-test-id*="submit"]',
      'button[aria-label*="메시지 보내기"]',
      'button[aria-label*="프롬프트 보내기"]',
      'button[aria-label*="보내기"]',
      'button[aria-label*="전송"]',
      'button[aria-label*="제출"]',
      'button[aria-label*="Send"]',
      'button[aria-label*="Submit"]',
      'button[mattooltip*="전송"]',
      'button[mattooltip*="보내기"]',
      'button[mattooltip*="Send"]',
    ];
    const scopes = inputArea && inputArea !== document ? [inputArea, document] : [document];
    for (const scope of scopes) {
      for (const sel of selectors) {
        const btns = queryAllFast(sel, scope).filter(
          (b) => !isInsideConversationTurn(b) && isElRenderable(b)
        );
        for (const btn of btns) {
          if (isButtonEnabled(btn)) return btn;
        }
      }

      // 아이콘 역탐색 폴백 (Gemini UI가 버튼 aria-label을 변경해도 send 아이콘이 담긴 활성 button 탐색)
      const sendIcons = queryAllFast(
        'mat-icon[fonticon="send"], mat-icon[data-mat-icon-name="send"], .send-button-icon',
        scope
      );
      for (const icon of sendIcons) {
        const btn = icon.closest('button');
        if (btn && !isInsideConversationTurn(btn) && isElRenderable(btn) && isButtonEnabled(btn)) {
          return btn;
        }
      }
    }
    return null;
  }

  function triggerSendButtonClick(btn, fullMouseSequence = false) {
    if (!btn) return false;
    try {
      btn.focus();
      if (fullMouseSequence) {
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
          btn.dispatchEvent(
            new MouseEvent(type, {
              bubbles: true,
              cancelable: true,
              view: window,
              button: 0,
            })
          );
        }
      } else {
        btn.click();
      }
      return true;
    } catch {
      return false;
    }
  }

  function triggerComposerEnter(composer, withCtrl = false) {
    if (!composer) return;
    composer.focus();
    const opts = {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      ctrlKey: withCtrl,
      bubbles: true,
      cancelable: true,
      composed: true,
    };
    for (const type of ['keydown', 'keypress', 'keyup']) {
      composer.dispatchEvent(new KeyboardEvent(type, opts));
    }
  }

  /**
   * 실제 응답 생성 중 상태만 엄격히 감지
   * - 숨겨진 0x0 stop 아이콘이나 과거 pending-response 플레이스홀더 오탐을 원천 차단
   */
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
      if (queryAllFast(sel).some(isStrictlyVisible)) return true;
    }
    const busyNodes = queryAllFast(
      'model-response[aria-busy="true"], model-response [aria-busy="true"], .response-container [aria-busy="true"]'
    ).filter(isStrictlyVisible);
    return busyNodes.length > 0;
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
        `캡처 첨부 완료(${attachRes.method}) · 업로드 마무리 및 전송 준비 중...`
      );
      insertPromptText(composer, job.promptText);

      // 이미지 업로드가 완전히 끝나고 전송 버튼이 활성화될 때까지 최대 20초 대기
      const sendBtn = await waitUntil(
        () => (!hasUploadSpinner(inputArea) ? findSendButton(inputArea) : null),
        20000,
        180,
        document.body
      );

      const prevGenerating = isGeminiGenerating();
      const prevPreviewCount = countAttachmentPreviews(inputArea, file.name);

      // 실제 전송 성공의 물리적 증거만 인정 (숨은 DOM 오탐으로 95초 헛기다림하는 버그 차단)
      const isComposerCleared = () => (composer.innerText || '').trim().length === 0;
      const checkSubmitted = () =>
        countUserQueries() > prevUserQueries ||
        isComposerCleared() ||
        (prevPreviewCount > 0 &&
          countAttachmentPreviews(inputArea, file.name) === 0 &&
          (composer.innerText || '').trim().length < 15) ||
        (!prevGenerating && isGeminiGenerating());

      // 1차 전송 시도
      if (sendBtn) {
        triggerSendButtonClick(sendBtn, false);
      } else {
        triggerComposerEnter(composer, false);
      }

      let submitted = await waitUntil(checkSubmitted, 4000, 180, document.body);

      // 2차 전송 시도 (입력창에 프롬프트가 여전히 남아 있을 때만)
      if (!submitted && !isComposerCleared()) {
        reportProgress(job.jobId, 'sending', '전송 버튼 활성화 확인 후 재전송 시도 중...');
        // Angular/Quill이 백그라운드 입력 변경을 놓쳤을 때를 대비해 input 이벤트 1회 재발행
        try {
          composer.focus();
          composer.dispatchEvent(new Event('input', { bubbles: true }));
        } catch {
          // ignore
        }
        const retryBtn = await waitUntil(
          () => (!hasUploadSpinner(inputArea) ? findSendButton(inputArea) : null),
          6000,
          180,
          document.body
        );
        if (retryBtn) {
          triggerSendButtonClick(retryBtn, true);
        } else {
          triggerComposerEnter(composer, false);
        }
        submitted = await waitUntil(checkSubmitted, 4500, 180, document.body);
      }

      // 3차 최후 폴백 (Enter + Ctrl+Enter)
      if (!submitted && !isComposerCleared()) {
        triggerComposerEnter(composer, false);
        await sleep(300);
        if (!checkSubmitted()) {
          triggerComposerEnter(composer, true);
        }
        submitted = await waitUntil(checkSubmitted, 3500, 180, document.body);
      }

      if (!submitted) {
        return {
          ok: false,
          errorCode: 'SEND_FAILED',
          errorMessage:
            '캡처와 프롬프트는 입력되었으나 Gemini 전송 버튼 클릭/엔터가 반영되지 않았습니다. Edge의 Gemini 탭을 새로고침(F5)하거나 로그인/업로드 상태를 확인해 주세요.',
          elapsedMs: Date.now() - startedAt,
        };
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
      sendResponse({
        ok: true,
        version: CONTENT_SCRIPT_VERSION,
        url: window.location.href,
        busy: Boolean(runningJobId),
      });
      return false;
    }

    // v1.2.2+ 비동기 즉시 ACK 방식 (동일 jobId 중복 실행 방지)
    if (msg.type === 'TFT_START_JOB' && msg.job) {
      sendResponse({ accepted: true, version: CONTENT_SCRIPT_VERSION });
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
