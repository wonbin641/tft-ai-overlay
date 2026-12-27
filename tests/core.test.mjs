import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const { ConfigStore, sanitizeConfig, normalizeAccelerator, DEFAULT_CONFIG } = require('../dist/main/configStore.js');
const { checkPostPatchFreshness, computePostPatchWindowDays, isPatchAtLeast, mergeMultiSourceComps } = require('../dist/main/metaFilter.js');
const { encodeRgbaToPng } = require('../dist/main/trayIcon.js');
const {
  loadSet19Intel,
  findKrHighValueShopHits,
  getSimBestItemsForCarry,
} = require('../dist/main/set19Intel.js');
const { isTftGameWindowTitle, saveLosslessCapturePng } = require('../dist/main/screenCapture.js');
const {
  GeminiWebBridge,
  buildGeminiCoachPrompt,
  parseGeminiCoachingReply,
} = require('../dist/main/geminiBridge.js');

test('sanitizeConfig는 Gemini 전용 설정·출력 모드·사용자 지정 단축키를 안전하게 검증한다', () => {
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
      hotkeyCapture: 'F4',
      overlayOpacity: 0.85,
    });

    const store2 = new ConfigStore(tempDir);
    const loaded = store2.get();
    assert.equal(loaded.persona, 'challenger');
    assert.equal(loaded.outputMode, 'both');
    assert.equal(loaded.hotkeyCapture, 'F4');
    assert.equal(loaded.overlayOpacity, 0.85);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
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

test('set19-intel.json은 Riot DDragon 공식 한국어로 세트 19 메타·KR챌린저·시뮬DPS를 로드한다', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const intel = loadSet19Intel(root);
  assert.ok(intel, 'set19-intel.json 로드 실패');
  assert.equal(intel.setNumber, 19);
  assert.equal(intel.collabGroups.length, 40);
  assert.equal(intel.galaxies.length, 25);
  assert.equal(intel.artifacts.length, 32);
  assert.ok(Object.keys(intel.krChallenger.units).length >= 90);
  assert.ok(Object.keys(intel.simBestItems).length >= 50);

  const elites = findKrHighValueShopHits(['라칸', '스미치', '가렌'], intel);
  assert.ok(elites.some((e) => e.nameKo === '라칸'));
  const jinxSim = getSimBestItemsForCarry('징크스', intel);
  assert.ok(jinxSim && jinxSim.bestItemsTank.length === 3);
});

test('isTftGameWindowTitle는 Unreal Engine TFTClient와 공식 창 제목을 정확히 구분한다', () => {
  assert.equal(isTftGameWindowTitle('TFT'), true);
  assert.equal(isTftGameWindowTitle('TFTClient-Win64-Shipping'), true);
  assert.equal(isTftGameWindowTitle('Teamfight Tactics'), true);
  assert.equal(isTftGameWindowTitle('전략적 팀 전투'), true);
  assert.equal(isTftGameWindowTitle('League of Legends (TM) Client'), true);
  assert.equal(isTftGameWindowTitle('Riot Client'), false);
  assert.equal(isTftGameWindowTitle('TFT AI 훈수 오버레이'), false);
});

test('buildGeminiCoachPrompt 및 parseGeminiCoachingReply는 태그형·자유형 Gemini 응답을 정확히 음성/자막 훈수로 변환한다', () => {
  const cfg = sanitizeConfig({ persona: 'spicy', customNote: '초반 연승 위주' });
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
    const pollPromise = fetch(`${base}/api/bridge/poll?tabOpen=1&browser=Edge`).then((r) => r.json());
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
    assert.equal(statusAfter.bridgeVersion, '1.3.0');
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
