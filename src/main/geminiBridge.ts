import {
  AppConfig,
  CoachingAdvice,
  LatestMetaSnapshot,
  Set19IntelPack,
  UrgencyLevel,
} from '../shared/types';

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^[-*•]\s*/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Antigravity(프로그램 직통)에 캡처 스크린샷과 함께 보낼 세트 19 (19.2b) 한국어 훈수 프롬프트 생성
 * - 첫 턴(또는 새 판): 최신 19.2b 핵심 메타 + 패치 요약 포함
 * - 연속 턴: 간결한 후속 프롬프트로 응답 속도 최적화
 */
export function buildGeminiCoachPrompt(
  config: AppConfig,
  meta: LatestMetaSnapshot | null,
  intel: Set19IntelPack | null,
  options: { turnCount: number; startNewChat: boolean }
): string {
  const personaGuide =
    config.persona === 'spicy'
      ? '말투: 친근하지만 직설적이고 시원한 매운맛 팩트폭격 코치 톤'
      : config.persona === 'pro'
      ? '말투: 차분하고 군더더기 없는 프로 분석가 브리핑 톤'
      : '말투: 긍정적이고 실전 감각 뛰어난 챌린저 코치 톤';

  const patchLabel = meta?.anchor.effectivePatch || intel?.effectivePatch || '19.2b';
  const lines: string[] = [];

  if (options.startNewChat || options.turnCount === 0) {
    lines.push(
      `너는 롤토체스(TFT) 세트 19 프리즘 투어(패치 ${patchLabel}) 챌린저 실시간 코치다.`,
      '방금 읽은 인게임 캡처 화면(스테이지, 골드, 레벨, 체력, 필드/대기석 기물, 아이템, 상점, 증강체, 은하계)을 직접 보고 지금 당장 할 최적의 행동만 한국어로 훈수해줘.',
      personaGuide
    );

    if (config.autoInjectLatestMeta && meta?.consensusComps?.length) {
      const topComps = meta.consensusComps
        .slice(0, 6)
        .map((c) => {
          const carry = c.coreBuilds[0];
          const carryTxt = carry ? ` (${carry.champion}: ${carry.items.slice(0, 3).join('/')})` : '';
          return `${c.tier} ${c.name}[${c.playstyle}]${carryTxt}`;
        })
        .join(' | ');
      lines.push(`[참고 ${patchLabel} 상위 메타] ${topComps}`);
    }

    if (intel?.krChallenger?.units) {
      const top5 = Object.values(intel.krChallenger.units)
        .filter((u) => u.games >= 300 && u.avgPlacement <= 3.35)
        .sort((a, b) => a.avgPlacement - b.avgPlacement)
        .slice(0, 6)
        .map((u) => `${u.nameKo}(${u.avgPlacement})`)
        .join(', ');
      if (top5) {
        lines.push(`[KR 챌린저 고밸류 기물] ${top5}`);
      }
    }

    if (meta?.anchor.midPatchNotes?.length) {
      lines.push(`[${patchLabel} 긴급 패치] ${meta.anchor.midPatchNotes.slice(0, 2).join(' / ')}`);
    }
  } else {
    lines.push(
      `같은 판 이어서 다음 라운드(${options.turnCount + 1}턴) 화면이다. 직전 흐름을 이어서 지금 화면 기준 가장 급한 행동만 짧게 훈수해줘.`,
      personaGuide
    );
  }

  if (config.customNote && config.customNote.trim()) {
    lines.push(`[플레이어 요청 메모] ${config.customNote.trim()}`);
  }

  lines.push(
    '반드시 아래 형식으로 간결하게 답해줘 (긴 서론 금지, 15초 안에 들을 수 있는 분량):',
    '[상황] 스테이지·레벨·골드·현재 덱 방향 1줄 요약',
    '[긴급도] 높음 또는 보통 또는 낮음',
    '[한줄결론] 지금 당장 실행할 가장 중요한 결정 1줄',
    '[행동1] 리롤/레벨업/이자 관리 행동',
    '[행동2] 상점 구매·덱 전환·배치 행동',
    '[행동3] 아이템 조합·증강/유물 선택 행동',
    '[음성훈수] 게임 중 귀로 바로 들을 자연스러운 한국어 훈수 2~3문장 (별표·마크다운 기호 없이)'
  );

  return lines.join('\n');
}

/**
 * AI가 반환한 텍스트를 오버레이 카드 + 음성 TTS용 CoachingAdvice 구조로 파싱
 * (지정 태그가 일부 생략되거나 자유 형식으로 답해도 안정적으로 추출)
 */
export function parseGeminiCoachingReply(rawText: string, sourceName: string): CoachingAdvice {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();

  const extractTag = (pattern: RegExp): string => {
    const m = cleaned.match(pattern);
    return m ? m[1].trim() : '';
  };

  const stageSummary =
    extractTag(/\[상황\]\s*[:：-]?\s*(.+)/) ||
    `Antigravity 화면 분석 (${sourceName})`;

  const urgencyRaw = extractTag(/\[긴급도\]\s*[:：-]?\s*(.+)/);
  let urgency: UrgencyLevel = 'medium';
  if (/높음|긴급|위험|high|즉시|당장/i.test(urgencyRaw)) {
    urgency = 'high';
  } else if (/낮음|유지|안정|low/i.test(urgencyRaw)) {
    urgency = 'low';
  }

  let headline = stripMarkdownForSpeech(extractTag(/\[한줄결론\]\s*[:：-]?\s*(.+)/));

  const actionItems: string[] = [];
  for (const idx of ['1', '2', '3', '4']) {
    const act = stripMarkdownForSpeech(
      extractTag(new RegExp(`\\[행동${idx}\\]\\s*[:：-]?\\s*(.+)`))
    );
    if (act) actionItems.push(act);
  }

  let spokenScript = stripMarkdownForSpeech(
    extractTag(/\[음성훈수\]\s*[:：-]?\s*([\s\S]+?)(?=\n\[|$)/)
  );

  // 태그 형식이 깨졌거나 자연어로 답한 경우 지능형 폴백 파싱
  const nonEmptyLines = cleaned
    .split('\n')
    .map((l) => stripMarkdownForSpeech(l))
    .filter((l) => l.length > 0 && !/^\[(상황|긴급도|한줄결론|행동\d|음성훈수)\]/.test(l));

  if (!headline) {
    headline = (nonEmptyLines[0] || 'Antigravity 화면 분석 완료').slice(0, 90);
  }

  if (actionItems.length === 0) {
    for (const line of nonEmptyLines) {
      if (line === headline) continue;
      actionItems.push(line.slice(0, 180));
      if (actionItems.length >= 3) break;
    }
  }
  if (actionItems.length === 0) {
    actionItems.push(headline);
  }

  if (!spokenScript) {
    spokenScript = stripMarkdownForSpeech(
      [headline, ...actionItems.slice(0, 2)].join(' ')
    ).slice(0, 420);
  }

  if (!urgencyRaw && /당장|지금\s*바로|위험|죽기\s*전|체력\s*[12]\d|올인|리롤\s*쳐/i.test(spokenScript)) {
    urgency = 'high';
  }

  return {
    stageSummary: stripMarkdownForSpeech(stageSummary).slice(0, 90),
    headline,
    urgency,
    actionItems: actionItems.slice(0, 4),
    spokenScript,
  };
}
