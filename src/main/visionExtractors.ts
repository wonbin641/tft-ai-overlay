import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  AliskaStatus,
  AppConfig,
  LatestMetaSnapshot,
  Set19IntelPack,
  SetLookupDictionary,
  VisionPipelineModel,
} from '../shared/types';
import { AntigravityCliBridge } from './antigravityClient';

const execFileAsync = promisify(execFile);

export interface VisionExtractResult {
  model: VisionPipelineModel;
  modelLabel: string;
  stateText: string;
  rawReply: string;
  elapsedMs: number;
  detail?: string;
}

export const VISION_MODEL_LABELS: Record<VisionPipelineModel, string> = {
  orca: '🐋 모델 오르카 (Antigravity→.txt)',
  aliska: '🐻‍❄️ 모델 알리스카 (로컬 VLM→.txt)',
  trash: '🗑️ 모델 쓰레기 (로컬 OCR→.txt)',
  gemini_direct: '🤖 Antigravity 직통 훈수',
};

/**
 * 모델 오르카(Gemini) & 모델 알리스카(로컬 VLM) 공용:
 * 롤토체스 인게임 스크린샷을 "프로그램 ㄴ"이 100% 정확히 파싱할 수 있는
 * 초간결 한국어 상태 텍스트(.txt) 1줄로 변환하는 추출 프롬프트
 */
export function buildSnapshotTxtPrompt(
  meta: LatestMetaSnapshot | null,
  intel: Set19IntelPack | null
): string {
  const patch = meta?.anchor.effectivePatch || intel?.effectivePatch || '19.2b';
  return [
    '[절대 규칙] 이전 대화의 훈수 형식·번호 매기기·긴 해설을 전부 무시하라. 오직 아래 [상태텍스트]로 시작하는 딱 한 줄만 출력하라.',
    `너는 롤토체스(TFT) 세트 19 프리즘 투어(패치 ${patch}) 인게임 화면 판독기다.`,
    '긴 설명이나 훈수 없이, 첨부된 스크린샷에서 실제로 보이는 게임 상태만 "프로그램 ㄴ" 입력용 한국어 한 줄로 정확히 변환해라.',
    '규칙:',
    '1) 반드시 [상태텍스트] 로 시작하는 한 줄만 출력한다. 마크다운/별표/해설/번호 목록 금지.',
    '2) 순서: 스테이지(예: 3-2) 레벨(예: 6렙) 골드(예: 48골드) 피 체력(예: 피 71) 내 보드는 <필드 기물과 성급> <보유 조합템> <완성템/유물/상징> <선택된 증강체> <은하계명>',
    '3) 필드 기물은 "징크스 2성 타릭 2성 애쉬 1성"처럼 성급(1성/2성/3성)을 붙여 한국어 공식 이름으로 적는다. 화면에 없는 기물·아이템은 절대 추측해서 지어내지 마라.',
    '4) 조합템은 "대검 곡궁 지팡이 여눈 갑옷 망토 벨트 장갑 뒤집개 프라이팬" 등 공식 약칭으로, 완성템은 "무한의 대검 구인수의 격노검" 등 한국어 이름으로 적는다.',
    '5) 은하계나 증강체가 화면에 안 보이면 생략한다.',
    '출력 예시:',
    '[상태텍스트] 3-2 6렙 48골드 피 71 내 보드는 징크스 2성 타릭 2성 애쉬 1성 대검 곡궁 지팡이 무한의 대검 레벨업 할인',
  ].join('\n');
}

/**
 * VLM(오르카 / 알리스카) 응답에서 프로그램 ㄴ 입력용 순수 1줄 상태 텍스트 추출
 */
export function parseExtractedStateTxt(rawReply: string): string {
  const cleaned = (rawReply || '')
    .replace(/\r\n/g, '\n')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
  if (!cleaned) return '';

  const tagged = cleaned.match(/\[상태텍스트\]\s*[:：-]?\s*(.+)/);
  let line = tagged ? tagged[1] : '';

  if (!line) {
    const lines = cleaned
      .split('\n')
      .map((l) => l.replace(/^[`*\->#\s]+|[`*]+$/g, '').trim())
      .filter((l) => l.length > 0 && !/^```/.test(l));
    line =
      lines.find((l) => /\b[2-7]-[1-7]\b|렙|골드|내\s*보드는/.test(l)) ||
      lines[0] ||
      '';
  }

  return line
    .replace(/^\[상태텍스트\]\s*[:：-]?\s*/i, '')
    .replace(/^[*\-\s:：]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 1) 🐋 모델 오르카: Antigravity 공식 CLI(agy) 상시 세션으로 최고 정확도 화면 → .txt 추출
 */
export async function extractWithOrca(
  pngBuffer: Buffer,
  bridge: AntigravityCliBridge,
  meta: LatestMetaSnapshot | null,
  intel: Set19IntelPack | null,
  onProgress?: (message: string) => void,
  options: { startNewChat?: boolean; savedImagePath?: string; model?: string } = {}
): Promise<VisionExtractResult> {
  const startedAt = Date.now();
  const prompt = buildSnapshotTxtPrompt(meta, intel);

  const res = await bridge.submitScreenshot(pngBuffer, prompt, {
    savedImagePath: options.savedImagePath,
    model: options.model,
    startNewChat: Boolean(options.startNewChat),
    timeoutMs: 90000,
    onProgress: (ev) => onProgress?.(`🐋 오르카: ${ev.message}`),
  });

  if (!res.ok || !res.responseText) {
    throw new Error(
      res.errorMessage || '모델 오르카(Antigravity CLI)가 화면 텍스트를 추출하지 못했습니다.'
    );
  }

  const stateText = parseExtractedStateTxt(res.responseText);
  if (!stateText) {
    throw new Error('모델 오르카 응답에서 유효한 상태 텍스트를 추출하지 못했습니다.');
  }

  return {
    model: 'orca',
    modelLabel: `모델 오르카 (${res.modelUsed})`,
    stateText,
    rawReply: res.responseText,
    elapsedMs: Date.now() - startedAt,
    detail: `Antigravity CLI (${res.modelUsed}) 추출`,
  };
}

function normalizeEndpoint(raw: string): string {
  const trimmed = (raw || 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

/**
 * 2) 🐻‍❄️ 모델 알리스카 서버 연결 상태 및 설치된 로컬 VLM 모델 조회
 * (Ollama /api/tags 및 OpenAI 호환 LM Studio / llama-server /v1/models 모두 지원)
 */
export async function probeAliskaServer(
  endpoint: string,
  selectedModel: string
): Promise<AliskaStatus> {
  const base = normalizeEndpoint(endpoint);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1600);

  try {
    // 1) Ollama /api/tags 시도
    const res = await fetch(`${base}/api/tags`, { signal: controller.signal });
    if (res.ok) {
      const json = (await res.json()) as { models?: Array<{ name?: string }> };
      const names = (json.models || []).map((m) => m.name || '').filter(Boolean);
      const preferred =
        names.find((n) => n === selectedModel) ||
        names.find((n) => /vl|vision|llava|gemma3|minicpm/i.test(n)) ||
        selectedModel ||
        names[0] ||
        'qwen2.5vl:7b';
      return {
        connected: true,
        endpoint: base,
        availableModels: names,
        selectedModel: preferred,
      };
    }
  } catch {
    // OpenAI 호환 서버 시도
  } finally {
    clearTimeout(timer);
  }

  const controller2 = new AbortController();
  const timer2 = setTimeout(() => controller2.abort(), 1600);
  try {
    const res2 = await fetch(`${base}/v1/models`, { signal: controller2.signal });
    if (res2.ok) {
      const json2 = (await res2.json()) as { data?: Array<{ id?: string }> };
      const names = (json2.data || []).map((m) => m.id || '').filter(Boolean);
      return {
        connected: true,
        endpoint: base,
        availableModels: names,
        selectedModel: names.includes(selectedModel) ? selectedModel : names[0] || selectedModel,
      };
    }
  } catch {
    // 미실행
  } finally {
    clearTimeout(timer2);
  }

  return {
    connected: false,
    endpoint: base,
    availableModels: [],
    selectedModel: selectedModel || 'qwen2.5vl:7b',
    error: '로컬 VLM 서버(Ollama 11434 또는 llama-server/LM Studio)가 실행 중이지 않습니다.',
  };
}

/**
 * 🐻‍❄️ 모델 알리스카(로컬 3B~8B VLM) 전용 프롬프트:
 * 소형 로컬 VLM이 구체적 예시(징크스/타릭 등)를 그대로 베껴 쓰는 환각을 방지하기 위해
 * 실제 챔피언명 예시 없이 자리표시자 형식만 제시
 */
export function buildAliskaSnapshotTxtPrompt(
  meta: LatestMetaSnapshot | null,
  intel: Set19IntelPack | null
): string {
  const patch = meta?.anchor.effectivePatch || intel?.effectivePatch || '19.2b';
  return [
    `롤토체스(TFT) 세트 19 (패치 ${patch}) 인게임 스크린샷을 보고 실제로 보이는 정보만 한국어로 한 줄 요약해라.`,
    '반드시 [상태텍스트] 로 시작하고, 순서대로 스테이지, 레벨, 골드, 체력, 필드·대기석 기물, 보유 아이템, 화면에 뜬 증강체나 상점 기물 이름을 적어라.',
    '화면에 없는 내용은 추측하지 말고, 같은 단어나 숫자를 반복하지 마라. 마크다운과 해설 금지.',
  ].join('\n');
}

/**
 * 로컬 VLM(알리스카) 추론 속도·VRAM 최적화용 이미지 경량화
 * - 디스크 저장 원본(2560x1440 무손실 PNG)은 그대로 유지하고,
 *   로컬 VLM 추론 입력만 최대 가로 1280px 고품질 JPEG로 축소해 비전 토큰을 1/3로 절감
 */
function prepareAliskaInferenceImage(pngBuffer: Buffer): { base64: string; mime: string } {
  try {
    // Electron 런타임에서는 nativeImage로 외부 프로세스 없이 ~15ms 만에 고품질 리사이즈
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const electronMod = require('electron') as {
      nativeImage?: {
        createFromBuffer: (buf: Buffer) => {
          isEmpty: () => boolean;
          getSize: () => { width: number; height: number };
          resize: (opts: { width: number; quality?: 'good' | 'better' | 'best' }) => {
            toJPEG: (quality: number) => Buffer;
          };
          toJPEG: (quality: number) => Buffer;
        };
      };
    };
    const ni = electronMod?.nativeImage;
    if (ni) {
      const img = ni.createFromBuffer(pngBuffer);
      if (!img.isEmpty()) {
        const size = img.getSize();
        const targetBuf =
          size.width > 1280
            ? img.resize({ width: 1280, quality: 'good' }).toJPEG(88)
            : img.toJPEG(90);
        if (targetBuf.length > 0) {
          return { base64: targetBuf.toString('base64'), mime: 'image/jpeg' };
        }
      }
    }
  } catch {
    // Node 단위 테스트 등 Electron 외부 환경에서는 원본 PNG 폴백
  }
  return { base64: pngBuffer.toString('base64'), mime: 'image/png' };
}

/**
 * 2) 🐻‍❄️ 모델 알리스카: PC 로컬 비전 LLM(Ollama / llama-server / LM Studio)으로 완전 오프라인 화면 → .txt 추출
 */
export async function extractWithAliska(
  pngBuffer: Buffer,
  cfg: AppConfig,
  meta: LatestMetaSnapshot | null,
  intel: Set19IntelPack | null,
  onProgress?: (message: string) => void
): Promise<VisionExtractResult> {
  const startedAt = Date.now();
  const base = normalizeEndpoint(cfg.aliskaEndpoint);
  const status = await probeAliskaServer(base, cfg.aliskaModel);

  if (!status.connected) {
    throw new Error(
      `모델 알리스카(로컬 VLM 서버 ${base})에 연결할 수 없습니다.\n` +
        `1) PowerShell에서 winget install Ollama.Ollama 설치 후 ollama pull qwen2.5vl:3b (또는 qwen2.5vl:7b) 실행\n` +
        `2) 또는 LM Studio / llama-server에서 비전 모델을 켜고 설정의 알리스카 주소를 맞춰주세요.`
    );
  }

  const modelName = status.selectedModel || cfg.aliskaModel || 'qwen2.5vl:7b';
  const prompt = buildAliskaSnapshotTxtPrompt(meta, intel);
  const prepared = prepareAliskaInferenceImage(pngBuffer);
  const imageBase64 = prepared.base64;

  onProgress?.(`🐻‍❄️ 알리스카(${modelName})가 RTX GPU로 720p 경량 판독 중...`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  let rawReply = '';

  try {
    // Ollama /api/chat 우선 시도
    // 중요: num_ctx=2048을 명시하지 않으면 qwen2.5vl이 기본 128K 컨텍스트(13.5GB)를 할당해
    // RTX 4060 8GB에서 CPU 스필 + 500 타임아웃이 발생하므로 반드시 num_ctx=2048 & keep_alive='30m' 지정
    const ollamaRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: modelName,
        stream: false,
        keep_alive: '30m',
        options: {
          num_ctx: 2048,
          temperature: 0.2,
          repeat_penalty: 1.18,
          num_predict: 120,
        },
        messages: [
          {
            role: 'user',
            content: prompt,
            images: [imageBase64],
          },
        ],
      }),
    });

    if (ollamaRes.ok) {
      const data = (await ollamaRes.json()) as {
        message?: { content?: string };
        response?: string;
      };
      rawReply = data.message?.content || data.response || '';
    } else {
      const ollamaErrText = await ollamaRes.text().catch(() => '');
      // Ollama 서버 자체 오류(500 등)인데 /v1/chat/completions까지 재시도하면 동일 오류만 반복되므로 404/405일 때만 OpenAI 폴백
      if (ollamaRes.status !== 404 && ollamaRes.status !== 405) {
        throw new Error(
          `Ollama(${modelName}) HTTP ${ollamaRes.status}: ${ollamaErrText.slice(0, 200) || '로컬 GPU 메모리 부족 또는 모델 로드 오류'}`
        );
      }

      // OpenAI 호환 /v1/chat/completions 폴백 (LM Studio, llama-server 등)
      const oaiRes = await fetch(`${base}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: modelName,
          temperature: 0.1,
          max_tokens: 180,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                {
                  type: 'image_url',
                  image_url: { url: `data:${prepared.mime};base64,${imageBase64}` },
                },
              ],
            },
          ],
        }),
      });
      if (!oaiRes.ok) {
        const errText = await oaiRes.text().catch(() => '');
        throw new Error(`로컬 VLM HTTP ${oaiRes.status}: ${errText.slice(0, 180)}`);
      }
      const oaiData = (await oaiRes.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawReply = oaiData.choices?.[0]?.message?.content || '';
    }
  } finally {
    clearTimeout(timer);
  }

  const stateText = parseExtractedStateTxt(rawReply);
  if (!stateText) {
    throw new Error(`모델 알리스카(${modelName}) 응답에서 상태 텍스트를 추출하지 못했습니다.`);
  }

  return {
    model: 'aliska',
    modelLabel: `모델 알리스카 (${modelName})`,
    stateText,
    rawReply,
    elapsedMs: Date.now() - startedAt,
    detail: `로컬 VLM ${modelName}`,
  };
}

// ===== 3) 🗑️ 모델 쓰레기 (초경량 로컬 Windows HUD OCR → .txt 변환) =====

function normalizeKoCompact(text: string): string {
  return (text || '').toLowerCase().replace(/[^a-z0-9가-힣]/g, '');
}

function decomposeHangul(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const s = code - 0xac00;
      const cho = Math.floor(s / 588);
      const jung = Math.floor((s % 588) / 28);
      const jong = s % 28;
      out += String.fromCharCode(0x1100 + cho, 0x1161 + jung);
      if (jong > 0) out += String.fromCharCode(0x11a7 + jong);
    } else {
      out += str[i];
    }
  }
  return out;
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp = new Uint16Array(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

function fuzzyMatchTerms(lines: string[], dictionary: string[], minSim = 0.78): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const joinedCompact = normalizeKoCompact(lines.join(' '));
  const tokens = lines
    .join(' ')
    .split(/[\s,·|/()[\]]+/)
    .map((t) => normalizeKoCompact(t))
    .filter((t) => t.length >= 2);

  for (const term of dictionary) {
    const norm = normalizeKoCompact(term);
    if (norm.length < 2 || seen.has(term)) continue;
    if (joinedCompact.includes(norm)) {
      seen.add(term);
      found.push(term);
      continue;
    }
    const termJamo = decomposeHangul(norm);
    for (const tok of tokens) {
      if (Math.abs(tok.length - norm.length) > 1) continue;
      const tokJamo = decomposeHangul(tok);
      const maxLen = Math.max(termJamo.length, tokJamo.length);
      if (maxLen === 0) continue;
      const sim = 1 - editDistance(termJamo, tokJamo) / maxLen;
      if (sim >= minSim) {
        seen.add(term);
        found.push(term);
        break;
      }
    }
  }
  return found;
}

export interface TrashOcrLine {
  roi: string;
  text: string;
}

/**
 * OCR ROI 라인 배열을 프로그램 ㄴ 입력용 상태 텍스트(.txt) 한 줄로 변환 (순수 함수 — 단위 테스트 가능)
 */
export function buildTrashStateTxtFromOcrLines(
  ocrLines: TrashOcrLine[],
  intel: Set19IntelPack | null,
  lookup: SetLookupDictionary | null
): string {
  const byRoi = (roi: string) => ocrLines.filter((l) => l.roi === roi).map((l) => l.text);
  const allTexts = ocrLines.map((l) => l.text);

  // 1) 스테이지 (2-1 ~ 7-7)
  let stage = '';
  for (const t of [...byRoi('topBar'), ...allTexts]) {
    const m = t.match(/\b([2-7])\s*[-–]\s*([1-7])\b/);
    if (m) {
      stage = `${m[1]}-${m[2]}`;
      break;
    }
  }

  // 2) 레벨 (2 ~ 10 — "8레벨" / "레벨 8" / "6렙" 모두 지원)
  let level: number | null = null;
  for (const t of [...byRoi('bottomLeft'), ...allTexts]) {
    const m =
      t.match(/(?:레벨|렙|lv\.?|lvl\.?)\s*([2-9]|10)\b/i) ||
      t.match(/(?<![0-9])([2-9]|10)\s*(?:레벨|렙)/i);
    if (m) {
      level = Number(m[1]);
      break;
    }
  }

  // 3) 골드 (0 ~ 250)
  let gold: number | null = null;
  for (const t of byRoi('bottomGold')) {
    const m = t.match(/\b(\d{1,3})\b/);
    if (m) {
      const n = Number(m[1]);
      if (n >= 0 && n <= 250) {
        gold = n;
        break;
      }
    }
  }
  if (gold === null) {
    for (const t of allTexts) {
      const m = t.match(/(\d{1,3})\s*(?:골드|G\b)/i);
      if (m) {
        const n = Number(m[1]);
        if (n >= 0 && n <= 250) {
          gold = n;
          break;
        }
      }
    }
  }

  // 4) 은하계 (topBar + centerModal)
  let galaxyName = '';
  if (intel?.galaxies?.length) {
    const compactTop = normalizeKoCompact([...byRoi('topBar'), ...byRoi('centerModal')].join(' '));
    for (const g of intel.galaxies) {
      const aliases = [g.nameKo, ...(g.aliases || [])];
      if (aliases.some((a) => normalizeKoCompact(a).length >= 3 && compactTop.includes(normalizeKoCompact(a)))) {
        galaxyName = g.nameKo;
        break;
      }
    }
  }

  // 5) 기물 (사전 매칭 — bottomShop + centerModal)
  const champDict =
    lookup?.champions?.map((c) => c.name) ||
    Object.values(intel?.krChallenger?.units || {}).map((u) => u.nameKo);
  const detectedUnits = fuzzyMatchTerms(
    [...byRoi('bottomShop'), ...byRoi('centerModal')],
    champDict,
    0.8
  ).slice(0, 6);

  // 6) 유물/상징/아이템 (centerModal + allTexts)
  const itemDict = [
    ...(intel?.artifacts?.map((a) => a.nameKo) || []),
    ...(intel?.krChallenger?.emblems?.map((e) => e.nameKo) || []),
    ...(lookup?.items || []),
  ];
  const detectedItems = fuzzyMatchTerms(
    [...byRoi('centerModal'), ...byRoi('bottomLeft')],
    itemDict,
    0.82
  ).slice(0, 4);

  const parts: string[] = [];
  if (stage) parts.push(stage);
  if (level !== null) parts.push(`${level}렙`);
  if (gold !== null) parts.push(`${gold}골드`);
  if (detectedUnits.length > 0) {
    parts.push(...detectedUnits);
  }
  if (detectedItems.length > 0) {
    parts.push(...detectedItems);
  }
  if (galaxyName) {
    parts.push(galaxyName);
  }

  if (parts.length === 0) {
    return '다음 라운드';
  }
  return parts.join(' ');
}

/**
 * 3) 🗑️ 모델 쓰레기: 초경량 오프라인 Windows HUD OCR → .txt 변환 (<1초)
 */
export async function extractWithTrash(
  pngBuffer: Buffer,
  projectRoot: string,
  intel: Set19IntelPack | null,
  lookup: SetLookupDictionary | null,
  onProgress?: (message: string) => void
): Promise<VisionExtractResult> {
  const startedAt = Date.now();
  onProgress?.('🗑️ 모델 쓰레기: Windows 로컬 HUD OCR 초고속 스캔 중...');

  const scriptPath = path.join(projectRoot, 'scripts', 'hud-ocr.ps1');
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`로컬 HUD OCR 스크립트를 찾을 수 없습니다: ${scriptPath}`);
  }

  const tmpPng = path.join(os.tmpdir(), `tft-trash-input-${Date.now()}.png`);
  fs.writeFileSync(tmpPng, pngBuffer);

  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-ImagePath', tmpPng],
      { timeout: 15000, maxBuffer: 2 * 1024 * 1024, windowsHide: true }
    );

    const parsed = JSON.parse(stdout.trim() || '{}') as {
      ok?: boolean;
      error?: string;
      lines?: TrashOcrLine[];
      elapsedMs?: number;
    };

    if (!parsed.ok) {
      throw new Error(parsed.error || 'Windows OCR 실행 실패');
    }

    const lines = parsed.lines || [];
    const stateText = buildTrashStateTxtFromOcrLines(lines, intel, lookup);
    const rawReply = lines.map((l) => `[${l.roi}] ${l.text}`).join('\n');

    return {
      model: 'trash',
      modelLabel: '모델 쓰레기',
      stateText,
      rawReply,
      elapsedMs: Date.now() - startedAt,
      detail: `로컬 HUD OCR ${lines.length}줄 (${parsed.elapsedMs ?? 0}ms)`,
    };
  } finally {
    try {
      fs.unlinkSync(tmpPng);
    } catch {
      // ignore
    }
  }
}
