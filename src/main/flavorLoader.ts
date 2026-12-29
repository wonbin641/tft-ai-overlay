import * as fs from 'node:fs';
import * as path from 'node:path';
import { FlavorProfile, getFlavorProfile, resolveFlavorId } from '../shared/flavor';
import { AppConfig } from '../shared/types';

/**
 * 패키징 시 루트에 생성되는 build-flavor.json 또는 환경변수 TFT_PROGRAM_FLAVOR에서
 * 현재 실행 파일의 고정 플레이버(오르카 / 알리스카 / 쓰레기 / 직통)를 로드
 */
export function loadActiveFlavor(projectRoot: string): FlavorProfile {
  if (process.env.TFT_PROGRAM_FLAVOR) {
    return getFlavorProfile(process.env.TFT_PROGRAM_FLAVOR);
  }

  const flavorFile = path.join(projectRoot, 'build-flavor.json');
  try {
    if (fs.existsSync(flavorFile)) {
      const parsed = JSON.parse(fs.readFileSync(flavorFile, 'utf-8')) as { flavor?: string };
      if (parsed?.flavor) {
        return getFlavorProfile(resolveFlavorId(parsed.flavor));
      }
    }
  } catch {
    // 손상 시 기본 orca 폴백
  }

  return getFlavorProfile('orca');
}

/**
 * 기존 통합 앱(%APPDATA%\tft-ai-overlay\config.json)에서 사용자가 지정해 둔
 * 단축키(F4 등)·음성/자막·투명도 설정을 새 독립 프로그램 최초 실행 시 자동 승계
 */
export function migrateLegacyConfigIfNeeded(
  appDataRoot: string,
  targetUserDataDir: string,
  flavor: FlavorProfile
): boolean {
  const targetCfgPath = path.join(targetUserDataDir, 'config.json');
  if (fs.existsSync(targetCfgPath)) {
    return false;
  }

  const legacyCfgPath = path.join(appDataRoot, 'tft-ai-overlay', 'config.json');
  if (!fs.existsSync(legacyCfgPath)) {
    return false;
  }

  try {
    const legacy = JSON.parse(fs.readFileSync(legacyCfgPath, 'utf-8')) as Partial<AppConfig>;
    const migrated: Partial<AppConfig> = {
      ...legacy,
      visionModel: flavor.id,
    };
    fs.mkdirSync(targetUserDataDir, { recursive: true });
    fs.writeFileSync(targetCfgPath, JSON.stringify(migrated, null, 2), 'utf-8');
    return true;
  } catch {
    return false;
  }
}
