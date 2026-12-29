import { VisionPipelineModel } from './types';

export interface FlavorProfile {
  id: VisionPipelineModel;
  slug: 'orca' | 'aliska' | 'trash' | 'direct';
  appId: string;
  productName: string;
  displayNameKo: string;
  shortTitleKo: string;
  emoji: string;
  userDataDirName: string;
  artifactPrefix: string;
  usesGeminiBridge: boolean;
  usesProgramB: boolean;
  usesAliskaVlm: boolean;
  usesHudOcr: boolean;
  taglineKo: string;
  emptyDescKo: string;
}

export const FLAVOR_PROFILES: Record<VisionPipelineModel, FlavorProfile> = {
  orca: {
    id: 'orca',
    slug: 'orca',
    appId: 'com.tft.program.orca',
    productName: 'TFT Program Orca',
    displayNameKo: '프로그램 오르카',
    shortTitleKo: '오르카',
    emoji: '🐋',
    userDataDirName: 'tft-program-orca',
    artifactPrefix: 'TFT-Program-Orca',
    usesGeminiBridge: true,
    usesProgramB: true,
    usesAliskaVlm: false,
    usesHudOcr: false,
    taglineKo: '🐋 프로그램 오르카 · QHD 캡처 → Gemini .txt 추출 → 프로그램 ㄴ 정밀 훈수',
    emptyDescKo:
      '인게임 화면을 원본 최고화질 PNG로 저장하고 Gemini 웹 앱으로 정밀 .txt를 추출한 뒤, 프로그램 ㄴ 전술 엔진이 계산한 훈수를 음성/자막으로 출력합니다.',
  },
  aliska: {
    id: 'aliska',
    slug: 'aliska',
    appId: 'com.tft.program.aliska',
    productName: 'TFT Program Aliska',
    displayNameKo: '프로그램 알리스카',
    shortTitleKo: '알리스카',
    emoji: '🐻‍❄️',
    userDataDirName: 'tft-program-aliska',
    artifactPrefix: 'TFT-Program-Aliska',
    usesGeminiBridge: false,
    usesProgramB: true,
    usesAliskaVlm: true,
    usesHudOcr: false,
    taglineKo: '🐻‍❄️ 프로그램 알리스카 · 오프라인 로컬 VLM .txt 추출 → 프로그램 ㄴ 훈수',
    emptyDescKo:
      '브라우저·인터넷 없이 로컬 GPU 비전 LLM(Ollama / LM Studio / llama-server)으로 화면을 .txt로 변환하고 프로그램 ㄴ에 자동 입력해 훈수를 출력합니다.',
  },
  trash: {
    id: 'trash',
    slug: 'trash',
    appId: 'com.tft.program.trash',
    productName: 'TFT Program Trash',
    displayNameKo: '프로그램 쓰레기',
    shortTitleKo: '쓰레기',
    emoji: '🗑️',
    userDataDirName: 'tft-program-trash',
    artifactPrefix: 'TFT-Program-Trash',
    usesGeminiBridge: false,
    usesProgramB: true,
    usesAliskaVlm: false,
    usesHudOcr: true,
    taglineKo: '🗑️ 프로그램 쓰레기 · 초경량 Windows HUD OCR (<1초) → .txt → 프로그램 ㄴ',
    emptyDescKo:
      'GPU·브라우저 없이 초고속 Windows 내장 HUD OCR로 스테이지·레벨·골드·기물을 .txt로 변환해 프로그램 ㄴ에 즉시 전달합니다.',
  },
  gemini_direct: {
    id: 'gemini_direct',
    slug: 'direct',
    appId: 'com.tft.program.direct',
    productName: 'TFT Program Direct',
    displayNameKo: '프로그램 직통',
    shortTitleKo: '직통',
    emoji: '🤖',
    userDataDirName: 'tft-program-direct',
    artifactPrefix: 'TFT-Program-Direct',
    usesGeminiBridge: true,
    usesProgramB: false,
    usesAliskaVlm: false,
    usesHudOcr: false,
    taglineKo: '🤖 프로그램 직통 · QHD 캡처 → Gemini 웹 앱 직접 훈수 → 음성/자막',
    emptyDescKo:
      '프로그램 ㄴ 없이 Edge/Chrome에 로그인된 Gemini 웹 앱에 원본 최고화질 캡처를 직접 업로드하고, Gemini의 훈수를 음성/자막으로 즉시 읽어줍니다.',
  },
};

export function resolveFlavorId(raw: string | undefined | null): VisionPipelineModel {
  const norm = (raw || '').trim().toLowerCase();
  if (norm === 'aliska') return 'aliska';
  if (norm === 'trash') return 'trash';
  if (norm === 'direct' || norm === 'gemini_direct') return 'gemini_direct';
  return 'orca';
}

export function getFlavorProfile(raw?: string | null): FlavorProfile {
  return FLAVOR_PROFILES[resolveFlavorId(raw)];
}
