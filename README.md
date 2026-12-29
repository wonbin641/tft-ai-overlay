# 롤토체스(TFT) AI 훈수 PC 오버레이 (`v1.4.0` · 모델 오르카/알리스카/쓰레기 `.txt` 변환 → 프로그램 ㄴ 자동 연동)

인게임에서 단축키(`F4`/`F10`)를 누르면 **원본 최고화질 무손실 PNG 캡처 → 3종 인식 모델(오르카·알리스카·쓰레기)로 게임 상태를 `.txt`로 변환·자동 저장 → [프로그램 ㄴ](https://github.com/wonbin641/tft-program-b)에 자동 입력 → 프로그램 ㄴ이 계산한 세트 19(`19.2b`) 정밀 훈수를 게임 위 투명 자막 및 한국어 음성(TTS)으로 출력**하는 PC 오버레이 프로그램입니다.

---

## 3종 화면 인식 → `.txt` 변환 모델 + Gemini 직통 모드

| 모델 | 인식 엔진 | 특징 |
| :--- | :--- | :--- |
| **🐋 모델 오르카 (`orca`)** | Gemini 웹 앱 브릿지 (`127.0.0.1:47821`) | 3D 기물·성급(1~3성)·아이템 아이콘·증강·은하계 최고 정확도 `.txt` 추출 → 프로그램 ㄴ 입력 |
| **🐻‍❄️ 모델 알리스카 (`aliska`)** | 로컬 GPU 비전 LLM (Ollama `qwen2.5vl:7b` / LM Studio / `llama-server`) | 브라우저·인터넷 없이 완전 오프라인 `.txt` 추출 → 프로그램 ㄴ 입력 |
| **🗑️ 모델 쓰레기 (`trash`)** | 초경량 Windows HUD OCR (`scripts/hud-ocr.ps1`) | GPU·브라우저 없이 1초 미만 초고속 `.txt` 추출 → 프로그램 ㄴ 입력 |
| **🤖 Gemini 직통 (`gemini_direct`)** | Gemini 웹 앱 브릿지 | 프로그램 ㄴ을 거치지 않고 Gemini가 직접 훈수 작성 |

- 캡처된 원본 PNG와 추출된 `.txt`는 모두 `C:\Users\user\Pictures\TFT-Captures`에 자동 저장됩니다(`tft-YYYYMMDD-HHMMSS-<W>x<H>.png`, `tft-YYYYMMDD-HHMMSS-<model>.txt`).
- **프로그램 ㄴ (`v1.1.0+`)**이 실행 중이면 `http://127.0.0.1:51790/api/program-b/ingest`로 자동 전송되어 프로그램 ㄴ 화면이 실시간 갱신되고, 계산된 훈수가 오버레이 자막/음성으로 바로 나옵니다.
