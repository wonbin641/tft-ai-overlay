(() => {
  const api = window.tftOverlay;

  /** @type {any} */
  let state = null;
  /** @type {any} */
  let currentMeta = null;
  /** @type {any} */
  let currentEntry = null;
  /** @type {string | null} */
  let recordingAction = null;

  const el = {
    shell: document.getElementById('overlay-shell'),
    statusDot: document.getElementById('status-dot'),
    brandEmblem: document.getElementById('brand-emblem'),
    brandTitle: document.getElementById('brand-title'),
    appVersionPill: document.getElementById('app-version-pill'),
    patchPill: document.getElementById('patch-pill'),
    hotkeyPill: document.getElementById('hotkey-pill'),
    btnCapture: document.getElementById('btn-capture'),
    btnToggleOutput: document.getElementById('btn-toggle-output'),
    btnStopAudio: document.getElementById('btn-stop-audio'),
    btnLock: document.getElementById('btn-lock'),
    btnCompact: document.getElementById('btn-compact'),
    btnHide: document.getElementById('btn-hide'),
    lockBanner: document.getElementById('lock-banner'),
    lockHint: document.getElementById('lock-hint'),
    hudBody: document.getElementById('hud-body'),

    tabBtns: Array.from(document.querySelectorAll('.tab-btn')),
    tabPanels: {
      coach: document.getElementById('tab-coach'),
      meta: document.getElementById('tab-meta'),
      history: document.getElementById('tab-history'),
      settings: document.getElementById('tab-settings'),
    },
    metaPatchBadge: document.getElementById('meta-patch-badge'),
    historyCount: document.getElementById('history-count'),

    statusBanner: document.getElementById('status-banner'),
    statusSpinner: document.getElementById('status-spinner'),
    statusText: document.getElementById('status-text'),
    statusDetail: document.getElementById('status-detail'),

    programBBridgeCard: document.getElementById('programb-bridge-card'),
    programBStatusText: document.getElementById('programb-status-text'),
    programBLaunchMsg: document.getElementById('programb-launch-msg'),
    btnLaunchProgramB: document.getElementById('btn-launch-programb'),
    btnRefreshExtStatus: document.getElementById('btn-refresh-ext-status'),
    aliskaStatusCard: document.getElementById('aliska-status-card'),
    aliskaStatusText: document.getElementById('aliska-status-text'),
    aliskaSetupGuide: document.getElementById('aliska-setup-guide'),
    btnProbeAliska: document.getElementById('btn-probe-aliska'),
    btnOpenCapturesAliska: document.getElementById('btn-open-captures-aliska'),
    trashStatusCard: document.getElementById('trash-status-card'),
    btnOpenCapturesTrash: document.getElementById('btn-open-captures-trash'),
    antigravityBridgeCard: document.getElementById('antigravity-bridge-card'),
    agyStatusText: document.getElementById('agy-status-text'),
    agySetupGuide: document.getElementById('agy-setup-guide'),
    agyErrorMsg: document.getElementById('agy-error-msg'),
    agyQuickModel: document.getElementById('agy-quick-model'),
    btnOpenCaptures: document.getElementById('btn-open-captures'),
    btnRefreshAgy: document.getElementById('btn-refresh-agy'),
    btnInstallAgy: document.getElementById('btn-install-agy'),
    btnOpenCapturesInline: document.getElementById('btn-open-captures-inline'),
    btnOpenCapturesSettings: document.getElementById('btn-open-captures-settings'),
    savedCaptureRow: document.getElementById('saved-capture-row'),
    savedCapturePath: document.getElementById('saved-capture-path'),
    extractedTxtBox: document.getElementById('extracted-txt-box'),
    extractedTxtContent: document.getElementById('extracted-txt-content'),
    savedTxtPath: document.getElementById('saved-txt-path'),
    btnCopyExtractedTxt: document.getElementById('btn-copy-extracted-txt'),
    settingsAntigravityGroup: document.getElementById('settings-antigravity-group'),
    settingsProgramBGroup: document.getElementById('settings-programb-group'),
    settingsAliskaGroup: document.getElementById('settings-aliska-group'),
    cfgAutoSaveTxtRow: document.getElementById('cfg-auto-save-txt-row'),
    cfgGeminiNewChatRow: document.getElementById('cfg-gemini-new-chat-row'),
    cfgAgyModel: document.getElementById('cfg-agy-model'),
    cfgAgyPath: document.getElementById('cfg-agy-path'),
    cfgProgramBUrl: document.getElementById('cfg-programb-url'),
    cfgAliskaEndpoint: document.getElementById('cfg-aliska-endpoint'),
    cfgAliskaModel: document.getElementById('cfg-aliska-model'),
    cfgAutoSaveTxt: document.getElementById('cfg-auto-save-txt'),
    cfgAutoSaveCaptures: document.getElementById('cfg-auto-save-captures'),
    cfgCaptureDirLabel: document.getElementById('cfg-capture-dir-label'),
    engineHeroBadge: document.getElementById('engine-hero-badge'),
    emptyDesc: document.getElementById('empty-desc'),

    outputModeChips: Array.from(document.querySelectorAll('.mode-chip')),
    personaChips: Array.from(document.querySelectorAll('.persona-chip')),
    emptyState: document.getElementById('empty-state'),
    heroKeycap: document.getElementById('hero-keycap'),
    emptyTitle: document.getElementById('empty-title'),
    btnHeroCapture: document.getElementById('btn-hero-capture'),
    scCapture: document.getElementById('sc-capture'),
    scOutput: document.getElementById('sc-output'),
    scLock: document.getElementById('sc-lock'),
    scHide: document.getElementById('sc-hide'),

    adviceContainer: document.getElementById('advice-container'),
    urgencyBadge: document.getElementById('urgency-badge'),
    stageSummary: document.getElementById('stage-summary'),
    elapsedChip: document.getElementById('elapsed-chip'),
    turnBadge: document.getElementById('turn-badge'),
    btnResetMatch: document.getElementById('btn-reset-match'),
    adviceHeadline: document.getElementById('advice-headline'),
    actionList: document.getElementById('action-list'),
    equalizer: document.getElementById('equalizer'),
    ttsEngineBadge: document.getElementById('tts-engine-badge'),
    btnShowAsText: document.getElementById('btn-show-as-text'),
    btnReplayAudio: document.getElementById('btn-replay-audio'),
    btnStopAudioInline: document.getElementById('btn-stop-audio-inline'),
    spokenScript: document.getElementById('spoken-script'),
    subtitleActiveRow: document.getElementById('subtitle-active-row'),
    btnHideSubtitle: document.getElementById('btn-hide-subtitle'),
    captureSourceLabel: document.getElementById('capture-source-label'),
    captureThumbnail: document.getElementById('capture-thumbnail'),

    metaPatchTitle: document.getElementById('meta-patch-title'),
    metaPatchSub: document.getElementById('meta-patch-sub'),
    btnSyncMeta: document.getElementById('btn-sync-meta'),
    metaSourcePills: document.getElementById('meta-source-pills'),
    metaPatchNotesBox: document.getElementById('meta-patch-notes-box'),
    metaMidpatchTag: document.getElementById('meta-midpatch-tag'),
    metaPatchHighlights: document.getElementById('meta-patch-highlights'),
    metaCompsList: document.getElementById('meta-comps-list'),

    historyList: document.getElementById('history-list'),
    btnResetMatchHistory: document.getElementById('btn-reset-match-history'),

    hotkeyRecordBtns: Array.from(document.querySelectorAll('.hotkey-record-btn')),
    btnResetHotkeys: document.getElementById('btn-reset-hotkeys'),
    hotkeyFeedback: document.getElementById('hotkey-feedback'),

    cfgGeminiNewChat: document.getElementById('cfg-gemini-new-chat'),
    cfgOutputMode: document.getElementById('cfg-output-mode'),
    cfgPersona: document.getElementById('cfg-persona'),
    cfgTextPosition: document.getElementById('cfg-text-position'),
    cfgTextFontSize: document.getElementById('cfg-text-fontsize'),
    cfgTextDuration: document.getElementById('cfg-text-duration'),
    btnPreviewSubtitle: document.getElementById('btn-preview-subtitle'),
    btnPreviewVoice: document.getElementById('btn-preview-voice'),
    cfgTtsVolume: document.getElementById('cfg-tts-volume'),
    lblVolume: document.getElementById('lbl-volume'),
    cfgTtsSpeed: document.getElementById('cfg-tts-speed'),
    lblSpeed: document.getElementById('lbl-speed'),
    cfgCaptureMode: document.getElementById('cfg-capture-mode'),
    cfgOpacity: document.getElementById('cfg-opacity'),
    lblOpacity: document.getElementById('lbl-opacity'),
    cfgRememberContext: document.getElementById('cfg-remember-context'),
    cfgExcludeOverlay: document.getElementById('cfg-exclude-overlay'),
    cfgAutoInjectMeta: document.getElementById('cfg-auto-inject-meta'),
    cfgAutoSyncMeta: document.getElementById('cfg-auto-sync-meta'),
    cfgCustomNote: document.getElementById('cfg-custom-note'),
    btnSaveSettings: document.getElementById('btn-save-settings'),
    btnQuitApp: document.getElementById('btn-quit-app'),
    settingsSavedToast: document.getElementById('settings-saved-toast'),
    settingsAppVersion: document.getElementById('settings-app-version'),

    imageModal: document.getElementById('image-modal'),
    modalImage: document.getElementById('modal-image'),
  };

  function playCaptureCue() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const volume = Math.min(0.16, (state?.config?.ttsVolume ?? 0.9) * 0.14);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(988, now + 0.08);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
      osc.onended = () => ctx.close().catch(() => {});
    } catch {
      // ignore
    }
  }

  function setStatusDot(mode, tooltip) {
    el.statusDot.className = `status-dot ${mode}`;
    el.statusDot.title = tooltip;
  }

  function showStatusBanner(phase, message, detail) {
    if (phase === 'idle') {
      el.statusBanner.classList.add('hidden');
      if (isSpeakingNow) {
        setStatusDot('speaking', '훈수 음성 재생 중');
      } else {
        setStatusDot('idle', `대기 중 (${state?.config?.hotkeyCapture || 'F10'})`);
      }
      return;
    }

    el.statusBanner.classList.remove('hidden');
    const isErr = phase === 'error';
    el.statusBanner.classList.toggle('error', isErr);
    el.statusSpinner.classList.toggle('hidden', isErr || phase === 'speaking');
    el.statusText.textContent = message;

    if (detail) {
      el.statusDetail.textContent = detail;
      el.statusDetail.classList.remove('hidden');
    } else {
      el.statusDetail.classList.add('hidden');
    }

    setStatusDot(isErr ? 'error' : phase === 'speaking' ? 'speaking' : 'busy', message);
  }

  function setSpeakingUI(speaking) {
    el.equalizer.classList.toggle('playing', speaking);
    el.btnStopAudio.classList.toggle('hidden', !speaking && !state?.subtitleVisible);
    el.btnStopAudioInline.classList.toggle('hidden', !speaking);
    if (speaking) {
      setStatusDot('speaking', '훈수 음성 재생 중');
    } else if (el.statusBanner.classList.contains('hidden')) {
      setStatusDot('idle', `대기 중 (${state?.config?.hotkeyCapture || 'F10'})`);
    }
  }

  let isSpeakingNow = false;
  /** @type {string | null} */
  let queuedSpeechText = null;
  /** @type {SpeechSynthesisUtterance | null} */
  let activeUtterance = null;

  function stopAllAudio() {
    queuedSpeechText = null;
    isSpeakingNow = false;
    activeUtterance = null;
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeakingUI(false);
  }

  function pickKoreanSystemVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const koVoices = voices.filter((v) => /^ko/i.test(v.lang));
    if (koVoices.length === 0) return null;
    return koVoices.find((v) => /sunhi|injoon|heami|google/i.test(v.name)) || koVoices[0];
  }

  /**
   * Windows 한국어 TTS 낭독
   * - interrupt=false(자동 훈수 도착): 현재 재생 중인 음성을 절대 끊지 않고, 끝난 직후 이어서 재생
   * - interrupt=true(다시 듣기/미리듣기/기록 클릭): 즉시 현재 음성을 바꾸어 재생
   */
  function speakWithSystemTts(text, options = {}) {
    if (!('speechSynthesis' in window) || !text) {
      if (!isSpeakingNow) setSpeakingUI(false);
      return;
    }

    const interrupt = options.interrupt !== false;
    const currentlySpeaking =
      isSpeakingNow || window.speechSynthesis.speaking || window.speechSynthesis.pending;

    if (!interrupt && currentlySpeaking) {
      // 재생 중인 음성은 유지하고, 가장 최신 훈수만 끝나자마자 이어서 읽도록 대기열에 보관
      queuedSpeechText = text;
      return;
    }

    if (interrupt) {
      stopAllAudio();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ko-KR';
    utterance.volume = state?.config?.ttsVolume ?? 0.9;
    utterance.rate = state?.config?.ttsSpeed ?? 1.1;
    const voice = pickKoreanSystemVoice();
    if (voice) utterance.voice = voice;

    activeUtterance = utterance;
    isSpeakingNow = true;

    const handleDone = () => {
      if (activeUtterance !== utterance) return;
      activeUtterance = null;
      isSpeakingNow = false;
      if (queuedSpeechText) {
        const nextText = queuedSpeechText;
        queuedSpeechText = null;
        speakWithSystemTts(nextText, { interrupt: false });
      } else {
        setSpeakingUI(false);
      }
    };

    utterance.onstart = () => {
      if (activeUtterance !== utterance) return;
      isSpeakingNow = true;
      setSpeakingUI(true);
    };
    utterance.onend = handleDone;
    utterance.onerror = handleDone;

    setSpeakingUI(true);
    window.speechSynthesis.speak(utterance);
  }

  function switchTab(tabName) {
    el.tabBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    Object.entries(el.tabPanels).forEach(([key, panel]) => {
      panel.classList.toggle('active', key === tabName);
    });
  }

  /**
   * KeyboardEvent -> Electron GlobalShortcut Accelerator 문자열 변환
   */
  function keyboardEventToAccelerator(ev) {
    const code = ev.code;
    const key = ev.key;

    // 단독 수식키는 무시하고 조합 완료를 기다림
    if (['Control', 'Shift', 'Alt', 'Meta', 'OS'].includes(key)) {
      return null;
    }

    const parts = [];
    if (ev.ctrlKey) parts.push('CommandOrControl');
    if (ev.altKey) parts.push('Alt');
    if (ev.shiftKey) parts.push('Shift');

    let mainKey = '';
    if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) {
      mainKey = code;
    } else if (/^Key([A-Z])$/.test(code)) {
      mainKey = code.slice(3);
    } else if (/^Digit([0-9])$/.test(code)) {
      mainKey = code.slice(5);
    } else if (/^Numpad([0-9])$/.test(code)) {
      mainKey = `num${code.slice(6)}`;
    } else {
      const specialMap = {
        Backquote: '`',
        Minus: '-',
        Equal: '=',
        BracketLeft: '[',
        BracketRight: ']',
        Backslash: '\\',
        Semicolon: ';',
        Quote: "'",
        Comma: ',',
        Period: '.',
        Slash: '/',
        Space: 'Space',
        Tab: 'Tab',
        Insert: 'Insert',
        Delete: 'Delete',
        Home: 'Home',
        End: 'End',
        PageUp: 'PageUp',
        PageDown: 'PageDown',
        ArrowUp: 'Up',
        ArrowDown: 'Down',
        ArrowLeft: 'Left',
        ArrowRight: 'Right',
        Pause: 'Pause',
        ScrollLock: 'ScrollLock',
      };
      mainKey = specialMap[code] || '';
    }

    if (!mainKey) return null;
    parts.push(mainKey);
    return parts.join('+');
  }

  function stopHotkeyRecording() {
    recordingAction = null;
    el.hotkeyRecordBtns.forEach((btn) => {
      btn.classList.remove('recording');
      const action = btn.dataset.hotkeyAction;
      if (state?.config?.[action]) {
        btn.textContent = state.config[action];
      }
    });
  }

  function startHotkeyRecording(action) {
    stopHotkeyRecording();
    recordingAction = action;
    const targetBtn = el.hotkeyRecordBtns.find((b) => b.dataset.hotkeyAction === action);
    if (targetBtn) {
      targetBtn.classList.add('recording');
      targetBtn.textContent = '키 입력 대기...';
    }
    el.hotkeyFeedback.textContent =
      '원하는 키(예: F6, Insert, Alt+Q, Ctrl+Shift+A)를 누르세요. 취소하려면 ESC를 누르세요.';
    el.hotkeyFeedback.className = 'hotkey-feedback';
    el.hotkeyFeedback.classList.remove('hidden');
  }

  window.addEventListener(
    'keydown',
    async (ev) => {
      if (!recordingAction) return;
      ev.preventDefault();
      ev.stopPropagation();

      if (ev.key === 'Escape') {
        stopHotkeyRecording();
        el.hotkeyFeedback.textContent = '단축키 변경을 취소했습니다.';
        el.hotkeyFeedback.className = 'hotkey-feedback';
        return;
      }

      const acc = keyboardEventToAccelerator(ev);
      if (!acc) return;

      const action = recordingAction;
      stopHotkeyRecording();
      const res = await api.setHotkey(action, acc);
      applyStateSnapshot(res.snapshot);
      syncSettingsForm(res.snapshot.config);
      el.hotkeyFeedback.textContent = res.ok ? `✓ ${res.message}` : `✕ ${res.message}`;
      el.hotkeyFeedback.className = `hotkey-feedback ${res.ok ? 'ok' : 'err'}`;
      el.hotkeyFeedback.classList.remove('hidden');
    },
    true
  );

  function renderAdviceEntry(entry) {
    currentEntry = entry;
    el.emptyState.classList.add('hidden');
    el.adviceContainer.classList.remove('hidden');

    const urgencyMap = {
      high: { label: '🔥 긴급 행동', cls: 'high' },
      medium: { label: '⚡ 전략 추천', cls: 'medium' },
      low: { label: '🛡 운영 유지', cls: 'low' },
    };
    const u = urgencyMap[entry.advice.urgency] || urgencyMap.medium;
    el.urgencyBadge.textContent = u.label;
    el.urgencyBadge.className = `urgency-badge ${u.cls}`;

    el.stageSummary.textContent = entry.advice.stageSummary;
    el.stageSummary.title = entry.advice.stageSummary;
    el.elapsedChip.textContent = `${(entry.elapsedMs / 1000).toFixed(2)}초`;
    el.turnBadge.textContent = `${entry.engineLabel} · ${entry.turnCount}턴 · ${entry.timestamp}`;
    el.adviceHeadline.textContent = entry.advice.headline;

    el.actionList.innerHTML = '';
    entry.advice.actionItems.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = 'action-item';
      const num = document.createElement('span');
      num.className = 'action-num';
      num.textContent = String(index + 1);
      const span = document.createElement('span');
      span.textContent = item;
      li.appendChild(num);
      li.appendChild(span);
      el.actionList.appendChild(li);
    });

    el.spokenScript.textContent = entry.advice.spokenScript;
    el.ttsEngineBadge.textContent =
      entry.outputModeUsed === 'overlay_text'
        ? '💬 오버레이 텍스트'
        : entry.outputModeUsed === 'both'
        ? '🔊+💬 동시 출력'
        : '🔊 Windows 무료 음성';

    el.captureSourceLabel.textContent = entry.captureSourceName;
    el.captureThumbnail.src = entry.thumbnailDataUrl;

    if (entry.savedCapturePath) {
      el.savedCapturePath.textContent = `💾 저장됨: ${entry.savedCapturePath}`;
      el.savedCaptureRow.classList.remove('hidden');
    } else {
      el.savedCaptureRow.classList.add('hidden');
    }

    if (entry.extractedTxt) {
      el.extractedTxtContent.textContent = entry.extractedTxt;
      el.savedTxtPath.textContent = entry.savedTxtPath ? `💾 .txt: ${entry.savedTxtPath}` : '';
      el.extractedTxtBox.classList.remove('hidden');
    } else {
      el.extractedTxtBox.classList.add('hidden');
    }
  }

  function renderHistory(entries) {
    el.historyCount.textContent = String(entries.length);
    el.historyList.innerHTML = '';

    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-history';
      empty.textContent = `아직 훈수 기록이 없습니다. [${state?.config?.hotkeyCapture || 'F10'}] 키를 눌러 첫 분석을 시작해보세요.`;
      el.historyList.appendChild(empty);
      return;
    }

    entries.forEach((entry) => {
      const item = document.createElement('div');
      item.className = 'history-item';

      const thumb = document.createElement('img');
      thumb.className = 'history-thumb';
      thumb.src = entry.thumbnailDataUrl;
      thumb.alt = '캡처 썸네일';

      const content = document.createElement('div');
      content.className = 'history-content';

      const top = document.createElement('div');
      top.className = 'history-top';
      const timeSpan = document.createElement('span');
      timeSpan.textContent = `${entry.timestamp} · ${entry.turnCount}턴`;
      const durSpan = document.createElement('span');
      durSpan.textContent = `${(entry.elapsedMs / 1000).toFixed(2)}초`;
      top.appendChild(timeSpan);
      top.appendChild(durSpan);

      const headline = document.createElement('div');
      headline.className = 'history-headline';
      headline.textContent = entry.advice.headline;

      const stage = document.createElement('div');
      stage.className = 'history-stage';
      stage.textContent = entry.advice.stageSummary;

      content.appendChild(top);
      content.appendChild(headline);
      content.appendChild(stage);
      item.appendChild(thumb);
      item.appendChild(content);

      item.addEventListener('click', () => {
        renderAdviceEntry(entry);
        switchTab('coach');
        if (state?.config?.outputMode === 'overlay_text') {
          void api.showEntryAsOverlayText(entry);
        } else {
          speakWithSystemTts(entry.advice.spokenScript);
          if (state?.config?.outputMode === 'both') {
            void api.showEntryAsOverlayText(entry);
          }
        }
      });

      el.historyList.appendChild(item);
    });
  }

  function renderMetaSnapshot(meta) {
    currentMeta = meta;
    if (!meta) {
      el.metaPatchTitle.textContent = '최신 패치 메타 미연동';
      el.metaPatchSub.textContent = '동기화 버튼을 눌러 최신 패치 이후 통계를 불러오세요.';
      el.metaSourcePills.innerHTML = '';
      el.metaPatchNotesBox.classList.add('hidden');
      el.metaCompsList.innerHTML =
        '<div class="empty-history">최신 메타 데이터가 아직 없습니다. 상단 <strong>↻ 동기화</strong> 버튼을 눌러주세요.</div>';
      return;
    }

    const a = meta.anchor;
    const excludedTotal = (meta.sources || []).reduce((s, src) => s + (src.excludedStale || 0), 0);
    const updatedLabel = meta.generatedAt
      ? new Date(meta.generatedAt).toLocaleString('ko-KR', {
          month: 'numeric',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';

    el.metaPatchTitle.textContent = `패치 ${a.effectivePatch} · 세트 ${a.setNumber} (${a.setName})`;
    el.metaPatchSub.textContent = `${a.effectivePatchDate} 이후 데이터만 반영 · 구버전 ${excludedTotal}건 제외 · ${updatedLabel} 갱신`;

    el.metaSourcePills.innerHTML = '';
    (meta.sources || []).forEach((src) => {
      const span = document.createElement('span');
      const cls = src.status === 'ok' ? '' : src.status === 'error' ? 'err' : 'warn';
      span.className = `source-pill ${cls}`.trim();
      span.textContent =
        src.status === 'ok'
          ? `${src.sourceName} ✓ (${src.keptAfterFilter})`
          : `${src.sourceName} (${src.status})`;
      span.title = `${src.dataWindowLabel} | 채택 ${src.keptAfterFilter}건 / 구버전 제외 ${src.excludedStale}건`;
      el.metaSourcePills.appendChild(span);
    });

    const highlights = [
      ...(a.midPatchNotes || []).slice(0, 4).map((t) => `[${a.effectivePatch}] ${t}`),
      ...(a.patchHighlights?.traits || []).slice(0, 3),
      ...(a.patchHighlights?.champions || []).slice(0, 4),
    ];

    if (highlights.length > 0) {
      el.metaPatchNotesBox.classList.remove('hidden');
      el.metaMidpatchTag.textContent = `${a.effectivePatchDate} 기준`;
      el.metaPatchHighlights.innerHTML = '';
      highlights.forEach((h) => {
        const li = document.createElement('li');
        li.textContent = h;
        el.metaPatchHighlights.appendChild(li);
      });
    } else {
      el.metaPatchNotesBox.classList.add('hidden');
    }

    el.metaCompsList.innerHTML = '';
    const comps = (meta.consensusComps || []).slice(0, 14);
    comps.forEach((c) => {
      const card = document.createElement('div');
      card.className = 'meta-comp-card';

      const top = document.createElement('div');
      top.className = 'meta-comp-top';
      const tier = document.createElement('span');
      tier.className = `tier-tag ${c.tier}`;
      tier.textContent = c.tier;
      const name = document.createElement('span');
      name.className = 'meta-comp-name';
      name.textContent = c.name;
      const stat = document.createElement('span');
      stat.className = 'meta-comp-stat';
      stat.textContent =
        c.avgPlacement !== null
          ? `${c.avgPlacement}등${c.top4Rate !== null ? ` · 순방 ${c.top4Rate}%` : ''}`
          : `${c.sourceCount}개 사이트`;
      top.appendChild(tier);
      top.appendChild(name);
      top.appendChild(stat);
      card.appendChild(top);

      const sub = document.createElement('div');
      sub.className = 'meta-comp-sub';
      sub.innerHTML = `<span>${c.playstyle} · ${c.sources.join(', ')}</span><span>${
        c.sampleGames > 0 ? `${c.sampleGames.toLocaleString()}판` : ''
      }</span>`;
      card.appendChild(sub);

      const unitsDiv = document.createElement('div');
      unitsDiv.className = 'meta-comp-units';
      unitsDiv.textContent = `기물: ${(c.units || []).slice(0, 8).join(', ')}`;
      card.appendChild(unitsDiv);

      if (c.coreBuilds?.length) {
        const buildsDiv = document.createElement('div');
        buildsDiv.className = 'meta-comp-builds';
        buildsDiv.textContent = `핵심템: ${c.coreBuilds
          .slice(0, 2)
          .map((b) => `${b.champion}(${b.items.join('/')})`)
          .join(' · ')}`;
        card.appendChild(buildsDiv);
      }

      el.metaCompsList.appendChild(card);
    });
  }

  function syncSettingsForm(cfg) {
    el.hotkeyRecordBtns.forEach((btn) => {
      if (btn.classList.contains('recording')) return;
      const action = btn.dataset.hotkeyAction;
      btn.textContent = cfg[action] || '-';
    });

    el.cfgAgyModel.value = cfg.agyModel || 'gemini-helium-low';
    el.cfgAgyPath.value = cfg.agyPath || '';
    el.cfgProgramBUrl.value = cfg.programBUrl || 'http://127.0.0.1:51790';
    el.cfgAliskaEndpoint.value = cfg.aliskaEndpoint || 'http://127.0.0.1:11434';
    el.cfgAliskaModel.value = cfg.aliskaModel || 'qwen2.5vl:7b';
    el.cfgAutoSaveTxt.checked = cfg.autoSaveTxt !== false;
    el.cfgAutoSaveCaptures.checked = cfg.autoSaveCaptures !== false;
    el.cfgCaptureDirLabel.textContent = state?.captureSaveDir || 'Pictures\\TFT-Captures';
    el.cfgGeminiNewChat.checked = cfg.geminiNewChatOnReset !== false;
    el.cfgOutputMode.value = cfg.outputMode;
    el.cfgPersona.value = cfg.persona;
    el.cfgTextPosition.value = cfg.overlayTextPosition;
    el.cfgTextFontSize.value = cfg.overlayTextFontSize;
    el.cfgTextDuration.value = String(cfg.overlayTextDurationSec);

    const volPct = Math.round(cfg.ttsVolume * 100);
    el.cfgTtsVolume.value = String(volPct);
    el.lblVolume.textContent = `${volPct}%`;

    el.cfgTtsSpeed.value = String(cfg.ttsSpeed);
    el.lblSpeed.textContent = `${cfg.ttsSpeed.toFixed(2)}x`;

    const opPct = Math.round(cfg.overlayOpacity * 100);
    el.cfgOpacity.value = String(opPct);
    el.lblOpacity.textContent = `${opPct}%`;

    el.cfgCaptureMode.value = cfg.captureMode;
    el.cfgRememberContext.checked = cfg.rememberMatchContext;
    el.cfgExcludeOverlay.checked = cfg.excludeOverlayFromCapture;
    el.cfgAutoInjectMeta.checked = cfg.autoInjectLatestMeta !== false;
    el.cfgAutoSyncMeta.checked = cfg.autoSyncMetaOnStartup !== false;
    el.cfgCustomNote.value = cfg.customNote || '';
  }

  function applyStateSnapshot(snapshot) {
    state = snapshot;
    const cfg = snapshot.config;
    const flavor = snapshot.flavor;

    if (flavor) {
      if (el.brandEmblem) el.brandEmblem.textContent = flavor.emoji || '◆';
      if (el.brandTitle) el.brandTitle.textContent = flavor.displayNameKo || 'TFT 훈수';
      if (el.settingsAntigravityGroup) {
        el.settingsAntigravityGroup.classList.toggle('hidden', !flavor.usesAntigravityCli);
      }
      if (el.settingsProgramBGroup) el.settingsProgramBGroup.classList.toggle('hidden', !flavor.usesProgramB);
      if (el.settingsAliskaGroup) el.settingsAliskaGroup.classList.toggle('hidden', !flavor.usesAliskaVlm);
      if (el.cfgAutoSaveTxtRow) el.cfgAutoSaveTxtRow.classList.toggle('hidden', !flavor.usesProgramB);
      if (el.cfgGeminiNewChatRow) el.cfgGeminiNewChatRow.classList.toggle('hidden', !flavor.usesAntigravityCli);
    }

    if (snapshot.appVersion) {
      const verLabel = `v${snapshot.appVersion}`;
      const titleName = flavor?.displayNameKo || 'TFT AI 훈수 오버레이';
      if (el.appVersionPill) {
        el.appVersionPill.textContent = verLabel;
        el.appVersionPill.title = `${titleName} 버전 (${verLabel})`;
      }
      if (el.settingsAppVersion) {
        el.settingsAppVersion.textContent = `${flavor?.emoji || ''} ${titleName} ${verLabel}`.trim();
      }
      document.title = `${titleName} ${verLabel}`;
    }

    const metaSum = snapshot.metaSummary;
    if (metaSum?.loaded) {
      el.patchPill.textContent = metaSum.effectivePatch;
      el.patchPill.title = `패치 ${metaSum.effectivePatch} (${metaSum.effectivePatchDate} 이후 · ${metaSum.activeSources}/${metaSum.totalSources}개 사이트)`;
      el.patchPill.classList.remove('hidden');
      el.metaPatchBadge.textContent = metaSum.effectivePatch;
    } else {
      el.patchPill.classList.add('hidden');
      el.metaPatchBadge.textContent = metaSum?.syncing ? '...' : '-';
    }

    el.btnSyncMeta.disabled = Boolean(metaSum?.syncing);
    el.btnSyncMeta.textContent = metaSum?.syncing ? '동기화 중...' : '↻ 동기화';

    // 동적 단축키 표시 업데이트
    el.hotkeyPill.textContent = cfg.hotkeyCapture;
    el.hotkeyPill.title = snapshot.hotkeysRegistered?.capture
      ? `현재 캡처 단축키: [${cfg.hotkeyCapture}] (클릭하여 변경)`
      : `단축키 [${cfg.hotkeyCapture}] 등록 실패 — 클릭하여 다른 키로 변경하세요`;
    el.hotkeyPill.style.borderColor =
      snapshot.hotkeysRegistered && !snapshot.hotkeysRegistered.capture
        ? 'rgba(255, 92, 108, 0.7)'
        : '';

    el.heroKeycap.textContent = cfg.hotkeyCapture;
    el.emptyTitle.textContent = `인게임에서 [${cfg.hotkeyCapture}] 키를 눌러 훈수를 받으세요`;
    el.btnHeroCapture.textContent = `⚡ 지금 화면으로 바로 훈수 테스트 (${cfg.hotkeyCapture})`;
    el.scCapture.textContent = cfg.hotkeyCapture;
    el.scOutput.textContent = cfg.hotkeyToggleOutputMode;
    el.scLock.textContent = cfg.hotkeyToggleClickThrough;
    el.scHide.textContent = cfg.hotkeyToggleVisibility;
    el.lockHint.textContent = `${cfg.hotkeyToggleClickThrough} 해제 · ${cfg.hotkeyCapture} 훈수`;

    // 출력 모드 표시 업데이트
    el.btnToggleOutput.textContent =
      cfg.outputMode === 'overlay_text' ? '💬' : cfg.outputMode === 'both' ? '🔊+' : '🔊';
    el.btnToggleOutput.title = `출력 모드 전환 (${cfg.hotkeyToggleOutputMode}): 현재 ${
      cfg.outputMode === 'overlay_text'
        ? '오버레이 텍스트'
        : cfg.outputMode === 'both'
        ? '음성+텍스트 동시'
        : '음성 훈수'
    }`;

    const vm = flavor?.id || cfg.visionModel || 'orca';
    const usesProgramB = flavor ? flavor.usesProgramB : vm !== 'gemini_direct';
    const usesAgy = flavor ? flavor.usesAntigravityCli : vm === 'orca' || vm === 'gemini_direct';
    const usesAliska = flavor ? flavor.usesAliskaVlm : vm === 'aliska';
    const usesTrash = flavor ? flavor.usesHudOcr : vm === 'trash';

    el.programBBridgeCard.classList.toggle('hidden', !usesProgramB);
    const pb = snapshot.programBStatus;
    if (pb?.connected) {
      el.programBStatusText.textContent = `🟢 프로그램 ㄴ 연결됨 (v${pb.appVersion || '1.1.1'})`;
      el.programBStatusText.className = 'bridge-status-text ok';
      el.btnLaunchProgramB.classList.add('hidden');
    } else {
      el.programBStatusText.textContent = '🟠 프로그램 ㄴ 미실행 (켜면 자동 입력·훈수)';
      el.programBStatusText.className = 'bridge-status-text warn';
      el.btnLaunchProgramB.classList.remove('hidden');
    }

    el.antigravityBridgeCard.classList.toggle('hidden', !usesAgy);
    el.aliskaStatusCard.classList.toggle('hidden', !usesAliska);
    el.trashStatusCard.classList.toggle('hidden', !usesTrash);

    const al = snapshot.aliskaStatus;
    if (al?.connected) {
      el.aliskaStatusText.textContent = `🟢 알리스카 연결됨 (${al.selectedModel || cfg.aliskaModel})`;
      el.aliskaStatusText.className = 'bridge-status-text ok';
      el.aliskaSetupGuide.classList.add('hidden');
    } else {
      el.aliskaStatusText.textContent = '🟠 모델 알리스카: 로컬 VLM(Ollama/LM Studio) 미실행';
      el.aliskaStatusText.className = 'bridge-status-text warn';
      el.aliskaSetupGuide.classList.remove('hidden');
    }

    const agy = snapshot.antigravityStatus;
    if (el.agyQuickModel && cfg.agyModel) {
      el.agyQuickModel.value = cfg.agyModel;
    }
    if (agy?.installed && agy.loggedIn) {
      const acct = agy.accountEmail || 'Google OAuth';
      const stateTag = agy.sessionReady
        ? '상시 세션 대기'
        : agy.warmingUp
        ? '워밍업 중...'
        : '준비됨';
      el.agyStatusText.textContent = `🟢 Antigravity 직접 연결됨 (${acct} · ${stateTag})`;
      el.agyStatusText.className = 'bridge-status-text ok';
      el.agySetupGuide.classList.add('hidden');
      el.btnInstallAgy.classList.add('hidden');
    } else if (agy?.installed && !agy.loggedIn) {
      el.agyStatusText.textContent = '🟠 Antigravity 로그인 필요 (Antigravity 앱 또는 agy login)';
      el.agyStatusText.className = 'bridge-status-text warn';
      el.agyErrorMsg.textContent = agy.error || 'Antigravity 앱에 로그인하면 계정이 자동 공유됩니다.';
      el.agySetupGuide.classList.remove('hidden');
      el.btnInstallAgy.classList.add('hidden');
    } else {
      el.agyStatusText.textContent = '🟠 Antigravity CLI(agy) 설치 필요 (1회 원클릭)';
      el.agyStatusText.className = 'bridge-status-text warn';
      el.agyErrorMsg.textContent = agy?.error || '위 [⚡ agy 설치] 버튼을 누르면 자동 설치됩니다.';
      el.agySetupGuide.classList.remove('hidden');
      el.btnInstallAgy.classList.remove('hidden');
    }

    if (flavor) {
      el.engineHeroBadge.textContent = flavor.taglineKo;
      el.emptyDesc.textContent = flavor.emptyDescKo;
    }

    el.outputModeChips.forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.outputMode === cfg.outputMode);
    });

    el.subtitleActiveRow.classList.toggle('hidden', !snapshot.subtitleVisible);
    el.btnStopAudio.classList.toggle('hidden', !snapshot.subtitleVisible);

    el.shell.style.opacity = String(
      typeof snapshot.effectiveOpacity === 'number'
        ? snapshot.effectiveOpacity
        : cfg.overlayOpacity ?? 0.92
    );
    el.shell.classList.toggle('locked', snapshot.clickThrough);
    el.shell.classList.toggle('compact', snapshot.compact);
    el.hudBody.classList.toggle('hidden', snapshot.compact);
    el.lockBanner.classList.toggle('hidden', !snapshot.clickThrough || snapshot.compact);
    el.btnLock.textContent = snapshot.clickThrough ? '🔒' : '🔓';
    el.btnLock.classList.toggle('locked-active', snapshot.clickThrough);
    el.btnCompact.textContent = snapshot.compact ? '▴' : '▾';

    el.personaChips.forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.persona === cfg.persona);
    });

    if (!el.tabPanels.settings.classList.contains('active')) {
      syncSettingsForm(cfg);
    }

    renderHistory(snapshot.history || []);
  }

  // 이벤트 바인딩
  el.tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      stopHotkeyRecording();
      const target = btn.dataset.tab;
      if (target === 'settings' && state) {
        syncSettingsForm(state.config);
      }
      switchTab(target);
    });
  });

  // 상단 [F10] 뱃지나 홈 큰 키캡 클릭 시 바로 캡처 단축키 변경 진입
  const openCaptureHotkeyEditor = () => {
    if (state?.compact) {
      void api.setCompact(false);
    }
    if (state) syncSettingsForm(state.config);
    switchTab('settings');
    startHotkeyRecording('hotkeyCapture');
  };
  el.hotkeyPill.addEventListener('click', openCaptureHotkeyEditor);
  el.heroKeycap.addEventListener('click', openCaptureHotkeyEditor);

  el.hotkeyRecordBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.hotkeyAction;
      if (recordingAction === action) {
        stopHotkeyRecording();
      } else {
        startHotkeyRecording(action);
      }
    });
  });

  el.btnResetHotkeys.addEventListener('click', async () => {
    stopHotkeyRecording();
    const res = await api.resetHotkeys();
    applyStateSnapshot(res.snapshot);
    syncSettingsForm(res.snapshot.config);
    el.hotkeyFeedback.textContent = `✓ ${res.message}`;
    el.hotkeyFeedback.className = 'hotkey-feedback ok';
    el.hotkeyFeedback.classList.remove('hidden');
  });

  el.btnRefreshExtStatus.addEventListener('click', async () => {
    const refreshed = await api.refreshExternalStatus();
    applyStateSnapshot(refreshed);
  });

  el.btnProbeAliska.addEventListener('click', async () => {
    const refreshed = await api.refreshExternalStatus();
    applyStateSnapshot(refreshed);
  });

  el.btnLaunchProgramB.addEventListener('click', async () => {
    const res = await api.launchProgramB();
    el.programBLaunchMsg.textContent = res.message;
    el.programBLaunchMsg.classList.remove('hidden');
    setTimeout(() => el.programBLaunchMsg.classList.add('hidden'), 4000);
  });

  el.btnCopyExtractedTxt.addEventListener('click', async () => {
    if (!currentEntry?.extractedTxt) return;
    await api.copyTextToClipboard(currentEntry.extractedTxt);
    el.btnCopyExtractedTxt.textContent = '✓ 복사됨';
    setTimeout(() => {
      el.btnCopyExtractedTxt.textContent = '📋 복사';
    }, 1500);
  });

  el.btnOpenCaptures.addEventListener('click', () => void api.openCaptureFolder());
  el.btnOpenCapturesAliska.addEventListener('click', () => void api.openCaptureFolder());
  el.btnOpenCapturesTrash.addEventListener('click', () => void api.openCaptureFolder());
  el.btnOpenCapturesInline.addEventListener('click', () => void api.openCaptureFolder());
  el.btnOpenCapturesSettings.addEventListener('click', () => void api.openCaptureFolder());

  el.btnRefreshAgy.addEventListener('click', async () => {
    el.btnRefreshAgy.disabled = true;
    el.btnRefreshAgy.textContent = '연결 중...';
    try {
      const refreshed = await api.refreshAntigravityStatus();
      applyStateSnapshot(refreshed);
    } finally {
      el.btnRefreshAgy.disabled = false;
      el.btnRefreshAgy.textContent = '↻ 재연결';
    }
  });

  el.btnInstallAgy.addEventListener('click', async () => {
    el.btnInstallAgy.disabled = true;
    el.btnInstallAgy.textContent = '설치 중...';
    showStatusBanner('analyzing', '공식 Antigravity CLI(agy) 자동 설치 중...');
    try {
      const res = await api.installAgyCli();
      applyStateSnapshot(res.snapshot);
      showStatusBanner(res.ok ? 'idle' : 'error', res.message);
    } finally {
      el.btnInstallAgy.disabled = false;
      el.btnInstallAgy.textContent = '⚡ agy 설치';
    }
  });

  el.agyQuickModel.addEventListener('change', async () => {
    const updated = await api.setAgyModel(el.agyQuickModel.value);
    applyStateSnapshot(updated);
  });

  // 출력 모드 전환 (음성 ↔ 오버레이 텍스트 ↔ 동시)
  el.outputModeChips.forEach((chip) => {
    chip.addEventListener('click', async () => {
      const mode = chip.dataset.outputMode;
      const updated = await api.setOutputMode(mode);
      applyStateSnapshot(updated);
      if (mode === 'voice' && currentEntry) {
        speakWithSystemTts(currentEntry.advice.spokenScript);
      } else if (mode === 'both' && currentEntry) {
        speakWithSystemTts(currentEntry.advice.spokenScript);
      }
    });
  });

  el.btnToggleOutput.addEventListener('click', async () => {
    const cur = state?.config?.outputMode || 'voice';
    const next = cur === 'voice' ? 'overlay_text' : cur === 'overlay_text' ? 'both' : 'voice';
    const updated = await api.setOutputMode(next);
    applyStateSnapshot(updated);
  });

  el.btnShowAsText.addEventListener('click', () => {
    if (!currentEntry) return;
    stopAllAudio();
    void api.showEntryAsOverlayText(currentEntry);
  });

  el.btnHideSubtitle.addEventListener('click', () => {
    void api.hideOverlayText();
  });

  el.btnCapture.addEventListener('click', () => void api.triggerCapture());
  el.btnHeroCapture.addEventListener('click', () => void api.triggerCapture());

  el.btnStopAudio.addEventListener('click', () => {
    stopAllAudio();
    void api.hideOverlayText();
  });
  el.btnStopAudioInline.addEventListener('click', () => stopAllAudio());

  el.btnReplayAudio.addEventListener('click', () => {
    if (!currentEntry) return;
    speakWithSystemTts(currentEntry.advice.spokenScript);
  });

  el.btnLock.addEventListener('click', () => void api.toggleClickThrough());
  el.btnCompact.addEventListener('click', () => void api.setCompact(!state?.compact));
  el.btnHide.addEventListener('click', () => void api.hideOverlay());

  el.personaChips.forEach((chip) => {
    chip.addEventListener('click', async () => {
      const updated = await api.updateConfig({ persona: chip.dataset.persona });
      applyStateSnapshot(updated);
    });
  });

  const handleResetMatch = async () => {
    const updated = await api.resetMatchContext();
    applyStateSnapshot(updated);
    showStatusBanner('idle', '');
  };
  el.btnResetMatch.addEventListener('click', () => void handleResetMatch());
  el.btnResetMatchHistory.addEventListener('click', () => void handleResetMatch());

  // 설정 폼 슬라이더 및 버튼
  el.cfgTtsVolume.addEventListener('input', () => {
    el.lblVolume.textContent = `${el.cfgTtsVolume.value}%`;
  });
  el.cfgTtsSpeed.addEventListener('input', () => {
    el.lblSpeed.textContent = `${Number(el.cfgTtsSpeed.value).toFixed(2)}x`;
  });
  el.cfgOpacity.addEventListener('input', () => {
    el.lblOpacity.textContent = `${el.cfgOpacity.value}%`;
  });

  function collectSettingsFromForm() {
    return {
      agyModel: el.cfgAgyModel.value,
      agyPath: el.cfgAgyPath.value.trim(),
      programBUrl: el.cfgProgramBUrl.value.trim(),
      aliskaEndpoint: el.cfgAliskaEndpoint.value.trim(),
      aliskaModel: el.cfgAliskaModel.value.trim(),
      autoSaveTxt: el.cfgAutoSaveTxt.checked,
      autoSaveCaptures: el.cfgAutoSaveCaptures.checked,
      geminiNewChatOnReset: el.cfgGeminiNewChat.checked,
      outputMode: el.cfgOutputMode.value,
      persona: el.cfgPersona.value,
      overlayTextPosition: el.cfgTextPosition.value,
      overlayTextFontSize: el.cfgTextFontSize.value,
      overlayTextDurationSec: Number(el.cfgTextDuration.value),
      ttsVolume: Number(el.cfgTtsVolume.value) / 100,
      ttsSpeed: Number(el.cfgTtsSpeed.value),
      overlayOpacity: Number(el.cfgOpacity.value) / 100,
      captureMode: el.cfgCaptureMode.value,
      rememberMatchContext: el.cfgRememberContext.checked,
      excludeOverlayFromCapture: el.cfgExcludeOverlay.checked,
      autoInjectLatestMeta: el.cfgAutoInjectMeta.checked,
      autoSyncMetaOnStartup: el.cfgAutoSyncMeta.checked,
      customNote: el.cfgCustomNote.value.trim(),
    };
  }

  el.btnSaveSettings.addEventListener('click', async () => {
    const updated = await api.updateConfig(collectSettingsFromForm());
    applyStateSnapshot(updated);
    el.settingsSavedToast.classList.remove('hidden');
    setTimeout(() => el.settingsSavedToast.classList.add('hidden'), 1800);
  });

  el.btnPreviewSubtitle.addEventListener('click', async () => {
    const updated = await api.updateConfig(collectSettingsFromForm());
    applyStateSnapshot(updated);
    await api.previewOverlayText();
  });

  el.btnPreviewVoice.addEventListener('click', async () => {
    const updated = await api.updateConfig(collectSettingsFromForm());
    applyStateSnapshot(updated);
    const sample =
      updated.config.persona === 'spicy'
        ? '자 지금 48골드인데 딱 2골드만 채우면 50이자입니다! 대기석 정리하고 전쟁기계 애쉬로 가세요!'
        : updated.config.persona === 'pro'
        ? '삼 다시 이 스테이지 브리핑입니다. 오십 골드 이자 확보 후 칠 레벨 전환을 권장합니다.'
        : '좋아요! 지금 이자 관리가 아주 깔끔하니까 다음 라운드에 레벨업 각을 봐주세요!';
    speakWithSystemTts(sample);
  });

  el.btnSyncMeta.addEventListener('click', async () => {
    el.btnSyncMeta.disabled = true;
    el.btnSyncMeta.textContent = '동기화 중...';
    const res = await api.syncLatestMeta();
    if (res?.snapshot) {
      renderMetaSnapshot(res.snapshot);
    } else if (res?.error) {
      el.metaPatchSub.textContent = `동기화 실패: ${res.error}`;
    }
    el.btnSyncMeta.disabled = false;
    el.btnSyncMeta.textContent = '↻ 동기화';
  });

  el.btnQuitApp.addEventListener('click', () => void api.quitApp());

  el.captureThumbnail.addEventListener('click', () => {
    if (!el.captureThumbnail.src) return;
    el.modalImage.src = el.captureThumbnail.src;
    el.imageModal.classList.remove('hidden');
  });
  el.imageModal.addEventListener('click', () => el.imageModal.classList.add('hidden'));

  // 메인 프로세스 IPC 이벤트 구독
  api.onStatus((event) => {
    if (event.phase === 'capturing') {
      playCaptureCue();
      if (state?.config?.outputMode !== 'overlay_text') {
        switchTab('coach');
      }
    }
    showStatusBanner(event.phase, event.message, event.detail);
  });

  api.onCoachingResult((entry) => {
    showStatusBanner('idle', '');
    renderAdviceEntry(entry);
    if (entry.audio?.engine === 'system' && entry.outputModeUsed !== 'overlay_text') {
      // 이전 훈수 음성이 아직 재생 중이면 끊지 않고 끝난 직후 이어서 낭독
      speakWithSystemTts(entry.advice.spokenScript, { interrupt: false });
    }
  });

  api.onStateChanged((snapshot) => applyStateSnapshot(snapshot));
  api.onMetaUpdated((meta) => renderMetaSnapshot(meta));
  api.onStopSpeech(() => stopAllAudio());

  if ('speechSynthesis' in window) {
    window.speechSynthesis.getVoices();
  }

  void Promise.all([api.getState(), api.getMetaSnapshot()]).then(([snapshot, meta]) => {
    applyStateSnapshot(snapshot);
    syncSettingsForm(snapshot.config);
    renderMetaSnapshot(meta);
  });
})();
