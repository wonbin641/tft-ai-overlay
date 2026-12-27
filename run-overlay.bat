@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist "node_modules" (
  echo [TFT AI 훈수 오버레이] 의존성 패키지를 설치하는 중입니다...
  call npm.cmd install
  if errorlevel 1 (
    echo 패키지 설치에 실패했습니다. Node.js 및 인터넷 연결을 확인해주세요.
    pause
    exit /b 1
  )
)

echo [TFT AI 훈수 오버레이] 빌드 및 실행 중...
call npm.cmd run build
if errorlevel 1 (
  echo 빌드에 실패했습니다.
  pause
  exit /b 1
)

start "" "node_modules\.bin\electron.cmd" .
