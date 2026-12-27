import { desktopCapturer, screen, NativeImage } from 'electron';
import { CaptureMode } from '../shared/types';

export interface ScreenCaptureResult {
  pngBuffer: Buffer;
  thumbnailDataUrl: string;
  sourceName: string;
  width: number;
  height: number;
}

const TFT_WINDOW_PATTERNS: RegExp[] = [
  /league of legends\s*\(tm\)\s*client/i,
  /teamfight tactics/i,
  /전략적 팀 전투/i,
  /롤토체스/i,
];

const EXCLUDED_WINDOW_PATTERNS: RegExp[] = [
  /riot client/i,
  /tft ai/i,
  /롤토체스 ai 훈수/i,
];

function isTftGameWindow(name: string): boolean {
  if (!name) return false;
  if (EXCLUDED_WINDOW_PATTERNS.some((pattern) => pattern.test(name))) {
    return false;
  }
  return TFT_WINDOW_PATTERNS.some((pattern) => pattern.test(name));
}

function isUsableImage(img: NativeImage): boolean {
  if (!img || img.isEmpty()) return false;
  const size = img.getSize();
  return size.width >= 320 && size.height >= 180;
}

function buildResult(image: NativeImage, sourceName: string): ScreenCaptureResult {
  const originalSize = image.getSize();
  let ocrTarget = image;

  // Windows OCR 인식률을 높이기 위해 1920px까지 선명한 무손실 PNG 유지
  if (originalSize.width > 1920) {
    ocrTarget = image.resize({ width: 1920, quality: 'best' });
  }

  const finalSize = ocrTarget.getSize();
  const pngBuffer = ocrTarget.toPNG();

  const previewImage = ocrTarget.resize({ width: 420, quality: 'good' });
  const thumbnailDataUrl = `data:image/jpeg;base64,${previewImage.toJPEG(78).toString('base64')}`;

  return {
    pngBuffer,
    thumbnailDataUrl,
    sourceName,
    width: finalSize.width,
    height: finalSize.height,
  };
}

export async function captureGameScreen(mode: CaptureMode): Promise<ScreenCaptureResult> {
  const primaryDisplay = screen.getPrimaryDisplay();
  const cursorPoint = screen.getCursorScreenPoint();
  const cursorDisplay = screen.getDisplayNearestPoint(cursorPoint);
  const targetDisplay = mode === 'cursor' ? cursorDisplay : primaryDisplay;

  const captureWidth = Math.min(
    1920,
    Math.max(1280, Math.round(targetDisplay.size.width * targetDisplay.scaleFactor))
  );
  const captureHeight = Math.min(
    1080,
    Math.max(720, Math.round(targetDisplay.size.height * targetDisplay.scaleFactor))
  );

  const types: Array<'window' | 'screen'> =
    mode === 'auto' ? ['window', 'screen'] : ['screen'];

  const sources = await desktopCapturer.getSources({
    types,
    thumbnailSize: { width: captureWidth, height: captureHeight },
    fetchWindowIcons: false,
  });

  if (!sources || sources.length === 0) {
    throw new Error('화면 캡처 소스를 찾을 수 없습니다. Windows 화면 캡처 권한을 확인해주세요.');
  }

  if (mode === 'auto') {
    const gameWindow = sources.find(
      (src) => src.id.startsWith('window:') && isTftGameWindow(src.name) && isUsableImage(src.thumbnail)
    );
    if (gameWindow) {
      return buildResult(gameWindow.thumbnail, `${gameWindow.name} (인게임 창)`);
    }
  }

  const screenSources = sources.filter(
    (src) => src.id.startsWith('screen:') && isUsableImage(src.thumbnail)
  );

  if (screenSources.length === 0) {
    const anyUsable = sources.find((src) => isUsableImage(src.thumbnail));
    if (!anyUsable) {
      throw new Error(
        '유효한 화면 이미지를 가져오지 못했습니다. 게임이 전체 화면이라면 "테두리 없는 창 모드"로 변경해주세요.'
      );
    }
    return buildResult(anyUsable.thumbnail, anyUsable.name);
  }

  const targetDisplayId = String(targetDisplay.id);
  const matchedDisplay =
    screenSources.find((src) => src.display_id === targetDisplayId) ?? screenSources[0];

  const label =
    mode === 'cursor'
      ? `${matchedDisplay.name} (커서 모니터)`
      : mode === 'primary'
      ? `${matchedDisplay.name} (주 모니터)`
      : `${matchedDisplay.name} (전체 화면)`;

  return buildResult(matchedDisplay.thumbnail, label);
}
