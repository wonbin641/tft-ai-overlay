import {
  CarryBuildInfo,
  LatestMetaSnapshot,
  MetaCompEntry,
  PatchAnchorInfo,
} from '../shared/types';

export interface ParsedPatchVersion {
  major: number;
  minor: number;
  sub: string;
  numeric: number;
}

export interface RawSourceComp {
  sourceName: string;
  name: string;
  tier?: 'S' | 'A' | 'B' | 'C';
  avgPlacement?: number | null;
  top4Rate?: number | null; // 0~100
  winRate?: number | null; // 0~100
  sampleGames?: number;
  playstyle?: string;
  units: string[];
  traits: string[];
  coreBuilds: CarryBuildInfo[];
  augments: string[];
  patchVersion?: string | null;
  updatedAt?: string | null; // YYYY-MM-DD 또는 ISO 문자열
  isKoreanName?: boolean;
}

export interface PostPatchCheckResult {
  keep: boolean;
  reason?: string;
}

export function parsePatchVersion(input: string | null | undefined): ParsedPatchVersion | null {
  if (!input) return null;
  const match = String(input).match(/(\d{1,2})\.(\d{1,2})([a-z])?/i);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const sub = (match[3] || '').toLowerCase();
  const subRank = sub ? sub.charCodeAt(0) - 96 : 0; // ''=0, a=1, b=2, c=3
  return {
    major,
    minor,
    sub,
    numeric: major * 10000 + minor * 100 + subRank,
  };
}

export function isPatchAtLeast(
  candidate: string | null | undefined,
  minimum: string
): boolean {
  const c = parsePatchVersion(candidate);
  const m = parsePatchVersion(minimum);
  if (!c || !m) return false;
  return c.numeric >= m.numeric;
}

/**
 * 롤링 윈도우 통계 API(MetaTFT 등)에 넘길 "최신 패치 이후 일수" 계산
 * 패치 당일 이전 게임이 섞이지 않도록 안전 마진 1일을 두고 [1, 7]일 범위로 제한
 */
export function computePostPatchWindowDays(
  effectivePatchDate: string,
  now: Date = new Date()
): number {
  const patchTs = Date.parse(`${effectivePatchDate.slice(0, 10)}T23:59:59Z`);
  if (Number.isNaN(patchTs)) return 3;
  const diffDays = Math.floor((now.getTime() - patchTs) / (1000 * 60 * 60 * 24));
  if (diffDays <= 1) return 1;
  return Math.min(7, diffDays);
}

export function extractIsoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = String(value).match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

/**
 * 최신 패치 이후 데이터만 엄격하게 통과시키는 필터 게이트
 */
export function checkPostPatchFreshness(
  record: { patchVersion?: string | null; updatedAt?: string | null },
  anchor: Pick<PatchAnchorInfo, 'basePatch' | 'basePatchDate' | 'effectivePatch' | 'effectivePatchDate'>
): PostPatchCheckResult {
  const parsedCandidate = parsePatchVersion(record.patchVersion);
  const parsedBase = parsePatchVersion(anchor.basePatch);
  const parsedEffective = parsePatchVersion(anchor.effectivePatch);
  const updatedDate = extractIsoDate(record.updatedAt);

  // 1. 명시적 패치 버전이 최신 본 패치보다 낮으면 즉시 제외 (예: 19.1 < 19.2)
  if (parsedCandidate && parsedBase && parsedCandidate.numeric < parsedBase.numeric) {
    return {
      keep: false,
      reason: `구버전 패치(${record.patchVersion} < ${anchor.basePatch})`,
    };
  }

  // 2. B패치가 활성화된 경우, 명시적 버전이 B패치보다 낮으면서 B패치 이후 갱신 날짜도 없으면 제외
  if (
    parsedCandidate &&
    parsedEffective &&
    parsedEffective.numeric > (parsedBase?.numeric ?? 0) &&
    parsedCandidate.numeric < parsedEffective.numeric &&
    (!updatedDate || updatedDate < anchor.effectivePatchDate)
  ) {
    return {
      keep: false,
      reason: `추가 패치 이전 버전(${record.patchVersion} < ${anchor.effectivePatch})`,
    };
  }

  // 3. 개별 업데이트 날짜가 있는 경우, 최신 유효 패치일(effectivePatchDate)보다 이전이면 엄격 제외
  if (updatedDate && updatedDate < anchor.effectivePatchDate) {
    return {
      keep: false,
      reason: `최신 패치일 이전 갱신(${updatedDate} < ${anchor.effectivePatchDate})`,
    };
  }

  // 4. 버전과 날짜가 모두 없으면 보수적으로 제외
  if (!parsedCandidate && !updatedDate) {
    return {
      keep: false,
      reason: '패치 버전 및 갱신 시각 미확인',
    };
  }

  return { keep: true };
}

function unitOverlapScore(a: string[], b: string[]): { jaccard: number; shared: number } {
  const setA = new Set(a.map((u) => u.trim()).filter(Boolean));
  const setB = new Set(b.map((u) => u.trim()).filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return { jaccard: 0, shared: 0 };
  let shared = 0;
  for (const u of setA) {
    if (setB.has(u)) shared++;
  }
  const union = setA.size + setB.size - shared;
  return { jaccard: union > 0 ? shared / union : 0, shared };
}

function tierToNumeric(tier?: 'S' | 'A' | 'B' | 'C'): number {
  if (tier === 'S') return 4;
  if (tier === 'A') return 3;
  if (tier === 'B') return 2;
  return 1;
}

function scoreToTier(avgPlacement: number | null, sourceCount: number, maxTierNum: number): 'S' | 'A' | 'B' | 'C' {
  if (avgPlacement !== null) {
    if (avgPlacement <= 4.18 || (avgPlacement <= 4.3 && sourceCount >= 3 && maxTierNum >= 4)) {
      return 'S';
    }
    if (avgPlacement <= 4.42 || (avgPlacement <= 4.5 && sourceCount >= 3)) {
      return 'A';
    }
    if (avgPlacement <= 4.65) {
      return 'B';
    }
    return 'C';
  }
  if (maxTierNum >= 4) return 'S';
  if (maxTierNum >= 3) return 'A';
  if (maxTierNum >= 2) return 'B';
  return 'C';
}

/**
 * 여러 TFT 통계 사이트에서 수집한 최신 패치 이후 조합을 유닛 중복도 기준으로 교차 병합
 */
export function mergeMultiSourceComps(rawComps: RawSourceComp[]): MetaCompEntry[] {
  interface Cluster {
    members: RawSourceComp[];
    unionUnits: Set<string>;
  }

  const clusters: Cluster[] = [];

  for (const comp of rawComps) {
    if (!comp.units || comp.units.length < 3) continue;

    let bestCluster: Cluster | null = null;
    let bestScore = 0;

    for (const cluster of clusters) {
      // 동일 사이트의 서로 다른 조합은 과도하게 합치지 않도록 제한
      const sameSourceExists = cluster.members.some((m) => m.sourceName === comp.sourceName);
      const { jaccard, shared } = unitOverlapScore(comp.units, [...cluster.unionUnits]);
      const threshold = sameSourceExists ? 0.72 : 0.44;
      if ((jaccard >= threshold || (!sameSourceExists && shared >= 5)) && jaccard > bestScore) {
        bestScore = jaccard;
        bestCluster = cluster;
      }
    }

    if (bestCluster) {
      bestCluster.members.push(comp);
      for (const u of comp.units) bestCluster.unionUnits.add(u);
    } else {
      clusters.push({
        members: [comp],
        unionUnits: new Set(comp.units),
      });
    }
  }

  const merged: MetaCompEntry[] = clusters.map((cluster, idx) => {
    const members = cluster.members;
    const sources = [...new Set(members.map((m) => m.sourceName))];

    // 한국어 대표명 우선 (OP.GG -> LoLCHESS -> MetaTFT -> 기타)
    const namePriority = ['OP.GG', 'LoLCHESS', 'MetaTFT', 'Tactics.tools', 'TFTAcademy'];
    const sortedForName = [...members].sort((a, b) => {
      const pa = namePriority.indexOf(a.sourceName);
      const pb = namePriority.indexOf(b.sourceName);
      const ra = pa === -1 ? 99 : pa;
      const rb = pb === -1 ? 99 : pb;
      if (ra !== rb) return ra - rb;
      return (b.sampleGames || 0) - (a.sampleGames || 0);
    });
    const bestName = sortedForName[0].name;

    // 통계 가중 평균 (표본 수가 있는 사이트 기준)
    let weightedPlaceSum = 0;
    let weightedTop4Sum = 0;
    let weightedWinSum = 0;
    let totalStatGames = 0;
    let top4Games = 0;
    let winGames = 0;

    for (const m of members) {
      const games = m.sampleGames || 0;
      if (typeof m.avgPlacement === 'number' && !Number.isNaN(m.avgPlacement)) {
        const w = games > 0 ? games : 1000;
        weightedPlaceSum += m.avgPlacement * w;
        totalStatGames += w;
      }
      if (typeof m.top4Rate === 'number' && !Number.isNaN(m.top4Rate)) {
        const w = games > 0 ? games : 1000;
        weightedTop4Sum += m.top4Rate * w;
        top4Games += w;
      }
      if (typeof m.winRate === 'number' && !Number.isNaN(m.winRate)) {
        const w = games > 0 ? games : 1000;
        weightedWinSum += m.winRate * w;
        winGames += w;
      }
    }

    const avgPlacement =
      totalStatGames > 0 ? Number((weightedPlaceSum / totalStatGames).toFixed(2)) : null;
    const top4Rate = top4Games > 0 ? Number((weightedTop4Sum / top4Games).toFixed(1)) : null;
    const winRate = winGames > 0 ? Number((weightedWinSum / winGames).toFixed(1)) : null;
    const sampleGames = members.reduce((s, m) => s + (m.sampleGames || 0), 0);

    // 유닛 빈도순 정렬하여 핵심 8~9기물 추출
    const unitFreq = new Map<string, number>();
    for (const m of members) {
      for (const u of m.units) {
        unitFreq.set(u, (unitFreq.get(u) || 0) + 1);
      }
    }
    const units = [...unitFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([u]) => u)
      .slice(0, 9);

    const traitFreq = new Map<string, number>();
    for (const m of members) {
      for (const t of m.traits) {
        traitFreq.set(t, (traitFreq.get(t) || 0) + 1);
      }
    }
    const traits = [...traitFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([t]) => t)
      .slice(0, 5);

    // 핵심 캐리/탱커 아이템 빌드 중복 제거 통합
    const buildByChamp = new Map<string, CarryBuildInfo>();
    for (const m of sortedForName) {
      for (const b of m.coreBuilds || []) {
        if (!b.champion || !b.items?.length) continue;
        if (!buildByChamp.has(b.champion)) {
          buildByChamp.set(b.champion, {
            champion: b.champion,
            items: b.items.slice(0, 3),
            star: b.star,
            role: b.role,
          });
        }
      }
    }
    const coreBuilds = [...buildByChamp.values()].slice(0, 3);

    const augments = [...new Set(members.flatMap((m) => m.augments || []))].slice(0, 5);
    const playstyle =
      members.find((m) => m.playstyle)?.playstyle ||
      (coreBuilds.some((b) => (b.star ?? 0) >= 3) ? '리롤' : '8~9렙 운영');

    const maxTierNum = Math.max(...members.map((m) => tierToNumeric(m.tier)));
    const tier = scoreToTier(avgPlacement, sources.length, maxTierNum);

    const dates = members
      .map((m) => extractIsoDate(m.updatedAt))
      .filter((d): d is string => Boolean(d))
      .sort();
    const latestUpdatedAt = dates.length > 0 ? dates[dates.length - 1] : undefined;

    return {
      id: `comp-${idx + 1}`,
      name: bestName,
      tier,
      sources,
      sourceCount: sources.length,
      avgPlacement,
      top4Rate,
      winRate,
      sampleGames,
      playstyle,
      units,
      traits,
      coreBuilds,
      augments,
      latestUpdatedAt,
      postPatchVerified: true,
    };
  });

  // 티어 -> 다중 사이트 일치도 -> 평균 순위(낮을수록 좋음) -> 표본 수 순 정렬
  merged.sort((a, b) => {
    const tierDiff = tierToNumeric(b.tier) - tierToNumeric(a.tier);
    if (tierDiff !== 0) return tierDiff;
    if (b.sourceCount !== a.sourceCount) return b.sourceCount - a.sourceCount;
    const pa = a.avgPlacement ?? 4.7;
    const pb = b.avgPlacement ?? 4.7;
    if (Math.abs(pa - pb) > 0.04) return pa - pb;
    return b.sampleGames - a.sampleGames;
  });

  return merged.slice(0, 24);
}

/**
 * Gemini 훈수 AI 시스템 프롬프트에 자동 주입할 컴팩트·고밀도 한국어 메타 브리핑 생성
 */
export function buildCoachMetaContext(snapshot: Omit<LatestMetaSnapshot, 'coachPromptContext'>): string {
  const { anchor, sources, consensusComps, topUnits, topItems, topTraits } = snapshot;
  const okSources = sources.filter((s) => s.status === 'ok' || s.status === 'partial');
  const lines: string[] = [];

  lines.push(`[최신 패치 및 실시간 통계 메타 브리핑 — 기준: ${anchor.effectivePatch} (${anchor.effectivePatchDate} 이후 데이터만 반영)]`);
  lines.push(
    `- 현재 시즌/패치: 세트 ${anchor.setNumber} (${anchor.setName}) · 본 패치 ${anchor.basePatch}(${anchor.basePatchDate}) / 최신 유효 패치 ${anchor.effectivePatch}(${anchor.effectivePatchDate})`
  );
  lines.push(
    `- 검증된 통계 출처 (${okSources.length}개): ${okSources
      .map((s) => `${s.sourceName}(${s.dataWindowLabel}, 채택 ${s.keptAfterFilter}건${s.excludedStale > 0 ? `/구버전 ${s.excludedStale}건 제외` : ''})`)
      .join(', ')}`
  );

  if (anchor.midPatchNotes.length > 0) {
    lines.push('');
    lines.push(`[최신 추가 패치(${anchor.effectivePatch}, ${anchor.effectivePatchDate}) 핵심 긴급 조정]`);
    for (const note of anchor.midPatchNotes.slice(0, 6)) {
      lines.push(`- ${note}`);
    }
  }

  const patchLines = [
    ...anchor.patchHighlights.traits.slice(0, 5),
    ...anchor.patchHighlights.champions.slice(0, 10),
    ...anchor.patchHighlights.itemsAndAugments.slice(0, 5),
  ];
  if (patchLines.length > 0) {
    lines.push('');
    lines.push(`[${anchor.basePatch} 본 패치 주요 밸런스 변경점]`);
    for (const item of patchLines) {
      lines.push(`- ${item}`);
    }
  }

  if (consensusComps.length > 0) {
    lines.push('');
    lines.push(`[${anchor.effectivePatch} 이후 멀티 사이트 통합 추천 메타 조합 TOP 12]`);
    for (const c of consensusComps.slice(0, 12)) {
      const statStr =
        c.avgPlacement !== null
          ? `평균 ${c.avgPlacement}등${c.top4Rate !== null ? ` · 순방 ${c.top4Rate}%` : ''}${c.winRate !== null ? ` · 승률 ${c.winRate}%` : ''}`
          : `${c.tier}티어 추천`;
      const buildsStr =
        c.coreBuilds.length > 0
          ? ` | 핵심템: ${c.coreBuilds
              .slice(0, 2)
              .map((b) => `${b.champion}(${b.items.join('/')})`)
              .join(', ')}`
          : '';
      lines.push(
        `- [${c.tier}티어 · ${c.sourceCount}개 사이트] ${c.name} (${c.playstyle}, ${statStr}) — 주요 기물: ${c.units.slice(0, 7).join(', ')}${buildsStr}`
      );
    }
  }

  if (topUnits.length > 0) {
    lines.push('');
    lines.push(`[${anchor.effectivePatch} 이후 고성능 핵심 기물 (평균 순위 상위)]`);
    lines.push(
      `- ${topUnits
        .slice(0, 10)
        .map((u) => `${u.name}(${u.cost ? `${u.cost}코 · ` : ''}${u.avgPlacement}등)`)
        .join(', ')}`
    );
  }

  if (topItems.length > 0) {
    lines.push('');
    lines.push(`[${anchor.effectivePatch} 이후 통계 상위 완성 아이템]`);
    lines.push(
      `- ${topItems
        .slice(0, 10)
        .map((it) => `${it.name}(${it.avgPlacement}등)`)
        .join(', ')}`
    );
  }

  if (topTraits.length > 0) {
    lines.push('');
    lines.push(`[${anchor.effectivePatch} 이후 통계 상위 특성]`);
    lines.push(
      `- ${topTraits
        .slice(0, 8)
        .map((t) => `${t.name}(${t.avgPlacement}등)`)
        .join(', ')}`
    );
  }

  lines.push('');
  lines.push(
    '위 데이터는 모두 최신 패치 이후 통계이므로, 구버전 패치 메타나 과거 세트 지식으로 잘못 조언하지 말고 반드시 현재 세트 19 최신 메타와 버프/너프를 우선 반영해 훈수하라.'
  );

  return lines.join('\n');
}
