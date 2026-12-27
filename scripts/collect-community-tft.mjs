import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'data', 'community-research');
const GH_DIR = path.join(OUT_DIR, 'github', 'readmes');
const GH_DATA_DIR = path.join(OUT_DIR, 'github', 'set19-data');
const HF_MODELS_DIR = path.join(OUT_DIR, 'huggingface', 'models');
const HF_DATASETS_DIR = path.join(OUT_DIR, 'huggingface', 'datasets');

const GH_CMD =
  'C:\\Users\\user\\.gemini\\config\\plugins\\github\\skills\\github\\scripts\\gh.cmd';

fs.mkdirSync(GH_DIR, { recursive: true });
fs.mkdirSync(GH_DATA_DIR, { recursive: true });
fs.mkdirSync(HF_MODELS_DIR, { recursive: true });
fs.mkdirSync(HF_DATASETS_DIR, { recursive: true });

// 현재 시즌(세트 19: 프리즘 투어, 패치 19.2 / 19.2b) 핵심 GitHub 저장소 목록
const PRIORITY_REPOS = [
  // 1) 세트 19 직접 데이터·통계·콜라보/해금·도감
  { repo: 'EchoKong24/hadestft', category: 'set19_data_meta' },
  { repo: 'carsonhu/tftstats-site', category: 'set19_data_meta' },
  { repo: 'noxelisdev/TFT_DDragon', category: 'set19_data_meta' },
  { repo: 'Mekr0t/prismatic-arena', category: 'set19_data_meta' },
  { repo: 'gimzdev/metaforge', category: 'set19_data_meta' },
  { repo: 'PogChan/PoggyTFT-Stats', category: 'set19_data_meta' },
  { repo: 'ProfesorJand/guiadeparche-tft', category: 'set19_data_meta' },
  { repo: 'SweetClown/TFT-Meta-Website-', category: 'set19_data_meta' },

  // 2) 실시간 AI 코치·의사결정 엔진·비전/오버레이
  { repo: 'EddieH80/dao-tft', category: 'ai_coach_overlay' },
  { repo: 'hotwinds733/tft-livecoach', category: 'ai_coach_overlay' },
  { repo: 'ZhongliangGuo/TFT-Copilot', category: 'ai_coach_overlay' },
  { repo: 'Remus3/Amberstone', category: 'ai_coach_overlay' },
  { repo: 'DanielH2018/tft-assistant', category: 'ai_coach_overlay' },
  { repo: 'Halodae99/halodae-tft-companion', category: 'ai_coach_overlay' },
  { repo: 'Quisdofeles/tft-squire', category: 'ai_coach_overlay' },
  { repo: 'vitalogism/nashmax', category: 'ai_coach_overlay' },
  { repo: 'Kaddourb/boussole-tft', category: 'ai_coach_overlay' },

  // 3) 전투 시뮬레이터·전략 훈련·강화학습/에이전트·전적 분석
  { repo: 'HugoLacaci/tft-lab', category: 'simulator_ml_analytics' },
  { repo: 'moreda-a/tft-simulator', category: 'simulator_ml_analytics' },
  { repo: 'fancy1026/tft-harness', category: 'simulator_ml_analytics' },
  { repo: 'dotoan04/TFT-Net', category: 'simulator_ml_analytics' },
  { repo: 'MielPopsssssss/TFT_GOAT', category: 'simulator_ml_analytics' },
  { repo: 'hamza-els/tft-ml', category: 'simulator_ml_analytics' },
  { repo: 'TrigTV/TFT-Assistant-APP', category: 'simulator_ml_analytics' },
  { repo: 'aryanisran/tft-match-notes', category: 'simulator_ml_analytics' },
  { repo: 'istanisavljevic/placement-study', category: 'simulator_ml_analytics' },
  { repo: 'sefepolat/TFT-News-Bot', category: 'simulator_ml_analytics' },
  { repo: 'jfd02/TFT-OCR-BOT', category: 'simulator_ml_analytics' },
];

// 세트 19 최신 패치(19.2 / 19.2b) 데이터 파일 직접 추출 대상 디렉터리
const SET19_DATA_DIRS = [
  { repo: 'EchoKong24/hadestft', dir: 'public/data', filter: (f) => f.size < 900000 && /\.json$/i.test(f.name) },
  { repo: 'EchoKong24/hadestft', dir: 'src/domain', filter: (f) => f.name === 'collab-groups.json' },
  { repo: 'EddieH80/dao-tft', dir: 'src/data', filter: (f) => f.size < 900000 && /\.json$/i.test(f.name) },
  { repo: 'EddieH80/dao-tft', dir: 'ml-data/snapshots/set19-2026-12-22', filter: (f) => /\.json$/i.test(f.name) },
  { repo: 'carsonhu/tftstats-site', dir: 'data', filter: (f) => f.size < 900000 && /^(meta|ladder|(?:stats|units)_19\.2_.*)\.json$/i.test(f.name) },
  { repo: 'hotwinds733/tft-livecoach', dir: 'data/static', filter: (f) => f.size < 900000 && /\.json$/i.test(f.name) },
  { repo: 'hotwinds733/tft-livecoach', dir: 'data/static/ddragon', filter: (f) => f.size < 900000 && /\.json$/i.test(f.name) },
  { repo: 'moreda-a/tft-simulator', dir: 'data/19.2b', filter: (f) => f.size < 900000 && /\.json$/i.test(f.name) },
  { repo: 'moreda-a/tft-simulator', dir: 'results', filter: (f) => /\.csv$/i.test(f.name) },
  { repo: 'HugoLacaci/tft-lab', dir: 'content/scenarios/augment', filter: (f) => /\.json$/i.test(f.name) },
];

const HF_QUERIES = [
  'teamfight tactics',
  'teamfight-tactics',
  'team-fight-tactics',
  'tft-set',
  'dao-tft',
  'tft-qwen',
  'tft-ai',
  'tft_agent',
];

const NOISE_RE =
  /temporal\s*fusion|time[\s-]*series|forecast|tit[\s-]*for[\s-]*tat|prisoner|moral-alignment|training\s*from\s*traces|dstc8|aihub|tft[\s_-]*lcd|ili9341|st7789|thin[\s-]*film|transistor|tft_espi|xauusd|stock|crypto|traffic|weather|electricity/i;
const STRICT_TFT_RE =
  /teamfight\s*tactics|team-fight-tactics|đấu\s*trường\s*chân\s*lý|云顶之弈|聯盟戰棋|롤토체스|전략적\s*팀\s*전투|dao[\s-]*tft|riot\s*games|metatft|lolchess|tactics\.tools|tft\s*set\s*\d|tft[\s_-]?set\d|tft_agent|tft-ai/i;

async function ghApiJson(endpoint) {
  try {
    const { stdout } = await execFileAsync('cmd.exe', ['/c', GH_CMD, 'api', endpoint], {
      timeout: 25000,
      maxBuffer: 12 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

async function fetchJson(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchText(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  }
}

async function collectGitHubDetails() {
  console.log(`[1/3] 핵심 GitHub 저장소 ${PRIORITY_REPOS.length}개 상세 정보 및 README 수집 중...`);
  const repos = [];
  for (const { repo, category } of PRIORITY_REPOS) {
    const meta = await ghApiJson(`repos/${repo}`);
    if (!meta || meta.message === 'Not Found') continue;

    const readmeObj = await ghApiJson(`repos/${repo}/readme`);
    const readmeText = readmeObj?.content
      ? Buffer.from(readmeObj.content, 'base64').toString('utf-8')
      : '';
    const rootTree = await ghApiJson(`repos/${repo}/contents`);
    const rootFiles = Array.isArray(rootTree)
      ? rootTree.map((f) => `${f.type === 'dir' ? '📁 ' : ''}${f.name}`).slice(0, 35)
      : [];

    const set19Direct = /set\s*19|tftset19|19\.1|19\.2|prismatic\s*tour|프리즘\s*투어|unlock|collab|콜라보/i.test(
      `${meta.description || ''}\n${readmeText}`
    );

    const safeFileName = `${repo.replace('/', '__')}.md`;
    const mdContent = [
      `# ${meta.full_name}`,
      '',
      `- **URL**: ${meta.html_url}`,
      `- **카테고리**: ${category}`,
      `- **설명**: ${meta.description || '-'}`,
      `- **스타 / 포크**: ★ ${meta.stargazers_count} / 🍴 ${meta.forks_count}`,
      `- **언어 / 라이선스**: ${meta.language || '-'} / ${meta.license?.spdx_id || '-'}`,
      `- **최근 푸시**: ${(meta.pushed_at || '').slice(0, 10)}`,
      `- **세트 19 직접 언급**: ${set19Direct ? '예' : '아니오'}`,
      `- **루트 구조**: ${rootFiles.join(', ')}`,
      '',
      '---',
      '',
      readmeText || '(README 없음)',
    ].join('\n');
    fs.writeFileSync(path.join(GH_DIR, safeFileName), mdContent, 'utf-8');

    repos.push({
      fullName: meta.full_name,
      url: meta.html_url,
      category,
      description: meta.description || '',
      stars: meta.stargazers_count || 0,
      forks: meta.forks_count || 0,
      language: meta.language || '',
      license: meta.license?.spdx_id || '',
      pushedAt: (meta.pushed_at || '').slice(0, 10),
      topics: meta.topics || [],
      set19Direct,
      rootFiles,
      readmeLength: readmeText.length,
      readmeSummary: readmeText
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 420),
      savedReadme: `github/readmes/${safeFileName}`,
    });
  }

  console.log('[2/3] 세트 19 최신 패치(19.2 / 19.2b) 실전 데이터 파일 추출 중...');
  const extractedDataFiles = [];
  for (const spec of SET19_DATA_DIRS) {
    const list = await ghApiJson(`repos/${spec.repo}/contents/${spec.dir}`);
    if (!Array.isArray(list)) continue;
    for (const f of list.filter((x) => x.type === 'file' && spec.filter(x)).slice(0, 25)) {
      const body = await fetchText(f.download_url);
      if (!body || body.length < 30) continue;
      const outName = `${spec.repo.replace('/', '__')}__${f.path.replace(/[\\/]/g, '_')}`;
      fs.writeFileSync(path.join(GH_DATA_DIR, outName), body, 'utf-8');
      extractedDataFiles.push({
        repo: spec.repo,
        repoPath: f.path,
        savedFile: `github/set19-data/${outName}`,
        bytes: Buffer.byteLength(body, 'utf-8'),
      });
    }
  }
  return { repos, extractedDataFiles };
}

async function collectHuggingFaceDetails() {
  console.log('[3/3] Hugging Face 진짜 롤토체스 모델·데이터셋 엄격 검증 수집 중...');
  const foundModels = new Map();
  const foundDatasets = new Map();

  for (const q of HF_QUERIES) {
    const [ms, ds] = await Promise.all([
      fetchJson(`https://huggingface.co/api/models?search=${encodeURIComponent(q)}&limit=30&sort=downloads&direction=-1`),
      fetchJson(`https://huggingface.co/api/datasets?search=${encodeURIComponent(q)}&limit=30&sort=downloads&direction=-1`),
    ]);
    for (const m of ms || []) foundModels.set(m.id, m);
    for (const d of ds || []) foundDatasets.set(d.id, d);
  }

  const models = [];
  for (const [id, m] of foundModels) {
    if (NOISE_RE.test(id)) continue;
    const detail = await fetchJson(`https://huggingface.co/api/models/${id}`);
    const readme = await fetchText(`https://huggingface.co/${id}/raw/main/README.md`);
    const files = (detail?.siblings || []).map((s) => s.rfilename);
    const blob = `${id}\n${(detail?.tags || []).join(' ')}\n${readme}\n${files.slice(0, 30).join(' ')}`;
    if (NOISE_RE.test(blob) || !STRICT_TFT_RE.test(blob)) continue;
    if (files.length <= 2 && readme.trim().length < 50) continue;

    const configJson = await fetchJson(`https://huggingface.co/${id}/raw/main/config.json`);
    const safeName = `${id.replace('/', '__')}.md`;
    const doc = [
      `# [HF Model] ${id}`,
      '',
      `- **URL**: https://huggingface.co/${id}`,
      `- **다운로드 / 좋아요**: ${detail?.downloads ?? m.downloads ?? 0} / ♥ ${detail?.likes ?? m.likes ?? 0}`,
      `- **최근 수정**: ${(detail?.lastModified || m.lastModified || '').slice(0, 10)}`,
      `- **파이프라인**: ${detail?.pipeline_tag || m.pipeline_tag || '-'}`,
      `- **아키텍처**: ${configJson?.model_type || configJson?.architectures?.[0] || '-'}`,
      `- **포함 파일 (${files.length}개)**: ${files.slice(0, 15).join(', ')}`,
      '',
      '---',
      '',
      readme || '(Model Card 없음)',
    ].join('\n');
    fs.writeFileSync(path.join(HF_MODELS_DIR, safeName), doc, 'utf-8');
    models.push({
      id,
      url: `https://huggingface.co/${id}`,
      downloads: detail?.downloads ?? m.downloads ?? 0,
      likes: detail?.likes ?? m.likes ?? 0,
      lastModified: (detail?.lastModified || m.lastModified || '').slice(0, 10),
      pipelineTag: detail?.pipeline_tag || m.pipeline_tag || '',
      architecture: configJson?.model_type || configJson?.architectures?.[0] || '',
      fileCount: files.length,
      files: files.slice(0, 20),
      readmePreview: readme.replace(/\s+/g, ' ').trim().slice(0, 420),
      savedCard: `huggingface/models/${safeName}`,
    });
  }

  const datasets = [];
  for (const [id, d] of foundDatasets) {
    if (NOISE_RE.test(id)) continue;
    const detail = await fetchJson(`https://huggingface.co/api/datasets/${id}`);
    const readme = await fetchText(`https://huggingface.co/${id}/raw/main/README.md`);
    const files = (detail?.siblings || []).map((s) => s.rfilename);
    const blob = `${id}\n${(detail?.tags || []).join(' ')}\n${d.description || ''}\n${readme}\n${files.slice(0, 30).join(' ')}`;
    if (NOISE_RE.test(blob) || !STRICT_TFT_RE.test(blob)) continue;
    if (files.length <= 2 && readme.trim().length < 50) continue;

    const info = await fetchJson(`https://datasets-server.huggingface.co/info?dataset=${encodeURIComponent(id)}`);
    let features = [];
    let numRows = null;
    if (info?.dataset_info) {
      const firstSplit = Object.values(info.dataset_info)[0];
      if (firstSplit?.features) features = Object.keys(firstSplit.features);
      if (firstSplit?.splits) {
        numRows = Object.values(firstSplit.splits).reduce((sum, sp) => sum + (Number(sp?.num_examples) || 0), 0);
      }
    }

    const safeName = `${id.replace('/', '__')}.md`;
    const doc = [
      `# [HF Dataset] ${id}`,
      '',
      `- **URL**: https://huggingface.co/datasets/${id}`,
      `- **다운로드 / 좋아요**: ${detail?.downloads ?? d.downloads ?? 0} / ♥ ${detail?.likes ?? d.likes ?? 0}`,
      `- **최근 수정**: ${(detail?.lastModified || d.lastModified || '').slice(0, 10)}`,
      `- **컬럼/피처**: ${features.length ? features.join(', ') : '(파일 직접 확인 필요)'}`,
      `- **샘플 행 수**: ${numRows !== null ? numRows.toLocaleString() : '-'}`,
      `- **포함 파일 (${files.length}개)**: ${files.slice(0, 20).join(', ')}`,
      '',
      '---',
      '',
      readme || d.description || '(Dataset Card 없음)',
    ].join('\n');
    fs.writeFileSync(path.join(HF_DATASETS_DIR, safeName), doc, 'utf-8');
    datasets.push({
      id,
      url: `https://huggingface.co/datasets/${id}`,
      downloads: detail?.downloads ?? d.downloads ?? 0,
      likes: detail?.likes ?? d.likes ?? 0,
      lastModified: (detail?.lastModified || d.lastModified || '').slice(0, 10),
      features,
      numRows,
      fileCount: files.length,
      files: files.slice(0, 20),
      readmePreview: (readme || d.description || '').replace(/\s+/g, ' ').trim().slice(0, 420),
      savedCard: `huggingface/datasets/${safeName}`,
    });
  }

  models.sort((a, b) => b.downloads - a.downloads);
  datasets.sort((a, b) => b.downloads - a.downloads);
  return { models, datasets, spaces: [] };
}

const ghData = await collectGitHubDetails();
const hfData = await collectHuggingFaceDetails();

const catalog = {
  generatedAt: new Date().toISOString(),
  targetSeason: 'Set 19: 프리즘 투어 (Prismatic Tour, Patch 19.2 / 19.2b)',
  summary: {
    githubReposCollected: ghData.repos.length,
    githubSet19DirectCount: ghData.repos.filter((r) => r.set19Direct).length,
    extractedSet19FilesCount: ghData.extractedDataFiles.length,
    huggingfaceModelsCollected: hfData.models.length,
    huggingfaceDatasetsCollected: hfData.datasets.length,
    huggingfaceSpacesCollected: 0,
  },
  github: ghData,
  huggingface: hfData,
};

fs.writeFileSync(path.join(OUT_DIR, 'catalog.json'), JSON.stringify(catalog, null, 2), 'utf-8');
console.log('\n=== 수집 완료 ===');
console.log(JSON.stringify(catalog.summary, null, 2));
