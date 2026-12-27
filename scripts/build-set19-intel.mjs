import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data', 'community-research', 'github', 'set19-data');
const OUT_PATH = path.join(ROOT_DIR, 'data', 'meta', 'set19-intel.json');

// 세트 19 은하계 25종 공식/통용 한국어 명칭 및 별칭 테이블
const GALAXY_KO_NAMES = {
  'galaxy-augment-crescendo': { ko: '증강 크레센도', aliases: ['증강 크레센도', '크레센도', 'Augment Crescendo'] },
  'galaxy-cheaper-levels': { ko: '레벨업 할인', aliases: ['레벨업 할인', '저렴한 레벨업', 'Cheaper Levels'] },
  'galaxy-golden-gala': { ko: '골든 갈라', aliases: ['골든 갈라', '황금 갈라', 'Golden Gala'] },
  'galaxy-scouting-party': { ko: '정찰 파티', aliases: ['정찰 파티', '스카우팅 파티', 'Scouting Party'] },
  'galaxy-completed-item-anvil': { ko: '완성 아이템 모루', aliases: ['완성 아이템 모루', '완성템 모루', 'Completed Item Anvil'] },
  'galaxy-component-anvils': { ko: '조합 아이템 모루', aliases: ['조합 아이템 모루', '조합템 모루', 'Component Anvils'] },
  'galaxy-gold-subscription': { ko: '골드 구독', aliases: ['골드 구독', 'Gold Subscription'] },
  'galaxy-golden-finale': { ko: '골든 피날레', aliases: ['골든 피날레', '황금 피날레', 'Golden Finale'] },
  'galaxy-golden-prelude': { ko: '골든 프렐류드', aliases: ['골든 프렐류드', '황금 서곡', 'Golden Prelude'] },
  'galaxy-gwens-gifts': { ko: '그웬의 선물', aliases: ['그웬의 선물', 'Gwen\'s Gifts', 'Gwens Gifts'] },
  'galaxy-item-forge': { ko: '아이템 대장간', aliases: ['아이템 대장간', 'Item Forge'] },
  'galaxy-reroll-subscription': { ko: '리롤 구독', aliases: ['리롤 구독', '새로고침 구독', 'Reroll Subscription'] },
  'galaxy-scuttle-party': { ko: '바위 게 파티', aliases: ['바위 게 파티', '바위게 파티', '바위 게 웅덩이', 'Scuttle Party'] },
  'galaxy-2-cost-start': { ko: '2단계 시작', aliases: ['2단계 시작', '2코스트 시작', '2 Cost Start'] },
  'galaxy-3-cost-start': { ko: '3단계 시작', aliases: ['3단계 시작', '3코스트 시작', '3 Cost Start'] },
  'galaxy-upgraded-start': { ko: '업그레이드 시작', aliases: ['업그레이드 시작', '2성 시작', 'Upgraded Start'] },
  'galaxy-beat-drop': { ko: '비트 드롭', aliases: ['비트 드롭', 'Beat Drop'] },
  'galaxy-emblem-ensemble': { ko: '상징의 향연', aliases: ['상징의 향연', '상징 앙상블', 'Emblem Ensemble'] },
  'galaxy-prismatic-finale': { ko: '프리즘 피날레', aliases: ['프리즘 피날레', 'Prismatic Finale'] },
  'galaxy-prismatic-opener': { ko: '프리즘 오프너', aliases: ['프리즘 오프너', '프리즘 서곡', 'Prismatic Opener'] },
  'galaxy-prismatic-party': { ko: '프리즘 파티', aliases: ['프리즘 파티', 'Prismatic Party'] },
  'galaxy-star-attraction': { ko: '스타 어트랙션', aliases: ['스타 어트랙션', '별의 매력', 'Star Attraction'] },
  'galaxy-lucky-treasure': { ko: '행운의 보물', aliases: ['행운의 보물', 'Lucky Treasure'] },
  'galaxy-prismatic-tour': { ko: '프리즘 투어', aliases: ['프리즘 투어', 'Prismatic Tour'] },
  'galaxy-superstar': { ko: '슈퍼스타', aliases: ['슈퍼스타', 'Superstar'] },
};

const PRIORITY_KO = {
  優先考慮: '최우선',
  可選: '추천',
  備選: '차선',
};

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function normEn(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function fetchRiotDDragonMaps() {
  const versions = await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json();
  const ver = versions[0];
  const base = `https://ddragon.leagueoflegends.com/cdn/${ver}/data`;
  const [koC, enC, koI, enI, koT] = await Promise.all([
    fetch(`${base}/ko_KR/tft-champion.json`).then((r) => r.json()),
    fetch(`${base}/en_US/tft-champion.json`).then((r) => r.json()),
    fetch(`${base}/ko_KR/tft-item.json`).then((r) => r.json()),
    fetch(`${base}/en_US/tft-item.json`).then((r) => r.json()),
    fetch(`${base}/ko_KR/tft-trait.json`).then((r) => r.json()),
  ]);

  const champIdToKo = new Map();
  const champEnToKo = new Map();
  for (const [id, entry] of Object.entries(koC.data || {})) {
    let name = entry.name;
    // 아칼리 2종 구분(True Damage vs K/DA)
    if (id === 'DA_Akali_TrueDamage19') name = '아칼리(True Damage)';
    else if (id === 'DA_AkaliKDA19') name = '아칼리(K/DA)';
    champIdToKo.set(id, name);
  }
  for (const [id, entry] of Object.entries(enC.data || {})) {
    const ko = champIdToKo.get(id);
    if (ko) champEnToKo.set(normEn(entry.name), ko);
  }

  const itemIdToKo = new Map();
  const itemEnToKo = new Map();
  for (const [id, entry] of Object.entries(koI.data || {})) {
    itemIdToKo.set(id, entry.name);
  }
  for (const [id, entry] of Object.entries(enI.data || {})) {
    const ko = itemIdToKo.get(id);
    if (ko && !itemEnToKo.has(normEn(entry.name))) {
      itemEnToKo.set(normEn(entry.name), ko);
    }
  }
  // 일반 완성템 영문 변형 보강
  const extraItemEn = {
    strikersflail: itemIdToKo.get('DA_StrikersFlail') || '타격대의 철퇴',
    krakensfury: itemIdToKo.get('DA_KrakensFury') || '크라켄의 분노',
    spiritvisage: itemIdToKo.get('DA_SpiritVisage') || '정령의 형상',
    voidstaff: itemIdToKo.get('DA_VoidStaff') || '공허의 지팡이',
    handofjustice: itemIdToKo.get('DA_HandOfJustice') || '정의의 손길',
    rabadonsdeathcap: itemIdToKo.get('DA_RabadonsDeathcap') || '라바돈의 죽음모자',
    guinsoosrageblade: itemIdToKo.get('DA_GuinsoosRageblade') || '구인수의 격노검',
    nashorstooth: itemIdToKo.get('DA_NashorsTooth') || '내셔의 이빨',
    archangelsstaff: itemIdToKo.get('DA_ArchangelsStaff') || '대천사의 지팡이',
    steraksgage: itemIdToKo.get('DA_SteraksGage') || '스테락의 도전',
    jeweledgauntlet: itemIdToKo.get('DA_JeweledGauntlet') || '보석 건틀릿',
    spearofshojin: itemIdToKo.get('DA_SpearOfShojin') || '쇼진의 창',
    infinityedge: itemIdToKo.get('DA_InfinityEdge') || '무한의 대검',
    lastwhisper: itemIdToKo.get('DA_LastWhisper') || '최후의 속삭임',
    deathblade: itemIdToKo.get('DA_Deathblade') || '죽음의 검',
    giantslayer: itemIdToKo.get('DA_GiantSlayer') || '거인 학살자',
    bluebuff: itemIdToKo.get('DA_BlueBuff') || '푸른 파수꾼',
    redbuff: itemIdToKo.get('DA_RedBuff') || '붉은 덩굴정령',
    adaptivehelm: itemIdToKo.get('DA_AdaptiveHelm') || '적응형 투구',
    bloodthirster: itemIdToKo.get('DA_Bloodthirster') || '피바라기',
    titansresolve: itemIdToKo.get('DA_TitansResolve') || '거인의 결의',
    edgeofnight: itemIdToKo.get('DA_EdgeOfNight') || '밤의 끝자락',
    hextechgunblade: itemIdToKo.get('DA_HextechGunblade') || '마법공학 총검',
    quicksilver: itemIdToKo.get('DA_Quicksilver') || '수은',
    morellonomicon: itemIdToKo.get('DA_Morellonomicon') || '모렐로노미콘',
  };
  for (const [k, v] of Object.entries(extraItemEn)) {
    if (!itemEnToKo.has(k)) itemEnToKo.set(k, v);
  }

  const traitIdToKo = new Map();
  for (const [id, entry] of Object.entries(koT.data || {})) {
    traitIdToKo.set(id, entry.name);
  }

  return { ver, champIdToKo, champEnToKo, itemIdToKo, itemEnToKo, traitIdToKo };
}

function summarizeGalaxyRuleKo(rules, champIdToKo) {
  if (!rules || rules.length === 0) return '특정 덱 편향 없음 — 초반 상점과 아이템 각대로 유연하게 운영하세요.';
  const msgs = [];
  for (const r of rules) {
    const w = r.when || {};
    if (r.effect === 'unplayable' && w.heroAugment) {
      if (w.heroAugment === 'any') msgs.push('영웅 증강 덱 선택 불가(프리즘 시작)');
      else if (w.heroAugment === 'gold') msgs.push('2-1 골드 영웅 증강 덱 불가');
      continue;
    }
    const strength = r.effect === 'favored' ? '강하게 유리' : r.effect === 'slight' ? '유리' : '소폭 유리';
    if (w.styles?.length) {
      const labels = w.styles.map((s) =>
        s === 'reroll-1' ? '1코 리롤'
          : s === 'reroll-2' ? '2코 리롤'
          : s === 'reroll-3' ? '3코 리롤'
          : s === 'fast-8' ? '패스트 8'
          : s === 'fast-9' ? '패스트 9'
          : s
      );
      msgs.push(`${labels.join('·')} 운영 ${strength}`);
    }
    if (w.units?.length) {
      const names = w.units.map((u) => champIdToKo.get(u) || u);
      msgs.push(`${names.join('·')} 활용 덱 ${strength}`);
    }
    if (w.emblems) {
      msgs.push(`상징 활용 덱 ${strength}`);
    }
    if (w.heroAugment && r.effect !== 'unplayable') {
      msgs.push(`${w.heroAugment === 'silver' ? '실버' : '골드'} 영웅 증강 덱 ${strength}`);
    }
  }
  return msgs.join(' / ');
}

const dd = await fetchRiotDDragonMaps();

// hadestft reference.json 으로 번체 중문 <-> API ID <-> 공식 한국어 100% 매핑 구축
const ref = readJson(path.join(DATA_DIR, 'EchoKong24__hadestft__public_data_reference.json'));
const zhTwChampToKo = new Map();
for (const c of ref.champions || []) {
  const ko = dd.champIdToKo.get(c.id);
  if (ko) {
    // 콜라보 매칭에서는 아칼리 괄호 제거한 기본 한국어명도 병행 지원
    zhTwChampToKo.set(c.name, ko.replace(/\(.*\)$/, ''));
  }
}
const zhTwItemToKo = new Map();
for (const it of ref.items || []) {
  const ko = dd.itemIdToKo.get(it.id);
  if (ko) zhTwItemToKo.set(it.name, ko);
}
// 추가 번체 약칭 보완
const zhTwItemFallback = {
  嗜血者: '피바라기',
  史特拉克手套: '스테락의 도전',
  夜色緣界: '밤의 끝자락',
  泰坦的決意: '거인의 결의',
  石像鬼磐核: '가고일 돌갑옷',
  好戰者鎧甲: '워모그의 갑옷',
  振奮盔甲: '정령의 형상',
  精進之矛: '쇼진의 창',
  鬼索的狂暴之刃: '구인수의 격노검',
  無盡之刃: '무한의 대검',
  最後的輕語: '최후의 속삭임',
  珠光護手: '보석 건틀릿',
  納什之牙: '내셔의 이빨',
  大天使之杖: '대천사의 지팡이',
  虛空之杖: '공허의 지팡이',
  莫雷洛秘典: '모렐로노미콘',
  巨人殺手: '거인 학살자',
  死亡之刃: '죽음의 검',
  海克斯科技槍刃: '마법공학 총검',
  適應性頭盔: '적응형 투구',
  正義之手: '정의의 손길',
  守護者誓言: '수호자의 맹세',
  日炎斗篷: '태양불꽃 망토',
  荊棘之甲: '덤불 조끼',
  巨龍之爪: '용의 발톱',
  王冠守衛: '크라운가드',
  堅定之心: '굳건한 심장',
  紅霸符: '붉은 덩굴정령',
  藍霸符: '푸른 파수꾼',
  水銀飾帶: '수은',
  強襲者連枷: '타격대의 철퇴',
  海妖之怒: '크라켄의 분노',
  離子火花: '이온 충격기',
  薄暮法袍: '저녁갑주',
};
for (const [tw, ko] of Object.entries(zhTwItemFallback)) {
  if (!zhTwItemToKo.has(tw)) zhTwItemToKo.set(tw, ko);
}

// 1) 콜라보 40세트 확정표 (한국어 변환)
const rawCollabs = readJson(path.join(DATA_DIR, 'EchoKong24__hadestft__src_domain_collab-groups.json'));
const collabGroups = (rawCollabs.groups || []).map((g) => ({
  id: g.id,
  champions: g.champions.map((twName) => {
    const mapped = zhTwChampToKo.get(twName);
    if (!mapped) throw new Error(`콜라보 기물 한국어 매핑 누락: ${twName}`);
    return mapped;
  }),
}));

// 2) 세트 19 은하계 25종 + 전략 가중치 규칙
const rawGalaxies = readJson(path.join(DATA_DIR, 'EddieH80__dao-tft__src_data_galaxies.json'));
const rawGalaxyRules = readJson(path.join(DATA_DIR, 'EddieH80__dao-tft__src_data_galaxy-rules.json'));
const galaxies = (rawGalaxies.galaxies || []).map((g) => {
  const koMeta = GALAXY_KO_NAMES[g.id] || { ko: g.name, aliases: [g.name] };
  const rules = rawGalaxyRules.galaxies?.[g.id] || [];
  const favoredStyles = new Set();
  const slightStyles = new Set();
  const favoredUnits = new Set();
  let favoredEmblems = false;
  let unplayableHeroAugment = null;

  for (const r of rules) {
    const w = r.when || {};
    if (r.effect === 'favored') {
      for (const s of w.styles || []) favoredStyles.add(s);
      for (const u of w.units || []) favoredUnits.add((dd.champIdToKo.get(u) || u).replace(/\(.*\)$/, ''));
      if (w.emblems) favoredEmblems = true;
    } else if (r.effect === 'slight') {
      for (const s of w.styles || []) slightStyles.add(s);
    } else if (r.effect === 'unplayable' && w.heroAugment) {
      unplayableHeroAugment = w.heroAugment;
    }
  }

  return {
    id: g.id,
    nameKo: koMeta.ko,
    nameEn: g.name,
    aliases: [...new Set([koMeta.ko, g.name, ...koMeta.aliases])],
    favoredStyles: [...favoredStyles],
    slightStyles: [...slightStyles],
    favoredUnits: [...favoredUnits],
    favoredEmblems,
    unplayableHeroAugment,
    koAdvice: summarizeGalaxyRuleKo(rules, dd.champIdToKo),
  };
});

// 3) KR 챌린저 19.2 실전 통계 (carsonhu)
const krChal = readJson(path.join(DATA_DIR, 'carsonhu__tftstats-site__data_stats_19.2_chal_kr.json'));
const krUnits = {};
for (const u of krChal.units || []) {
  const ko = dd.champIdToKo.get(u.key);
  if (!ko) continue;
  const baseKo = ko.replace(/\(.*\)$/, '');
  const entry = {
    apiName: u.key,
    nameKo: ko,
    avgPlacement: Number(u.avg.toFixed(2)),
    top4Rate: Number((u.top4 * 100).toFixed(1)),
    winRate: Number((u.win * 100).toFixed(1)),
    games: u.n,
    avg3Star: u.avg3 !== null && u.avg3 !== undefined ? Number(u.avg3.toFixed(2)) : null,
  };
  krUnits[ko] = entry;
  // 기본 이름이 없으면 대표 저장(더 표본 많은 쪽 우선)
  if (!krUnits[baseKo] || entry.games > krUnits[baseKo].games) {
    krUnits[baseKo] = entry;
  }
}

const krItemByApi = new Map();
const krEmblems = [];
const krItems = [];
for (const it of krChal.items || []) {
  let ko = dd.itemIdToKo.get(it.key);
  if (!ko && it.key.includes('Emblem')) {
    // DDragon tft-item.json에 누락된 일부 상징(예: DA_Manager19_Emblem)을 특성 사전으로 자동 복원
    const traitKey = it.key.replace(/_Emblem$/, '');
    const traitKo = dd.traitIdToKo.get(traitKey);
    if (traitKo) ko = `${traitKo} 상징`;
  }
  if (!ko) continue;
  const topHolders = (it.holders || [])
    .slice(0, 3)
    .map(([uId]) => (dd.champIdToKo.get(uId) || uId).replace(/\(.*\)$/, ''));
  const obj = {
    apiName: it.key,
    nameKo: ko,
    avgPlacement: Number(it.avg.toFixed(2)),
    top4Rate: Number((it.top4 * 100).toFixed(1)),
    winRate: Number((it.win * 100).toFixed(1)),
    games: it.n,
    topHolders,
  };
  krItemByApi.set(it.key, obj);
  if (it.key.includes('Emblem') && it.n >= 100) {
    krEmblems.push(obj);
  } else if (!it.key.includes('Component') && !it.key.includes('Artifact') && !it.key.includes('Radiant') && it.n >= 500) {
    krItems.push(obj);
  }
}
krEmblems.sort((a, b) => a.avgPlacement - b.avgPlacement);
krItems.sort((a, b) => a.avgPlacement - b.avgPlacement);

// 4) 패치 19.2b 오른 유물 32종 가이드 (hadestft + KR 챌린저 통계 병합)
const rawArtGuides = readJson(path.join(DATA_DIR, 'EchoKong24__hadestft__public_data_artifact-guides.json'));
const artifacts = (rawArtGuides.artifacts || []).map((a) => {
  const koName = dd.itemIdToKo.get(a.id) || a.id;
  const krStat = krItemByApi.get(a.id) || krItemByApi.get(a.id.replace('DA_Artifact_', 'DA_Item_Artifact_'));
  const holders = (a.holders || []).slice(0, 4).map((h) => ({
    champion: (dd.champIdToKo.get(h.championId) || h.championId).replace(/\(.*\)$/, ''),
    priority: PRIORITY_KO[h.priority] || '추천',
    pairItems: (h.pairItems || []).map((tw) => zhTwItemToKo.get(tw) || tw),
  }));
  return {
    id: a.id,
    nameKo: koName,
    tier: a.tier,
    krAvgPlacement: krStat?.avgPlacement ?? null,
    krTop4Rate: krStat?.top4Rate ?? null,
    krGames: krStat?.games ?? 0,
    holders,
  };
});

// 5) 패치 19.2b 전투 시뮬레이터 57덱 129캐리 최적 3신기 (moreda-a/tft-simulator)
const rawAudit = readJson(path.join(DATA_DIR, 'moreda-a__tft-simulator__data_19.2b_academy_audit.json'));
const simBestItems = {};
for (const [compSlug, carries] of Object.entries(rawAudit)) {
  for (const [champId, data] of Object.entries(carries || {})) {
    const koChamp = (dd.champIdToKo.get(champId) || champId).replace(/\(.*\)$/, '');
    const sc20Tank = (data.scenarios || []).find((s) => s.seconds === 20 && s.target === 'tank');
    const sc20Back = (data.scenarios || []).find((s) => s.seconds === 20 && s.target === 'backline');
    if (!sc20Tank) continue;

    const translateItem = (nameOrId) =>
      dd.itemIdToKo.get(nameOrId) || dd.itemEnToKo.get(normEn(nameOrId)) || nameOrId;

    const candidate = {
      compSlug,
      dps20Tank: Number(sc20Tank.dps.toFixed(1)),
      bestItemsTank: sc20Tank.items.map(translateItem),
      bestItemsBackline: sc20Back ? sc20Back.items.map(translateItem) : [],
    };

    // 동일 챔피언이 여러 덱에 있으면 최고 DPS 시나리오 대표 보존
    if (!simBestItems[koChamp] || candidate.dps20Tank > simBestItems[koChamp].dps20Tank) {
      simBestItems[koChamp] = candidate;
    }
  }
}

const intelPack = {
  generatedAt: new Date().toISOString(),
  setNumber: 19,
  effectivePatch: '19.2b',
  ddragonVersion: dd.ver,
  sources: {
    riotDDragon: `https://ddragon.leagueoflegends.com/cdn/${dd.ver}/data/ko_KR/`,
    collabAndArtifacts: 'EchoKong24/hadestft (2026-12-27)',
    galaxiesAndRules: 'EddieH80/dao-tft (2026-12-27)',
    krChallengerStats: `carsonhu/tftstats-site (19.2 KR Challenger, ${krChal.games} games / ${krChal.boards} boards)`,
    combatSimulator: 'moreda-a/tft-simulator (19.2b 57 comps / 129 carries)',
  },
  collabSona: '소나',
  collabGroups,
  galaxies,
  artifacts,
  krChallenger: {
    games: krChal.games,
    boards: krChal.boards,
    units: krUnits,
    emblems: krEmblems,
    items: krItems.slice(0, 25),
  },
  simBestItems,
};

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, JSON.stringify(intelPack, null, 2), 'utf-8');

const sizeKb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
console.log(`=== set19-intel.json 빌드 완료 (${sizeKb} KB) ===`);
console.log(`- Riot DDragon: ${dd.ver} (ko_KR 공식 명칭 100% 매핑)`);
console.log(`- 콜라보 확정 조합: ${collabGroups.length}세트 (샘플 #1: ${collabGroups[0].champions.join(', ')})`);
console.log(`- 세트 19 은하계: ${galaxies.length}종`);
console.log(`- 오른 유물 가이드: ${artifacts.length}종 (샘플 #1: ${artifacts[0].nameKo} [${artifacts[0].tier}] -> ${artifacts[0].holders[0]?.champion} / ${artifacts[0].holders[0]?.pairItems.join('+')})`);
console.log(`- KR 챌린저 19.2: 기물 ${Object.keys(krUnits).length}개, 상징 ${krEmblems.length}개, 완성템 ${krItems.length}개`);
console.log(`- 19.2b 전투 시뮬 최적 3신기: ${Object.keys(simBestItems).length}개 캐리 (징크스: ${simBestItems['징크스']?.bestItemsTank.join(' / ')})`);
