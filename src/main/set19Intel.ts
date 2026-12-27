import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  MetaCompEntry,
  Set19ArtifactGuide,
  Set19GalaxyRule,
  Set19IntelPack,
  Set19KrItemStat,
  Set19KrUnitStat,
  Set19SimCarryBuild,
} from '../shared/types';
import { matchDictionaryTerms } from './localOcr';

export interface CollabNarrowResult {
  matchedGroupCount: number;
  detectedCollabChampions: string[];
  remainingChampions: string[];
  summary: string;
}

export interface GalaxyCompAdjustment {
  delta: number;
  reason: string | null;
}

/**
 * 디스크에 빌드된 세트 19 실전 인텔리전스 팩(set19-intel.json) 로드
 * (Riot 공식 Data Dragon ko_KR + 콜라보 40세트 + 은하계 25종 + 유물 32종 + KR 챌린저 19.2 + 19.2b DPS 시뮬레이션)
 */
export function loadSet19Intel(
  projectRoot: string,
  userDataMetaDir?: string
): Set19IntelPack | null {
  const candidates = [
    userDataMetaDir ? path.join(userDataMetaDir, 'set19-intel.json') : '',
    path.join(projectRoot, 'data', 'meta', 'set19-intel.json'),
  ].filter(Boolean);

  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Set19IntelPack;
        if (parsed && Array.isArray(parsed.collabGroups) && Array.isArray(parsed.galaxies)) {
          return parsed;
        }
      }
    } catch {
      // 손상 시 다음 경로 시도
    }
  }
  return null;
}

/**
 * 상단 알림/중앙 텍스트에서 세트 19 은하계(25종) 감지
 */
export function detectGalaxyFromLines(
  lines: string[],
  intel: Set19IntelPack | null
): Set19GalaxyRule | null {
  if (!intel?.galaxies?.length || lines.length === 0) return null;

  const compactAll = lines.join(' ').replace(/\s+/g, '').toLowerCase();
  // 1. 정확/부분 포함 매칭 우선
  for (const g of intel.galaxies) {
    for (const alias of g.aliases) {
      const compactAlias = alias.replace(/\s+/g, '').toLowerCase();
      if (compactAlias.length >= 3 && compactAll.includes(compactAlias)) {
        return g;
      }
    }
  }

  // 2. 자모 퍼지 매칭 (엄격 기준 0.82 이상으로 오탐 방지)
  const koNames = intel.galaxies.map((g) => g.nameKo);
  const fuzzyHits = matchDictionaryTerms(lines, koNames, { minSimilarity: 0.82 });
  if (fuzzyHits.length > 0) {
    return intel.galaxies.find((g) => g.nameKo === fuzzyHits[0]) || null;
  }

  return null;
}

/**
 * 화면 텍스트에서 패치 19.2b 오른 유물(32종) 감지
 */
export function detectArtifactsFromLines(
  lines: string[],
  intel: Set19IntelPack | null
): Set19ArtifactGuide[] {
  if (!intel?.artifacts?.length || lines.length === 0) return [];
  const names = intel.artifacts.map((a) => a.nameKo);
  const hits = matchDictionaryTerms(lines, names, { minSimilarity: 0.80 });
  if (hits.length === 0) return [];

  const found: Set19ArtifactGuide[] = [];
  for (const hit of hits) {
    const guide = intel.artifacts.find((a) => a.nameKo === hit);
    if (guide) found.push(guide);
  }
  return found.slice(0, 3);
}

/**
 * 화면 텍스트에서 세트 19 상징(Emblem) 감지
 */
export function detectEmblemsFromLines(
  lines: string[],
  intel: Set19IntelPack | null
): Set19KrItemStat[] {
  if (!intel?.krChallenger?.emblems?.length || lines.length === 0) return [];
  const names = intel.krChallenger.emblems.map((e) => e.nameKo);
  const hits = matchDictionaryTerms(lines, names, { minSimilarity: 0.82 });
  if (hits.length === 0) return [];

  const found: Set19KrItemStat[] = [];
  for (const hit of hits) {
    const stat = intel.krChallenger.emblems.find((e) => e.nameKo === hit);
    if (stat) found.push(stat);
  }
  return found.slice(0, 3);
}

/**
 * 세트 19 '콜라보' 40세트 확정 추론
 * - 콜라보 특성이 활성화되어 있거나, 콜라보 기물이 2종 이상 잡혀 후보 세트가 1~3개로 좁혀질 때만 결과 반환
 */
export function narrowCollabGroups(
  detectedChampions: string[],
  activeTraits: string[],
  intel: Set19IntelPack | null
): CollabNarrowResult | null {
  if (!intel?.collabGroups?.length || detectedChampions.length === 0) return null;

  const hasCollabTrait = activeTraits.some((t) => /콜라보|collab/i.test(t));
  const uniqueCollabPool = new Set<string>();
  for (const g of intel.collabGroups) {
    for (const c of g.champions) uniqueCollabPool.add(c);
  }

  // 소나는 모든 콜라보 판에 고정이므로 조합 특정 시 제외
  const relevant = detectedChampions.filter(
    (c) => c !== intel.collabSona && uniqueCollabPool.has(c)
  );
  if (relevant.length === 0) return null;
  if (!hasCollabTrait && relevant.length < 3) return null;

  // 감지된 콜라보 기물을 모두 포함하는 그룹 탐색 (없으면 최대 교집합 그룹 탐색)
  let exactMatches = intel.collabGroups.filter((g) =>
    relevant.every((c) => g.champions.includes(c))
  );

  // 콜라보 특성이 켜졌는데 비콜라보 기물이 섞여 0개가 된 경우, 최대 교집합으로 완화
  if (exactMatches.length === 0 && hasCollabTrait) {
    let bestOverlap = 0;
    const scored = intel.collabGroups.map((g) => {
      const overlap = relevant.filter((c) => g.champions.includes(c)).length;
      if (overlap > bestOverlap) bestOverlap = overlap;
      return { g, overlap };
    });
    if (bestOverlap >= 2) {
      exactMatches = scored.filter((x) => x.overlap === bestOverlap).map((x) => x.g);
    }
  }

  if (exactMatches.length === 0) return null;
  // 콜라보 특성이 없는 일반 화면에서는 유일(1~2개)하게 좁혀질 때만 오탐 방지 출력
  if (!hasCollabTrait && exactMatches.length > 2) return null;
  if (exactMatches.length > 5) return null;

  const detectedSet = new Set(relevant);
  const remainingFreq = new Map<string, number>();
  for (const g of exactMatches) {
    for (const ch of g.champions) {
      if (!detectedSet.has(ch)) {
        remainingFreq.set(ch, (remainingFreq.get(ch) || 0) + 1);
      }
    }
  }
  const remainingChampions = [...remainingFreq.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .slice(0, 5);

  const summary =
    exactMatches.length === 1
      ? `콜라보 #${exactMatches[0].id} 확정 (${exactMatches[0].champions.join('·')})`
      : `콜라보 후보 ${exactMatches.length}세트 압축 (유력: ${remainingChampions.slice(0, 4).join('·')})`;

  return {
    matchedGroupCount: exactMatches.length,
    detectedCollabChampions: relevant,
    remainingChampions,
    summary,
  };
}

function inferCompStyleTags(comp: MetaCompEntry): string[] {
  const tags: string[] = [];
  const text = `${comp.playstyle} ${comp.name}`.toLowerCase();
  if (/1코|1단계|하이퍼/.test(text)) tags.push('reroll-1');
  if (/2코|2단계/.test(text)) tags.push('reroll-2');
  if (/3코|3단계/.test(text)) tags.push('reroll-3');
  if (/리롤/.test(text) && tags.length === 0) tags.push('reroll-1', 'reroll-2', 'reroll-3');
  if (/패스트\s*9|9레벨|95|밸류/.test(text)) tags.push('fast-9');
  if (/패스트\s*8|8레벨|운영|표준|스탠다드/.test(text)) tags.push('fast-8');
  if (tags.length === 0) tags.push('fast-8');
  return tags;
}

/**
 * 세트 19 은하계(Galaxy) 규칙을 메타 덱 추천 점수에 반영
 */
export function computeGalaxyCompAdjustment(
  comp: MetaCompEntry,
  galaxy: Set19GalaxyRule | null
): GalaxyCompAdjustment {
  if (!galaxy) return { delta: 0, reason: null };

  const compStyles = inferCompStyleTags(comp);
  let delta = 0;
  let reason: string | null = null;

  if (galaxy.favoredStyles.some((s) => compStyles.includes(s))) {
    delta += 1.6;
    reason = `[${galaxy.nameKo}] 은하계 시너지 강하게 유리`;
  } else if (galaxy.slightStyles.some((s) => compStyles.includes(s))) {
    delta += 0.8;
    reason = `[${galaxy.nameKo}] 은하계 시너지 소폭 유리`;
  }

  if (galaxy.favoredUnits.some((u) => comp.units.includes(u))) {
    delta += 1.2;
    reason = `[${galaxy.nameKo}] 핵심 기물 우대`;
  }

  if (galaxy.favoredEmblems && comp.coreBuilds.some((b) => b.items.some((i) => i.includes('상징')))) {
    delta += 1.0;
    reason = `[${galaxy.nameKo}] 상징 덱 강세`;
  }

  return { delta, reason };
}

/**
 * 상점에서 KR 챌린저 19.2 최상위 고밸류 기물(평균등수 3.35 이하, 표본 100+) 포착
 */
export function findKrHighValueShopHits(
  shopChampions: string[],
  intel: Set19IntelPack | null
): Set19KrUnitStat[] {
  if (!intel?.krChallenger?.units || shopChampions.length === 0) return [];
  const hits: Set19KrUnitStat[] = [];
  for (const name of shopChampions) {
    const stat = intel.krChallenger.units[name];
    if (stat && stat.games >= 100 && stat.avgPlacement <= 3.35) {
      hits.push(stat);
    }
  }
  hits.sort((a, b) => a.avgPlacement - b.avgPlacement);
  return hits.slice(0, 2);
}

/**
 * 패치 19.2b 전투 시뮬레이터 기준 캐리 최적 3신기 조회
 */
export function getSimBestItemsForCarry(
  championName: string,
  intel: Set19IntelPack | null
): Set19SimCarryBuild | null {
  if (!intel?.simBestItems || !championName) return null;
  const clean = championName.replace(/\(.*\)$/, '').trim();
  return intel.simBestItems[clean] || null;
}
