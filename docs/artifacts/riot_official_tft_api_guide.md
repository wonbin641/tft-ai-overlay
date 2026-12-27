# 라이엇 게임즈(Riot Games) 공식 TFT API 활용성 전수 분석 (2026 세트 19 기준)

> **기준 시점**: `2026-12-27` · **세트 19: 프리즘 투어 (패치 `19.2` / `19.2b`)** · **Unreal Engine 독립 클라이언트(`TFTClient-Win64-Shipping.exe`) 전환 이후**  
> **로컬 사본**: [riot-official-api-analysis.md](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/data/community-research/riot-official-api-analysis.md)

---

## 1. 한눈에 보는 결론: 우리 무API 오버레이에 진짜 도움이 되는 공식 API는?

| 공식 Riot API / 엔드포인트 | API 키 필요 | 실시간 인게임 훈수 도움 | 패치·메타·복기 도움 | 실제 적용 여부 / 결론 |
|---|:---:|:---:|:---:|---|
| **1. Riot 공식 TFT Data Dragon CDN (`ddragon.leagueoflegends.com`)** | **불필요 (완전 무료)** | ★★★ (정확한 한국어 사전·아이콘·API ID 매핑) | ★★★★★ (패치 즉시 자동 갱신) | **✅ 즉시 반영 완료!** (`16.24.1` `ko_KR`으로 `set19-intel.json` 100% 공식 한국어 매핑) |
| **2. 로컬 Live Client Data API (`https://127.0.0.1:2999/liveclientdata/`)** | **불필요 (로컬 포트)** | ★☆☆ (경기 진입 여부·경과 시간·플레이어 목록만 제한적 노출) | ☆ (종료 후 데이터 없음) | **⚠️ 화면 OCR 대체 불가** — 원래 LoL용 API라 TFT 보드·상점·골드·시너지·증강은 내려주지 않음 |
| **3. `TFT-LEAGUE-V1` + `TFT-MATCH-V1` + `ACCOUNT-V1`** | **필요 (무료 개인 키)** | ☆ (종료된 판만 조회) | ★★★★★ (KR 챌린저 실시간 통계 직접 수집 + 내 전적 자동 복기) | **💡 선택 확장 추천** — 단, 24시간 만료 Dev Key 제약 때문에 배포용 `.exe`에는 넣지 않고, 로컬 메타 수집 스크립트/전적 복기 도구용으로만 분리 권장 |
| **4. `SPECTATOR-TFT-V5`** | **필요 (무료 개인 키)** | ★☆☆ (현재 진행 중 경기 여부 + 8인 참가자 목록만 확인) | ★☆☆ (로비 상대 전적 스카우팅용) | **⚠️ 보드/골드 미제공** — 실시간 보드 상태는 알 수 없음 |
| **5. `TFT-STATUS-V1`** | **필요 (무료 개인 키)** | ☆ | ★☆☆ (KR 서버 점검·장애 여부) | 우선순위 낮음 |

---

## 2. 세부 API별 엔드포인트 및 실전 활용 가이드

### 2-1. [최고 추천 · 무API · 즉시 적용 완료] 공식 TFT Data Dragon CDN
2026년 8월 세트 18부터 TFT가 Unreal Engine(`TFTClient-Win64-Shipping.exe`)으로 이전하면서 기존 CommunityDragon 정적 추출 파이프라인이 중단되었고, **2026년 12월 패치 `19.1`부터 Riot 공식 TFT Unreal 전용 Data Dragon 파이프라인**이 공식 1차 소스가 되었습니다.

- **실시간 검증 완료된 공식 엔드포인트 (API 키 0개)**:
  - 최신 버전 조회: `https://ddragon.leagueoflegends.com/api/versions.json` → 현재 **`16.24.1`** (`19.2` 대응)
  - 세트 19 한국어 챔피언 (94명): `https://ddragon.leagueoflegends.com/cdn/16.24.1/data/ko_KR/tft-champion.json`
  - 세트 19 한국어 특성 (50개): `https://ddragon.leagueoflegends.com/cdn/16.24.1/data/ko_KR/tft-trait.json`
  - 세트 19 한국어 아이템·유물·상징 (170개): `https://ddragon.leagueoflegends.com/cdn/16.24.1/data/ko_KR/tft-item.json`
  - 세트 19 한국어 증강체 (346개): `https://ddragon.leagueoflegends.com/cdn/16.24.1/data/ko_KR/tft-augments.json`
- **우리 오버레이 반영 내용**:
  - [build-set19-intel.mjs](file:///C:/Users/user/.gemini/antigravity/scratch/tft-ai-overlay/scripts/build-set19-intel.mjs)에서 공식 `ko_KR` / `en_US` Data Dragon을 직접 조회해 `DA_*` API ID ↔ 한국어 공식 명칭 매핑을 100% 정확도로 구축했습니다(`CJK/영문 잔여 0건`).

### 2-2. [주의 · 한계 명확] 로컬 Live Client Data API (`127.0.0.1:2999`)
- 게임이 실행 중일 때 로컬 클라이언트가 여는 읽기 전용 HTTPS 서버(`https://127.0.0.1:2999/liveclientdata/allgamedata`).
- **왜 TFT 실시간 훈수용으로 부족한가?**
  1. 본래 League of Legends(소환사의 협곡)용으로 설계되어, TFT에서는 **보유 골드·상점 5기물·필드/대기석 기물·아이템·활성 시너지·증강 3지선다·은하계 정보가 노출되지 않습니다.**
  2. 따라서 **인게임 실시간 훈수는 현재 구현한 `TFTClient-Win64-Shipping.exe` 창 타깃 + 7대 HUD 영역 고속 크롭 OCR(픽셀 읽기 전용)** 방식이 라이엇 약관을 지키면서 가장 많은 정보를 얻는 현실적인 최적해입니다.

### 2-3. [선택적 확장 · 무료 개인 키] `TFT-LEAGUE-V1` + `TFT-MATCH-V1` + `ACCOUNT-V1`
Riot Developer Portal([developer.riotgames.com](https://developer.riotgames.com))에서 무료 개인 키(`X-Riot-Token`)를 발급받으면 아래 두 가지 강력한 기능을 추가할 수 있습니다.

1. **한국 서버(KR) 챌린저 19.2b 이후 실전 통계 직접 수집**:
   - `GET https://kr.api.riotgames.com/tft/league/v1/challenger` (KR 챌린저 PUUID 목록)
   - `GET https://asia.api.riotgames.com/tft/match/v1/matches/by-puuid/{puuid}/ids?count=20`
   - `GET https://asia.api.riotgames.com/tft/match/v1/matches/{matchId}`
   - **주의점 2가지**:
     - Riot 공정성 정책으로 2024년부터 `tft-match-v1` 응답에서 **증강체(Augments) 필드는 제거**되었습니다.
     - B패치(`19.2b`, `2026-12-18`)처럼 핫픽스 패치는 `info.game_version` 문자열이 바뀌지 않으므로, 반드시 **`info.game_datetime >= 19.2b 배포 타임스탬프`** 기준으로 필터링해야 합니다.
2. **내 전적 자동 복기 / 리크(Leak) 분석**:
   - `GET https://asia.api.riotgames.com/riot/account/v1/accounts/by-riot-id/{gameName}/{tagLine}` → 내 `puuid` 조회 후 최근 20~60판의 최종 보드·남은 골드·1성 기물 아이템 장착 비율·활성 특성 수를 상위 티어 평균과 비교(`TrigTV/TFT-Assistant-APP`, `HugoLacaci/tft-lab`, `aryanisran/tft-match-notes` 패턴).

### 2-4. `SPECTATOR-TFT-V5` (실시간 경기 여부 / 로비 참가자 조회)
- `GET https://kr.api.riotgames.com/lol/spectator/tft/v5/active-games/by-puuid/{encryptedPUUID}`
- 현재 TFT 게임에 진입했는지와 같은 로비 8명의 참가자 정보를 확인할 수 있지만, 실시간 보드·골드·아이템 상태는 내려주지 않습니다.

---

## 3. 라이엇 게임즈 공식 정책(ToS) 체크리스트

> [!WARNING]
> **Riot Developer Portal 정책 핵심 준수 사항**
> 1. **API 키 노출 금지**: 개발자 키(24시간 만료)나 개인 키를 GitHub 공개 저장소나 배포용 `.exe` 안에 포함하면 안 됩니다. (현재 `tft-ai-overlay`는 **무API 구조**라 이 위험이 원천적으로 없습니다.)
> 2. **비침투(Read-Only) 원칙**: 게임 메모리 읽기, DLL 인젝션, 마우스/키보드 자동 클릭·자동 구매는 엄격히 금지됩니다. 현재 구현된 창 캡처 + Windows OCR + 음성/텍스트 표시는 **100% 읽기 전용**입니다.
> 3. **공개 배포 시 주의**: 개인용(로컬)으로 쓰는 것은 자유롭지만, 불특정 다수에게 공개 앱/웹서비스로 배포하려면 Riot Developer Portal 제품 등록 및 증강체 승률 미노출·실시간 플레이 지시 제한 규정(예: `Remus3/Amberstone` 참고)을 따라야 합니다.
