import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  CarryBuildInfo,
  LatestMetaSnapshot,
  MetaStatItem,
  PatchAnchorInfo,
  SetLookupDictionary,
  SourceFreshnessAudit,
} from '../shared/types';
import {
  RawSourceComp,
  buildCoachMetaContext,
  checkPostPatchFreshness,
  computePostPatchWindowDays,
  extractIsoDate,
  isPatchAtLeast,
  mergeMultiSourceComps,
  parsePatchVersion,
} from './metaFilter';

const HTTP_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/html, */*',
  'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8',
};

interface KoreanLookupMaps {
  unitByApi: Map<string, { name: string; cost: number; enName?: string; traits?: string[] }>;
  unitByEnLower: Map<string, { name: string; cost: number }>;
  traitByApi: Map<string, string>;
  itemByApi: Map<string, string>;
  itemByEnLower: Map<string, string>;
  augmentByApi: Map<string, string>;
}

function emptyLookups(): KoreanLookupMaps {
  return {
    unitByApi: new Map(),
    unitByEnLower: new Map(),
    traitByApi: new Map(),
    itemByApi: new Map(),
    itemByEnLower: new Map(),
    augmentByApi: new Map(),
  };
}

function normalizeLookupKey(str: string): string {
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchTextWithTimeout(url: string, timeoutMs = 15000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: HTTP_HEADERS, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const text = await res.text();
    if (/just a moment|cf-browser-verification|verify you are human/i.test(text.slice(0, 2000))) {
      throw new Error('봇 차단 페이지 감지됨');
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 15000): Promise<T> {
  const text = await fetchTextWithTimeout(url, timeoutMs);
  return JSON.parse(text) as T;
}

function parseMonthDayToIso(monthDayStr: string, fallbackYear: number): string | null {
  const koMatch = monthDayStr.match(/(\d{1,2})월\s*(\d{1,2})일/);
  if (koMatch) {
    const m = String(Number(koMatch[1])).padStart(2, '0');
    const d = String(Number(koMatch[2])).padStart(2, '0');
    return `${fallbackYear}-${m}-${d}`;
  }
  const months: Record<string, string> = {
    january: '01',
    february: '02',
    march: '03',
    april: '04',
    may: '05',
    june: '06',
    july: '07',
    august: '08',
    september: '09',
    october: '10',
    november: '11',
    december: '12',
  };
  const enMatch = monthDayStr.match(
    /(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})/i
  );
  if (enMatch) {
    const m = months[enMatch[1].toLowerCase()];
    const d = String(Number(enMatch[2])).padStart(2, '0');
    return `${fallbackYear}-${m}-${d}`;
  }
  return null;
}

function extractPatchHighlightsFromMarkdown(markdown: string): PatchAnchorInfo['patchHighlights'] {
  const result: PatchAnchorInfo['patchHighlights'] = {
    traits: [],
    champions: [],
    itemsAndAugments: [],
    systemChanges: [],
  };

  let currentSection = '';
  for (const rawLine of markdown.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    const heading = line.match(/^#{2,4}\s+(.+)$/);
    if (heading) {
      currentSection = heading[1].trim();
      continue;
    }

    if (!line.startsWith('- ')) continue;
    const content = line.slice(2).trim();
    if (!content || content.length > 140) continue;

    // 수치 화살표가 있는 핵심 밸런스 변경 라인 우선 추출
    const hasArrow = /→|⇒|>>>/.test(content);

    if (/특성/i.test(currentSection)) {
      if (hasArrow || result.traits.length < 4) result.traits.push(content);
    } else if (/챔피언|유닛/i.test(currentSection)) {
      if (hasArrow) result.champions.push(content);
    } else if (/아이템|유물|증강/i.test(currentSection)) {
      if (hasArrow || result.itemsAndAugments.length < 4) result.itemsAndAugments.push(content);
    } else if (/체계|조우자|해금|공동/i.test(currentSection)) {
      if (result.systemChanges.length < 6) result.systemChanges.push(content);
    }
  }

  return {
    traits: result.traits.slice(0, 10),
    champions: result.champions.slice(0, 16),
    itemsAndAugments: result.itemsAndAugments.slice(0, 10),
    systemChanges: result.systemChanges.slice(0, 6),
  };
}

function inferSetName(setNumber: number, markdown: string): string {
  if (setNumber === 19 || /프리즘\s*투어/.test(markdown)) return '프리즘 투어';
  if (setNumber === 18 || /신비의\s*숲/.test(markdown)) return '신비의 숲';
  if (setNumber === 17 || /우주의\s*신/.test(markdown)) return '우주의 신들';
  return `세트 ${setNumber}`;
}

/**
 * 로컬 패치노트 아카이브 + 공식 Riot EN/KO 최신 패치 페이지를 조합해
 * 최신 본 패치(예: 19.2)와 최신 B패치(예: 19.2b, 2026-12-18) 기준점을 자동 판별
 */
export async function resolveLatestPatchAnchor(projectRoot: string): Promise<PatchAnchorInfo> {
  const indexPath = path.join(projectRoot, 'data', 'patch-notes', 'index.json');
  let basePatch = '19.2';
  let basePatchDate = '2026-12-15';
  let slug = 'teamfight-tactics-patch-19-2';
  let sourceUrl = `https://teamfighttactics.leagueoflegends.com/ko-kr/news/game-updates/${slug}/`;
  let markdown = '';

  if (fs.existsSync(indexPath)) {
    const idxData = JSON.parse(fs.readFileSync(indexPath, 'utf-8')) as {
      patches?: Array<{
        version: string;
        date: string;
        slug: string;
        url: string;
        files?: { markdown?: string };
      }>;
    };
    const latest = idxData.patches?.[idxData.patches.length - 1];
    if (latest) {
      basePatch = latest.version;
      basePatchDate = latest.date;
      slug = latest.slug;
      sourceUrl = latest.url;
      if (latest.files?.markdown) {
        const mdPath = path.join(projectRoot, 'data', 'patch-notes', latest.files.markdown);
        if (fs.existsSync(mdPath)) {
          markdown = fs.readFileSync(mdPath, 'utf-8');
        }
      }
    }
  }

  const parsedBase = parsePatchVersion(basePatch);
  const setNumber = parsedBase?.major ?? 19;
  const fallbackYear = Number(basePatchDate.slice(0, 4)) || new Date().getFullYear();

  let effectivePatch = basePatch;
  let effectivePatchDate = basePatchDate;
  const midPatchNotes: string[] = [];

  // 공식 EN-US 패치 페이지에서 최신 MID-PATCH UPDATES(B패치 등) 실시간 확인
  try {
    const enUrl = `https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/${slug}/`;
    const enHtml = await fetchTextWithTimeout(enUrl, 10000);
    const nextM = enHtml.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (nextM) {
      const nextData = JSON.parse(nextM[1]) as {
        props?: {
          pageProps?: {
            page?: {
              blades?: Array<{
                type?: string;
                fragmentId?: string;
                title?: string;
                characters?: Array<{
                  changes?: Array<{
                    title?: string;
                    description?: { body?: string };
                  }>;
                }>;
              }>;
            };
          };
        };
      };

      const midBlade = nextData.props?.pageProps?.page?.blades?.find(
        (b) =>
          b.type === 'characterChanges' &&
          (/MID-PATCH/i.test(b.fragmentId || '') || /MID-PATCH/i.test(b.title || ''))
      );

      if (midBlade?.characters?.length) {
        let midDate = '';
        for (const ch of midBlade.characters) {
          for (const item of ch.changes || []) {
            if (item.title) {
              const maybeDate = parseMonthDayToIso(item.title, fallbackYear);
              if (maybeDate && maybeDate >= basePatchDate) {
                if (!midDate || maybeDate > midDate) {
                  midDate = maybeDate;
                }
              }
            }
            const body = item.description?.body || '';
            const liMatches = [...body.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) =>
              stripHtml(m[1])
            );
            for (const li of liMatches) {
              if (li) midPatchNotes.push(li);
            }
          }
        }

        if (midDate && midDate > basePatchDate) {
          effectivePatchDate = midDate;
          effectivePatch = `${basePatch}b`;
        }
      }
    }
  } catch {
    // 네트워크 실패 시 로컬 패치 정보 유지
  }

  return {
    setNumber,
    setName: inferSetName(setNumber, markdown),
    basePatch,
    basePatchDate,
    effectivePatch,
    effectivePatchDate,
    midPatchNotes,
    patchHighlights: extractPatchHighlightsFromMarkdown(markdown),
    sourceUrl,
  };
}

async function fetchKoreanLookups(setNumber: number): Promise<KoreanLookupMaps> {
  const maps = emptyLookups();
  try {
    const url = `https://data.metatft.com/lookups/TFTSet${setNumber}_latest_ko_kr.json`;
    const data = await fetchJsonWithTimeout<{
      units?: Array<{
        apiName?: string;
        characterName?: string;
        name?: string;
        en_name?: string;
        cost?: number;
        traits?: string[];
      }>;
      traits?: Array<{ apiName?: string; name?: string; en_name?: string }>;
      items?: Array<{ apiName?: string; name?: string; en_name?: string }>;
      augments?: Array<{ apiName?: string; name?: string; en_name?: string }>;
    }>(url, 15000);

    for (const u of data.units || []) {
      if (!u.name) continue;
      const entry = {
        name: u.name,
        cost: Number(u.cost || 0),
        enName: u.en_name,
        traits: Array.isArray(u.traits) ? u.traits : [],
      };
      if (u.apiName) maps.unitByApi.set(u.apiName, entry);
      if (u.characterName) maps.unitByApi.set(u.characterName, entry);
      if (u.en_name) maps.unitByEnLower.set(normalizeLookupKey(u.en_name), { name: u.name, cost: entry.cost });
    }
    for (const t of data.traits || []) {
      if (t.apiName && t.name) maps.traitByApi.set(t.apiName, t.name);
    }
    for (const it of data.items || []) {
      if (!it.name) continue;
      if (it.apiName) maps.itemByApi.set(it.apiName, it.name);
      if (it.en_name) maps.itemByEnLower.set(normalizeLookupKey(it.en_name), it.name);
      if (it.apiName) {
        const short = it.apiName.replace(/^DA_|^TFT\d*_Item_|^TFT_Item_/i, '');
        maps.itemByEnLower.set(normalizeLookupKey(short), it.name);
      }
    }
    for (const aug of data.augments || []) {
      if (aug.apiName && aug.name) maps.augmentByApi.set(aug.apiName, aug.name);
    }
  } catch {
    // 폴백으로 타 사이트 참조 테이블 활용
  }
  return maps;
}

function resolveUnitKorean(apiOrKey: string, lookups: KoreanLookupMaps): string {
  if (!apiOrKey) return '';
  const direct = lookups.unitByApi.get(apiOrKey);
  if (direct) return direct.name;

  const stripped = apiOrKey
    .replace(/^DA_\d+_/i, '')
    .replace(/^DA_/i, '')
    .replace(/^TFT\d+_/i, '')
    .replace(/\d+$/g, '');
  const byEn = lookups.unitByEnLower.get(normalizeLookupKey(stripped));
  if (byEn) return byEn.name;
  return stripped || apiOrKey;
}

function resolveTraitKorean(apiOrKey: string, lookups: KoreanLookupMaps): string {
  if (!apiOrKey) return '';
  const base = apiOrKey.replace(/_\d+$/, '');
  const direct = lookups.traitByApi.get(base) || lookups.traitByApi.get(apiOrKey);
  if (direct) return direct;
  return base.replace(/^DA_|^TFT\d+_/i, '').replace(/\d+$/g, '');
}

function resolveItemKorean(apiOrKey: string, lookups: KoreanLookupMaps): string {
  if (!apiOrKey) return '';
  const direct = lookups.itemByApi.get(apiOrKey);
  if (direct) return direct;
  const cleaned = apiOrKey
    .replace(/^DA_Item_|^DA_|^TFT\d*_Item_|^TFT_Item_/i, '')
    .replace(/_Radiant$|_Artifact$/i, '');
  const byEn = lookups.itemByEnLower.get(normalizeLookupKey(cleaned));
  if (byEn) return byEn;
  // 구명칭 매핑 (예: LoLCHESS GuardianAngel -> 밤의 끝자락, Guardbreaker -> 타격대의 철퇴)
  const legacyAliases: Record<string, string> = {
    guardianangel: '밤의 끝자락',
    guardbreaker: '타격대의 철퇴',
    redemption: '정령의 형상',
    statikkshiv: '공허의 지팡이',
    runaanshurricane: '크라켄의 분노',
  };
  return legacyAliases[normalizeLookupKey(cleaned)] || cleaned || apiOrKey;
}

function calcPlacementStats(places: number[]): {
  games: number;
  avgPlacement: number;
  top4Rate: number;
  winRate: number;
} {
  const counts = places.slice(0, 8);
  const games = counts.reduce((a, b) => a + b, 0);
  if (games <= 0) {
    return { games: 0, avgPlacement: 4.5, top4Rate: 50, winRate: 12.5 };
  }
  let weighted = 0;
  for (let i = 0; i < counts.length; i++) {
    weighted += counts[i] * (i + 1);
  }
  const top4 = (counts[0] || 0) + (counts[1] || 0) + (counts[2] || 0) + (counts[3] || 0);
  const wins = counts[0] || 0;
  return {
    games,
    avgPlacement: Number((weighted / games).toFixed(2)),
    top4Rate: Number(((top4 / games) * 100).toFixed(1)),
    winRate: Number(((wins / games) * 100).toFixed(1)),
  };
}

/**
 * 1. MetaTFT 수집기 (최신 패치 이후 일수만 동적 쿼리)
 */
async function collectMetaTft(
  anchor: PatchAnchorInfo,
  lookups: KoreanLookupMaps
): Promise<{
  audit: SourceFreshnessAudit;
  comps: RawSourceComp[];
  topUnits: MetaStatItem[];
  topItems: MetaStatItem[];
  topTraits: MetaStatItem[];
}> {
  const days = computePostPatchWindowDays(anchor.effectivePatchDate);
  const url = `https://api-hc.metatft.com/tft-comps-api/comps_stats?queue=1100&days=${days}`;
  try {
    const [compsData, compsStats, unitStats, itemStats, traitStats] = await Promise.all([
      fetchJsonWithTimeout<{
        results?: {
          data?: {
            tft_set?: string;
            cluster_details?: Record<
              string,
              {
                Cluster?: number;
                units_string?: string;
                traits_string?: string;
                name?: Array<{ name?: string; type?: string }>;
                levelling?: string;
                builds?: Array<{
                  unit?: string;
                  buildName?: string[];
                  count?: number;
                  avg?: number;
                }>;
                top_augments?: Array<{ augment?: string }>;
              }
            >;
          };
        };
      }>('https://api-hc.metatft.com/tft-comps-api/comps_data'),
      fetchJsonWithTimeout<{
        updated?: number;
        tft_set?: string;
        results?: Array<{ cluster?: string; places?: number[]; count?: number }>;
      }>(url),
      fetchJsonWithTimeout<{
        results?: Array<{ unit?: string; places?: number[] }>;
      }>(`https://api-hc.metatft.com/tft-stat-api/units?queue=1100&days=${days}`),
      fetchJsonWithTimeout<{
        results?: Array<{ itemName?: string; places?: number[] }>;
      }>(`https://api-hc.metatft.com/tft-stat-api/items?queue=1100&days=${days}`),
      fetchJsonWithTimeout<{
        results?: Array<{ trait?: string; places?: number[] }>;
      }>(`https://api-hc.metatft.com/tft-stat-api/traits?queue=1100&days=${days}`),
    ]);

    const tftSet = compsData.results?.data?.tft_set || compsStats.tft_set || '';
    const updatedIso = compsStats.updated ? new Date(compsStats.updated).toISOString().slice(0, 10) : null;
    const expectedSet = `TFTSet${anchor.setNumber}`;
    if (tftSet && tftSet !== expectedSet) {
      throw new Error(`세트 불일치 (${tftSet} != ${expectedSet})`);
    }

    const totalGames = compsStats.results?.[0]?.places?.[0] || 0;
    const details = compsData.results?.data?.cluster_details || {};
    const statsByCluster = new Map<string, number[]>();
    for (const row of compsStats.results || []) {
      if (row.cluster && Array.isArray(row.places) && row.places.length >= 8) {
        statsByCluster.set(String(row.cluster), row.places);
      }
    }

    const comps: RawSourceComp[] = [];
    for (const [clusterKey, detail] of Object.entries(details)) {
      const places = statsByCluster.get(clusterKey);
      if (!places) continue;
      const st = calcPlacementStats(places);
      if (st.games < 15000) continue;

      const units = (detail.units_string || '')
        .split(',')
        .map((s) => resolveUnitKorean(s.trim(), lookups))
        .filter(Boolean);

      const traits = (detail.traits_string || '')
        .split(',')
        .map((s) => resolveTraitKorean(s.trim(), lookups))
        .filter(Boolean);

      const titleParts = (detail.name || [])
        .map((part) => {
          if (!part.name) return '';
          return part.type === 'trait'
            ? resolveTraitKorean(part.name, lookups)
            : resolveUnitKorean(part.name, lookups);
        })
        .filter(Boolean);
      const name = titleParts.join(' ') || `${traits[0] || ''} ${units[0] || '메타 조합'}`.trim();

      const coreBuilds: CarryBuildInfo[] = [];
      const seenChamp = new Set<string>();
      for (const b of detail.builds || []) {
        if (!b.unit || !b.buildName?.length) continue;
        const champKo = resolveUnitKorean(b.unit, lookups);
        if (!champKo || seenChamp.has(champKo)) continue;
        seenChamp.add(champKo);
        coreBuilds.push({
          champion: champKo,
          items: b.buildName.map((it) => resolveItemKorean(it, lookups)).filter(Boolean),
        });
        if (coreBuilds.length >= 3) break;
      }

      const augments = (detail.top_augments || [])
        .map((a) => (a.augment ? lookups.augmentByApi.get(a.augment) || '' : ''))
        .filter(Boolean)
        .slice(0, 4);

      const levellingStr = detail.levelling || '';
      const playstyle = /slow\s*roll|reroll|lvl\s*[567]/i.test(levellingStr)
        ? '리롤'
        : /fast\s*9|lvl\s*9/i.test(levellingStr)
        ? '패스트 9렙'
        : '8~9렙 운영';

      comps.push({
        sourceName: 'MetaTFT',
        name,
        avgPlacement: st.avgPlacement,
        top4Rate: st.top4Rate,
        winRate: st.winRate,
        sampleGames: st.games,
        playstyle,
        units,
        traits,
        coreBuilds,
        augments,
        patchVersion: anchor.effectivePatch,
        updatedAt: updatedIso || new Date().toISOString().slice(0, 10),
        isKoreanName: true,
      });
    }

    comps.sort((a, b) => (a.avgPlacement ?? 5) - (b.avgPlacement ?? 5));

    // 유닛/아이템/특성 통계
    const topUnits: MetaStatItem[] = (unitStats.results || [])
      .filter((r) => r.unit && Array.isArray(r.places) && r.places.length >= 8)
      .map((r) => {
        const info = lookups.unitByApi.get(r.unit!);
        const st = calcPlacementStats(r.places!);
        return {
          name: info?.name || resolveUnitKorean(r.unit!, lookups),
          apiName: r.unit!,
          cost: info?.cost,
          ...st,
        };
      })
      .filter((u) => u.games >= 30000 && (u.cost === undefined || u.cost >= 1))
      .sort((a, b) => a.avgPlacement - b.avgPlacement)
      .slice(0, 15);

    const topItems: MetaStatItem[] = (itemStats.results || [])
      .filter(
        (r) =>
          r.itemName &&
          Array.isArray(r.places) &&
          r.places.length >= 8 &&
          !/Component|Radiant|Emblem|Spatula|FryingPan|Consumable|Scroll|Tactician|Assist|Support|Quest/i.test(
            r.itemName
          )
      )
      .map((r) => {
        const st = calcPlacementStats(r.places!);
        return {
          name: resolveItemKorean(r.itemName!, lookups),
          apiName: r.itemName!,
          ...st,
        };
      })
      .filter((it) => it.games >= 50000 && !/^DA_/.test(it.name) && !/두루마리|전략가의/.test(it.name))
      .sort((a, b) => a.avgPlacement - b.avgPlacement)
      .slice(0, 15);

    const topTraits: MetaStatItem[] = (traitStats.results || [])
      .filter((r) => r.trait && Array.isArray(r.places) && r.places.length >= 8)
      .map((r) => {
        const st = calcPlacementStats(r.places!);
        const tierNum = r.trait!.match(/_(\d+)$/)?.[1];
        const baseName = resolveTraitKorean(r.trait!, lookups);
        return {
          name: tierNum ? `${baseName} (${tierNum}구간)` : baseName,
          apiName: r.trait!,
          ...st,
        };
      })
      .filter((t) => t.games >= 40000 && !/UniqueTrait/i.test(t.apiName))
      .sort((a, b) => a.avgPlacement - b.avgPlacement)
      .slice(0, 12);

    return {
      audit: {
        sourceId: 'metatft',
        sourceName: 'MetaTFT',
        url: 'https://www.metatft.com/comps',
        status: 'ok',
        detectedPatch: `${anchor.effectivePatch} (${tftSet})`,
        dataWindowLabel: `최근 ${days}일 랭크 (${anchor.effectivePatchDate} 이후)`,
        strictlyPostPatch: true,
        totalFetched: Object.keys(details).length,
        keptAfterFilter: Math.min(comps.length, 30),
        excludedStale: 0,
        excludedSamples: [],
        sampleGames: totalGames,
      },
      comps: comps.slice(0, 30),
      topUnits,
      topItems,
      topTraits,
    };
  } catch (err) {
    return {
      audit: {
        sourceId: 'metatft',
        sourceName: 'MetaTFT',
        url: 'https://www.metatft.com/comps',
        status: 'error',
        detectedPatch: null,
        dataWindowLabel: `최근 ${days}일`,
        strictlyPostPatch: false,
        totalFetched: 0,
        keptAfterFilter: 0,
        excludedStale: 0,
        excludedSamples: [],
        errorMessage: err instanceof Error ? err.message : String(err),
      },
      comps: [],
      topUnits: [],
      topItems: [],
      topTraits: [],
    };
  }
}

/**
 * 2. OP.GG TFT 수집기 (최근 72시간 플래티넘+ 통계, 패치 버전 엄격 검증)
 */
async function collectOpggTft(
  anchor: PatchAnchorInfo,
  lookups: KoreanLookupMaps
): Promise<{ audit: SourceFreshnessAudit; comps: RawSourceComp[] }> {
  const url = 'https://tft.op.gg/meta-trends/comps';
  try {
    const html = await fetchTextWithTimeout(url, 15000);
    const titlePatch =
      html.match(/패치\s*(\d+\.\d+[a-z]?)/i)?.[1] ||
      html.match(/patch\s*(\d+\.\d+[a-z]?)/i)?.[1] ||
      null;
    const dateMatch = html.match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.\s*기준/);
    const detectedDate = dateMatch
      ? `${dateMatch[1]}-${String(Number(dateMatch[2])).padStart(2, '0')}-${String(Number(dateMatch[3])).padStart(2, '0')}`
      : null;
    const gamesMatch = html.match(/보드\s*([\d,]+)개/);
    const totalGames = gamesMatch ? Number(gamesMatch[1].replace(/,/g, '')) : undefined;

    const freshness = checkPostPatchFreshness(
      { patchVersion: titlePatch, updatedAt: detectedDate },
      anchor
    );
    if (!freshness.keep) {
      return {
        audit: {
          sourceId: 'opgg',
          sourceName: 'OP.GG TFT',
          url,
          status: 'skipped',
          detectedPatch: titlePatch,
          dataWindowLabel: '최근 72시간 플래티넘+',
          strictlyPostPatch: false,
          totalFetched: 0,
          keptAfterFilter: 0,
          excludedStale: 1,
          excludedSamples: [freshness.reason || '구버전 패치'],
        },
        comps: [],
      };
    }

    // RSC __next_f 스트림 결합 후 JSON 배열 파싱
    const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g)].map((m) => {
      try {
        return JSON.parse(`"${m[1]}"`) as string;
      } catch {
        return '';
      }
    });
    const combined = chunks.join('');

    const extractJsonArray = (haystack: string, keyPrefix: string, startFrom = 0): unknown[] => {
      const idx = haystack.indexOf(keyPrefix, startFrom);
      if (idx === -1) return [];
      const arrStart = haystack.indexOf('[', idx);
      if (arrStart === -1) return [];
      let depth = 0;
      let inStr = false;
      let esc = false;
      for (let i = arrStart; i < haystack.length; i++) {
        const ch = haystack[i];
        if (inStr) {
          if (esc) esc = false;
          else if (ch === '\\') esc = true;
          else if (ch === '"') inStr = false;
        } else {
          if (ch === '"') inStr = true;
          else if (ch === '[') depth++;
          else if (ch === ']') {
            depth--;
            if (depth === 0) {
              try {
                return JSON.parse(haystack.slice(arrStart, i + 1)) as unknown[];
              } catch {
                return [];
              }
            }
          }
        }
      }
      return [];
    };

    // comps 바로 앞의 메타 데이터 객체에서 champions/items/comps 테이블 추출
    const firstDeckIdx = combined.indexOf('"labDeckId"');
    const searchStart = Math.max(0, firstDeckIdx - 250000);
    const compsArr = extractJsonArray(combined, '"comps":[', Math.max(0, firstDeckIdx - 500)) as Array<{
      name?: string;
      integratedTier?: { tier?: string };
      stats?: {
        avgPlacement?: number;
        winRate?: number;
        top4Rate?: number;
        count?: number;
      };
      isReroll?: boolean;
      level?: number;
      units?: Array<{
        champion?: number;
        items?: number[];
        star?: number;
        role?: string;
        isCore?: boolean;
      }>;
    }>;

    // OP.GG 메타 객체의 generation 필드에서 정확한 패치/실행시각 추출
    const genMatch = combined.match(
      /"generation":\{"artifactVersion":"[^"]+","runId":"(\d{8})T\d+Z","set":(\d+),"patch":"([^"]+)"\}/
    );
    const exactPatch = genMatch?.[3] || titlePatch;
    const exactDate = genMatch?.[1]
      ? `${genMatch[1].slice(0, 4)}-${genMatch[1].slice(4, 6)}-${genMatch[1].slice(6, 8)}`
      : detectedDate;

    // 인덱스 기반 챔피언/아이템 사전 탐색:
    // u.champion / u.items 정수는 ability/components 속성을 가진 사전 테이블(첫 등장 순서)을 참조함
    let champTable: Array<{ key?: string; name?: string; ability?: unknown }> = [];
    let itemTable: Array<{ key?: string; name?: string; components?: unknown }> = [];

    let pos = 0;
    while (pos < firstDeckIdx) {
      const cPos = combined.indexOf('"champions":[', pos);
      if (cPos === -1 || cPos > firstDeckIdx) break;
      const parsed = extractJsonArray(combined, '"champions":[', cPos) as Array<{
        key?: string;
        name?: string;
        ability?: unknown;
      }>;
      if (parsed.length >= 20 && parsed[0]?.name) {
        // ability 필드가 있는 메인 덱 사전 테이블을 최우선 선택
        if (parsed[0]?.ability) {
          champTable = parsed;
          break;
        }
        if (champTable.length === 0) {
          champTable = parsed;
        }
      }
      pos = cPos + 15;
    }

    pos = 0;
    while (pos < firstDeckIdx) {
      const iPos = combined.indexOf('"items":[', pos);
      if (iPos === -1 || iPos > firstDeckIdx) break;
      const parsed = extractJsonArray(combined, '"items":[', iPos) as Array<{
        key?: string;
        name?: string;
        components?: unknown;
      }>;
      if (parsed.length >= 20 && parsed[0]?.name) {
        if (parsed[0]?.components) {
          itemTable = parsed;
          break;
        }
        if (itemTable.length === 0) {
          itemTable = parsed;
        }
      }
      pos = iPos + 12;
    }

    const comps: RawSourceComp[] = [];
    for (const c of compsArr) {
      if (!c.name || !c.stats?.avgPlacement) continue;
      const units: string[] = [];
      const coreBuilds: CarryBuildInfo[] = [];

      for (const u of c.units || []) {
        const ch = typeof u.champion === 'number' ? champTable[u.champion] : undefined;
        const unitName = ch?.name || (ch?.key ? resolveUnitKorean(ch.key, lookups) : '');
        if (!unitName) continue;
        units.push(unitName);

        const itemNames = (u.items || [])
          .map((itIdx) => {
            const it = itemTable[itIdx];
            return it?.name || (it?.key ? resolveItemKorean(it.key, lookups) : '');
          })
          .filter(Boolean);

        if (itemNames.length > 0 && (u.isCore || u.role === 'carry' || u.role === 'tank')) {
          coreBuilds.push({
            champion: unitName,
            items: itemNames.slice(0, 3),
            star: u.star,
            role: u.role,
          });
        }
      }

      const rawTier = (c.integratedTier?.tier || '').toUpperCase();
      const tier: 'S' | 'A' | 'B' | 'C' =
        rawTier === 'OP' || rawTier === 'S'
          ? 'S'
          : rawTier === 'A'
          ? 'A'
          : rawTier === 'B'
          ? 'B'
          : 'C';

      comps.push({
        sourceName: 'OP.GG',
        name: c.name,
        tier,
        avgPlacement: Number(c.stats.avgPlacement.toFixed(2)),
        top4Rate:
          typeof c.stats.top4Rate === 'number'
            ? Number((c.stats.top4Rate * 100).toFixed(1))
            : null,
        winRate:
          typeof c.stats.winRate === 'number'
            ? Number((c.stats.winRate * 100).toFixed(1))
            : null,
        sampleGames: c.stats.count || 0,
        playstyle: c.isReroll ? '리롤' : c.level && c.level >= 9 ? '패스트 9렙' : '8~9렙 운영',
        units: [...new Set(units)],
        traits: [],
        coreBuilds: coreBuilds.slice(0, 3),
        augments: [],
        patchVersion: exactPatch,
        updatedAt: exactDate,
        isKoreanName: true,
      });
    }

    return {
      audit: {
        sourceId: 'opgg',
        sourceName: 'OP.GG TFT',
        url,
        status: comps.length > 0 ? 'ok' : 'partial',
        detectedPatch: exactPatch,
        dataWindowLabel: `최근 72시간 플래티넘+ (${exactDate || '실시간'})`,
        strictlyPostPatch: true,
        totalFetched: compsArr.length,
        keptAfterFilter: comps.length,
        excludedStale: 0,
        excludedSamples: [],
        sampleGames: totalGames,
      },
      comps,
    };
  } catch (err) {
    return {
      audit: {
        sourceId: 'opgg',
        sourceName: 'OP.GG TFT',
        url,
        status: 'error',
        detectedPatch: null,
        dataWindowLabel: '최근 72시간',
        strictlyPostPatch: false,
        totalFetched: 0,
        keptAfterFilter: 0,
        excludedStale: 0,
        excludedSamples: [],
        errorMessage: err instanceof Error ? err.message : String(err),
      },
      comps: [],
    };
  }
}

/**
 * 3. LoLCHESS.GG 수집기 (한국 대표 메타 티어표, v19.2b 패치 버전 엄격 확인)
 */
async function collectLolchess(
  anchor: PatchAnchorInfo,
  lookups: KoreanLookupMaps
): Promise<{ audit: SourceFreshnessAudit; comps: RawSourceComp[] }> {
  const url = 'https://lolchess.gg/meta';
  try {
    const html = await fetchTextWithTimeout(url, 15000);
    const nextM = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (!nextM) throw new Error('__NEXT_DATA__ 없음');

    const nextData = JSON.parse(nextM[1]) as {
      props?: {
        pageProps?: {
          dehydratedState?: {
            queries?: Array<{
              queryKey?: unknown[];
              state?: { data?: Record<string, unknown> };
            }>;
          };
        };
      };
    };

    const queries = nextData.props?.pageProps?.dehydratedState?.queries || [];
    const champRefData = queries.find((q) => q.queryKey?.[0] === 'championRefs')?.state?.data as
      | { champions?: Array<{ key?: string; ingameKey?: string; name?: string }> }
      | undefined;
    const itemRefData = queries.find((q) => q.queryKey?.[0] === 'itemRefs')?.state?.data as
      | { items?: Array<{ key?: string; ingameKey?: string; name?: string }> }
      | undefined;
    const guidesData = queries.find((q) => q.queryKey?.[0] === 'getGuideDecks')?.state?.data as
      | {
          guides?: Array<{ key?: string; name?: string }>;
          guideDecks?: Array<{
            name?: string;
            tier?: string;
            tag?: string;
            season?: string;
            data?: {
              slots?: Array<{ champion?: string; star?: number; items?: string[] }>;
              augments?: string[];
            };
          }>;
        }
      | undefined;
    const exaltedData = queries.find((q) => q.queryKey?.[0] === 'getMetaDeckExalted')?.state
      ?.data as
      | { patchRevisions?: Array<{ patchVersion?: string }> }
      | undefined;

    const liveGuideName = guidesData?.guides?.[0]?.name || '';
    const detectedPatch =
      exaltedData?.patchRevisions?.[0]?.patchVersion ||
      liveGuideName.match(/(\d+\.\d+[a-z]?)/i)?.[1] ||
      null;

    const freshness = checkPostPatchFreshness({ patchVersion: detectedPatch }, anchor);
    if (!freshness.keep) {
      return {
        audit: {
          sourceId: 'lolchess',
          sourceName: 'LoLCHESS.GG',
          url,
          status: 'skipped',
          detectedPatch,
          dataWindowLabel: liveGuideName || '라이브 메타',
          strictlyPostPatch: false,
          totalFetched: guidesData?.guideDecks?.length || 0,
          keptAfterFilter: 0,
          excludedStale: guidesData?.guideDecks?.length || 0,
          excludedSamples: [freshness.reason || '구버전 패치'],
        },
        comps: [],
      };
    }

    const lcChampMap = new Map<string, string>();
    for (const c of champRefData?.champions || []) {
      if (c.key && c.name) lcChampMap.set(c.key, c.name);
      if (c.ingameKey && c.name) lcChampMap.set(c.ingameKey, c.name);
    }
    const lcItemMap = new Map<string, string>();
    for (const it of itemRefData?.items || []) {
      if (it.key && it.name) lcItemMap.set(it.key, it.name);
      if (it.ingameKey && it.name) lcItemMap.set(it.ingameKey, it.name);
    }

    const rawDecks = guidesData?.guideDecks || [];
    const expectedSeason = `set${anchor.setNumber}`;
    const comps: RawSourceComp[] = [];
    let excludedStale = 0;
    const excludedSamples: string[] = [];

    for (const deck of rawDecks) {
      if (!deck.name) continue;
      if (deck.season && deck.season.toLowerCase() !== expectedSeason) {
        excludedStale++;
        excludedSamples.push(`${deck.name} (${deck.season})`);
        continue;
      }

      const units: string[] = [];
      const coreBuilds: CarryBuildInfo[] = [];
      let hasThreeStar = false;

      for (const slot of deck.data?.slots || []) {
        if (!slot.champion) continue;
        const unitName =
          lcChampMap.get(slot.champion) || resolveUnitKorean(slot.champion, lookups);
        if (!unitName) continue;
        units.push(unitName);
        if ((slot.star ?? 0) >= 3) hasThreeStar = true;

        if (slot.items && slot.items.length > 0) {
          const itemNames = slot.items
            .map((k) => lcItemMap.get(k) || resolveItemKorean(k, lookups))
            .filter(Boolean);
          if (itemNames.length > 0) {
            coreBuilds.push({
              champion: unitName,
              items: itemNames.slice(0, 3),
              star: slot.star,
            });
          }
        }
      }

      const rawTier = (deck.tier || '').toUpperCase();
      const tier: 'S' | 'A' | 'B' | 'C' =
        rawTier === 'S' ? 'S' : rawTier === 'A' ? 'A' : rawTier === 'B' ? 'B' : 'C';

      comps.push({
        sourceName: 'LoLCHESS',
        name: deck.name,
        tier,
        playstyle: /리롤/.test(deck.name) || hasThreeStar ? '리롤' : '8~9렙 운영',
        units: [...new Set(units)],
        traits: [],
        coreBuilds: coreBuilds.slice(0, 3),
        augments: [],
        patchVersion: detectedPatch,
        isKoreanName: true,
      });
    }

    return {
      audit: {
        sourceId: 'lolchess',
        sourceName: 'LoLCHESS.GG',
        url,
        status: 'ok',
        detectedPatch,
        dataWindowLabel: liveGuideName || `패치 ${detectedPatch} 라이브`,
        strictlyPostPatch: true,
        totalFetched: rawDecks.length,
        keptAfterFilter: comps.length,
        excludedStale,
        excludedSamples: excludedSamples.slice(0, 5),
      },
      comps,
    };
  } catch (err) {
    return {
      audit: {
        sourceId: 'lolchess',
        sourceName: 'LoLCHESS.GG',
        url,
        status: 'error',
        detectedPatch: null,
        dataWindowLabel: '라이브 메타',
        strictlyPostPatch: false,
        totalFetched: 0,
        keptAfterFilter: 0,
        excludedStale: 0,
        excludedSamples: [],
        errorMessage: err instanceof Error ? err.message : String(err),
      },
      comps: [],
    };
  }
}

/**
 * 4. Tactics.tools 수집기 (글로벌 랭크 통계 조합)
 */
async function collectTacticsTools(
  anchor: PatchAnchorInfo,
  lookups: KoreanLookupMaps
): Promise<{ audit: SourceFreshnessAudit; comps: RawSourceComp[] }> {
  const url = 'https://tactics.tools/team-compositions';
  try {
    const html = await fetchTextWithTimeout(url, 15000);
    const nextM = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (!nextM) throw new Error('__NEXT_DATA__ 없음');

    const nextData = JSON.parse(nextM[1]) as {
      props?: {
        pageProps?: {
          aperture?: { patch?: { _0?: number } };
          initialData?: {
            count?: number;
            groups?: Array<{
              full?: {
                comps?: Array<{
                  units?: string[];
                  extraTraits?: string[];
                  count?: number;
                  place?: number;
                  top4?: number;
                  win?: number;
                }>;
              };
            }>;
          };
        };
      };
    };

    const pp = nextData.props?.pageProps;
    const rawPatchCode = pp?.aperture?.patch?._0;
    const groups = pp?.initialData?.groups || [];
    const totalGames = pp?.initialData?.count || 0;

    const comps: RawSourceComp[] = [];
    let totalFetched = 0;
    let excludedStale = 0;
    const excludedSamples: string[] = [];
    const setSuffixRegex = new RegExp(`(?:_|^)(?:DA_)?(?:${anchor.setNumber}_|[A-Za-z]+${anchor.setNumber}$)`);

    for (const g of groups) {
      const groupComps = g.full?.comps || [];
      for (const c of groupComps) {
        totalFetched++;
        const rawUnits = c.units || [];
        if (rawUnits.length < 4 || !c.count || c.count < 1500) continue;

        // 현재 세트(예: 19) 기물 여부 확인
        const matchesCurrentSet = rawUnits.some(
          (u) => u.includes(`${anchor.setNumber}`) || setSuffixRegex.test(u)
        );
        if (!matchesCurrentSet) {
          excludedStale++;
          excludedSamples.push(rawUnits.slice(0, 3).join(','));
          continue;
        }

        const units = rawUnits.map((u) => resolveUnitKorean(u, lookups)).filter(Boolean);
        const traits = [...new Set((c.extraTraits || []).map((t) => resolveTraitKorean(t, lookups)).filter(Boolean))];
        const name = `${traits[0] || ''} ${units[units.length - 1] || units[0]}`.trim();

        comps.push({
          sourceName: 'Tactics.tools',
          name,
          avgPlacement: typeof c.place === 'number' ? Number(c.place.toFixed(2)) : null,
          top4Rate:
            typeof c.top4 === 'number' && c.count > 0
              ? Number(((c.top4 / c.count) * 100).toFixed(1))
              : null,
          winRate:
            typeof c.win === 'number' && c.count > 0
              ? Number(((c.win / c.count) * 100).toFixed(1))
              : null,
          sampleGames: c.count,
          units,
          traits,
          coreBuilds: [],
          augments: [],
          patchVersion: anchor.effectivePatch,
          updatedAt: new Date().toISOString().slice(0, 10),
        });
      }
    }

    comps.sort((a, b) => (a.avgPlacement ?? 5) - (b.avgPlacement ?? 5));

    return {
      audit: {
        sourceId: 'tacticstools',
        sourceName: 'Tactics.tools',
        url,
        status: comps.length > 0 ? 'ok' : 'partial',
        detectedPatch: rawPatchCode ? `live-id:${rawPatchCode} (Set ${anchor.setNumber})` : `Set ${anchor.setNumber}`,
        dataWindowLabel: '최신 라이브 패치 랭크 통계',
        strictlyPostPatch: true,
        totalFetched,
        keptAfterFilter: Math.min(comps.length, 25),
        excludedStale,
        excludedSamples: excludedSamples.slice(0, 5),
        sampleGames: totalGames,
      },
      comps: comps.slice(0, 25),
    };
  } catch (err) {
    return {
      audit: {
        sourceId: 'tacticstools',
        sourceName: 'Tactics.tools',
        url,
        status: 'error',
        detectedPatch: null,
        dataWindowLabel: '라이브 통계',
        strictlyPostPatch: false,
        totalFetched: 0,
        keptAfterFilter: 0,
        excludedStale: 0,
        excludedSamples: [],
        errorMessage: err instanceof Error ? err.message : String(err),
      },
      comps: [],
    };
  }
}

/**
 * 5. TFTAcademy 수집기 (개별 가이드의 updated 타임스탬프까지 엄격 필터링!)
 */
async function collectTftAcademy(
  anchor: PatchAnchorInfo,
  lookups: KoreanLookupMaps
): Promise<{ audit: SourceFreshnessAudit; comps: RawSourceComp[] }> {
  const url = 'https://tftacademy.com/tierlist/comps';
  try {
    const html = await fetchTextWithTimeout(url, 15000);
    const sitePatch =
      html.match(/Patch\s*(\d+\.\d+[a-z]?)/i)?.[1] || null;

    if (sitePatch && !isPatchAtLeast(sitePatch, anchor.basePatch)) {
      return {
        audit: {
          sourceId: 'tftacademy',
          sourceName: 'TFTAcademy',
          url,
          status: 'skipped',
          detectedPatch: sitePatch,
          dataWindowLabel: `패치 ${sitePatch}`,
          strictlyPostPatch: false,
          totalFetched: 0,
          keptAfterFilter: 0,
          excludedStale: 1,
          excludedSamples: [`사이트 전체 구버전 (${sitePatch})`],
        },
        comps: [],
      };
    }

    // 페이지 내 이스케이프된 better_guides 객체들을 안전하게 파싱
    const guides: Array<{
      title?: string;
      tier?: string;
      style?: string;
      updated?: string;
      isPublic?: boolean;
      disabled?: boolean;
      set?: number;
      finalComp?: Array<{ apiName?: string; items?: string[]; stars?: number }>;
    }> = [];

    const marker = '\\"collectionName\\":\\"better_guides\\"';
    let pos = 0;
    while (true) {
      const idx = html.indexOf(marker, pos);
      if (idx === -1) break;
      pos = idx + marker.length;

      // 해당 마커를 포함하는 JSON 객체의 시작 `{`과 끝 `}` 찾기
      let start = idx;
      let backDepth = 0;
      while (start > 0 && idx - start < 20000) {
        const ch = html[start];
        if (ch === '}') backDepth++;
        else if (ch === '{') {
          if (backDepth === 0) break;
          backDepth--;
        }
        start--;
      }

      if (html[start] !== '{') continue;

      let end = start;
      let depth = 0;
      let inStr = false;
      let esc = false;
      while (end < html.length && end - start < 35000) {
        const ch = html[end];
        if (inStr) {
          if (esc) esc = false;
          else if (ch === '\\') esc = true;
          else if (ch === '"') inStr = false;
        } else {
          if (ch === '"') inStr = true;
          else if (ch === '{') depth++;
          else if (ch === '}') {
            depth--;
            if (depth === 0) {
              end++;
              break;
            }
          }
        }
        end++;
      }

      const rawEscapedObj = html.slice(start, end);
      try {
        // 문자열 리터럴 내부 이스케이프(\")를 복원하여 JSON 파싱
        const unescaped = JSON.parse(`"${rawEscapedObj.replace(/(?<!\\)"/g, '\\"')}"`) as string;
        const parsed = JSON.parse(unescaped) as (typeof guides)[number];
        if (parsed && parsed.title) {
          guides.push(parsed);
        }
      } catch {
        // 이스케이프 형태가 다른 경우 정규식 폴백
        const title = rawEscapedObj.match(/\\"title\\":\\"([^\\"]+)\\"/)?.[1];
        const tier = rawEscapedObj.match(/\\"tier\\":\\"([^\\"]+)\\"/)?.[1];
        const style = rawEscapedObj.match(/\\"style\\":\\"([^\\"]+)\\"/)?.[1];
        const updated = rawEscapedObj.match(/\\"updated\\":\\"([^\\"]+)\\"/)?.[1];
        const finalMatches = [...rawEscapedObj.matchAll(/\\"apiName\\":\\"(DA_[^\\"]+)\\"/g)].map(
          (m) => ({ apiName: m[1] })
        );
        if (title) {
          guides.push({ title, tier, style, updated, isPublic: true, disabled: false, finalComp: finalMatches });
        }
      }
    }

    const comps: RawSourceComp[] = [];
    let excludedStale = 0;
    const excludedSamples: string[] = [];

    for (const g of guides) {
      if (g.disabled || g.isPublic === false) continue;
      if (typeof g.set === 'number' && g.set !== anchor.setNumber) {
        excludedStale++;
        excludedSamples.push(`${g.title} (Set ${g.set})`);
        continue;
      }

      const check = checkPostPatchFreshness(
        { patchVersion: sitePatch, updatedAt: g.updated || null },
        anchor
      );
      if (!check.keep) {
        excludedStale++;
        excludedSamples.push(`${g.title} (${extractIsoDate(g.updated) || '날짜없음'})`);
        continue;
      }

      const units: string[] = [];
      const coreBuilds: CarryBuildInfo[] = [];
      for (const u of g.finalComp || []) {
        if (!u.apiName) continue;
        const unitKo = resolveUnitKorean(u.apiName, lookups);
        if (!unitKo) continue;
        units.push(unitKo);
        if (u.items && u.items.length > 0) {
          const itemNames = u.items.map((it) => resolveItemKorean(it, lookups)).filter(Boolean);
          if (itemNames.length > 0) {
            coreBuilds.push({
              champion: unitKo,
              items: itemNames.slice(0, 3),
              star: u.stars,
            });
          }
        }
      }

      const rawTier = (g.tier || '').toUpperCase();
      const tier: 'S' | 'A' | 'B' | 'C' =
        rawTier === 'S' ? 'S' : rawTier === 'A' ? 'A' : rawTier === 'B' ? 'B' : 'C';

      comps.push({
        sourceName: 'TFTAcademy',
        name: g.title || 'TFTAcademy Comp',
        tier,
        playstyle: /reroll/i.test(g.style || '') ? '리롤' : /fast\s*9/i.test(g.style || '') ? '패스트 9렙' : '8~9렙 운영',
        units: [...new Set(units)],
        traits: [],
        coreBuilds: coreBuilds.slice(0, 3),
        augments: [],
        patchVersion: sitePatch,
        updatedAt: g.updated || null,
      });
    }

    return {
      audit: {
        sourceId: 'tftacademy',
        sourceName: 'TFTAcademy',
        url,
        status: comps.length > 0 ? 'ok' : 'partial',
        detectedPatch: sitePatch,
        dataWindowLabel: `패치 ${sitePatch || anchor.effectivePatch} · 개별 가이드 날짜 검증 (${anchor.effectivePatchDate} 이후)`,
        strictlyPostPatch: true,
        totalFetched: guides.length,
        keptAfterFilter: comps.length,
        excludedStale,
        excludedSamples: excludedSamples.slice(0, 6),
      },
      comps,
    };
  } catch (err) {
    return {
      audit: {
        sourceId: 'tftacademy',
        sourceName: 'TFTAcademy',
        url,
        status: 'error',
        detectedPatch: null,
        dataWindowLabel: '챌린저 티어표',
        strictlyPostPatch: false,
        totalFetched: 0,
        keptAfterFilter: 0,
        excludedStale: 0,
        excludedSamples: [],
        errorMessage: err instanceof Error ? err.message : String(err),
      },
      comps: [],
    };
  }
}

export function getMetaPaths(
  projectRoot: string,
  writableDir?: string
): {
  bundledDir: string;
  metaDir: string;
  jsonPath: string;
  contextPath: string;
  lookupPath: string;
} {
  const bundledDir = path.join(projectRoot, 'data', 'meta');
  const metaDir = writableDir || bundledDir;
  return {
    bundledDir,
    metaDir,
    jsonPath: path.join(metaDir, 'latest-meta.json'),
    contextPath: path.join(metaDir, 'coach-context.md'),
    lookupPath: path.join(metaDir, 'set-lookup-ko.json'),
  };
}

export function loadSavedMetaSnapshot(
  projectRoot: string,
  writableDir?: string
): LatestMetaSnapshot | null {
  const candidates = writableDir
    ? [
        path.join(writableDir, 'latest-meta.json'),
        path.join(projectRoot, 'data', 'meta', 'latest-meta.json'),
      ]
    : [path.join(projectRoot, 'data', 'meta', 'latest-meta.json')];

  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        return JSON.parse(raw) as LatestMetaSnapshot;
      }
    } catch {
      // 다음 후보 경로로 폴백
    }
  }
  return null;
}

export function loadSavedSetLookup(
  projectRoot: string,
  writableDir?: string
): SetLookupDictionary | null {
  const candidates = writableDir
    ? [
        path.join(writableDir, 'set-lookup-ko.json'),
        path.join(projectRoot, 'data', 'meta', 'set-lookup-ko.json'),
      ]
    : [path.join(projectRoot, 'data', 'meta', 'set-lookup-ko.json')];

  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        return JSON.parse(raw) as SetLookupDictionary;
      }
    } catch {
      // 다음 후보 경로로 폴백
    }
  }
  return null;
}

function buildSetLookupDictionary(
  setNumber: number,
  lookups: KoreanLookupMaps
): SetLookupDictionary {
  const champByName = new Map<string, { name: string; cost: number; traits: string[] }>();
  for (const entry of lookups.unitByApi.values()) {
    if (!entry.name || entry.cost <= 0) continue;
    if (!champByName.has(entry.name)) {
      champByName.set(entry.name, {
        name: entry.name,
        cost: entry.cost,
        traits: entry.traits || [],
      });
    }
  }
  return {
    setNumber,
    updatedAt: new Date().toISOString(),
    champions: [...champByName.values()],
    traits: [...new Set(lookups.traitByApi.values())].filter(Boolean),
    items: [...new Set(lookups.itemByApi.values())].filter(Boolean),
    augments: [...new Set(lookups.augmentByApi.values())].filter(Boolean),
  };
}

/**
 * 최신 패치 기준점 탐지 → 5개 TFT 통계 사이트 병렬 수집 → 최신 패치 이후 데이터만 엄격 필터링 → 교차 병합 및 저장
 */
export async function syncLatestPatchMeta(
  projectRoot: string,
  writableDir?: string
): Promise<LatestMetaSnapshot> {
  const anchor = await resolveLatestPatchAnchor(projectRoot);
  const lookups = await fetchKoreanLookups(anchor.setNumber);

  const [metaTftRes, opggRes, lolchessRes, tacticsRes, academyRes] = await Promise.all([
    collectMetaTft(anchor, lookups),
    collectOpggTft(anchor, lookups),
    collectLolchess(anchor, lookups),
    collectTacticsTools(anchor, lookups),
    collectTftAcademy(anchor, lookups),
  ]);

  const sources: SourceFreshnessAudit[] = [
    metaTftRes.audit,
    opggRes.audit,
    lolchessRes.audit,
    tacticsRes.audit,
    academyRes.audit,
  ];

  const allRawComps: RawSourceComp[] = [
    ...opggRes.comps,
    ...metaTftRes.comps,
    ...lolchessRes.comps,
    ...tacticsRes.comps,
    ...academyRes.comps,
  ];

  const consensusComps = mergeMultiSourceComps(allRawComps);

  const partialSnapshot: Omit<LatestMetaSnapshot, 'coachPromptContext'> = {
    generatedAt: new Date().toISOString(),
    anchor,
    sources,
    consensusComps,
    topUnits: metaTftRes.topUnits,
    topItems: metaTftRes.topItems,
    topTraits: metaTftRes.topTraits,
  };

  const coachPromptContext = buildCoachMetaContext(partialSnapshot);
  const snapshot: LatestMetaSnapshot = {
    ...partialSnapshot,
    coachPromptContext,
  };

  const { metaDir, jsonPath, contextPath, lookupPath } = getMetaPaths(projectRoot, writableDir);
  fs.mkdirSync(metaDir, { recursive: true });
  fs.writeFileSync(jsonPath, JSON.stringify(snapshot, null, 2), 'utf-8');
  fs.writeFileSync(contextPath, coachPromptContext + '\n', 'utf-8');

  const lookupDict = buildSetLookupDictionary(anchor.setNumber, lookups);
  if (lookupDict.champions.length > 0) {
    fs.writeFileSync(lookupPath, JSON.stringify(lookupDict, null, 2), 'utf-8');
  }

  return snapshot;
}
