# 롤토체스(TFT) 무API 로컬 AI 훈수 PC 오버레이 (`v1.1.0`)

외부 유료 API 키 없이 **Unreal Engine TFT 게임 창(`TFTClient-Win64-Shipping.exe`) 타깃 캡처 + 7대 HUD 영역 고속 한국어 OCR(`Windows.Media.Ocr`) + 5개 TFT 통계 사이트 최신 패치(`19.2b`) 메타 + 세트 19 실전 인텔리전스(공식 Riot Data Dragon `ko_KR` 기반) + Windows 무료 한국어 음성(TTS)**으로 동작하는 롤토체스 PC 오버레이 프로그램입니다.

---

## 주요 기능

- **100% API 키 불필요 (완전 무료 · 로컬 분석 · 비침투 읽기 전용)**:
  - API 키 발급이나 결제 없이 실행 즉시 화면을 캡처해 스테이지·레벨·골드·체력·활성 특성·상점 기물·증강체·은하계·오른 유물·상징을 1초 이내로 판독합니다.
- **Unreal Engine TFT 창 정밀 타깃 + 7대 HUD 영역 고속 OCR (`v1.1.0` 신기능)**:
  - 세트 18~19 Unreal Engine 독립 클라이언트(`TFTClient-Win64-Shipping.exe`)의 창 핸들(HWND)과 제목을 자동 감지해 게임 창만 우선 캡처합니다.
  - 전체 3D 전장 배경 대신 핵심 **7대 HUD 영역**(상단 바·좌측 특성·레벨·골드·하단 상점·중앙 선택창·우측 체력)만 인메모리 고속 크롭 및 폰트 확대(`1.3x~1.75x`) OCR 수행(1920×1080 기준 약 `0.58초`, 자동 전체 화면 폴백 내장).
- **세트 19 커뮤니티 실전 인텔리전스 통합 (`v1.1.0` 신기능)**:
  - **공식 Riot TFT Data Dragon (`16.24.1` `ko_KR`, API 키 불필요)** 으로 모든 기물·특성·아이템·유물·상징 명칭 100% 공식 한국어 매핑
  - **세트 19 은하계 25종** 자동 인식 및 덱 추천 점수 가중치/유불리 규칙 반영 (`EddieH80/dao-tft`)
  - **콜라보(Collab) 40세트** 결정론적 추론 — 상점/보드 콜라보 기물로 이번 판 콜라보 풀과 남은 기물 즉시 안내 (`EchoKong24/hadestft`)
  - **패치 `19.2b` 오른 유물 32종** 최적 장착 기물·페어 아이템 가이드 (`EchoKong24/hadestft`)
  - **한국 서버(KR) 챌린저 `19.2` 실전 통계** (4,369게임 / 14,191보드) — 최상위 고밸류 5·7코 기물 상점 포착 및 상징 평균등수 반영 (`carsonhu/tftstats-site`)
  - **패치 `19.2b` 전투 시뮬레이터 최적 3신기 DPS** (57개 조합 / 129캐리) 안내 (`moreda-a/tft-simulator`)
- **음성 ↔ 오버레이 텍스트 자막 자유 전환 (`F7` 또는 상단 버튼)**:
  - **🔊 음성 훈수**: Windows 기본 한국어 음성으로 실시간 읽기
  - **💬 오버레이 텍스트 모드 (무음)**: 게임 화면 상단/하단에 **클릭 투과 투명 자막 오버레이**로 훈수 대사 표시 (글자 크기·위치·유지 시간 자유 설정)
  - **🔊+💬 동시 모드**: 음성 재생과 게임 위 자막 텍스트를 함께 표시
- **인게임 캡처 단축키 자유 변경 (기본 `F10` → 원하는 키)**:
  - 오버레이 상단 **`[F10]` 배지 클릭** 또는 **`설정` 탭 → 단축키 변경**에서 원하는 키(`F1`~`F12`, `Insert`, `Home`, `Alt+Q`, `Ctrl+Shift+A` 등)를 키보드로 직접 눌러 즉시 변경·저장 가능
- **5개 통계 사이트 최신 패치 이후 데이터 자동 연동**:
  - `MetaTFT`, `OP.GG TFT`, `LoLCHESS.GG`, `Tactics.tools`, `TFTAcademy`에서 최신 유효 패치(`19.2b`) 이후 통계만 엄격 필터링해 `메타` 탭과 실시간 훈수에 자동 반영

---

## 다운로드 (포터블 EXE)

[GitHub Releases](https://github.com/wonbin641/tft-ai-overlay/releases)에서 **`TFT-AI-Overlay-1.1.0-Portable.exe`** 를 내려받아 별도 설치 없이 바로 실행할 수 있습니다.

---

## 기본 단축키 (모두 설정 탭에서 변경 가능)

| 기본 단축키 | 동작 |
| :--- | :--- |
| `F10` | 인게임 화면 캡처 → 로컬 HUD-OCR 분석 → 훈수(음성/오버레이 텍스트) |
| `F7` | 출력 모드 전환 (`🔊 음성` ↔ `💬 오버레이 텍스트` ↔ `🔊+💬 동시`) |
| `F9` | 클릭 투과 잠금 ON/OFF (잠금 시 마우스 클릭이 게임으로 통과) |
| `F8` | 오버레이 창 숨기기 / 표시 |
| `F11` | 재생 중인 음성 및 오버레이 자막 즉시 중지 |

---

## 실행 및 데이터 갱신 방법

### 1) 간편 실행 (Windows)
[run-overlay.bat](./run-overlay.bat) 파일을 더블클릭하거나 PowerShell에서 실행합니다.
```powershell
npm.cmd start
```

### 2) 데이터 갱신 및 패키징 명령어
```powershell
npm.cmd run fetch:patches      # 2020년~최신 공식 한국어 패치노트 전체 수집
npm.cmd run analyze:patches    # 2020~현재 패치 트렌드 종합 분석
npm.cmd run sync:meta          # 5개 TFT 통계 사이트 최신 패치 이후 메타 + 한국어 사전 갱신
npm.cmd run collect:community  # GitHub & Hugging Face 세트 19 실전 자료 재수집
npm.cmd run build:intel        # 공식 Riot Data Dragon + 커뮤니티 자료 -> set19-intel.json 빌드
npm.cmd run pack:win           # Windows 포터블 .exe 및 .zip 패키징
```

### 3) 수집된 커뮤니티 리서치 및 공식 API 분석 문서
- GitHub & Hugging Face 세트 19 리서치 리포트: [`data/community-research/report.md`](./data/community-research/report.md)
- 라이엇 공식 TFT API 활용성 분석(2026 세트 19 기준): [`data/community-research/riot-official-api-analysis.md`](./data/community-research/riot-official-api-analysis.md)

### 4) 롤토체스 권장 화면 설정
인게임 `ESC → 비디오 → 창 모드`를 **테두리 없는 창 모드(Borderless)** 또는 **창 모드(Windowed)**로 설정해야 게임 위에 오버레이 및 자막 텍스트가 안정적으로 표시됩니다.
