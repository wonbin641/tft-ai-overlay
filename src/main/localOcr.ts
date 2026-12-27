import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type OcrRoiName =
  | 'topBar'
  | 'leftTraits'
  | 'bottomLeft'
  | 'bottomGold'
  | 'bottomShop'
  | 'centerModal'
  | 'rightPlayers'
  | 'full';

export interface OcrLineBox {
  text: string;
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  roi?: OcrRoiName;
}

export interface OcrScanResult {
  width: number;
  height: number;
  language: string;
  fullText: string;
  lines: OcrLineBox[];
  elapsedMs: number;
  ocrMode?: 'hud_roi' | 'full_frame';
}

export interface RunWindowsOcrOptions {
  hudCropMode?: boolean;
}

const CHO = [
  'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];
const JUNG = [
  'ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ',
  'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ',
];
const JONG = [
  '', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ',
  'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ',
  'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];

/**
 * 한글 문자열을 자모(초성·중성·종성) 시퀀스로 분해 (OCR 오인식 보정용)
 */
export function decomposeHangul(input: string): string {
  // 흔한 OCR 혼동 문자 정규화 (예: 이l -> 애, l/I/| -> ㅣ)
  const normalized = input
    .toLowerCase()
    .replace(/이[lI|1]/g, '애')
    .replace(/어[lI|1]/g, '에')
    .replace(/아[lI|1]/g, '애')
    .replace(/\s+/g, '');

  let out = '';
  for (const ch of normalized) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const idx = code - 0xac00;
      const c = Math.floor(idx / 588);
      const j = Math.floor((idx % 588) / 28);
      const t = idx % 28;
      out += CHO[c] + JUNG[j] + JONG[t];
    } else if (/[a-z0-9가-힣]/.test(ch)) {
      out += ch;
    }
  }
  return out;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

/**
 * 두 한국어/영문 명칭의 자모 기반 유사도 [0, 1] 계산
 */
export function jamoSimilarity(a: string, b: string): number {
  const ja = decomposeHangul(a);
  const jb = decomposeHangul(b);
  if (!ja || !jb) return 0;
  if (ja === jb) return 1;
  const maxLen = Math.max(ja.length, jb.length);
  const dist = levenshtein(ja, jb);
  return Math.max(0, 1 - dist / maxLen);
}

/**
 * OCR 텍스트 조각에서 사전(챔피언/특성/증강체/유물/상징/은하계) 항목을 정확+자모 퍼지 매칭
 */
export function matchDictionaryTerms(
  tokens: string[],
  dictionary: string[],
  options: { minSimilarity?: number; allowShortExactOnly?: boolean } = {}
): string[] {
  const minSim = options.minSimilarity ?? 0.72;
  const matched = new Set<string>();

  const dictEntries = dictionary
    .map((name) => ({
      name,
      compact: name.replace(/\s+/g, '').toLowerCase(),
      jamo: decomposeHangul(name),
    }))
    .filter((d) => d.compact.length > 0);

  for (const rawToken of tokens) {
    const cleaned = rawToken.replace(/[^가-힣a-zA-Z0-9\s/&.-]/g, ' ').trim();
    if (!cleaned) continue;

    // 1. 공백 제거 전체 라인 포함 여부 (2글자 이상 정확 매칭)
    const compactLine = cleaned.replace(/\s+/g, '').toLowerCase();
    for (const d of dictEntries) {
      if (d.compact.length >= 2 && compactLine.includes(d.compact)) {
        matched.add(d.name);
      }
    }

    // 2. 단어·2어절·3어절 단위 자모 퍼지 매칭 (OCR 1~2자모 오인식 복원: 예 에니->애니, 물루->룰루, 타력->타릭)
    const words = cleaned.split(/\s+/).filter(Boolean);
    const candidatePhrases = [...words];
    for (let i = 0; i < words.length - 1; i++) {
      candidatePhrases.push(`${words[i]} ${words[i + 1]}`);
    }
    for (let i = 0; i < words.length - 2; i++) {
      candidatePhrases.push(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
    }

    for (const phrase of candidatePhrases) {
      const pCompact = phrase.replace(/\s+/g, '').toLowerCase();
      if (pCompact.length < 2 || /^\d+$/.test(pCompact)) continue;

      let bestName: string | null = null;
      let bestScore = 0;

      for (const d of dictEntries) {
        if (options.allowShortExactOnly && d.compact.length <= 1) {
          if (pCompact === d.compact) {
            bestName = d.name;
            bestScore = 1;
            break;
          }
          continue;
        }
        // 길이 차이가 너무 크면 스킵
        if (Math.abs(pCompact.length - d.compact.length) > Math.max(2, Math.floor(d.compact.length * 0.5))) {
          continue;
        }
        const sim = jamoSimilarity(phrase, d.name);
        // 2글자 단어는 기준을 조금 더 엄격하게 적용 (오탐 방지)
        const required = d.compact.length <= 2 ? Math.max(minSim, 0.74) : minSim;
        if (sim >= required && sim > bestScore) {
          bestScore = sim;
          bestName = d.name;
        }
      }

      if (bestName) {
        matched.add(bestName);
      }
    }
  }

  return [...matched];
}

/**
 * Windows 내장 한국어 OCR(Windows.Media.Ocr)을 호출하여 이미지 텍스트 및 정규화 좌표 반환
 * - hudCropMode=true일 경우 TFT 7대 HUD 영역(상단/특성/레벨/골드/상점/중앙/우측)만
 *   고속 크롭+확대 OCR 후 원본 정규화 좌표로 역매핑 (자동 전체화면 폴백 포함)
 */
export async function runWindowsOcr(
  pngBuffer: Buffer,
  projectRoot: string,
  options: RunWindowsOcrOptions = {}
): Promise<OcrScanResult> {
  const startedAt = Date.now();
  const scriptPath = path.join(projectRoot, 'scripts', 'win-ocr.ps1');
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`로컬 OCR 스크립트를 찾을 수 없습니다: ${scriptPath}`);
  }

  const tempPath = path.join(
    os.tmpdir(),
    `tft-ocr-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.png`
  );

  try {
    fs.writeFileSync(tempPath, pngBuffer);
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-ImagePath', tempPath];
    if (options.hudCropMode) {
      args.push('-HudCropMode');
    }

    const { stdout } = await execFileAsync('powershell.exe', args, {
      timeout: 14000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    });

    const trimmed = stdout.trim();
    if (!trimmed) {
      return {
        width: 0,
        height: 0,
        language: 'ko',
        fullText: '',
        lines: [],
        elapsedMs: Date.now() - startedAt,
        ocrMode: options.hudCropMode ? 'hud_roi' : 'full_frame',
      };
    }

    const parsed = JSON.parse(trimmed) as {
      width?: number;
      height?: number;
      language?: string;
      fullText?: string;
      lines?: OcrLineBox[];
      ocrMode?: 'hud_roi' | 'full_frame';
    };

    return {
      width: parsed.width || 0,
      height: parsed.height || 0,
      language: parsed.language || 'ko',
      fullText: parsed.fullText || '',
      lines: Array.isArray(parsed.lines) ? parsed.lines : [],
      elapsedMs: Date.now() - startedAt,
      ocrMode: parsed.ocrMode || (options.hudCropMode ? 'hud_roi' : 'full_frame'),
    };
  } finally {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // 임시 파일 정리 실패 무시
    }
  }
}
