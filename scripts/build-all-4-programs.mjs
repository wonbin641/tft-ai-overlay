import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const PROJECT_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf-8'));
const VERSION = pkg.version;

const FLAVORS = [
  {
    id: 'orca',
    slug: 'orca',
    appId: 'com.tft.program.orca',
    productName: 'TFT Program Orca',
    artifactPrefix: 'TFT-Program-Orca',
    usesGeminiBridge: true,
    usesHudOcr: false,
  },
  {
    id: 'aliska',
    slug: 'aliska',
    appId: 'com.tft.program.aliska',
    productName: 'TFT Program Aliska',
    artifactPrefix: 'TFT-Program-Aliska',
    usesGeminiBridge: false,
    usesHudOcr: false,
  },
  {
    id: 'trash',
    slug: 'trash',
    appId: 'com.tft.program.trash',
    productName: 'TFT Program Trash',
    artifactPrefix: 'TFT-Program-Trash',
    usesGeminiBridge: false,
    usesHudOcr: true,
  },
  {
    id: 'gemini_direct',
    slug: 'direct',
    appId: 'com.tft.program.direct',
    productName: 'TFT Program Direct',
    artifactPrefix: 'TFT-Program-Direct',
    usesGeminiBridge: true,
    usesHudOcr: false,
  },
];

const requestedArg = process.argv[2];
const targetFlavors = requestedArg
  ? FLAVORS.filter((f) => f.slug === requestedArg || f.id === requestedArg)
  : FLAVORS;

if (targetFlavors.length === 0) {
  console.error(`알 수 없는 플레이버: ${requestedArg} (가능: orca, aliska, trash, direct)`);
  process.exit(1);
}

console.log(`=== [v${VERSION}] TypeScript 빌드 및 아이콘 생성 ===`);
execFileSync('npm.cmd', ['run', 'build'], { cwd: PROJECT_ROOT, stdio: 'inherit', shell: true });
execFileSync('node', ['scripts/generate-icon.mjs'], { cwd: PROJECT_ROOT, stdio: 'inherit' });

const releaseRoot = path.join(PROJECT_ROOT, 'release');
fs.mkdirSync(releaseRoot, { recursive: true });
const flavorJsonPath = path.join(PROJECT_ROOT, 'build-flavor.json');
const ebBin = path.join(PROJECT_ROOT, 'node_modules', '.bin', 'electron-builder.cmd');

try {
  for (const fl of targetFlavors) {
    console.log(`\n=== [${fl.productName} v${VERSION}] 패키징 시작 ===`);
    fs.writeFileSync(
      flavorJsonPath,
      JSON.stringify({ flavor: fl.id, slug: fl.slug, productName: fl.productName }, null, 2),
      'utf-8'
    );

    const files = [
      'package.json',
      'build-flavor.json',
      'dist/**/*',
      'src/renderer/**/*',
      'data/meta/**/*',
      'data/patch-notes/index.json',
      'data/patch-notes/patches/2026/2026-12-15_teamfight-tactics-patch-19-2.md',
      '!node_modules/**/*',
    ];
    if (fl.usesGeminiBridge) files.push('gemini-bridge-extension/**/*');
    if (fl.usesHudOcr) files.push('scripts/hud-ocr.ps1');

    const subOutDir = path.join(releaseRoot, `_build_${fl.slug}`);
    if (fs.existsSync(subOutDir)) {
      fs.rmSync(subOutDir, { recursive: true, force: true });
    }

    const ebConfig = {
      appId: fl.appId,
      productName: fl.productName,
      asar: false,
      directories: {
        output: subOutDir,
        buildResources: 'build',
      },
      files,
      win: {
        icon: 'build/icon.ico',
        signAndEditExecutable: false,
        target: [{ target: 'portable', arch: ['x64'] }],
      },
      portable: {
        artifactName: `${fl.artifactPrefix}-${VERSION}-Portable.exe`,
      },
    };

    const cfgPath = path.join(PROJECT_ROOT, `electron-builder.${fl.slug}.tmp.json`);
    fs.writeFileSync(cfgPath, JSON.stringify(ebConfig, null, 2), 'utf-8');

    try {
      execFileSync(ebBin, ['--win', 'portable', '--x64', '--config', cfgPath], {
        cwd: PROJECT_ROOT,
        stdio: 'inherit',
        shell: true,
      });

      // 패키징된 unpacked EXE 즉시 스모크 테스트
      const unpackedExe = path.join(subOutDir, 'win-unpacked', `${fl.productName}.exe`);
      if (!fs.existsSync(unpackedExe)) {
        throw new Error(`패키징 실행 파일 누락: ${unpackedExe}`);
      }
      const smoke = spawnSync(unpackedExe, [], {
        env: { ...process.env, TFT_OVERLAY_SMOKE_TEST: '1', ELECTRON_ENABLE_LOGGING: '1' },
        encoding: 'utf-8',
        timeout: 25000,
      });
      const outAll = `${smoke.stdout || ''}\n${smoke.stderr || ''}`;
      const smokeLine = outAll.split(/\r?\n/).find((l) => l.includes('TFT_OVERLAY_SMOKE_OK'));
      if (!smokeLine) {
        throw new Error(`[${fl.productName}] 스모크 테스트 실패:\n${outAll.slice(0, 600)}`);
      }
      const parsed = JSON.parse(smokeLine.trim());
      if (parsed.flavor !== fl.id || parsed.rendererErrors !== 0 || parsed.geminiBridgeRunning !== fl.usesGeminiBridge) {
        throw new Error(`[${fl.productName}] 스모크 검증 불일치: ${smokeLine}`);
      }
      console.log(`✓ [${fl.productName}] 스모크 통과:`, smokeLine.trim());

      // 포터블 EXE를 release/ 루트로 이동
      const builtPortable = path.join(subOutDir, `${fl.artifactPrefix}-${VERSION}-Portable.exe`);
      const finalPortable = path.join(releaseRoot, `${fl.artifactPrefix}-${VERSION}-Portable.exe`);
      fs.copyFileSync(builtPortable, finalPortable);
      console.log(`✓ 출력 완료: ${finalPortable} (${(fs.statSync(finalPortable).size / 1048576).toFixed(2)} MB)`);
    } finally {
      if (fs.existsSync(cfgPath)) fs.unlinkSync(cfgPath);
      if (fs.existsSync(subOutDir)) fs.rmSync(subOutDir, { recursive: true, force: true });
    }
  }
} finally {
  if (fs.existsSync(flavorJsonPath)) {
    fs.unlinkSync(flavorJsonPath);
  }
}

console.log('\n=== 4개 독립 프로그램 패키징 및 전원 스모크 테스트 완료 ===');
