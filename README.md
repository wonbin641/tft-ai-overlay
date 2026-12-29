# 롤토체스(TFT) AI 훈수 PC 오버레이 4종 독립 제품군 (`v2.0.0`)

기존 통합 오버레이를 용도별 **4개 독립 실행 프로그램**으로 완전 분리했습니다. 각 프로그램은 독립된 실행 파일·설정 폴더·전용 UI를 가지며, 기존 `F4` 등 단축키 설정은 최초 실행 시 자동 승계됩니다.

| 독립 프로그램 | 실행 파일 | 동작 구조 |
| :--- | :--- | :--- |
| **🐋 프로그램 오르카** | `TFT-Program-Orca-2.0.0-Portable.exe` | QHD 캡처 → Gemini 웹 앱 `.txt` 추출·저장 → **프로그램 ㄴ** 자동 입력·계산 → 음성/자막 훈수 |
| **🐻‍❄️ 프로그램 알리스카** | `TFT-Program-Aliska-2.0.0-Portable.exe` | QHD 캡처 → 오프라인 로컬 GPU VLM(Ollama/LM Studio) `.txt` 추출·저장 → **프로그램 ㄴ** 자동 입력·계산 → 음성/자막 훈수 |
| **🗑️ 프로그램 쓰레기** | `TFT-Program-Trash-2.0.0-Portable.exe` | QHD 캡처 → 초경량 오프라인 Windows HUD OCR (<1초) `.txt` 추출·저장 → **프로그램 ㄴ** 자동 입력·계산 → 음성/자막 훈수 |
| **🤖 프로그램 직통** | `TFT-Program-Direct-2.0.0-Portable.exe` | QHD 캡처 → Gemini 웹 앱 직접 업로드·훈수(프로그램 ㄴ 미사용) → 음성/자막 훈수 |

- **오르카 / 알리스카 / 쓰레기**는 [프로그램 ㄴ (`v1.1.1+`)](https://github.com/wonbin641/tft-program-b/releases/latest)과 `127.0.0.1:51790`으로 자동 연동됩니다.
- **오르카 / 직통**은 기존 Edge/Chrome에 등록된 `gemini-bridge-extension` 경로(`%APPDATA%\tft-ai-overlay\gemini-bridge-extension`)를 그대로 공유하므로 확장을 다시 설치할 필요가 없습니다.

```powershell
npm.cmd test          # 전체 단위·통합 테스트
npm.cmd run pack:all4 # 4개 독립 포터블 EXE 일괄 빌드 및 전원 스모크 검증
```
