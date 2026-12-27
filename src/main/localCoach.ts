import {
  AppConfig,
  CoachPersona,
  CoachingAdvice,
  DetectedScreenTelemetry,
  LatestMetaSnapshot,
  MetaCompEntry,
  Set19ArtifactGuide,
  Set19GalaxyRule,
  Set19IntelPack,
  Set19KrItemStat,
  SetLookupDictionary,
  UrgencyLevel,
} from '../shared/types';
import {
  OcrLineBox,
  OcrScanResult,
  RunWindowsOcrOptions,
  matchDictionaryTerms,
  runWindowsOcr,
} from './localOcr';
import {
  CollabNarrowResult,
  computeGalaxyCompAdjustment,
  detectArtifactsFromLines,
  detectEmblemsFromLines,
  detectGalaxyFromLines,
  findKrHighValueShopHits,
  getSimBestItemsForCarry,
  narrowCollabGroups,
} from './set19Intel';

export interface OcrRunner {
  (pngBuffer: Buffer, projectRoot: string, options?: RunWindowsOcrOptions): Promise<OcrScanResult>;
}

export interface AnalyzeExtraOptions {
  intel?: Set19IntelPack | null;
  hudCropMode?: boolean;
  captureTargetKind?: 'tft_window' | 'display';
}

interface PreviousTurnMemory {
  stage: string | null;
  level: number | null;
  gold: number | null;
  matchedCompName: string | null;
  detectedGalaxy: string | null;
}

const FALLBACK_SET19_TRAITS = [
  '전쟁기계', '무법자', '안무가', '일류 비트', '클래식', '경호대', '재주꾼',
  '학살자', '비전 마법사', 'K/DA', 'True Damage', 'HEARTSTEEL', '펜타킬',
  '재즈', 'EDM', '스타 제조기', '비치 팝', '하이퍼팝', '고풍', 'Ionic Spark',
  '앙코르', '콜라보', '매니저', '신동', '프론트맨', '락', 'R&B', '고스족',
];

const FALLBACK_SET19_CHAMPIONS = [
  '모데카이저', '애쉬', '애니', '룰루', '키아나', '잭스', '세라핀', '드레이븐',
  '카이사', '진', '쓰레쉬', '블라디미르', '멜', '요릭', '자크', '타릭', '베인',
  '올라프', '비에고', '아무무', '브라이어', '야스오', '요네', '그라가스', '이블린',
  '에코', '그레이브즈', '케넨', '크산테', '릴리아', '나서스', '레오나', '가렌',
  '카서스', '렐', '징크스', '쉬바나', '그웬', '오로라', '아리', '유미', '아칼리',
  '스미치', '소나', '라칸', '리 신', '티모', '트위스티드 페이트', '니달리', '바이',
  '바루스', '직스', '니코', '카밀', '레나타 글라스크', '트리스타나', '브라움', '스웨인',
  '일라오이', '파이크', '나르', '신드라', '케인', '갈리오', '루시안', '미스 포츈',
  '이즈리얼', '세나', '티버', '문도 박사', '자야', '오공', '잔나', '제리', '누누와 윌럼프',
  '내셔 남작', '알리스타', '알룬', '로크', '유나라', '엘리스',
];

function getDictionaries(
  meta: LatestMetaSnapshot | null,
  lookup: SetLookupDictionary | null,
  intel?: Set19IntelPack | null
): { champions: string[]; traits: string[]; augments: string[] } {
  const champSet = new Set<string>(FALLBACK_SET19_CHAMPIONS);
  const traitSet = new Set<string>(FALLBACK_SET19_TRAITS);
  const augmentSet = new Set<string>();

  if (lookup) {
    for (const c of lookup.champions) {
      if (c.name && c.cost >= 1) champSet.add(c.name);
      for (const t of c.traits || []) traitSet.add(t);
    }
    for (const t of lookup.traits) traitSet.add(t);
    for (const a of lookup.augments) augmentSet.add(a);
  }

  if (intel) {
    for (const g of intel.collabGroups || []) {
      for (const ch of g.champions) champSet.add(ch);
    }
    for (const u of Object.keys(intel.krChallenger?.units || {})) {
      const clean = u.replace(/\(.*\)$/, '');
      if (clean.length >= 2) champSet.add(clean);
    }
  }

  if (meta) {
    for (const c of meta.consensusComps) {
      for (const u of c.units) champSet.add(u);
      for (const t of c.traits) traitSet.add(t);
      for (const a of c.augments) augmentSet.add(a);
    }
    for (const u of meta.topUnits) champSet.add(u.name);
  }

  return {
    champions: [...champSet],
    traits: [...traitSet],
    augments: [...augmentSet],
  };
}

function selectRegionLines(
  lines: OcrLineBox[],
  roiTag: string,
  fallbackPredicate: (l: OcrLineBox) => boolean
): OcrLineBox[] {
  const byTag = lines.filter((l) => l.roi === roiTag);
  if (byTag.length > 0) return byTag;
  return lines.filter(fallbackPredicate);
}

/**
 * OCR 결과와 바운딩 박스 좌표(또는 HUD ROI 태그)를 바탕으로
 * TFT 인게임 상태(스테이지/레벨/골드/특성/상점/증강/은하계/유물/상징/콜라보) 추출
 */
export function extractTelemetryFromOcr(
  ocr: OcrScanResult,
  sourceName: string,
  meta: LatestMetaSnapshot | null,
  lookup: SetLookupDictionary | null,
  intel: Set19IntelPack | null = null,
  captureTargetKind?: 'tft_window' | 'display'
): DetectedScreenTelemetry {
  const dicts = getDictionaries(meta, lookup, intel);

  const topCenterLines = selectRegionLines(
    ocr.lines,
    'topBar',
    (l) => l.ny <= 0.14 && l.nx >= 0.2 && l.nx <= 0.8
  );
  const leftTraitLines = selectRegionLines(
    ocr.lines,
    'leftTraits',
    (l) => l.nx <= 0.25 && l.ny >= 0.08 && l.ny <= 0.8
  );
  const bottomLeftLines = selectRegionLines(
    ocr.lines,
    'bottomLeft',
    (l) => l.nx <= 0.3 && l.ny >= 0.72
  );
  const bottomGoldLines = selectRegionLines(
    ocr.lines,
    'bottomGold',
    (l) => l.nx >= 0.36 && l.nx <= 0.66 && l.ny >= 0.74 && l.ny <= 0.91
  );
  const bottomShopLines = selectRegionLines(
    ocr.lines,
    'bottomShop',
    (l) => l.ny >= 0.82 && l.nx >= 0.18 && l.nx <= 0.88
  );
  const rightHpLines = selectRegionLines(
    ocr.lines,
    'rightPlayers',
    (l) => l.nx >= 0.78 && l.ny >= 0.1 && l.ny <= 0.88
  );
  const centerModalLines = selectRegionLines(
    ocr.lines,
    'centerModal',
    (l) => l.nx >= 0.12 && l.nx <= 0.88 && l.ny >= 0.16 && l.ny <= 0.78
  );

  // 1. 스테이지 (예: 2-1, 3-2, 4-2, 5-1)
  let stage: string | null = null;
  for (const line of [...topCenterLines, ...ocr.lines]) {
    const m = line.text.match(/\b([1-8])\s*[-–—]\s*([1-7])\b/);
    if (m) {
      stage = `${m[1]}-${m[2]}`;
      break;
    }
  }

  // 2. 레벨 (예: 레벨 6, Lv. 7, Lv 8)
  let level: number | null = null;
  for (const line of [...bottomLeftLines, ...ocr.lines]) {
    const m = line.text.match(/(?:레벨|Lv\.?|LVL)\s*([1-9]|10)\b/i);
    if (m) {
      level = Number(m[1]);
      break;
    }
  }

  // 3. 골드 (중앙 하단 골드 영역 우선 탐색)
  let gold: number | null = null;
  for (const line of bottomGoldLines) {
    const m = line.text.match(/(?:^|\s)(\d{1,3})(?:\s*골드|\s*$)/);
    if (m) {
      const val = Number(m[1]);
      if (val >= 0 && val <= 250) {
        gold = val;
        break;
      }
    }
  }
  if (gold === null) {
    const m = ocr.fullText.match(/(\d{1,3})\s*골드/);
    if (m) {
      const val = Number(m[1]);
      if (val >= 0 && val <= 250) gold = val;
    }
  }

  // 4. 체력 (우측 패널에서 1~100 사이 숫자 중 유효 HP 추정)
  let hp: number | null = null;
  const hpCandidates: number[] = [];
  for (const line of rightHpLines) {
    const nums = [...line.text.matchAll(/\b(\d{1,3})\b/g)].map((m) => Number(m[1]));
    for (const n of nums) {
      if (n >= 1 && n <= 100) hpCandidates.push(n);
    }
  }
  if (hpCandidates.length > 0) {
    hp = hpCandidates[0];
  }

  // 5. 좌측 활성 특성/시너지
  const activeTraits = matchDictionaryTerms(
    leftTraitLines.length > 0 ? leftTraitLines.map((l) => l.text) : [ocr.fullText],
    dicts.traits,
    { minSimilarity: 0.72 }
  );

  // 6. 하단 상점 챔피언 및 전체 감지 챔피언
  const shopChampions = matchDictionaryTerms(
    bottomShopLines.map((l) => l.text),
    dicts.champions,
    { minSimilarity: 0.72, allowShortExactOnly: true }
  );
  const allChampions = matchDictionaryTerms(
    ocr.lines.map((l) => l.text),
    dicts.champions,
    { minSimilarity: 0.75, allowShortExactOnly: true }
  );
  const detectedChampions = [...new Set([...shopChampions, ...allChampions])];

  // 7. 증강체 / 모루 선택창 감지
  const centerText = centerModalLines.map((l) => l.text).join(' ');
  const detectedAugments =
    dicts.augments.length > 0
      ? matchDictionaryTerms(
          centerModalLines.map((l) => l.text),
          dicts.augments,
          { minSimilarity: 0.78 }
        ).slice(0, 3)
      : [];
  const augmentSelectionOpen =
    /증강.*선택|증강체|아이템\s*모루|선택하세요|새로고침\s*\(\d\)/.test(centerText) ||
    detectedAugments.length >= 2;

  // 8. 세트 19 전용 텔레메트리 (은하계 / 오른 유물 / 상징 / 콜라보 확정 풀)
  const galaxyRule = detectGalaxyFromLines(
    [...topCenterLines, ...centerModalLines].map((l) => l.text),
    intel
  );
  const artifactHits = detectArtifactsFromLines(
    [...centerModalLines, ...leftTraitLines, ...ocr.lines].map((l) => l.text),
    intel
  );
  const emblemHits = detectEmblemsFromLines(
    [...centerModalLines, ...leftTraitLines, ...ocr.lines].map((l) => l.text),
    intel
  );
  const collabNarrow = narrowCollabGroups(detectedChampions, activeTraits, intel);

  const isGameWindowTitle =
    captureTargetKind === 'tft_window' ||
    /^tft\b|tftclient|league of legends|teamfight tactics|전략적 팀 전투|롤토체스/i.test(sourceName);
  const tftSignals =
    (stage ? 2 : 0) +
    (level !== null ? 2 : 0) +
    (gold !== null ? 1 : 0) +
    (activeTraits.length > 0 ? 2 : 0) +
    (shopChampions.length >= 2 ? 2 : 0) +
    (augmentSelectionOpen ? 2 : 0) +
    (galaxyRule ? 2 : 0) +
    (artifactHits.length > 0 ? 1 : 0) +
    (emblemHits.length > 0 ? 1 : 0) +
    (/경험치\s*구매|새로고침|상점\s*잠금/.test(ocr.fullText) ? 2 : 0);

  const isLikelyTft = isGameWindowTitle || tftSignals >= 3;

  return {
    isLikelyTft,
    stage,
    level,
    gold,
    hp,
    activeTraits: activeTraits.slice(0, 6),
    shopChampions: shopChampions.slice(0, 5),
    detectedChampions: detectedChampions.slice(0, 10),
    augmentSelectionOpen,
    detectedAugments,
    detectedGalaxy: galaxyRule?.nameKo || null,
    detectedArtifacts: artifactHits.map((a) => a.nameKo),
    detectedEmblems: emblemHits.map((e) => e.nameKo),
    collabMatchSummary: collabNarrow?.summary || null,
    captureTargetKind,
    ocrMode: ocr.ocrMode || 'full_frame',
    matchedCompName: null,
    ocrLineCount: ocr.lines.length,
    ocrElapsedMs: ocr.elapsedMs,
  };
}

function scoreMatchingComps(
  telemetry: DetectedScreenTelemetry,
  meta: LatestMetaSnapshot | null,
  intel: Set19IntelPack | null,
  activeGalaxy: Set19GalaxyRule | null,
  emblemHits: Set19KrItemStat[]
): Array<{
  comp: MetaCompEntry;
  score: number;
  matchedUnits: string[];
  matchedTraits: string[];
  galaxyNote: string | null;
}> {
  if (!meta?.consensusComps?.length) return [];

  const emblemTraitNames = emblemHits.map((e) => e.nameKo.replace(/\s*상징$/, '').trim());

  const scored = meta.consensusComps.map((comp) => {
    const matchedUnits = comp.units.filter((u) => telemetry.detectedChampions.includes(u));
    const matchedTraits = telemetry.activeTraits.filter(
      (t) =>
        comp.traits.includes(t) ||
        comp.name.toLowerCase().includes(t.toLowerCase())
    );
    const carryBonus = comp.coreBuilds.some((b) => telemetry.detectedChampions.includes(b.champion))
      ? 2.2
      : 0;
    const tierBonus = comp.tier === 'S' ? 1.4 : comp.tier === 'A' ? 0.7 : 0;

    // 세트 19 은하계 가중치 (dao-tft 25개 은하계 규칙)
    const galaxyAdj = computeGalaxyCompAdjustment(comp, activeGalaxy);

    // 감지된 상징과 조합 특성 일치 시 강력한 보너스
    const emblemBonus = emblemTraitNames.some(
      (et) =>
        et.length >= 2 &&
        (comp.traits.includes(et) || comp.name.includes(et))
    )
      ? 2.8
      : 0;

    // KR 챌린저 19.2 핵심 기물 고밸류 보너스
    let krBonus = 0;
    if (intel?.krChallenger?.units) {
      const carryName = comp.coreBuilds[0]?.champion;
      const carryStat = carryName ? intel.krChallenger.units[carryName] : undefined;
      if (carryStat && carryStat.games >= 200 && carryStat.avgPlacement <= 3.85) {
        krBonus = 0.5;
      }
    }

    const score =
      matchedTraits.length * 3.2 +
      matchedUnits.length * 2.0 +
      carryBonus +
      tierBonus +
      galaxyAdj.delta +
      emblemBonus +
      krBonus;

    return { comp, score, matchedUnits, matchedTraits, galaxyNote: galaxyAdj.reason };
  });

  scored.sort((a, b) => b.score - a.score || (a.comp.avgPlacement ?? 5) - (b.comp.avgPlacement ?? 5));
  return scored;
}

function getExpectedLevelForStage(stage: string | null): number | null {
  if (!stage) return null;
  const [sStr, rStr] = stage.split('-');
  const s = Number(sStr);
  const r = Number(rStr);
  if (s === 2 && r <= 4) return 4;
  if (s === 2 && r >= 5) return 5;
  if (s === 3 && r <= 1) return 5;
  if (s === 3 && r >= 2) return 6;
  if (s === 4 && r <= 1) return 7;
  if (s === 4 && r >= 2) return 8;
  if (s >= 5) return 8;
  return null;
}

function findRelevantPatchNotes(
  telemetry: DetectedScreenTelemetry,
  matchedComp: MetaCompEntry | null,
  meta: LatestMetaSnapshot | null
): string | null {
  if (!meta) return null;
  const focusNames = new Set<string>([
    ...telemetry.detectedChampions,
    ...telemetry.activeTraits,
    ...(matchedComp?.units || []),
  ]);

  // 19.2b 긴급 너프 체크 (애니, 잭스 등)
  if (focusNames.has('애니') && meta.anchor.midPatchNotes.some((n) => /annie/i.test(n))) {
    return `${meta.anchor.effectivePatch} 추가 패치에서 애니 보호막이 하향(325/375/525 → 300/350/475)되었으니 앞라인 방템 비중을 더 챙기세요.`;
  }
  if (focusNames.has('잭스') && meta.anchor.midPatchNotes.some((n) => /jax/i.test(n))) {
    return `${meta.anchor.effectivePatch} 추가 패치에서 잭스 강화 공격 피해가 소폭 하향되었지만 여전히 ${meta.anchor.effectivePatch} S티어 리롤 조합입니다.`;
  }

  // 19.2 본 패치 변경점 중 관련 항목 1건 추출
  const allNotes = [
    ...meta.anchor.patchHighlights.traits,
    ...meta.anchor.patchHighlights.champions,
  ];
  for (const name of focusNames) {
    if (name.length < 2) continue;
    const hit = allNotes.find((line) => line.startsWith(name) || line.includes(`${name} `));
    if (hit) {
      return `${meta.anchor.basePatch} 패치 참고: ${hit}`;
    }
  }
  return null;
}

function formatByPersona(
  persona: CoachPersona,
  parts: {
    openerSpicy: string;
    openerChallenger: string;
    openerPro: string;
    body: string;
    closerSpicy: string;
    closerChallenger: string;
    closerPro: string;
  }
): string {
  if (persona === 'spicy') {
    return `${parts.openerSpicy} ${parts.body} ${parts.closerSpicy}`.replace(/\s+/g, ' ').trim();
  }
  if (persona === 'pro') {
    return `${parts.openerPro} ${parts.body} ${parts.closerPro}`.replace(/\s+/g, ' ').trim();
  }
  return `${parts.openerChallenger} ${parts.body} ${parts.closerChallenger}`.replace(/\s+/g, ' ').trim();
}

/**
 * OCR 텔레메트리 + 최신 19.2b 멀티사이트 메타 + 세트 19 커뮤니티 인텔리전스(은하계·콜라보·유물·KR챌린저·시뮬DPS)를
 * 조합해 100% 로컬(무API) 실전 훈수 생성
 */
export function buildLocalAdviceFromTelemetry(
  telemetry: DetectedScreenTelemetry,
  config: AppConfig,
  meta: LatestMetaSnapshot | null,
  previousTurn: PreviousTurnMemory | null,
  sourceName: string,
  intel: Set19IntelPack | null = null
): CoachingAdvice {
  const patchLabel = meta?.anchor.effectivePatch || intel?.effectivePatch || '최신';
  const topMetaComp = meta?.consensusComps?.[0] || null;
  const secondMetaComp = meta?.consensusComps?.[1] || null;

  // 1. 롤토체스 인게임 화면이 아닌 경우 안내 + 최신 메타 요약 제공
  if (!telemetry.isLikelyTft) {
    const topDeckBrief = topMetaComp
      ? `${patchLabel} 기준 최상위 S티어 덱은 ${topMetaComp.name}(평균 ${topMetaComp.avgPlacement ?? '-'}등)${
          secondMetaComp ? `과 ${secondMetaComp.name}` : ''
        }입니다.`
      : '메타 탭에서 최신 패치 추천 조합을 확인해 보세요.';

    const actionItems = [
      '롤토체스 인게임 화면(TFTClient-Win64-Shipping.exe / 테두리 없는 창 모드 권장)을 띄운 뒤 단축키를 눌러주세요.',
      topMetaComp
        ? `${patchLabel} 추천 1티어: ${topMetaComp.name} (${topMetaComp.playstyle}, 핵심 기물: ${topMetaComp.units.slice(0, 5).join(', ')})`
        : '우측 상단 메타 탭에서 최신 패치 통계를 동기화해 두세요.',
      `단축키 [${config.hotkeyCapture}]는 설정 탭에서 원하는 키로 언제든 바꿀 수 있습니다.`,
    ];

    const spokenScript = formatByPersona(config.persona, {
      openerSpicy: '어허, 지금은 롤토체스 게임 화면이 아니잖아요!',
      openerChallenger: '현재 화면은 롤토체스 인게임 화면이 아닌 것으로 보여요.',
      openerPro: '롤토체스 인게임 클라이언트가 감지되지 않았습니다.',
      body: `테두리 없는 창 모드로 게임을 띄우고 다시 ${config.hotkeyCapture} 키를 눌러주세요. 참고로 ${topDeckBrief}`,
      closerSpicy: '판 시작하면 바로 눌러서 훈수 받으세요!',
      closerChallenger: '게임에 들어가시면 바로 실시간으로 분석해 드릴게요!',
      closerPro: '인게임 진입 후 재실행을 권장합니다.',
    });

    return {
      stageSummary: `비게임 화면 감지 (${sourceName})`,
      headline: `롤토체스 인게임 화면에서 [${config.hotkeyCapture}] 키를 눌러주세요`,
      urgency: 'low',
      actionItems,
      spokenScript,
      telemetry,
    };
  }

  // 은하계 기억 유지 (초반에 은하계를 한 번 인식하면 같은 판 동안 계속 활용)
  const effectiveGalaxyName =
    telemetry.detectedGalaxy ||
    (config.rememberMatchContext ? previousTurn?.detectedGalaxy || null : null);
  const activeGalaxy: Set19GalaxyRule | null =
    effectiveGalaxyName && intel
      ? intel.galaxies.find((g) => g.nameKo === effectiveGalaxyName) || null
      : null;
  if (activeGalaxy && !telemetry.detectedGalaxy) {
    telemetry.detectedGalaxy = activeGalaxy.nameKo;
  }

  // 감지된 유물·상징·콜라보 객체 복원
  const artifactGuides: Set19ArtifactGuide[] = (telemetry.detectedArtifacts || [])
    .map((name) => intel?.artifacts.find((a) => a.nameKo === name))
    .filter((a): a is Set19ArtifactGuide => Boolean(a));
  const emblemStats: Set19KrItemStat[] = (telemetry.detectedEmblems || [])
    .map((name) => intel?.krChallenger.emblems.find((e) => e.nameKo === name))
    .filter((e): e is Set19KrItemStat => Boolean(e));
  const collabResult: CollabNarrowResult | null = narrowCollabGroups(
    telemetry.detectedChampions,
    telemetry.activeTraits,
    intel
  );
  if (collabResult && !telemetry.collabMatchSummary) {
    telemetry.collabMatchSummary = collabResult.summary;
  }

  // 2. 인게임 상황 요약 문자열 구성
  const summaryParts: string[] = [];
  if (telemetry.stage) summaryParts.push(`${telemetry.stage} 스테이지`);
  if (telemetry.level !== null) summaryParts.push(`레벨 ${telemetry.level}`);
  if (telemetry.gold !== null) summaryParts.push(`${telemetry.gold}골드`);
  if (telemetry.hp !== null) summaryParts.push(`체력 ${telemetry.hp}`);
  if (activeGalaxy) summaryParts.push(`은하계: ${activeGalaxy.nameKo}`);
  if (telemetry.activeTraits.length > 0) {
    summaryParts.push(`특성: ${telemetry.activeTraits.slice(0, 3).join('·')}`);
  }
  const stageSummary =
    summaryParts.length > 0
      ? summaryParts.join(' · ')
      : `롤토체스 인게임 분석 (${patchLabel} 메타 기준)`;

  // 3. 19.2b 멀티사이트 + 은하계/상징/KR챌린저 가중 조합 매칭
  const rankedComps = config.autoInjectLatestMeta
    ? scoreMatchingComps(telemetry, meta, intel, activeGalaxy, emblemStats)
    : [];
  const bestMatch = rankedComps[0] && rankedComps[0].score >= 2.0 ? rankedComps[0] : null;
  const activeComp = bestMatch?.comp || (config.autoInjectLatestMeta ? topMetaComp : null);
  if (activeComp) {
    telemetry.matchedCompName = activeComp.name;
  }

  let urgency: UrgencyLevel = 'medium';
  let headline = '';
  const actionItems: string[] = [];
  const speechSegments: string[] = [];

  // 4-A. 증강체 선택창 감지 시 최우선 대응
  if (telemetry.augmentSelectionOpen) {
    urgency = 'high';
    const augList = telemetry.detectedAugments.length
      ? telemetry.detectedAugments.join(', ')
      : '증강체 선택창';
    headline = activeComp
      ? `증강 선택! [${activeComp.name}] 방향에 맞는 전투·경제 증강을 고르세요`
      : '증강 선택 타이밍! 현재 덱 방향에 맞는 증강체를 고르세요';

    actionItems.push(
      telemetry.detectedAugments.length > 0
        ? `감지된 증강: ${augList} — ${activeComp ? `${activeComp.name}(${activeComp.playstyle})` : '현재 조합'}에 즉시 전력되는 선택지를 우선하세요.`
        : '2스테이지라면 경제/아이템 증강을, 3~4스테이지라면 전투력 증강이나 핵심 상징 증강을 우선 선택하세요.'
    );
    speechSegments.push(
      `증강체 선택 화면이 떴네요! ${
        activeComp
          ? `지금 ${activeComp.name} 각이 보이니까 ${
              activeComp.playstyle === '리롤' ? '리롤이나 전투 증강' : '레벨업 경제나 전투 증강'
            } 위주로 고르세요.`
          : '초반이면 경제 증강, 중후반이면 전투 증강을 우선 고르세요.'
      }`
    );
  }

  // 4-B. 골드·이자·레벨업 타이밍 분석
  const expectedLv = getExpectedLevelForStage(telemetry.stage);
  const gold = telemetry.gold;
  const lv = telemetry.level;
  let ecoAdvice = '';

  if (gold !== null) {
    const mod10 = gold % 10;
    const nextInterest = Math.min(50, Math.ceil(gold / 10) * 10);

    if (telemetry.hp !== null && telemetry.hp <= 30 && gold >= 16) {
      urgency = 'high';
      ecoAdvice = `체력이 ${telemetry.hp}으로 위험 구간입니다! 이자 아끼지 말고 지금 바로 리롤해서 2성작과 앞라인을 맞추세요.`;
      if (!headline) headline = `체력 ${telemetry.hp} 위험! 이자 보지 말고 당장 리롤해 덱 파워를 올리세요`;
    } else if (gold >= 50) {
      if (activeComp?.playstyle === '리롤') {
        ecoAdvice = `${gold}골드로 50이자 완성 상태입니다. 50골드 선을 지키며 천천히 슬로우 리롤해 핵심 기물 3성작을 노리세요.`;
        if (!headline) headline = `50이자 유지 슬로우 리롤! [${activeComp.name}] 핵심 기물 3성작 타이밍`;
      } else {
        ecoAdvice = `${gold}골드 보유 중입니다. 50골드 초과분은 경험치에 투자해 빠르게 8~9레벨로 올라가세요.`;
        if (!headline) headline = `50골드 초과분 레벨업 투자! ${activeComp ? `[${activeComp.name}]` : '고밸류'} 운영 각`;
      }
    } else if (gold >= 18 && gold < 50 && mod10 >= 8) {
      urgency = 'high';
      ecoAdvice = `현재 ${gold}골드로 ${nextInterest}이자까지 딱 ${nextInterest - gold}골드 남았습니다! 대기석에 당장 안 쓰는 기물을 팔아 이자를 꼭 챙기세요.`;
      if (!headline) headline = `${gold}골드 이자 경계선! 대기석 정리해서 ${nextInterest}골드 이자 챙기세요`;
    } else if (expectedLv !== null && lv !== null && lv < expectedLv && gold >= 20) {
      urgency = 'high';
      ecoAdvice = `${telemetry.stage} 스테이지 평균은 ${expectedLv}레벨인데 현재 ${lv}레벨입니다. 경험치를 눌러 템포를 맞추세요.`;
      if (!headline) headline = `${telemetry.stage} 기준 레벨이 낮습니다! 지금 ${expectedLv}레벨 업 추천`;
    } else if (gold < 20) {
      ecoAdvice = `현재 ${gold}골드로 자원이 적습니다. 리롤 버튼에서 손 떼고 먼저 30~50골드 이자 복구부터 하세요.`;
      if (!headline) headline = `리롤 금지! ${gold}골드에서 50이자 복구부터 집중하세요`;
    } else {
      ecoAdvice = `현재 ${gold}골드입니다. 무리한 리롤은 피하고 50골드 이자를 모으면서 자연 상점으로 페어만 챙기세요.`;
    }
  } else if (expectedLv !== null && lv !== null && lv < expectedLv) {
    ecoAdvice = `${telemetry.stage} 스테이지 기준 ${expectedLv}레벨 타이밍입니다. 골드 여유가 되면 레벨업을 고려하세요.`;
  }

  if (ecoAdvice) {
    actionItems.push(ecoAdvice);
    speechSegments.push(ecoAdvice);
  }

  // 이전 턴 대비 골드 변화 추적
  if (
    config.rememberMatchContext &&
    previousTurn &&
    previousTurn.gold !== null &&
    gold !== null
  ) {
    const diff = gold - previousTurn.gold;
    if (diff <= -20) {
      speechSegments.push(`직전보다 골드를 ${Math.abs(diff)}골드나 쓰셨으니 이제 잠시 숨 고르며 이자를 모으세요.`);
    }
  }

  // 4-C. 세트 19 특화 인텔리전스 (오른 유물 32종 · 상징 KR 챌린저 · 콜라보 40세트 · 은하계 25종)
  if (artifactGuides.length > 0) {
    const art = artifactGuides[0];
    const topHolders = art.holders.slice(0, 2);
    const holderStr = topHolders
      .map((h) => `${h.champion}(${h.pairItems.slice(0, 2).join('+')})`)
      .join(', ');
    const krStr = art.krAvgPlacement ? ` · KR챌 평균 ${art.krAvgPlacement}등` : '';
    const artTip = `유물 [${art.nameKo}](${art.tier}티어${krStr}) → 추천 장착: ${holderStr}`;
    actionItems.push(artTip);
    speechSegments.push(
      `오른 유물 ${art.nameKo}가 감지됐습니다. ${topHolders[0]?.champion || '메인 캐리'}에게 주면 효율이 가장 좋습니다.`
    );
    if (!headline) {
      headline = `유물 [${art.nameKo}] 포착! ${topHolders[0]?.champion || '핵심 캐리'} 장착 추천`;
    }
  }

  if (emblemStats.length > 0) {
    const emb = emblemStats[0];
    const embTip = `상징 [${emb.nameKo}](KR챌 19.2 평균 ${emb.avgPlacement}등 · 순방 ${emb.top4Rate}%) → 추천 장착: ${emb.topHolders.slice(0, 3).join(', ')}`;
    actionItems.push(embTip);
    speechSegments.push(
      `${emb.nameKo}은 한국 챌린저 평균 ${emb.avgPlacement}등 고밸류 상징입니다. ${emb.topHolders[0] || '핵심 기물'} 쪽으로 방향을 잡으세요.`
    );
  }

  if (collabResult) {
    const remainStr =
      collabResult.remainingChampions.length > 0
        ? `남은 콜라보 기물: ${collabResult.remainingChampions.join(', ')}`
        : '핵심 콜라보 풀 확보 완료';
    const collabTip = `${collabResult.summary} — ${remainStr} (+고정 소나)`;
    actionItems.push(collabTip);
    if (collabResult.matchedGroupCount === 1) {
      speechSegments.push(
        `이번 판 콜라보 조합이 확정됐습니다! 남은 ${collabResult.remainingChampions.slice(0, 3).join(', ')} 기물을 챙기세요.`
      );
    }
  }

  if (activeGalaxy && activeGalaxy.koAdvice) {
    actionItems.push(`은하계 [${activeGalaxy.nameKo}]: ${activeGalaxy.koAdvice}`);
    if (activeGalaxy.favoredStyles.length > 0 && speechSegments.length < 3) {
      speechSegments.push(`${activeGalaxy.nameKo} 은하계라 ${activeGalaxy.koAdvice}.`);
    }
  }

  // 4-D. 최신 19.2b 멀티사이트 메타 조합 & 19.2b 전투 시뮬레이션 최적 3신기 가이드
  if (activeComp) {
    const shopHits = telemetry.shopChampions.filter((u) => activeComp.units.includes(u));
    const krEliteHits = findKrHighValueShopHits(telemetry.shopChampions, intel).filter(
      (u) => !shopHits.includes(u.nameKo.replace(/\(.*\)$/, ''))
    );
    const carryBuild = activeComp.coreBuilds[0];
    const tankBuild = activeComp.coreBuilds[1];

    if (!headline) {
      headline = bestMatch
        ? `[${patchLabel} ${activeComp.tier}티어] ${activeComp.name} 방향 추천 (${activeComp.playstyle})`
        : `현재 메타 추천 방향: [${activeComp.tier}티어] ${activeComp.name} (${activeComp.playstyle})`;
    }

    if (shopHits.length > 0) {
      const shopTip = `상점에 핵심 기물 [${shopHits.join(', ')}]가 떴습니다! 놓치지 말고 바로 구매하세요.`;
      actionItems.push(shopTip);
      speechSegments.push(shopTip);
      urgency = 'high';
    } else if (krEliteHits.length > 0) {
      const elite = krEliteHits[0];
      const eliteTip = `상점에 KR 챌린저 19.2 최상위 기물 [${elite.nameKo}](평균 ${elite.avgPlacement}등 · 순방 ${elite.top4Rate}%) 출현! 밸류 보강으로 즉시 매수 고려하세요.`;
      actionItems.push(eliteTip);
      speechSegments.push(`상점에 한국 챌린저 평균 ${elite.avgPlacement}등 고밸류 기물 ${elite.nameKo}가 떴습니다!`);
      urgency = 'high';
    }

    if (carryBuild) {
      const simBest = getSimBestItemsForCarry(carryBuild.champion, intel);
      const simSuffix =
        simBest && simBest.bestItemsTank.length === 3
          ? ` (19.2b DPS 시뮬 최적: ${simBest.bestItemsTank.join(' / ')})`
          : '';
      const itemTip = `${activeComp.name}(${activeComp.sourceCount}개 사이트 · 평균 ${activeComp.avgPlacement ?? '-'}등): 메인 캐리 ${carryBuild.champion}에게 [${carryBuild.items.join(' / ')}]${
        tankBuild ? `, 탱커 ${tankBuild.champion}에게 [${tankBuild.items.slice(0, 2).join(' / ')}]` : ''
      } 우선${simSuffix}`;
      actionItems.push(itemTip);
      speechSegments.push(
        `${activeComp.name} 조합 기준, ${carryBuild.champion} 핵심템은 ${carryBuild.items.slice(0, 2).join(', ')}부터 합치세요.`
      );
    } else {
      actionItems.push(
        `${activeComp.name}(${activeComp.playstyle}) 핵심 기물: ${activeComp.units.slice(0, 6).join(', ')}`
      );
    }
  }

  // 4-E. 19.2 / 19.2b 패치 노트 특이사항 반영
  const patchHint = findRelevantPatchNotes(telemetry, activeComp, meta);
  if (patchHint && actionItems.length < 5) {
    actionItems.push(patchHint);
  }

  // 최소 3개 실행 지침 보장
  if (actionItems.length < 3 && telemetry.detectedChampions.length > 0) {
    actionItems.push(
      `화면에서 인식된 기물: ${telemetry.detectedChampions.slice(0, 6).join(', ')} — 2성 페어와 앞라인 탱커 배치를 우선 정리하세요.`
    );
  }
  if (actionItems.length === 0) {
    headline = '현재 보드 안정화 및 50골드 이자 관리 유지';
    actionItems.push('대기석 조합 아이템이 2개 이상이면 체력 보존을 위해 바로 완성템을 슬램하세요.');
    actionItems.push('상점 2성 페어만 집고 불필요한 리롤은 자제해 50골드 이자를 지키세요.');
    actionItems.push('앞라인 탱커를 중앙에 배치하고 메인 딜러를 구석에 보호하세요.');
    speechSegments.push('지금은 무리하지 말고 50골드 이자를 모으면서 대기석 아이템부터 바로 합쳐주세요.');
  }

  if (config.customNote && config.customNote.trim()) {
    if (/피\s*관리|연승/.test(config.customNote)) {
      actionItems.push('메모 반영: 초반 피 관리를 위해 대기석 아이템을 아끼지 말고 즉시 조합해 연승을 노리세요.');
    } else if (/리롤|3성/.test(config.customNote)) {
      actionItems.push('메모 반영: 50골드 이자 유지 슬로우 리롤 각을 우선으로 보세요.');
    }
  }

  const rawBody = speechSegments.slice(0, 3).join(' ');
  const spokenScript = formatByPersona(config.persona, {
    openerSpicy: urgency === 'high' ? '자, 지금 집중하세요!' : '오케이, 보드 봤습니다!',
    openerChallenger: urgency === 'high' ? '지금 아주 중요한 타이밍이에요!' : '현재 상황 아주 잘 파악됐어요!',
    openerPro: `${telemetry.stage ? `${telemetry.stage} 스테이지 ` : ''}브리핑입니다.`,
    body: rawBody || headline,
    closerSpicy: '망설이지 말고 바로 손 움직이세요!',
    closerChallenger: '이번 라운드 깔끔하게 이겨봅시다!',
    closerPro: '이상입니다.',
  });

  return {
    stageSummary,
    headline,
    urgency,
    actionItems: actionItems.slice(0, 5),
    spokenScript,
    telemetry,
  };
}

export class LocalTftCoach {
  private turnCount = 0;
  private previousTurn: PreviousTurnMemory | null = null;
  private readonly ocrRunner: OcrRunner;

  constructor(ocrRunner: OcrRunner = runWindowsOcr) {
    this.ocrRunner = ocrRunner;
  }

  getTurnCount(): number {
    return this.turnCount;
  }

  resetMatchContext(): void {
    this.turnCount = 0;
    this.previousTurn = null;
  }

  async analyzeScreenshot(
    pngBuffer: Buffer,
    sourceName: string,
    config: AppConfig,
    projectRoot: string,
    meta: LatestMetaSnapshot | null,
    lookup: SetLookupDictionary | null,
    extra: AnalyzeExtraOptions = {}
  ): Promise<{ advice: CoachingAdvice; turnCount: number }> {
    const intel = extra.intel ?? null;
    const ocr = await this.ocrRunner(pngBuffer, projectRoot, {
      hudCropMode: Boolean(extra.hudCropMode),
    });
    const telemetry = extractTelemetryFromOcr(
      ocr,
      sourceName,
      meta,
      lookup,
      intel,
      extra.captureTargetKind
    );
    const advice = buildLocalAdviceFromTelemetry(
      telemetry,
      config,
      meta,
      config.rememberMatchContext ? this.previousTurn : null,
      sourceName,
      intel
    );

    if (config.rememberMatchContext) {
      this.turnCount += 1;
      this.previousTurn = {
        stage: telemetry.stage,
        level: telemetry.level,
        gold: telemetry.gold,
        matchedCompName: telemetry.matchedCompName,
        detectedGalaxy: telemetry.detectedGalaxy || this.previousTurn?.detectedGalaxy || null,
      };
    } else {
      this.turnCount = 1;
      this.previousTurn = null;
    }

    return {
      advice,
      turnCount: this.turnCount,
    };
  }
}
