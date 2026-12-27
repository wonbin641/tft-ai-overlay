# GitHub & Hugging Face 롤토체스(TFT) 세트 19 실전 자료 전수 수집·분석 리포트

> **기준 시즌 및 패치**: **세트 19: 프리즘 투어 (Prismatic Tour)** · 최신 패치 **`19.2b` (`2026-12-18` 핫픽스 / `19.2` `2026-12-15`)**  
> **수집 일시**: `2026-12-27`  
> **로컬 저장소**: [catalog.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/catalog.json) · [report.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/report.md) (총 **102개 파일 · 8.08 MB**, 비게임 노이즈 100% 제거 완료)

---

## 1. 수집 총괄 및 노이즈 필터링 결과

GitHub API와 Hugging Face Hub API에서 `Teamfight Tactics`, `TFT`, `Set 19`, `Prismatic Tour`, `MetaTFT`, `tactics.tools` 등으로 광범위 탐색을 수행한 뒤, 아래 **비게임·비인가 노이즈를 100% 제거**하고 현재 시즌(세트 19) 플레이와 `tft-ai-overlay` 고도화에 실질적으로 도움이 되는 자료만 선별해 로컬에 저장했습니다.

- **제외된 주요 노이즈**: `Temporal Fusion Transformer` (시계열 예측), `TFT LCD / TFT_eSPI / ILI9341` (임베디드 디스플레이), `Tit-for-Tat` (죄수의 딜레마 게임이론), `distillabs/tft-benchmark` (`Training from Traces` 툴콜링 벤치마크), `maxseats/SungBeom-whisper-small-ko-set19` (AIHub 회의 음성 19번 샤드), 스킨 체인저/메모리 변조 툴, 빈 스텁 리포(`zuydothu/metatft`).

| 구분 | 수집 수량 | 핵심 내용 | 로컬 저장 경로 |
|---|---:|---|---|
| **GitHub 핵심 저장소 README·구조** | **28개** | 세트 19 직접 대응 **15개**, 2026년 12월 업데이트 **24개** | [github/readmes](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes) |
| **GitHub 세트 19 (19.2 / 19.2b) 실전 데이터** | **65개 파일** | KR 챌린저 19.2 통계, 19.2b 고티어 메타, 40 콜라보 표, 25 은하계 규칙, 32 유물 가이드, 57덱 DPS 시뮬레이션 | [github/set19-data](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data) |
| **Hugging Face 검증 TFT 모델** | **4개** | 로컬 무API 실행 가능 TFT 특화 경량 LLM (WebLLM/MLC, GGUF) | [huggingface/models](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/huggingface/models) |
| **Hugging Face 검증 TFT 데이터셋** | **4개** | YOLO 유닛/보드 객체 탐지 이미지 및 TFT 에이전트 데이터셋 | [huggingface/datasets](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/huggingface/datasets) |
| **통합 카탈로그 & 재수집 스크립트** | **2개** | 전체 메타데이터 JSON + `npm.cmd run collect:community` | [catalog.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/catalog.json) / [collect-community-tft.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/scripts/collect-community-tft.mjs) |

> [!IMPORTANT]
> **세트 18~19 생태계 핵심 기술 변화 (Unreal Engine 마이그레이션)**  
> 수집된 `noxelisdev/TFT_DDragon`, `gimzdev/metaforge`, `Mekr0t/prismatic-arena`, `Quisdofeles/tft-squire` 문서 교차 검증 결과, **2026년 8월 세트 18부터 TFT가 Unreal Engine 독립 클라이언트(`TFTClient-Win64-Shipping.exe`)로 이전**되면서 기존 CommunityDragon 정적 클라이언트 추출 경로가 중단되었습니다.  
> 따라서 현재 세트 19 최신 데이터는 **Riot 공식 TFT Data Dragon (`noxelisdev/TFT_DDragon`) + `tactics.tools` + `TFT Academy`** 조합으로 가져오는 것이 표준이며, Windows 오버레이 창 감지도 `TFTClient-Win64-Shipping.exe` 기준으로 맞추는 것이 정확합니다.

---

## 2. 추출된 세트 19 (`19.2` / `19.2b`) 실전 데이터 핵심 요약

단순 링크 모음이 아니라, 상위 세트 19 저장소들에서 **바로 열어볼 수 있는 최신 패치 `19.2` / `19.2b` JSON·CSV 데이터 65개**를 로컬에 직접 확보했습니다.

### 2-1. 한국 서버(KR) 챌린저 패치 `19.2` 실전 통계 (`carsonhu/tftstats-site`)
- 파일: [stats_19.2_chal_kr.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data/carsonhu__tftstats-site__data_stats_19.2_chal_kr.json) (**4,369게임 · 14,191보드**), [units_19.2_chal_kr.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data/carsonhu__tftstats-site__data_units_19.2_chal_kr.json) (+ GM·Master 및 EUW/NA/ALL 포함)
- **최상위 고밸류 기물 (표본 300+ 기준 평균등수)**:
  - **라칸** (`2.03`, Top4 `94.2%`, 우승 `46.3%`) · **소나** (`2.10`, Top4 `88.8%`, 우승 `56.8%`) · **스미치** (`2.97`, Top4 `79.4%`) · **바이** (`3.05`, 우승 `31.6%`) · **True Damage 아칼리** (`3.05`, Top4 `77.2%`) · **리 신** (`3.24`) · **렐** (`3.25`) · **제리** (`3.34`) · **누누와 윌럼프** (`3.34`) · **니달리** (`3.37`)
- **최상위 완성 아이템 (표본 1,000+ 기준)**:
  - **정의의 손길** (`3.54`, 주 장착: 키아나) · **밤의 끝자락** (`3.58`, 키아나) · **도적의 장갑** (`3.60`, 로크) · **대천사의 지팡이** (`3.62`, 유미) · **덤불 조끼** (`3.62`, 레오나) · **이온 충격기** (`3.63`, 레오나) · **내셔의 이빨** (`3.65`, 이블린) · **피바라기** (`3.65`, 잭스)
- **최상위 상징 (표본 200+ 기준)**:
  - **매니저 상징** (`2.91`, Top4 `79.2%`, 우승 `32.0%`) · **학살자 상징** (`3.12`, Top4 `75.6%`) · **스타 제조기 상징** (`3.37`, Top4 `70.9%`) · **전쟁기계 상징** (`3.56`) · **경호대 상징** (`3.60`, 우승 `28.7%`)
- **최상위 오른 유물 (표본 80+ 기준)**:
  - **거대한 히드라** (`3.44`, 카이사/그레이브즈) · **도박꾼의 칼날** (`3.51`, 카이사) · **은빛 여명** (`3.59`, 세나) · **명멸검** (`3.62`, 카이사) · **새벽심장** (`3.67`, 잭스) · **리치베인** (`3.70`, 잭스) · **지평선의 초점** (`3.76`, 알리스타)

### 2-2. 패치 `19.2b` 핫픽스 직후 4대 서버 고티어 메타 (`hotwinds733/tft-livecoach`)
- 파일: [meta_s19_high_elo.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data/hotwinds733__tft-livecoach__data_static_meta_s19_high_elo.json) (`2026-12-18 ~ 2026-12-25`, **KR 758 · TW2 748 · EUW1 762 · NA1 758 = 총 3,026게임 / 24,208보드**)
- **상위 5대 메타 템플릿 (19.2b 기준)**:
  1. **[S] True Damage 암살·전사 (키아나/야스오/아칼리)**: 평균등수 `4.03`, Top4 `59.1%`, 우승 `16.5%`, 픽률 `9.04%`
  2. **[A] 락·악마 돌진 (베인/파이크/스웨인)**: 평균등수 `4.26`, Top4 `56.2%`, 픽률 `17.68%` (최다 픽)
  3. **[A] 고풍 95 밸류 (자야/리 신/오공)**: 평균등수 `4.32`, Top4 `51.0%`, 우승 `17.9%`
  4. **[A] 경호대·신속타격대 (잭스/케넨 → 제리)**: 평균등수 `4.35`, Top4 `52.2%`, 우승 `18.9%` (최고 우승률)
  5. **[A] 신동 AP 캐리 (오로라/알룬/잔나)**: 평균등수 `4.39`, Top4 `49.5%`, 픽률 `0.83%` (저격 꿀덱)

### 2-3. 세트 19 전용 메커니즘 데이터팩 (콜라보 40종 · 은하계 25종 · 유물 32종 · 57덱 DPS 시뮬레이션)
- **콜라보(Collab) 40개 확정 조합표**: [collab-groups.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data/EchoKong24__hadestft__src_domain_collab-groups.json) — 상점에 등장한 콜라보 기물 1~2개만 확인하면 이번 판 콜라보 풀(소나 제외 40세트)을 즉시 특정할 수 있는 결정론적 테이블.
- **세트 19 은하계(Galaxy) 25종 + 전략 가중치 규칙표**: [galaxies.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data/EddieH80__dao-tft__src_data_galaxies.json), [galaxy-rules.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data/EddieH80__dao-tft__src_data_galaxy-rules.json)
  - 예: **레벨업 할인 / 스타 어트랙션** → 패스트 8·9 유리(`+0.15`), **리롤 구독** → 1~3코 리롤 및 세라핀 유리(`+0.15`), **골드 구독 / 바위 게 파티 / 프리즘 투어** → 3코 리롤·패스트 8·9 유리(`+0.15`), **증강 크레센도** → 2-1 골드 영웅 증강 불가, **프리즘 오프너** → 모든 영웅 증강 불가.
- **패치 `19.2b` 오른 유물 32종 최적 장착 기물·페어 아이템 가이드**: [artifact-guides.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data/EchoKong24__hadestft__public_data_artifact-guides.json) (S티어: 거대한 히드라, 지평선의 초점, 은빛 여명, 도박꾼의 칼날).
- **5개 사이트 통합 61개 큐레이션 덱 가이드(배치 좌표·전환 조건 포함)**: [curated-guides.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data/EchoKong24__hadestft__public_data_curated-guides.json) + TFT Academy 40개 덱([comps-tftacademy.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data/EddieH80__dao-tft__src_data_comps-tftacademy.json)).
- **패치 `19.2b` 57개 조합 · 129개 캐리 4-시나리오 DPS 시뮬레이션**: [academy_audit.json](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data/moreda-a__tft-simulator__data_19.2b_academy_audit.json), [distinct.csv](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/set19-data/moreda-a__tft-simulator__results_distinct.csv)
  - 예: 7 Ionic Spark 2성 징크스 20초 탱커(방어력 100) 기준, 통상 가이드 3신기(`구인수+무대+라위`, 433.32 DPS)보다 **`죽음의 검+거인 학살자+구인수` (466.75 DPS)** 또는 **`거인 학살자+구인수+최후의 속삭임` (453.74 DPS)**가 시뮬레이션 DPS에서 우위.

---

## 3. GitHub 핵심 저장소 카테고리별 총정리 (28개)

### 3-1. 세트 19 직접 데이터 · 메타 통계 · 도감 (8개)

| 저장소 | 최근 푸시 | 세트 19 | 언어/라이선스 | 핵심 기능 및 현재 시즌 활용 포인트 | 로컬 README |
|---|---:|:---:|---|---|---|
| **[EchoKong24/hadestft](https://github.com/EchoKong24/hadestft)** | `2026-12-27` | O | TS / - | **b-patch 타임스탬프 분할**, TW2/KR/NA1 삼국지 통계, **세트 19 콜라보 40세트 확정 검색**, 32개 유물 가이드, 61개 큐레이션 덱 | [hadestft.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/EchoKong24__hadestft.md) |
| **[carsonhu/tftstats-site](https://github.com/carsonhu/tftstats-site)** | `2026-12-26` | O | JS / - | `stats.tftsimulator.app` 원본. **패치 19.2 KR/EUW/NA/ALL 챌·그마·마스터 JSON 통계**를 정적 커밋으로 매일 제공 | [tftstats-site.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/carsonhu__tftstats-site.md) |
| **[noxelisdev/TFT_DDragon](https://github.com/noxelisdev/TFT_DDragon)** | `2026-12-16` | O | Data (★33) | Riot 공식 **TFT 전용 Data Dragon 미러** (`19.1`, `19.2` 반영). Unreal Engine 이전 후 필수 정적 에셋/아이콘 소스 | [TFT_DDragon.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/noxelisdev__TFT_DDragon.md) |
| **[Mekr0t/prismatic-arena](https://github.com/Mekr0t/prismatic-arena)** | `2026-12-23` | O | TS / MIT | 세트 19 프리즘 투어 Riot API 수집 → Postgres/Redis/BullMQ → **자동 덱 클러스터링·병합** 풀스택 통계 플랫폼 | [prismatic-arena.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/Mekr0t__prismatic-arena.md) |
| **[gimzdev/metaforge](https://github.com/gimzdev/metaforge)** | `2026-12-17` | O | TS / CC0-1.0 | `metaforge.lol` 오픈소스(퍼블릭 도메인). 베이지안 축소 평균등수 등급 + 통계 탐색기 + `patchlab` 전투 시뮬 연동 | [metaforge.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/gimzdev__metaforge.md) |
| **[SweetClown/TFT-Meta-Website-](https://github.com/SweetClown/TFT-Meta-Website-)** | `2026-12-18` | - | JS / - | OP.GG 공식 덱 리스트 + OP.GG MCP 연동 아이템/기물 추천 정제 파이프라인 | [TFT-Meta-Website-.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/SweetClown__TFT-Meta-Website-.md) |
| **[ProfesorJand/guiadeparche-tft](https://github.com/ProfesorJand/guiadeparche-tft)** | `2026-12-21` | - | JS (★2) | Astro 기반 패치별 TFT 메타 덱·빌드 가이드 사이트 | [guiadeparche-tft.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/ProfesorJand__guiadeparche-tft.md) |
| **[PogChan/PoggyTFT-Stats](https://github.com/PogChan/PoggyTFT-Stats)** | `2026-12-17` | - | Data / - | PoggyTFT용 집계 히스토리 통계 저장소 | [PoggyTFT-Stats.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/PogChan__PoggyTFT-Stats.md) |

### 3-2. 실시간 AI 코치 · 의사결정 엔진 · 비전/오버레이 (9개)

| 저장소 | 최근 푸시 | 세트 19 | 언어/라이선스 | 핵심 기능 및 아키텍처 강점 | 로컬 README |
|---|---:|:---:|---|---|---|
| **[EddieH80/dao-tft](https://github.com/EddieH80/dao-tft)** | `2026-12-27` | O | TS (★2) | **초중반 실시간 의사결정 엔진**(조합템 최적 배분 `allocate.ts` + 경제 도달 시뮬 `economy.ts` + **세트 19 25개 은하계 규칙** + 슬램/초밥 추천 + HF WebLLM 연동) | [dao-tft.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/EddieH80__dao-tft.md) |
| **[hotwinds733/tft-livecoach](https://github.com/hotwinds733/tft-livecoach)** | `2026-12-25` | O | Python | **세트 19 순수 비전(읽기 전용) 실시간 PC AI 코치**. 4.0Hz P95 `<450ms`, ONNX MobileNetV3 아이템/특성/증강 인식기(Colab A100 노트북 포함), 19.2b 고티어 메타 JSON 내장 | [tft-livecoach.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/hotwinds733__tft-livecoach.md) |
| **[Quisdofeles/tft-squire](https://github.com/Quisdofeles/tft-squire)** | `2026-12-21` | O | TS + Python | **Windows Electron 동반 앱**. `TFTClient-Win64-Shipping.exe` 대상 **Windows Graphics Capture + WebCodecs GPU 1회 드로잉으로 1440p 9ms 초저부하 영역 추출** | [tft-squire.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/Quisdofeles__tft-squire.md) |
| **[ZhongliangGuo/TFT-Copilot](https://github.com/ZhongliangGuo/TFT-Copilot)** | `2026-09-29` | - | Python (★19) | ONNX 로컬 스크린샷 보드 인식 + **결정론적 시너지 검산 도구(`verify_comp`)**로 LLM 환각을 원천 차단하는 에이전트 코치 설계 | [TFT-Copilot.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/ZhongliangGuo__TFT-Copilot.md) |
| **[Remus3/Amberstone](https://github.com/Remus3/Amberstone)** | `2026-12-24` | - | Python / Apache-2.0 (★9) | Riot/Overwolf 정책 완전 준수 Windows 동반 앱(게임 전 Comp Book 핀 + 게임 후 복기). **정책 준수 경계선 참고서** | [Amberstone.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/Remus3__Amberstone.md) |
| **[DanielH2018/tft-assistant](https://github.com/DanielH2018/tft-assistant)** | `2026-12-26` | O | Python | KR/EUW/NA 랭크 크롤링 → 1페이지 세컨드모니터 덱·해금조건 레퍼런스 + **대회 로비 상대 스카우팅(`tft scout`)** | [tft-assistant.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/DanielH2018__tft-assistant.md) |
| **[vitalogism/nashmax](https://github.com/vitalogism/nashmax)** | `2026-12-25` | O | Python + Rust WASM | 방송용 실시간 순위 확률 오버레이 + **세트 19 Daily 5 의사결정 퀴즈** + **Rust WASM 배치 솔버** | [nashmax.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/vitalogism__nashmax.md) |
| **[Kaddourb/boussole-tft](https://github.com/Kaddourb/boussole-tft)** | `2026-12-25` | - | Python | 수동 유닛 입력 기반 덱 나침반(경량 정적 웹) | [boussole-tft.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/Kaddourb__boussole-tft.md) |
| **[Halodae99/halodae-tft-companion](https://github.com/Halodae99/halodae-tft-companion)** | `2026-12-18` | - | HTML | Overwolf 공개 정보 오버레이 & 경기 후 분석 포털 | [halodae-tft-companion.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/Halodae99__halodae-tft-companion.md) |

### 3-3. 전투 시뮬레이터 · 전략 훈련 · 강화학습(RL) · 전적 분석 (11개)

| 저장소 | 최근 푸시 | 세트 19 | 언어/라이선스 | 핵심 기능 및 연구 가치 | 로컬 README |
|---|---:|:---:|---|---|---|
| **[moreda-a/tft-simulator](https://github.com/moreda-a/tft-simulator)** | `2026-12-26` | O | Python / JS | **패치 `19.2b` 세트 19 전투 시뮬레이터 & 57덱 129캐리 최적 3신기 전수 탐색** (외부 패키지 불필요, 오프라인 HTML 계산기 빌드) | [tft-simulator.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/moreda-a__tft-simulator.md) |
| **[HugoLacaci/tft-lab](https://github.com/HugoLacaci/tft-lab)** | `2026-12-27` | O | TS | **몬테카를로 전투 시뮬레이터 + 의사결정 드릴/전술 퍼즐 + Riot 전적 8지표 레이더 분석 + 게임 타임라인 온톨로지(`Oracle`)** | [tft-lab.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/HugoLacaci__tft-lab.md) |
| **[fancy1026/tft-harness](https://github.com/fancy1026/tft-harness)** | `2026-12-25` | O | Python / MIT (★2) | **세트 19 LLM 풀게임 플레이 하네스 & 벤치마크** (4패널 실시간 오버레이 설계 우수; 단 **자동 입력 실행 기능은 라이엇 약관 위반 소지가 있어 연구·오버레이 UI 참고 전용** 권장) | [tft-harness.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/fancy1026__tft-harness.md) |
| **[TrigTV/TFT-Assistant-APP](https://github.com/TrigTV/TFT-Assistant-APP)** | `2026-12-22` | O | Python / MIT | Riot API → **DuckDB + Parquet** 검증 파이프라인 + 골드/플래티넘 vs 마스터+ 최종 보드 8대 격차(리크 파인더) 연구 | [TFT-Assistant-APP.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/TrigTV__TFT-Assistant-APP.md) |
| **[aryanisran/tft-match-notes](https://github.com/aryanisran/tft-match-notes)** | `2026-12-26` | O | Python / MIT | Riot API 전적 자동 수집 → **Notion 복기 데이터베이스** 자동 생성 | [tft-match-notes.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/aryanisran__tft-match-notes.md) |
| **[dotoan04/TFT-Net](https://github.com/dotoan04/TFT-Net)** | `2026-12-17` | - | Python (PyTorch) | **패치 불변 FiLM Transformer + Pointer Heads + 반대칭 앙상블 대리전투 RL** (~1.0M 파라미터, VRAM < 1GB, 추론 0.5ms, 평균등수 3.77 달성) | [TFT-Net.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/dotoan04__TFT-Net.md) |
| **[MielPopsssssss/TFT_GOAT](https://github.com/MielPopsssssss/TFT_GOAT)** | `2026-06-11` | - | Python (★15) | Riot GDC 2024 방식 오프라인 8인 PettingZoo 셀프플레이 PPO 환경 + 틱 기반 전투 엔진 + 신경망 대리전투 모델 | [TFT_GOAT.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/MielPopsssssss__TFT_GOAT.md) |
| **[istanisavljevic/placement-study](https://github.com/istanisavljevic/placement-study)** | `2026-12-21` | - | Python | 8인 공유 기물 풀 1,792쌍 정책 비교 + **3인 잔류 시 고스트 보드 매칭 버그 수정 스케줄러** | [placement-study.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/istanisavljevic__placement-study.md) |
| **[sefepolat/TFT-News-Bot](https://github.com/sefepolat/TFT-News-Bot)** | `2026-12-23` | - | Python | GitHub Actions 서버리스 TFT 공식 패치노트·뉴스 Discord 알림 봇 | [TFT-News-Bot.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/sefepolat__TFT-News-Bot.md) |
| **[hamza-els/tft-ml](https://github.com/hamza-els/tft-ml)** | `2026-12-26` | - | Python / MIT | TFT 게임 모델링 ML 연구 저장소 | [tft-ml.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/hamza-els__tft-ml.md) |
| **[jfd02/TFT-OCR-BOT](https://github.com/jfd02/TFT-OCR-BOT)** | `2024-04-18` | - | Python / GPL-3.0 (★339) | 고전 OpenCV+Tesseract OCR 1080p 좌표 참고용(구버전·자동플레이 봇이므로 **실전 사용 금지**, OCR 좌표 참고만) | [TFT-OCR-BOT.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/github/readmes/jfd02__TFT-OCR-BOT.md) |

---

## 4. Hugging Face 검증 TFT 모델 · 데이터셋 총정리 (노이즈 0%)

Hugging Face는 `TFT` 약어 중 95% 이상이 시계열 예측(Temporal Fusion Transformer)이나 다른 벤치마크였기 때문에 **모든 Model/Dataset Card와 파일 트리를 직접 검수**하여 진짜 롤토체스(Teamfight Tactics) 자산 8건만 남겼습니다.

### 4-1. 로컬 무API 실행 가능 TFT 특화 LLM 모델 (4개)

| 모델 ID | 최근 수정 | DL | 형식 / 크기 | 특징 및 활용법 | 로컬 카드 |
|---|---:|---:|---|---|---|
| **[edhu8045/Llama-3.2-1B-dao-tft-ft-v3-q4f16_1-MLC](https://huggingface.co/edhu8045/Llama-3.2-1B-dao-tft-ft-v3-q4f16_1-MLC)** | `2026-12-23` | 21 | **WebLLM / MLC (`q4f16_1`)** | `EddieH80/dao-tft` 공식 v3 파인튜닝 모델. 플레이어의 짧은 자연어 입력을 TFT 게임 상태 JSON 업데이트로 변환. **Electron/브라우저 WebGPU에서 API 키 없이 로컬 실행 가능** | [v3-MLC.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/huggingface/models/edhu8045__Llama-3.2-1B-dao-tft-ft-v3-q4f16_1-MLC.md) |
| **[edhu8045/Llama-3.2-1B-dao-tft-ft-v2-q4f16_1-MLC](https://huggingface.co/edhu8045/Llama-3.2-1B-dao-tft-ft-v2-q4f16_1-MLC)** | `2026-12-21` | 22 | WebLLM / MLC (`q4f16_1`) | Dao TFT v2 파인튜닝 (prompt-v2 / data v1) | [v2-MLC.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/huggingface/models/edhu8045__Llama-3.2-1B-dao-tft-ft-v2-q4f16_1-MLC.md) |
| **[edhu8045/Llama-3.2-1B-dao-tft-ft-v1-q4f16_1-MLC](https://huggingface.co/edhu8045/Llama-3.2-1B-dao-tft-ft-v1-q4f16_1-MLC)** | `2026-11-24` | 16 | WebLLM / MLC (`q4f16_1`) | Dao TFT v1 초기 체크포인트 | [v1-MLC.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/huggingface/models/edhu8045__Llama-3.2-1B-dao-tft-ft-v1-q4f16_1-MLC.md) |
| **[canhettg113/tft-qwen3.5-2b-gguf](https://huggingface.co/canhettg113/tft-qwen3.5-2b-gguf)** | `2026-12-10` | 267 | **GGUF (`Q4_K_M` 1.23GB / `Q8_0` 1.93GB)** | `unsloth/Qwen3.5-2B` 기반 **SFT → GRPO RL 2단계 학습** TFT 전술 조언 모델(Apache-2.0, 베트남어 학습). `llama.cpp`/Ollama 로컬 추론 파이프라인 및 한국어 SFT+GRPO 파인튜닝 레퍼런스로 유용 | [tft-qwen3.5-2b-gguf.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/huggingface/models/canhettg113__tft-qwen3.5-2b-gguf.md) |

### 4-2. TFT 컴퓨터 비전(YOLO) · 에이전트 학습 데이터셋 (4개)

| 데이터셋 ID | 최근 수정 | DL | 규모 | 특징 및 현재 시즌 활용법 | 로컬 카드 |
|---|---:|---:|---|---|---|
| **[LibreYOLO/team-fight-tactics](https://huggingface.co/datasets/LibreYOLO/team-fight-tactics)** | `2026-11-11` | 917 | 1,581장 (3,167파일, YOLO) | Roboflow 100 기반 TFT 객체 탐지 YOLO 포맷(`data.yaml` 포함). 보드/기물 탐지 모델 베이스라인 학습에 적합 | [LibreYOLO.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/huggingface/datasets/LibreYOLO__team-fight-tactics.md) |
| **[Ashen0li/tft-set17-unit-detector-yolo](https://huggingface.co/datasets/Ashen0li/tft-set17-unit-detector-yolo)** | `2026-07-03` | 334 | **18,014행 (10,486파일, YOLO)** | 아레나 텍스처 + 다각도 3D 모델뷰어 합성 보드 데이터셋. **세트 19 기물 에셋으로 동일한 합성 YOLO 데이터셋 생성 파이프라인을 재현**할 때 최고의 교과서 | [Ashen0li.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/huggingface/datasets/Ashen0li__tft-set17-unit-detector-yolo.md) |
| **[HudeKing/TFT_Agent-data-20261007](https://huggingface.co/datasets/HudeKing/TFT_Agent-data-20261007)** | `2026-10-07` | 175 | 17개 `.tar` 샤드 + 매니페스트 | TFT 에이전트 프로젝트 전체 로컬 `data/` 아카이브(SHA-256 검증 완료) | [HudeKing.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/huggingface/datasets/HudeKing__TFT_Agent-data-20261007.md) |
| **[Francesco/team-fight-tactics](https://huggingface.co/datasets/Francesco/team-fight-tactics)** | `2023-03-30` | 96 | 1,581행 (Parquet/COCO) | Hugging Face `datasets` 표준 Parquet 스키마(`image_id`, `image`, `width`, `height`, `objects`) 객체 탐지 벤치마크 | [Francesco.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/huggingface/datasets/Francesco__team-fight-tactics.md) |

---

## 5. 우리 `tft-ai-overlay`에 바로 적용할 수 있는 4대 업그레이드 로드맵

```mermaid
flowchart LR
    A["1. 세트 19 실전 룰 통합"] --> E["무API 로컬 훈수 정확도 대폭 향상"]
    B["2. GPU 영역 캡처 전환"] --> F["캡처 지연 120ms → 9ms 단축"]
    C["3. ONNX 아이콘 인식기"] --> G["OCR 텍스트 + 아이템/증강 아이콘 동시 인식"]
    D["4. WebLLM / GGUF 로컬 LLM"] --> H["규칙 기반 + 자연어 맞춤 훈수 (무API 유지)"]
```

1. **즉시 통합 가능 (코드 수정 최소 · 효과 최대) — 세트 19 전용 4대 데이터팩 반영**:
   - `hadestft`의 **콜라보 40세트 확정표** + **19.2b 32개 유물 가이드**, `dao-tft`의 **25개 은하계 규칙표**, `carsonhu`의 **KR 챌린저 19.2 통계**, `moreda-a`의 **19.2b 최적 3신기 DPS 데이터**를 우리 `localCoach.ts` 추론 엔진에 결합하면, 화면 OCR로 은하계·유물·콜라보 기물을 잡았을 때 곧바로 세트 19 맞춤형 훈수 가능.
2. **캡처 성능 고도화 (`Quisdofeles/tft-squire` 패턴)**:
   - 현재 전체 화면 캡처 + Windows OCR 방식에서, `TFTClient-Win64-Shipping.exe` 창을 타깃으로 **Windows Graphics Capture(`getDisplayMedia`) + GPU 1회 드로잉 후 필요한 HUD 영역(골드·레벨·라운드·아이템·상점·증강)만 크롭**하면 부하를 1/10로 줄이고 OCR 오인식을 대폭 감소 가능.
3. **아이콘 기반 비전 인식 추가 (`hotwinds733/tft-livecoach` & `ZhongliangGuo/TFT-Copilot` 패턴)**:
   - 텍스트가 없는 아이템 벤치·특성 아이콘·챔피언 초상화는 `onnxruntime` 경량 MobileNetV3 분류기 + 결정론적 시너지 검산(`verify_comp`)으로 보완하면 완전한 무API 멀티모달 보드 인식으로 진화 가능.
4. **로컬 경량 LLM 결합 (`edhu8045` WebLLM / `canhettg113` GGUF 패턴)**:
   - 외부 유료 API 없이 Electron 내부 WebGPU(WebLLM) 또는 로컬 `llama.cpp`/Ollama를 붙여, `dao-tft`의 결정론적 점수표(`allocate.ts` / `economy.ts`) 결과를 자연스러운 한국어 코칭 문장으로 생성 가능.

> [!CAUTION]
> **Riot Games 이용약관(ToS) 준수 안내**  
> `fancy1026/tft-harness`나 `jfd02/TFT-OCR-BOT`처럼 마우스/키보드 입력을 자동 대행하는 기능은 Riot Games 이용약관 위반(계정 제재 위험)에 해당합니다. 본 리포트에서는 **읽기 전용(Read-Only) 픽셀 분석, 오프라인 데이터/통계, 전략 시뮬레이션, 오버레이 UI 아키텍처** 참고 용도로만 활용하시기 바랍니다.

---

## 6. 최신화 재실행 방법

프로젝트 루트(`C:\Users\user\.gemini\antigravity\scratch\tft-ai-overlay`)에서 언제든 아래 명령으로 최신 GitHub·Hugging Face 세트 19 자료를 다시 동기화할 수 있습니다.

```powershell
npm.cmd run collect:community
```
