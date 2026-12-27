import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  Set19IntelPack,
  Set19KrUnitStat,
  Set19SimCarryBuild,
} from '../shared/types';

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
 * KR 챌린저 19.2 최상위 고밸류 기물(평균등수 3.35 이하, 표본 100+) 조회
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
