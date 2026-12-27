import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const { ConfigStore, sanitizeConfig, normalizeAccelerator, DEFAULT_CONFIG } = require('../dist/main/configStore.js');
const { decomposeHangul, jamoSimilarity, matchDictionaryTerms } = require('../dist/main/localOcr.js');
const { extractTelemetryFromOcr, buildLocalAdviceFromTelemetry, LocalTftCoach } = require('../dist/main/localCoach.js');
const { checkPostPatchFreshness, computePostPatchWindowDays, isPatchAtLeast, mergeMultiSourceComps } = require('../dist/main/metaFilter.js');
const { encodeRgbaToPng } = require('../dist/main/trayIcon.js');
const {
  loadSet19Intel,
  detectGalaxyFromLines,
  detectArtifactsFromLines,
  detectEmblemsFromLines,
  narrowCollabGroups,
  computeGalaxyCompAdjustment,
  findKrHighValueShopHits,
  getSimBestItemsForCarry,
} = require('../dist/main/set19Intel.js');
const { isTftGameWindowTitle, saveLosslessCapturePng } = require('../dist/main/screenCapture.js');
const {
  GeminiWebBridge,
  buildGeminiCoachPrompt,
  parseGeminiCoachingReply,
} = require('../dist/main/geminiBridge.js');

test('sanitizeConfig는 무API 설정·출력 모드·사용자 지정 단축키를 안전하게 검증한다', () => {
  const sanitized = sanitizeConfig({
    persona: 'invalid',
    outputMode: 'overlay_text',
    overlayTextPosition: 'bottom',
    overlayTextFontSize: 'xlarge',
    overlayTextDurationSec: 25,
    hotkeyCapture: 'Alt+Q',
    hotkeyToggleOutputMode: 'F6',
    ttsVolume: 5,
    ttsSpeed: 0.1,
    overlayOpacity: 0.05,
  });

  assert.equal(sanitized.persona, DEFAULT_CONFIG.persona);
  assert.equal(sanitized.outputMode, 'overlay_text');
  assert.equal(sanitized.overlayTextPosition, 'bottom');
  assert.equal(sanitized.overlayTextFontSize, 'xlarge');
  assert.equal(sanitized.overlayTextDurationSec, 25);
  assert.equal(sanitized.hotkeyCapture, 'Alt+Q');
  assert.equal(sanitized.hotkeyToggleOutputMode, 'F6');
  assert.equal(sanitized.ttsVolume, 1);
  assert.equal(sanitized.ttsSpeed, 0.75);
  assert.equal(sanitized.overlayOpacity, 0.35);
  assert.equal(normalizeAccelerator('잘못된키$$$', 'F10'), 'F10');
});

test('ConfigStore는 변경된 단축키와 출력 모드를 디스크에 영구 저장·복원한다', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tft-overlay-cfg-'));
  try {
    const store1 = new ConfigStore(tempDir);
    store1.update({
      persona: 'challenger',
      outputMode: 'both',
      hotkeyCapture: 'Insert',
      overlayOpacity: 0.85,
    });

    const store2 = new ConfigStore(tempDir);
    const loaded = store2.get();
    assert.equal(loaded.persona, 'challenger');
    assert.equal(loaded.outputMode, 'both');
    assert.equal(loaded.hotkeyCapture, 'Insert');
    assert.equal(loaded.overlayOpacity, 0.85);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('한글 자모 분해 퍼지 매칭은 Windows OCR 오인식(에니/물루/타력/이l쉬)을 정확히 복원한다', () => {
  assert.ok(decomposeHangul('애쉬').length > 0);
  assert.ok(jamoSimilarity('에니', '애니') >= 0.75);
  assert.ok(jamoSimilarity('물루', '룰루') >= 0.75);
  assert.ok(jamoSimilarity('타력', '타릭') >= 0.75);

  const matched = matchDictionaryTerms(
    ['이l쉬', '에니', '물루', '타력', '자크'],
    ['애쉬', '애니', '룰루', '타릭', '자크', '모데카이저', '키아나']
  );

  assert.ok(matched.includes('애쉬'));
  assert.ok(matched.includes('애니'));
  assert.ok(matched.includes('룰루'));
  assert.ok(matched.includes('타릭'));
  assert.ok(matched.includes('자크'));
});

test('extractTelemetryFromOcr 및 buildLocalAdviceFromTelemetry는 19.2b 메타와 골드/이자/상점 기반으로 실전 훈수를 생성한다', () => {
  const mockOcr = {
    width: 1280,
    height: 720,
    language: 'ko',
    fullText: '3-2 전쟁기계 4 무법자 2 레벨 6 48 애쉬 애니 룰루 타릭 자크',
    elapsedMs: 420,
    lines: [
      { text: '3-2', nx: 0.46, ny: 0.02, nw: 0.05, nh: 0.03 },
      { text: '전쟁기계 4', nx: 0.02, ny: 0.25, nw: 0.08, nh: 0.03 },
      { text: '레벨 6', nx: 0.09, ny: 0.85, nw: 0.05, nh: 0.03 },
      { text: '48', nx: 0.49, ny: 0.81, nw: 0.03, nh: 0.03 },
      { text: '이l쉬 에니 물루 타력 자크', nx: 0.26, ny: 0.9, nw: 0.3, nh: 0.03 },
    ],
  };

  const mockMeta = {
    generatedAt: '2026-12-27T00:00:00Z',
    anchor: {
      setNumber: 19,
      setName: '프리즘 투어',
      basePatch: '19.2',
      basePatchDate: '2026-12-15',
      effectivePatch: '19.2b',
      effectivePatchDate: '2026-12-18',
      midPatchNotes: ['Annie Shield: 325/375/525 AP → 300/350/475 AP'],
      patchHighlights: { traits: [], champions: [], itemsAndAugments: [], systemChanges: [] },
      sourceUrl: '',
    },
    sources: [],
    consensusComps: [
      {
        id: 'comp-1',
        name: '전쟁기계 애쉬',
        tier: 'S',
        sources: ['OP.GG', 'MetaTFT', 'LoLCHESS'],
        sourceCount: 3,
        avgPlacement: 4.09,
        top4Rate: 59.4,
        winRate: 10.7,
        sampleGames: 200000,
        playstyle: '리롤',
        units: ['애쉬', '애니', '룰루', '타릭', '자크'],
        traits: ['전쟁기계'],
        coreBuilds: [
          { champion: '애쉬', items: ['무한의 대검', '최후의 속삭임', '죽음의 검'] },
          { champion: '애니', items: ['가고일 돌갑옷', '크라운가드'] },
        ],
        augments: [],
        postPatchVerified: true,
      },
    ],
    topUnits: [],
    topItems: [],
    topTraits: [],
    coachPromptContext: '',
  };

  const tel = extractTelemetryFromOcr(mockOcr, 'League of Legends (TM) Client', mockMeta, null);
  assert.equal(tel.isLikelyTft, true);
  assert.equal(tel.stage, '3-2');
  assert.equal(tel.level, 6);
  assert.equal(tel.gold, 48);
  assert.ok(tel.activeTraits.includes('전쟁기계'));
  assert.ok(tel.shopChampions.includes('애쉬'));

  const advice = buildLocalAdviceFromTelemetry(
    tel,
    sanitizeConfig({ persona: 'spicy', autoInjectLatestMeta: true }),
    mockMeta,
    null,
    'League of Legends (TM) Client'
  );
  assert.equal(advice.urgency, 'high');
  assert.ok(advice.headline.includes('50'));
  assert.ok(advice.actionItems.some((a) => a.includes('전쟁기계 애쉬')));
  assert.ok(advice.actionItems.some((a) => a.includes('애니 보호막')));
  assert.ok(advice.spokenScript.length > 20);
});

test('LocalTftCoach는 API 호출 없이 연속 턴 기억(골드 감소 감지)을 유지한다', async () => {
  let callIdx = 0;
  const fakeOcr = async () => {
    callIdx++;
    return {
      width: 1280,
      height: 720,
      language: 'ko',
      fullText: callIdx === 1 ? '3-2 레벨 6 54골드 전쟁기계' : '3-5 레벨 6 24골드 전쟁기계',
      elapsedMs: 120,
      lines: [
        { text: callIdx === 1 ? '3-2' : '3-5', nx: 0.48, ny: 0.02, nw: 0.04, nh: 0.03 },
        { text: '전쟁기계 4', nx: 0.02, ny: 0.25, nw: 0.08, nh: 0.03 },
        { text: '레벨 6', nx: 0.09, ny: 0.85, nw: 0.05, nh: 0.03 },
        { text: callIdx === 1 ? '54' : '24', nx: 0.49, ny: 0.81, nw: 0.03, nh: 0.03 },
      ],
    };
  };

  const coach = new LocalTftCoach(fakeOcr);
  const cfg = sanitizeConfig({ rememberMatchContext: true });
  const t1 = await coach.analyzeScreenshot(Buffer.from(''), 'TFT', cfg, '.', null, null);
  const t2 = await coach.analyzeScreenshot(Buffer.from(''), 'TFT', cfg, '.', null, null);

  assert.equal(t1.turnCount, 1);
  assert.equal(t2.turnCount, 2);
  assert.ok(t2.advice.spokenScript.includes('30골드'));
});

test('checkPostPatchFreshness는 최신 패치(19.2b) 이전 버전과 이전 날짜 데이터를 엄격하게 제외한다', () => {
  const anchor = {
    basePatch: '19.2',
    basePatchDate: '2026-12-15',
    effectivePatch: '19.2b',
    effectivePatchDate: '2026-12-18',
  };

  assert.equal(isPatchAtLeast('19.2b', '19.2'), true);
  assert.equal(isPatchAtLeast('19.1', '19.2'), false);
  assert.equal(checkPostPatchFreshness({ patchVersion: '19.1', updatedAt: '2026-12-20' }, anchor).keep, false);
  assert.equal(checkPostPatchFreshness({ patchVersion: '19.2', updatedAt: '2026-12-16' }, anchor).keep, false);
  assert.equal(checkPostPatchFreshness({ patchVersion: '19.2b', updatedAt: '2026-12-17' }, anchor).keep, false);
  assert.equal(checkPostPatchFreshness({ patchVersion: '19.2b', updatedAt: '2026-12-20' }, anchor).keep, true);
  assert.equal(computePostPatchWindowDays('2026-12-18', new Date('2026-12-27T12:00:00Z')), 7);
});

test('mergeMultiSourceComps는 여러 통계 사이트의 동일 조합을 병합하고 가중 평균 순위를 계산한다', () => {
  const merged = mergeMultiSourceComps([
    {
      sourceName: 'OP.GG',
      name: '안무가 모데카이저',
      tier: 'S',
      avgPlacement: 3.93,
      top4Rate: 60.4,
      winRate: 15.7,
      sampleGames: 60000,
      units: ['모데카이저', '요릭', '가렌', '멜', '카서스', '렐', '비에고'],
      traits: ['안무가'],
      coreBuilds: [{ champion: '모데카이저', items: ['구인수의 격노검', '밤의 끝자락', '피바라기'] }],
      augments: [],
    },
    {
      sourceName: 'MetaTFT',
      name: '펜타킬 모데카이저',
      avgPlacement: 4.13,
      top4Rate: 56.4,
      winRate: 14.9,
      sampleGames: 60000,
      units: ['모데카이저', '요릭', '가렌', '멜', '카서스', '올라프'],
      traits: ['펜타킬'],
      coreBuilds: [],
      augments: [],
    },
  ]);

  assert.equal(merged.length, 1);
  assert.equal(merged[0].name, '안무가 모데카이저');
  assert.equal(merged[0].sourceCount, 2);
  assert.equal(merged[0].avgPlacement, 4.03);
});

test('encodeRgbaToPng는 유효한 PNG 바이너리 시그니처를 생성한다', () => {
  const rgba = new Uint8Array(4 * 4 * 4).fill(255);
  const png = encodeRgbaToPng(4, 4, rgba);
  assert.equal(png[0], 137);
  assert.equal(png[1], 80);
  assert.equal(png[2], 78);
  assert.equal(png[3], 71);
});


test('set19-intel.json은 Riot DDragon 공식 한국어로 콜라보 40세트·은하계 25종·유물 32종·KR챌린저·시뮬DPS를 로드한다', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const intel = loadSet19Intel(root);
  assert.ok(intel, 'set19-intel.json 로드 실패');
  assert.equal(intel.setNumber, 19);
  assert.equal(intel.collabGroups.length, 40);
  assert.equal(intel.galaxies.length, 25);
  assert.equal(intel.artifacts.length, 32);
  assert.ok(Object.keys(intel.krChallenger.units).length >= 90);
  assert.ok(Object.keys(intel.simBestItems).length >= 50);

  // 은하계·유물·상징·콜라보 확정 추론 검증
  const galaxy = detectGalaxyFromLines(['4-2 레벨업 할인'], intel);
  assert.equal(galaxy?.nameKo, '레벨업 할인');
  assert.ok(galaxy?.favoredStyles.includes('fast-8'));

  const artifacts = detectArtifactsFromLines(['거대한 히드라', '도박꾼의 칼날'], intel);
  assert.ok(artifacts.some((a) => a.nameKo === '거대한 히드라' && a.tier === 'S'));

  const emblems = detectEmblemsFromLines(['매니저 상징'], intel);
  assert.ok(emblems.some((e) => e.nameKo === '매니저 상징' && e.avgPlacement < 3.2));

  // 콜라보 #1 (타릭, 카밀, 이즈리얼, 세나, 티버, 문도 박사) 좁히기 검증
  const collab = narrowCollabGroups(['타릭', '카밀', '이즈리얼'], ['콜라보'], intel);
  assert.ok(collab);
  assert.equal(collab.matchedGroupCount, 1);
  assert.ok(collab.remainingChampions.includes('세나'));

  // KR 챌린저 고밸류 기물 및 19.2b DPS 시뮬레이션 조회
  const elites = findKrHighValueShopHits(['라칸', '스미치', '가렌'], intel);
  assert.ok(elites.some((e) => e.nameKo === '라칸'));
  const jinxSim = getSimBestItemsForCarry('징크스', intel);
  assert.ok(jinxSim && jinxSim.bestItemsTank.length === 3);

  // 은하계 가중치 검증
  const adj = computeGalaxyCompAdjustment(
    {
      id: 'c', name: '고풍 95 밸류', tier: 'S', sources: [], sourceCount: 1,
      avgPlacement: 4.1, top4Rate: 58, winRate: 18, sampleGames: 1000,
      playstyle: '패스트 9', units: ['자야', '리 신'], traits: ['고풍'],
      coreBuilds: [], augments: [], postPatchVerified: true,
    },
    galaxy
  );
  assert.ok(adj.delta >= 1.5);
});

test('HUD-ROI 태그 OCR과 세트 19 인텔리전스 통합 시 은하계·유물·상징·콜라보·KR챌린저·시뮬3신기 훈수를 생성한다', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const intel = loadSet19Intel(root);

  const mockRoiOcr = {
    width: 1920,
    height: 1080,
    language: 'ko',
    ocrMode: 'hud_roi',
    fullText: '4-2 레벨업 할인 콜라보 3 Ionic Spark 5 레벨 8 54 타릭 카밀 이즈리얼 라칸 징크스 거대한 히드라 매니저 상징',
    elapsedMs: 280,
    lines: [
      { text: '4-2 레벨업 할인', nx: 0.42, ny: 0.03, nw: 0.16, nh: 0.03, roi: 'topBar' },
      { text: '콜라보 3 Ionic Spark 5', nx: 0.02, ny: 0.25, nw: 0.12, nh: 0.03, roi: 'leftTraits' },
      { text: '레벨 8', nx: 0.08, ny: 0.85, nw: 0.05, nh: 0.03, roi: 'bottomLeft' },
      { text: '54', nx: 0.49, ny: 0.81, nw: 0.03, nh: 0.03, roi: 'bottomGold' },
      { text: '타릭 카밀 이즈리얼 라칸 징크스', nx: 0.22, ny: 0.91, nw: 0.52, nh: 0.03, roi: 'bottomShop' },
      { text: '거대한 히드라 매니저 상징', nx: 0.35, ny: 0.42, nw: 0.25, nh: 0.04, roi: 'centerModal' },
    ],
  };

  const mockMeta = {
    generatedAt: '2026-12-27T00:00:00Z',
    anchor: {
      setNumber: 19, setName: '프리즘 투어', basePatch: '19.2', basePatchDate: '2026-12-15',
      effectivePatch: '19.2b', effectivePatchDate: '2026-12-18', midPatchNotes: [],
      patchHighlights: { traits: [], champions: [], itemsAndAugments: [], systemChanges: [] },
      sourceUrl: '',
    },
    sources: [],
    consensusComps: [
      {
        id: 'ionic-jinx', name: '7 Ionic Spark 징크스', tier: 'S', sources: ['MetaTFT', 'OP.GG'],
        sourceCount: 2, avgPlacement: 4.12, top4Rate: 56.8, winRate: 14.3, sampleGames: 12000,
        playstyle: '패스트 8', units: ['징크스', '쉬바나', '그웬', '멜', '애니'],
        traits: ['Ionic Spark'],
        coreBuilds: [{ champion: '징크스', items: ['구인수의 격노검', '무한의 대검', '최후의 속삭임'] }],
        augments: [], postPatchVerified: true,
      },
    ],
    topUnits: [], topItems: [], topTraits: [], coachPromptContext: '',
  };

  const tel = extractTelemetryFromOcr(
    mockRoiOcr,
    'Teamfight Tactics (TFTClient-Win64-Shipping.exe)',
    mockMeta,
    null,
    intel,
    'tft_window'
  );
  assert.equal(tel.isLikelyTft, true);
  assert.equal(tel.ocrMode, 'hud_roi');
  assert.equal(tel.captureTargetKind, 'tft_window');
  assert.equal(tel.detectedGalaxy, '레벨업 할인');
  assert.ok(tel.detectedArtifacts?.includes('거대한 히드라'));
  assert.ok(tel.detectedEmblems?.includes('매니저 상징'));
  assert.ok(tel.collabMatchSummary?.includes('확정'));

  const advice = buildLocalAdviceFromTelemetry(
    tel,
    sanitizeConfig({ persona: 'challenger', autoInjectLatestMeta: true }),
    mockMeta,
    null,
    'Teamfight Tactics (TFTClient-Win64-Shipping.exe)',
    intel
  );
  assert.ok(advice.stageSummary.includes('은하계: 레벨업 할인'));
  assert.ok(advice.actionItems.some((a) => a.includes('거대한 히드라')));
  assert.ok(advice.actionItems.some((a) => a.includes('매니저 상징')));
  assert.ok(advice.actionItems.some((a) => a.includes('콜라보 #1 확정')));
});

test('isTftGameWindowTitle는 Unreal Engine TFTClient와 공식 창 제목을 정확히 구분한다', () => {
  assert.equal(isTftGameWindowTitle('TFTClient-Win64-Shipping'), true);
  assert.equal(isTftGameWindowTitle('Teamfight Tactics'), true);
  assert.equal(isTftGameWindowTitle('전략적 팀 전투'), true);
  assert.equal(isTftGameWindowTitle('League of Legends (TM) Client'), true);
  assert.equal(isTftGameWindowTitle('Riot Client'), false);
  assert.equal(isTftGameWindowTitle('TFT AI 훈수 오버레이'), false);
});


test('buildGeminiCoachPrompt 및 parseGeminiCoachingReply는 태그형·자유형 Gemini 응답을 정확히 음성/자막 훈수로 변환한다', () => {
  const cfg = sanitizeConfig({ coachEngine: 'gemini_app', persona: 'spicy', customNote: '초반 연승 위주' });
  const prompt1 = buildGeminiCoachPrompt(cfg, null, null, { turnCount: 0, startNewChat: true });
  assert.ok(prompt1.includes('세트 19'));
  assert.ok(prompt1.includes('[음성훈수]'));
  assert.ok(prompt1.includes('초반 연승 위주'));

  const prompt2 = buildGeminiCoachPrompt(cfg, null, null, { turnCount: 1, startNewChat: false });
  assert.ok(prompt2.includes('2턴'));

  const structured = parseGeminiCoachingReply(
    [
      '[상황] 3-2 · 6레벨 · 48골드 · 전쟁기계 애쉬 각',
      '[긴급도] 높음',
      '[한줄결론] 지금 대기석 1코 기물 팔아 50골드 이자부터 맞추세요',
      '[행동1] 대기석 가렌 팔아 50이자 완성',
      '[행동2] 상점 애쉬와 타릭만 구매',
      '[행동3] B.F. 대검과 연습용 장갑으로 무한의 대검 바로 제작',
      '[음성훈수] 지금 사십팔 골드라 딱 이 골드만 채우면 오십 이자입니다! 대기석 가렌 팔고 애쉬한테 무한의 대검 바로 넣어주세요!',
    ].join('\n'),
    'Teamfight Tactics'
  );
  assert.equal(structured.urgency, 'high');
  assert.ok(structured.headline.includes('50골드'));
  assert.equal(structured.actionItems.length, 3);
  assert.ok(structured.spokenScript.includes('무한의 대검'));

  const freeform = parseGeminiCoachingReply(
    '**지금 체력이 22라 당장 리롤 쳐야 합니다!**\n- 8레벨에서 징크스 2성부터 찾으세요.\n- 구인수와 최후의 속삭임을 우선 합치세요.',
    'Teamfight Tactics'
  );
  assert.equal(freeform.urgency, 'high');
  assert.ok(!freeform.spokenScript.includes('**'));
  assert.ok(freeform.actionItems.length >= 2);
});

test('GeminiWebBridge는 로컬 Long-Poll로 PNG 캡처를 브라우저 확장에 전달하고 진행률·Gemini 답변을 수신한다', async () => {
  const bridge = new GeminiWebBridge(0, 'C:\\ext-mock');
  await bridge.start();
  try {
    const statusBefore = bridge.getStatus();
    assert.equal(statusBefore.running, true);
    assert.ok(statusBefore.port > 0);
    assert.equal(statusBefore.connected, false);

    const base = `http://127.0.0.1:${statusBefore.port}`;
    // 확장 프로그램의 Long-Poll 대기 시뮬레이션
    const pollPromise = fetch(`${base}/api/bridge/poll?tabOpen=1&browser=Chrome`).then((r) => r.json());
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(bridge.getStatus().connected, true);
    assert.equal(bridge.getStatus().geminiTabOpen, true);

    const progressMessages = [];
    const pngSample = encodeRgbaToPng(4, 4, new Uint8Array(4 * 4 * 4).fill(200));
    const jobPromise = bridge.submitScreenshotJob(pngSample, '테스트 프롬프트', {
      startNewChat: true,
      timeoutMs: 5000,
      onProgress: (ev) => progressMessages.push(ev.message),
    });

    const pollData = await pollPromise;
    assert.ok(pollData.job?.jobId);
    assert.equal(pollData.job.imageBase64, pngSample.toString('base64'));
    assert.equal(pollData.job.startNewChat, true);

    // 확장이 진행률과 최종 답변을 회신하는 흐름 시뮬레이션
    await fetch(`${base}/api/bridge/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId: pollData.job.jobId,
        stage: 'generating',
        message: 'Gemini가 화면을 보고 훈수 작성 중... (45자)',
      }),
    });

    await fetch(`${base}/api/bridge/result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId: pollData.job.jobId,
        ok: true,
        responseText: '[한줄결론] 지금 8레벨 업 후 징크스 찾으세요\n[음성훈수] 지금 바로 팔레벨 올리고 징크스 이성부터 찾으세요!',
        elapsedMs: 1200,
      }),
    });

    const res = await jobPromise;
    assert.equal(res.ok, true);
    assert.ok(res.responseText.includes('징크스'));
    assert.equal(progressMessages.length, 1);

    const statusAfter = await fetch(`${base}/api/bridge/status`).then((r) => r.json());
    assert.equal(statusAfter.bridgeVersion, '1.2.2');
    assert.equal(statusAfter.lastStage, 'done');
    assert.ok(Array.isArray(statusAfter.recentEvents) && statusAfter.recentEvents.length >= 2);
  } finally {
    await bridge.stop();
  }
});


test('saveLosslessCapturePng는 네이티브 해상도 태그가 포함된 무손실 PNG 파일을 자동 생성한다', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tft-cap-save-'));
  try {
    const samplePng = encodeRgbaToPng(4, 4, new Uint8Array(4 * 4 * 4).fill(180));
    const fixedDate = new Date(2026, 11, 28, 0, 35, 12);
    const saved = saveLosslessCapturePng(samplePng, 2560, 1440, tmpDir, fixedDate);
    assert.ok(fs.existsSync(saved));
    assert.ok(path.basename(saved) === 'tft-20261228-003512-2560x1440.png');
    const diskBuf = fs.readFileSync(saved);
    assert.deepEqual(diskBuf, samplePng);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
