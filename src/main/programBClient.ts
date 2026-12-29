import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  CoachPersona,
  CoachingAdvice,
  ProgramBBridgeStatus,
  VisionPipelineModel,
} from '../shared/types';

export interface ProgramBIngestResult {
  ok: boolean;
  advice?: CoachingAdvice & {
    topCompName?: string;
    topCompTier?: string;
    topCompFit?: string;
  };
  parserUsed?: 'webllm' | 'fallback';
  chips?: string[];
  receivedText?: string;
  elapsedMs?: number;
  error?: string;
}

function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = (rawUrl || 'http://127.0.0.1:51790').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const data = (await res.json()) as T;
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 실행 중인 프로그램 ㄴ(tft-program-b)의 로컬 HTTP 브릿지 연결 상태 확인
 * 기본 포트(51790) 미응답 시 보조 포트(51791, 51792)도 자동 탐색
 */
export async function probeProgramBStatus(configuredUrl: string): Promise<ProgramBBridgeStatus> {
  const primary = normalizeBaseUrl(configuredUrl);
  const candidates = [primary];
  if (primary === 'http://127.0.0.1:51790') {
    candidates.push('http://127.0.0.1:51791', 'http://127.0.0.1:51792');
  }

  let lastErr = '';
  for (const base of candidates) {
    try {
      const data = await fetchJsonWithTimeout<{
        ok?: boolean;
        appVersion?: string;
        bridgeReady?: boolean;
        rendererReady?: boolean;
      }>(`${base}/api/program-b/status`, { method: 'GET' }, 1500);

      if (data?.ok && data.bridgeReady) {
        return {
          connected: true,
          url: base,
          appVersion: data.appVersion || '1.1.0',
          rendererReady: Boolean(data.rendererReady),
        };
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    connected: false,
    url: primary,
    appVersion: '',
    rendererReady: false,
    error: lastErr || '프로그램 ㄴ이 실행 중이지 않습니다.',
  };
}

/**
 * 추출된 상태 .txt 문자열을 프로그램 ㄴ 로컬 API(/api/program-b/ingest)로 전송해
 * 프로그램 ㄴ 전술 엔진이 계산한 훈수 브리핑을 받아옴
 */
export async function sendTxtToProgramB(
  baseUrl: string,
  payload: {
    text: string;
    sourceModel: VisionPipelineModel;
    sourceModelLabel: string;
    capturePath?: string;
    txtPath?: string;
    persona: CoachPersona;
  }
): Promise<ProgramBIngestResult> {
  const status = await probeProgramBStatus(baseUrl);
  if (!status.connected) {
    return {
      ok: false,
      error:
        '프로그램 ㄴ(v1.1.0+)에 연결할 수 없습니다. 프로그램 ㄴ을 먼저 실행해 두시면 .txt가 자동 입력되어 훈수가 출력됩니다.',
    };
  }

  try {
    const data = await fetchJsonWithTimeout<ProgramBIngestResult>(
      `${status.url}/api/program-b/ingest`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: payload.text,
          sourceModel: payload.sourceModel,
          sourceModelLabel: payload.sourceModelLabel,
          capturePath: payload.capturePath || '',
          txtPath: payload.txtPath || '',
          persona: payload.persona,
          snapshotMode: true,
        }),
      },
      26000
    );
    return data;
  } catch (err) {
    return {
      ok: false,
      error: `프로그램 ㄴ 통신 오류: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * 인게임 캡처에서 인식·추출된 상태 텍스트를 .txt 파일로 자동 저장
 * (PNG와 같은 폴더에 tft-YYYYMMDD-HHMMSS-<model>.txt 로 저장)
 */
export function saveExtractedStateTxt(
  stateText: string,
  saveDir: string,
  modelId: VisionPipelineModel,
  meta: {
    modelLabel: string;
    capturePath?: string;
    rawReply?: string;
  },
  now: Date = new Date()
): string {
  fs.mkdirSync(saveDir, { recursive: true });
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad2(now.getMonth() + 1),
    pad2(now.getDate()),
    '-',
    pad2(now.getHours()),
    pad2(now.getMinutes()),
    pad2(now.getSeconds()),
  ].join('');
  const fileName = `tft-${stamp}-${modelId}.txt`;
  const fullPath = path.join(saveDir, fileName);

  const lines = [
    stateText.trim(),
    '',
    `# extracted_by: ${meta.modelLabel} (${modelId})`,
    `# timestamp: ${now.toISOString()}`,
  ];
  if (meta.capturePath) {
    lines.push(`# screenshot: ${meta.capturePath}`);
  }
  if (meta.rawReply && meta.rawReply.trim() && meta.rawReply.trim() !== stateText.trim()) {
    lines.push('# raw_output:', meta.rawReply.trim());
  }

  fs.writeFileSync(fullPath, `${lines.join('\n')}\n`, 'utf-8');
  return fullPath;
}

/**
 * PC에 설치/빌드된 프로그램 ㄴ 실행 파일 경로 자동 탐색 ([🚀 프로그램 ㄴ 실행] 버튼용)
 */
export function findProgramBExecutable(): string | null {
  const home = os.homedir();
  const candidates: string[] = [];

  const dlDir = path.join(home, 'Downloads');
  if (fs.existsSync(dlDir)) {
    try {
      const dlExes = fs
        .readdirSync(dlDir)
        .filter((f) => /^TFT-Program-B-.*-Portable\.exe$/i.test(f))
        .sort()
        .reverse();
      for (const f of dlExes) candidates.push(path.join(dlDir, f));
    } catch {
      // ignore
    }
  }

  const scratchRel = path.join(home, '.gemini', 'antigravity', 'scratch', 'tft-program-b', 'release');
  if (fs.existsSync(scratchRel)) {
    try {
      const relExes = fs
        .readdirSync(scratchRel)
        .filter((f) => /^TFT-Program-B-.*-Portable\.exe$/i.test(f))
        .sort()
        .reverse();
      for (const f of relExes) candidates.push(path.join(scratchRel, f));
    } catch {
      // ignore
    }
    candidates.push(path.join(scratchRel, 'win-unpacked', 'TFT Program B.exe'));
  }

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}
