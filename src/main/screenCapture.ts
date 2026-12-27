import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { desktopCapturer, screen, NativeImage } from 'electron';
import { CaptureMode } from '../shared/types';

const execFileAsync = promisify(execFile);

export interface ScreenCaptureResult {
  pngBuffer: Buffer;
  thumbnailDataUrl: string;
  sourceName: string;
  width: number;
  height: number;
  captureTargetKind: 'tft_window' | 'display';
  hudCropRecommended: boolean;
  processName?: string;
  savedFilePath?: string;
}

export interface DetectedTftProcessWindow {
  processName: string;
  title: string;
  hwnd: number;
}

// 세트 18~19 Unreal Engine 독립 클라이언트(TFTClient-Win64-Shipping.exe) 및 기존 클라이언트 지원
export const TFT_PROCESS_NAMES = [
  'TFTClient-Win64-Shipping',
  'TFTClient',
  'League of Legends',
];

const TFT_WINDOW_PATTERNS: RegExp[] = [
  /^tft$/i,
  /tftclient-win64-shipping/i,
  /\btftclient\b/i,
  /teamfight tactics/i,
  /전략적 팀 전투/i,
  /롤토체스/i,
  /league of legends\s*\(tm\)\s*client/i,
];

const EXCLUDED_WINDOW_PATTERNS: RegExp[] = [
  /riot client/i,
  /tft ai/i,
  /롤토체스 ai 훈수/i,
  /tft 훈수 오버레이/i,
];

let cachedProcProbe: { at: number; value: DetectedTftProcessWindow | null } | null = null;
const PROC_CACHE_TTL_MS = 2500;

export function isTftGameWindowTitle(name: string): boolean {
  if (!name) return false;
  if (EXCLUDED_WINDOW_PATTERNS.some((pattern) => pattern.test(name))) {
    return false;
  }
  return TFT_WINDOW_PATTERNS.some((pattern) => pattern.test(name));
}

/**
 * Windows에서 실행 중인 Unreal Engine TFT 클라이언트(TFTClient-Win64-Shipping.exe) 또는
 * 기존 LoL 게임 클라이언트의 메인 창 핸들(HWND)과 제목을 비침투(Read-Only)로 감지
 */
export async function detectRunningTftProcessWindow(): Promise<DetectedTftProcessWindow | null> {
  if (process.platform !== 'win32') return null;

  const now = Date.now();
  if (cachedProcProbe && now - cachedProcProbe.at < PROC_CACHE_TTL_MS) {
    return cachedProcProbe.value;
  }

  try {
    const psCmd = [
      "$targets = @('TFTClient-Win64-Shipping','TFTClient','League of Legends');",
      '$p = Get-Process -Name $targets -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Sort-Object StartTime -Descending | Select-Object -First 1;',
      'if ($null -ne $p) {',
      "  [ordered]@{ processName = $p.ProcessName; title = $p.MainWindowTitle; hwnd = [int64]$p.MainWindowHandle } | ConvertTo-Json -Compress",
      '}',
    ].join(' ');

    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCmd],
      { timeout: 1500, maxBuffer: 256 * 1024, windowsHide: true }
    );

    const trimmed = stdout.trim();
    if (!trimmed) {
      cachedProcProbe = { at: now, value: null };
      return null;
    }

    const parsed = JSON.parse(trimmed) as {
      processName?: string;
      title?: string;
      hwnd?: number;
    };

    if (parsed?.processName && parsed?.hwnd) {
      const value: DetectedTftProcessWindow = {
        processName: parsed.processName,
        title: parsed.title || parsed.processName,
        hwnd: Number(parsed.hwnd),
      };
      cachedProcProbe = { at: now, value };
      return value;
    }
  } catch {
    // 프로세스 조회 실패 시 창 제목 기반 탐지로 안전 폴백
  }

  cachedProcProbe = { at: now, value: null };
  return null;
}

/**
 * 캡처된 무손실 최고화질 PNG 버퍼를 지정 폴더에 자동 저장
 */
export function saveLosslessCapturePng(
  pngBuffer: Buffer,
  width: number,
  height: number,
  saveDir: string,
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
  const fileName = `tft-${stamp}-${width}x${height}.png`;
  const fullPath = path.join(saveDir, fileName);
  fs.writeFileSync(fullPath, pngBuffer);
  return fullPath;
}

function isUsableImage(img: NativeImage): boolean {
  if (!img || img.isEmpty()) return false;
  const size = img.getSize();
  return size.width >= 320 && size.height >= 180;
}

function buildResult(
  image: NativeImage,
  sourceName: string,
  captureTargetKind: 'tft_window' | 'display',
  processName?: string
): ScreenCaptureResult {
  // ★ 다운스케일 절대 없음: 원본 네이티브 해상도 그대로 100% 무손실 PNG 인코딩
  const finalSize = image.getSize();
  const pngBuffer = image.toPNG();

  // UI 카드 미리보기용 썸네일만 고품질 리사이즈 (저장·Gemini 업로드에는 원본 pngBuffer 사용)
  const previewImage =
    finalSize.width > 640 ? image.resize({ width: 640, quality: 'best' }) : image;
  const thumbnailDataUrl = `data:image/png;base64,${previewImage.toPNG().toString('base64')}`;

  const hudCropRecommended = finalSize.width >= 960 && finalSize.height >= 540;

  return {
    pngBuffer,
    thumbnailDataUrl,
    sourceName,
    width: finalSize.width,
    height: finalSize.height,
    captureTargetKind,
    hudCropRecommended,
    processName,
  };
}

/**
 * 연결된 모든 모니터의 물리적 네이티브 해상도(DPI 스케일 포함) 중 최댓값 계산
 * (QHD 2560x1440 / 4K 3840x2160 / 울트라와이드 등에서도 축소 없이 1:1 픽셀 원본 캡처 보장)
 */
function resolveMaxNativeThumbnailSize(targetDisplay: Electron.Display): {
  width: number;
  height: number;
} {
  const displays = screen.getAllDisplays();
  let maxW = Math.round(targetDisplay.size.width * targetDisplay.scaleFactor);
  let maxH = Math.round(targetDisplay.size.height * targetDisplay.scaleFactor);

  for (const d of displays) {
    const pw = Math.round(d.size.width * d.scaleFactor);
    const ph = Math.round(d.size.height * d.scaleFactor);
    if (pw > maxW) maxW = pw;
    if (ph > maxH) maxH = ph;
  }

  return {
    width: Math.max(1920, maxW),
    height: Math.max(1080, maxH),
  };
}

export async function captureGameScreen(mode: CaptureMode): Promise<ScreenCaptureResult> {
  const primaryDisplay = screen.getPrimaryDisplay();
  const cursorPoint = screen.getCursorScreenPoint();
  const cursorDisplay = screen.getDisplayNearestPoint(cursorPoint);
  const targetDisplay = mode === 'cursor' ? cursorDisplay : primaryDisplay;

  const targetNativeW = Math.max(1920, Math.round(targetDisplay.size.width * targetDisplay.scaleFactor));
  const targetNativeH = Math.max(1080, Math.round(targetDisplay.size.height * targetDisplay.scaleFactor));
  const maxNative = resolveMaxNativeThumbnailSize(targetDisplay);

  // 1) auto 모드: Unreal Engine TFT 클라이언트(TFTClient-Win64-Shipping.exe) 창을 네이티브 최고화질로 우선 캡처
  if (mode === 'auto') {
    const runningTft = await detectRunningTftProcessWindow();

    const windowSources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: maxNative,
      fetchWindowIcons: false,
    });

    if (windowSources && windowSources.length > 0) {
      let matchedWindow = runningTft
        ? windowSources.find(
            (src) =>
              src.id.startsWith(`window:${runningTft.hwnd}:`) && isUsableImage(src.thumbnail)
          )
        : undefined;

      if (!matchedWindow && runningTft?.title) {
        matchedWindow = windowSources.find(
          (src) =>
            src.name.toLowerCase() === runningTft.title.toLowerCase() &&
            isUsableImage(src.thumbnail)
        );
      }

      if (!matchedWindow) {
        matchedWindow = windowSources.find(
          (src) =>
            src.id.startsWith('window:') &&
            isTftGameWindowTitle(src.name) &&
            isUsableImage(src.thumbnail)
        );
      }

      if (matchedWindow) {
        const procTag = runningTft ? `${runningTft.processName}.exe` : '인게임 창';
        return buildResult(
          matchedWindow.thumbnail,
          `${matchedWindow.name} (${procTag})`,
          'tft_window',
          runningTft?.processName
        );
      }
    }
  }

  // 2) 전체 화면 폴백 (테두리 없는 창 모드 / 주 모니터 / 커서 모니터 — 네이티브 물리 해상도 100% 유지)
  const screenSources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: targetNativeW, height: targetNativeH },
    fetchWindowIcons: false,
  });

  const usableScreens = (screenSources || []).filter(
    (src) => src.id.startsWith('screen:') && isUsableImage(src.thumbnail)
  );

  if (usableScreens.length === 0) {
    throw new Error(
      '유효한 화면 이미지를 가져오지 못했습니다. 게임이 전체 화면이라면 "테두리 없는 창 모드"로 변경해주세요.'
    );
  }

  const targetDisplayId = String(targetDisplay.id);
  const matchedDisplay =
    usableScreens.find((src) => src.display_id === targetDisplayId) ?? usableScreens[0];

  const label =
    mode === 'cursor'
      ? `${matchedDisplay.name} (커서 모니터)`
      : mode === 'primary'
      ? `${matchedDisplay.name} (주 모니터)`
      : `${matchedDisplay.name} (전체 화면)`;

  return buildResult(matchedDisplay.thumbnail, label, 'display');
}
