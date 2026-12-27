# 롤토체스(TFT) AI 훈수 PC 오버레이 (`v1.2.1` · 최고화질 무손실 PNG 자동저장 + Gemini 앱 자동 업로드)

외부 유료 API 키 없이 **롤토체스 인게임 화면을 캡처 → 로그인된 Chrome/Edge의 Gemini 웹 앱(`gemini.google.com`)에 자동 업로드 → Gemini가 화면을 직접 보고 작성한 훈수를 한국어 음성(TTS) 또는 게임 위 투명 자막으로 즉시 읽어주는** PC 오버레이 프로그램입니다.

---

## 주요 기능

### 1) 🤖 Gemini 웹 앱 자동 업로드 & 실시간 훈수 읽기 (`v1.2.0` 핵심 신기능)
- **API 키 불필요 · 추가 과금 0원**: 본인의 Chrome / Edge에 이미 로그인된 `https://gemini.google.com/app`을 그대로 사용합니다.
- **원본 네이티브 최고화질(무손실 PNG) 캡처 & 자동 저장 (`v1.2.1`)**:
  - QHD(`2560×1440`), 4K(`3840×2160`) 등 모니터/게임 창 **원본 물리 해상도를 축소 없이 1:1 무손실 PNG**로 캡처해 Gemini에 그대로 업로드합니다.
  - 캡처할 때마다 `C:\Users\user\Pictures\TFT-Captures\tft-YYYYMMDD-HHMMSS-<해상도>.png`로 자동 저장되며, 오버레이의 **`📂 캡처 폴더`** 버튼으로 즉시 열어볼 수 있습니다.
- **원클릭 자동 흐름**: 롤토체스 인게임에서 **`F10`**(변경 가능) → `TFTClient-Win64-Shipping.exe` 게임 창 캡처 → `gemini-bridge-extension`을 통해 Gemini 앱에 스크린샷 + 세트 19(`19.2b`) 최신 메타 프롬프트 자동 첨부·전송 → Gemini 답변 완성 즉시 **Windows 한국어 음성(TTS)으로 낭독** 및/또는 **게임 위 클릭 투과 투명 자막** 출력!
- **연속 턴 문맥 유지 & 새 판 초기화**: 같은 판 동안은 열린 Gemini 대화창에 이어서 질문해 이전 라운드 흐름을 기억하며, `↺ 새 판` 클릭 시 다음 캡처에서 새 대화를 자동으로 엽니다.
- **안전 설계**: 브라우저 로그인이나 보안 확인이 필요한 경우 우회하지 않고 즉시 안내하여 사용자가 브라우저에서 직접 로그인할 수 있습니다.

### 2) ⚡ 오프라인 로컬 HUD-OCR 모드 (언제든 원클릭 전환)
- 브라우저 없이도 **Unreal Engine TFT 창 타깃 + 7대 HUD 영역 고속 한국어 OCR** + **세트 19 실전 인텔리전스**(Riot 공식 Data Dragon `16.24.1` `ko_KR`, 은하계 25종, 콜라보 40세트, `19.2b` 오른 유물 32종, KR 챌린저 `19.2` 통계, `19.2b` 시뮬레이션 최적 3신기)로 즉시 로컬 훈수를 받을 수 있습니다.

### 3) 🔊 음성 ↔ 💬 오버레이 텍스트 자막 전환 & ⌨ 단축키 자유 변경
- **`F7`**: `🔊 음성` ↔ `💬 오버레이 텍스트(무음 자막)` ↔ `🔊+💬 동시` 즉시 전환
- **`F10` 등 모든 단축키**: 상단 `[F10]` 배지 클릭 또는 `설정` 탭에서 원하는 키(`F1`~`F12`, `Insert`, `Alt+Q` 등)로 자유 변경

---

## 다운로드 및 10초 설치 방법

1. [GitHub Releases](https://github.com/wonbin641/tft-ai-overlay/releases)에서 **`TFT-AI-Overlay-1.2.0-Portable.exe`** 다운로드 후 실행
2. 오버레이 상단 **`[📁 확장 폴더]`** 클릭 (앱 실행 시 `%APPDATA%\tft-ai-overlay\gemini-bridge-extension`에 자동 추출됨)
3. **Chrome** 주소창에 `chrome://extensions` (또는 **Edge**: `edge://extensions`) 입력 → 우측 상단 **개발자 모드 ON** → **압축해제된 확장 로드** → 위 확장 폴더 선택 (최초 1회)
4. 오버레이의 **`[🌐 Gemini 열기]`**로 `https://gemini.google.com/app` 로그인 확인 → 상단이 **`🟢 Gemini 앱 연결됨`** 으로 바뀌면 끝!
5. 롤토체스 인게임(테두리 없는 창 모드 권장)에서 **`F10`** 누르면 자동 캡처 → Gemini 업로드 → 음성/자막 훈수 완료!

---

## 기본 단축키 (모두 설정 탭에서 변경 가능)

| 기본 단축키 | 동작 |
| :--- | :--- |
| `F10` | 인게임 화면 캡처 → Gemini 앱 자동 업로드 → 훈수 음성/자막 출력 |
| `F7` | 출력 모드 전환 (`🔊 음성` ↔ `💬 오버레이 텍스트` ↔ `🔊+💬 동시`) |
| `F9` | 클릭 투과 잠금 ON/OFF (잠금 시 마우스 클릭이 게임으로 통과) |
| `F8` | 오버레이 창 숨기기 / 표시 |
| `F11` | 재생 중인 음성 및 오버레이 자막 즉시 중지 |

---

## 개발 · 데이터 갱신 · 빌드 명령어

```powershell
npm.cmd start                  # 빌드 및 오버레이 실행
npm.cmd test                   # 전체 단위·통합 테스트 실행
npm.cmd run sync:meta          # 5개 TFT 통계 사이트 최신 패치 이후 메타 갱신
npm.cmd run collect:community  # GitHub & Hugging Face 세트 19 실전 자료 재수집
npm.cmd run build:intel        # 공식 Riot Data Dragon + 커뮤니티 자료 -> set19-intel.json 빌드
npm.cmd run pack:win           # Windows 포터블 .exe 및 .zip 패키징
```
