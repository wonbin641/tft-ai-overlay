import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const { syncLatestPatchMeta } = require('../dist/main/metaCollector.js');

async function main() {
  console.log('[TFT 메타 동기화] 최신 패치 기준점 탐지 및 5개 통계 사이트 수집 시작...');
  const snapshot = await syncLatestPatchMeta(ROOT_DIR);

  console.log(
    `\n=== 기준 패치: ${snapshot.anchor.effectivePatch} (${snapshot.anchor.effectivePatchDate} 이후 데이터만 반영) ===`
  );
  console.log(
    `본 패치: ${snapshot.anchor.basePatch} (${snapshot.anchor.basePatchDate}) · 세트 ${snapshot.anchor.setNumber} (${snapshot.anchor.setName})`
  );
  if (snapshot.anchor.midPatchNotes.length > 0) {
    console.log(`추가 패치(${snapshot.anchor.effectivePatch}) 반영 항목: ${snapshot.anchor.midPatchNotes.length}건`);
  }

  console.log('\n--- 출처별 최신성 필터링 감사 ---');
  for (const s of snapshot.sources) {
    console.log(
      `- ${s.sourceName.padEnd(14)} | ${s.status.padEnd(7)} | 패치: ${String(s.detectedPatch || '-').padEnd(20)} | 채택: ${s.keptAfterFilter}건 / 구버전 제외: ${s.excludedStale}건 | ${s.dataWindowLabel}`
    );
    if (s.excludedSamples.length > 0) {
      console.log(`    제외 예시: ${s.excludedSamples.join(', ')}`);
    }
    if (s.errorMessage) {
      console.log(`    오류: ${s.errorMessage}`);
    }
  }

  console.log(`\n--- 멀티 사이트 통합 추천 메타 TOP 10 (총 ${snapshot.consensusComps.length}개) ---`);
  for (const c of snapshot.consensusComps.slice(0, 10)) {
    console.log(
      `[${c.tier}] ${c.name} (${c.sourceCount}개 사이트: ${c.sources.join('/')}) | 평균 ${c.avgPlacement ?? '-'}등 · 순방 ${c.top4Rate ?? '-'}% · 승률 ${c.winRate ?? '-'}% | ${c.playstyle}`
    );
  }

  console.log(`\n저장 완료: ${path.join(ROOT_DIR, 'data', 'meta', 'latest-meta.json')}`);
  console.log(`AI 프롬프트 컨텍스트: ${path.join(ROOT_DIR, 'data', 'meta', 'coach-context.md')} (${snapshot.coachPromptContext.length}자)`);
}

await main();
