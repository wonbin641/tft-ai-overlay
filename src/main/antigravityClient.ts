import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ChildProcessWithoutNullStreams, execFile, spawn } from 'node:child_process';
import * as readline from 'node:readline';
import { promisify } from 'node:util';
import { AntigravityBridgeStatus } from '../shared/types';

const execFileAsync = promisify(execFile);

export interface AgyModelOption {
  id: string;
  label: string;
}

export const AGY_MODEL_PRESETS: AgyModelOption[] = [
  { id: 'gemini-helium-low', label: '⚡ Gemini Helium (Low · 초고속 추천)' },
  { id: 'gemini-helium-medium', label: '⚖️ Gemini Helium (Medium · 균형)' },
  { id: 'gemini-helium-high', label: '🎯 Gemini Helium (High · 고정밀)' },
  { id: 'gemini-4-hydrogen-low', label: '💨 Gemini Hydrogen (Low · 빠름/무료)' },
  { id: 'gemini-4-hydrogen-high', label: '🔎 Gemini Hydrogen (High)' },
  { id: 'gemini-4-carbon-medium', label: '🧠 Gemini Carbon (Medium)' },
  { id: 'gemini-4-neon-medium', label: '🔥 Gemini Neon (Medium)' },
  { id: 'gemini-4-neon-high', label: '💎 Gemini Neon (High · 심층)' },
  { id: 'gemini-4-neon-xhigh', label: '👑 Gemini Neon (XHigh · 최강)' },
];

export interface AgyProgressEvent {
  stage: 'starting' | 'reading' | 'generating';
  message: string;
  chars?: number;
}

export interface AgySubmitResult {
  ok: boolean;
  responseText?: string;
  errorMessage?: string;
  elapsedMs: number;
  modelUsed: string;
  conversationId?: string;
}

export function getAgyModelLabel(modelId: string): string {
  const found = AGY_MODEL_PRESETS.find((m) => m.id === modelId);
  return found ? found.label : modelId || 'gemini-helium-low';
}

/**
 * Windows 표준 설치 경로 및 PATH에서 공식 Antigravity CLI (agy.exe) 탐색
 */
export function findAgyExecutable(customPath?: string): string {
  const candidates: string[] = [];
  if (customPath && customPath.trim()) {
    candidates.push(customPath.trim());
  }
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const homeDir = os.homedir();
  candidates.push(
    path.join(localAppData, 'agy', 'bin', 'agy.exe'),
    path.join(homeDir, '.agy', 'bin', 'agy.exe'),
    path.join(localAppData, 'Programs', 'agy', 'agy.exe')
  );

  for (const c of candidates) {
    if (c && fs.existsSync(c)) {
      return c;
    }
  }

  const envPath = process.env.PATH || '';
  for (const dir of envPath.split(path.delimiter)) {
    if (!dir) continue;
    for (const exe of ['agy.exe', 'agy.cmd']) {
      const full = path.join(dir, exe);
      if (fs.existsSync(full)) return full;
    }
  }
  return '';
}

function createReadonlySettingsFile(storageDir: string): string {
  fs.mkdirSync(storageDir, { recursive: true });
  const settingsPath = path.join(storageDir, 'agy-readonly-settings.json');
  const settings = {
    agentMode: 'auto',
    allowNonWorkspaceAccess: true,
    disableSlashCommands: true,
    permissions: {
      allow: ['read_file(*)'],
      deny: ['run_command(*)', 'write_file(*)', 'edit_file(*)'],
    },
  };
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2), 'utf-8');
  return settingsPath;
}

/**
 * 공식 Antigravity CLI(agy) 설치 스크립트 실행 (미설치 환경 원클릭 복구용)
 */
export async function installAgyCli(): Promise<{
  ok: boolean;
  message: string;
  executablePath?: string;
}> {
  const existing = findAgyExecutable();
  if (existing) {
    return {
      ok: true,
      message: `이미 Antigravity CLI가 설치되어 있습니다 (${existing})`,
      executablePath: existing,
    };
  }
  try {
    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        'irm https://antigravity.google/cli/install.ps1 | iex',
      ],
      { timeout: 90000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }
    );
    const installed = findAgyExecutable();
    if (!installed) {
      return {
        ok: false,
        message: '설치 스크립트는 종료되었으나 agy.exe를 찾지 못했습니다. PowerShell에서 직접 설치해 주세요.',
      };
    }
    return {
      ok: true,
      message: `Antigravity CLI 설치 완료 (${installed})`,
      executablePath: installed,
    };
  } catch (err) {
    return {
      ok: false,
      message: `Antigravity CLI 설치 실패: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * agy 설치 여부·버전·Google OAuth 로그인 상태 조회 (기존 Antigravity 앱과 Windows 키링 자동 공유)
 */
export async function probeAgyStatus(
  customPath?: string,
  selectedModel = 'gemini-helium-low',
  sessionState: { sessionReady?: boolean; warmingUp?: boolean } = {}
): Promise<AntigravityBridgeStatus> {
  const exe = findAgyExecutable(customPath);
  if (!exe) {
    return {
      installed: false,
      loggedIn: false,
      sessionReady: false,
      warmingUp: false,
      accountEmail: '',
      cliVersion: '',
      executablePath: '',
      selectedModel,
      availableModels: AGY_MODEL_PRESETS,
      error: 'Antigravity CLI(agy)가 설치되어 있지 않습니다. [⚡ agy 설치] 버튼을 눌러주세요.',
    };
  }

  let cliVersion = '';
  let loggedIn = false;
  let accountEmail = '';
  let error: string | undefined;

  try {
    const { stdout } = await execFileAsync(exe, ['--version'], {
      timeout: 8000,
      windowsHide: true,
    });
    cliVersion = (stdout || '').trim().split(/\r?\n/)[0] || '';
  } catch {
    // ignore
  }

  try {
    const { stdout, stderr } = await execFileAsync(exe, ['login', '--status'], {
      timeout: 10000,
      windowsHide: true,
    });
    const combined = `${stdout || ''}\n${stderr || ''}`;
    loggedIn = true;
    const m = combined.match(/Signed in as\s+([^\s(]+)/i);
    if (m) accountEmail = m[1].trim();
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    const combined = `${e.stdout || ''}\n${e.stderr || ''}`.trim();
    loggedIn = false;
    error = combined
      ? `Antigravity 로그인 필요: ${combined.slice(0, 140)}`
      : 'Antigravity 앱에 로그인되어 있지 않습니다. Antigravity 앱에 로그인하거나 PowerShell에서 agy login 을 실행해 주세요.';
  }

  return {
    installed: true,
    loggedIn,
    sessionReady: Boolean(loggedIn && sessionState.sessionReady),
    warmingUp: Boolean(sessionState.warmingUp),
    accountEmail,
    cliVersion,
    executablePath: exe,
    selectedModel,
    availableModels: AGY_MODEL_PRESETS,
    error,
  };
}

interface ActiveTurn {
  resolve: (res: AgySubmitResult) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
  startedAt: number;
  modelUsed: string;
  chars: number;
  onProgress?: (ev: AgyProgressEvent) => void;
}

const MAX_TURNS_PER_SESSION = 18;

/**
 * Antigravity 공식 CLI (`agy --input-format stream-json --output-format stream-json`) 상시 연결 클라이언트
 * - 브라우저·확장 프로그램·로컬 HTTP 포트 없이 표준 입출력(stdio) JSON 스트림으로 직접 통신
 * - 앱 시작 시 백그라운드 워밍업으로 첫 캡처부터 콜드 스타트 0초, 7초대 초고속 멀티모달 판독
 * - 읽기 전용 샌드박스 설정(`read_file`만 허용, 셸·파일쓰기 차단) 적용
 */
export class AntigravityCliBridge {
  private readonly storageDir: string;
  private readonly captureDirProvider: () => string;
  private readonly onStatusChange?: (status: AntigravityBridgeStatus) => void;
  private readonly spawnOverride?: { command: string; prefixArgs: string[] };

  private proc: ChildProcessWithoutNullStreams | null = null;
  private rl: readline.Interface | null = null;
  private sessionModel = '';
  private sessionCaptureDir = '';
  private sessionConversationId = '';
  private sessionTurnCount = 0;
  private sessionReady = false;
  private warmingUp = false;
  private initPromise: Promise<void> | null = null;
  private initResolve: (() => void) | null = null;
  private activeTurn: ActiveTurn | null = null;
  private customPath = '';
  private lastStatus: AntigravityBridgeStatus;
  private lastStderr = '';

  constructor(options: {
    storageDir: string;
    captureDirProvider: () => string;
    defaultModel?: string;
    customPath?: string;
    onStatusChange?: (status: AntigravityBridgeStatus) => void;
    /** 단위 테스트용 커스텀 실행기 주입 (예: node mock-agy.cjs) */
    spawnOverride?: { command: string; prefixArgs: string[] };
  }) {
    this.storageDir = options.storageDir;
    this.captureDirProvider = options.captureDirProvider;
    this.customPath = options.customPath || '';
    this.onStatusChange = options.onStatusChange;
    this.spawnOverride = options.spawnOverride;
    this.lastStatus = {
      installed: Boolean(this.spawnOverride || findAgyExecutable(this.customPath)),
      loggedIn: Boolean(this.spawnOverride),
      sessionReady: false,
      warmingUp: false,
      accountEmail: this.spawnOverride ? 'test@local' : '',
      cliVersion: this.spawnOverride ? 'mock' : '',
      executablePath: this.spawnOverride ? this.spawnOverride.command : findAgyExecutable(this.customPath),
      selectedModel: options.defaultModel || 'gemini-helium-low',
      availableModels: AGY_MODEL_PRESETS,
    };
  }

  getStatus(): AntigravityBridgeStatus {
    return {
      ...this.lastStatus,
      sessionReady: this.sessionReady && Boolean(this.proc && !this.proc.killed),
      warmingUp: this.warmingUp,
      selectedModel: this.sessionModel || this.lastStatus.selectedModel,
    };
  }

  private notify(): void {
    this.onStatusChange?.(this.getStatus());
  }

  async refreshStatus(customPath?: string, selectedModel?: string): Promise<AntigravityBridgeStatus> {
    if (typeof customPath === 'string') {
      this.customPath = customPath;
    }
    const model = selectedModel || this.lastStatus.selectedModel || 'gemini-helium-low';
    if (this.spawnOverride) {
      this.lastStatus = {
        ...this.lastStatus,
        installed: true,
        loggedIn: true,
        selectedModel: model,
      };
      this.notify();
      return this.getStatus();
    }
    this.lastStatus = await probeAgyStatus(this.customPath, model, {
      sessionReady: this.sessionReady,
      warmingUp: this.warmingUp,
    });
    this.notify();
    return this.getStatus();
  }

  /**
   * 백그라운드에서 상시 stream-json 세션을 미리 띄워 첫 번째 F4 지연 제거
   */
  async warmUp(model?: string): Promise<void> {
    const targetModel = model || this.lastStatus.selectedModel || 'gemini-helium-low';
    const status = await this.refreshStatus(this.customPath, targetModel);
    if (!status.installed || !status.loggedIn) {
      return;
    }
    try {
      await this.ensureSession(targetModel, this.captureDirProvider());
    } catch {
      // 워밍업 실패 시 실제 호출 시점에 재시도
    }
  }

  async resetSession(reWarmModel?: string): Promise<void> {
    this.killProcessOnly();
    this.sessionTurnCount = 0;
    this.sessionConversationId = '';
    this.notify();
    if (reWarmModel) {
      void this.warmUp(reWarmModel);
    }
  }

  async stop(): Promise<void> {
    if (this.activeTurn) {
      clearTimeout(this.activeTurn.timer);
      const t = this.activeTurn;
      this.activeTurn = null;
      t.reject(new Error('Antigravity 세션이 종료되었습니다.'));
    }
    const exiting = this.proc;
    this.killProcessOnly();
    if (exiting && exiting.exitCode === null) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          try {
            exiting.kill();
          } catch {
            // ignore
          }
          resolve();
        }, 700);
        exiting.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    this.notify();
  }

  private killProcessOnly(): void {
    this.sessionReady = false;
    this.warmingUp = false;
    this.initPromise = null;
    this.initResolve = null;

    if (this.rl) {
      try {
        this.rl.close();
      } catch {
        // ignore
      }
      this.rl = null;
    }

    if (this.proc) {
      const p = this.proc;
      this.proc = null;
      try {
        if (!p.stdin.destroyed) p.stdin.end();
      } catch {
        // ignore
      }
      setTimeout(() => {
        try {
          if (!p.killed && p.exitCode === null) {
            p.kill();
          }
        } catch {
          // ignore
        }
      }, 350);
    }
  }

  private async ensureSession(model: string, captureDir: string): Promise<void> {
    const resolvedCapDir = path.resolve(captureDir || os.tmpdir());
    fs.mkdirSync(resolvedCapDir, { recursive: true });

    const needsRestart =
      !this.proc ||
      this.proc.killed ||
      this.proc.exitCode !== null ||
      this.sessionModel !== model ||
      this.sessionCaptureDir !== resolvedCapDir ||
      this.sessionTurnCount >= MAX_TURNS_PER_SESSION;

    if (!needsRestart) {
      if (this.initPromise) {
        await this.initPromise;
      }
      return;
    }

    this.killProcessOnly();

    const exe = this.spawnOverride
      ? this.spawnOverride.command
      : findAgyExecutable(this.customPath);
    if (!exe) {
      throw new Error(
        'Antigravity CLI(agy.exe)를 찾을 수 없습니다. 상단 [⚡ agy 설치] 버튼을 눌러 1회 설치해 주세요.'
      );
    }

    const settingsPath = createReadonlySettingsFile(this.storageDir);
    const cliArgs = [
      ...(this.spawnOverride ? this.spawnOverride.prefixArgs : []),
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--model',
      model,
      '--add-dir',
      resolvedCapDir,
      '--settings',
      settingsPath,
      '--disable-slash-commands',
    ];

    this.warmingUp = true;
    this.sessionReady = false;
    this.sessionModel = model;
    this.sessionCaptureDir = resolvedCapDir;
    this.sessionTurnCount = 0;
    this.sessionConversationId = '';
    this.lastStderr = '';
    this.lastStatus = {
      ...this.lastStatus,
      selectedModel: model,
      executablePath: exe,
      error: undefined,
    };
    this.notify();

    const child = spawn(exe, cliArgs, {
      cwd: resolvedCapDir,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.proc = child;

    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      this.lastStderr = (this.lastStderr + text).slice(-1200);
    });

    this.initPromise = new Promise<void>((resolve) => {
      this.initResolve = resolve;
      // agy는 첫 stdin 메시지를 보낼 때 init을 내보낼 수도 있으므로 250ms 뒤 준비 상태로 전환
      setTimeout(() => {
        if (this.proc === child && !this.sessionReady) {
          this.sessionReady = true;
          this.warmingUp = false;
          this.notify();
          if (this.initResolve) {
            const r = this.initResolve;
            this.initResolve = null;
            r();
          }
        }
      }, 250);
    });

    const rl = readline.createInterface({ input: child.stdout });
    this.rl = rl;
    rl.on('line', (line) => this.handleStdoutLine(child, line));

    child.on('error', (err) => {
      if (this.proc === child) {
        this.sessionReady = false;
        this.warmingUp = false;
        this.proc = null;
        this.lastStatus.error = `agy 실행 실패: ${err.message}`;
        this.notify();
      }
      if (this.activeTurn) {
        clearTimeout(this.activeTurn.timer);
        const t = this.activeTurn;
        this.activeTurn = null;
        t.reject(new Error(`Antigravity CLI 실행 오류: ${err.message}`));
      }
    });

    child.on('exit', (code) => {
      if (this.proc === child) {
        this.sessionReady = false;
        this.warmingUp = false;
        this.proc = null;
        this.notify();
      }
      if (this.activeTurn) {
        clearTimeout(this.activeTurn.timer);
        const t = this.activeTurn;
        this.activeTurn = null;
        const hint = this.lastStderr.trim() ? ` (${this.lastStderr.trim().slice(-220)})` : '';
        t.reject(new Error(`Antigravity CLI 세션이 예기치 않게 종료되었습니다(code=${code})${hint}`));
      }
    });

    await this.initPromise;
  }

  private handleStdoutLine(child: ChildProcessWithoutNullStreams, rawLine: string): void {
    if (this.proc !== child) return;
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    let ev: {
      event?: string;
      conversation_id?: string;
      step_update?: {
        step_type?: string;
        tool_name?: string;
        state?: string;
        text_delta?: string;
      };
      result?: {
        conversation_id?: string;
        status?: string;
        response?: string;
        error?: string;
      };
    };
    try {
      ev = JSON.parse(trimmed);
    } catch {
      return;
    }

    if (ev.event === 'init') {
      this.sessionConversationId = ev.conversation_id || this.sessionConversationId;
      this.sessionReady = true;
      this.warmingUp = false;
      this.notify();
      if (this.initResolve) {
        const r = this.initResolve;
        this.initResolve = null;
        r();
      }
      return;
    }

    if (!this.activeTurn) return;

    if (ev.event === 'step_update' && ev.step_update) {
      const su = ev.step_update;
      if (su.step_type === 'tool' && su.tool_name === 'read_file') {
        this.activeTurn.onProgress?.({
          stage: 'reading',
          message:
            su.state === 'DONE'
              ? 'QHD 원본 이미지 판독 완료 · 분석 생성 중...'
              : 'Antigravity가 QHD 원본 캡처 이미지 읽는 중...',
        });
      } else if (su.step_type === 'agent_response' && su.text_delta) {
        this.activeTurn.chars += su.text_delta.length;
        this.activeTurn.onProgress?.({
          stage: 'generating',
          message: `Antigravity(${this.activeTurn.modelUsed}) 응답 생성 중... (${this.activeTurn.chars}자)`,
          chars: this.activeTurn.chars,
        });
      }
      return;
    }

    if (ev.event === 'result' && ev.result) {
      const turn = this.activeTurn;
      this.activeTurn = null;
      clearTimeout(turn.timer);
      this.sessionTurnCount += 1;

      const r = ev.result;
      const elapsedMs = Date.now() - turn.startedAt;
      if (r.status === 'SUCCESS' && (r.response || '').trim()) {
        turn.resolve({
          ok: true,
          responseText: (r.response || '').trim(),
          elapsedMs,
          modelUsed: turn.modelUsed,
          conversationId: r.conversation_id || this.sessionConversationId,
        });
      } else {
        turn.resolve({
          ok: false,
          errorMessage: r.error || `Antigravity 응답 실패 (status=${r.status || 'UNKNOWN'})`,
          elapsedMs,
          modelUsed: turn.modelUsed,
          conversationId: r.conversation_id || this.sessionConversationId,
        });
      }
    }
  }

  /**
   * 캡처된 PNG 파일 경로(또는 버퍼)를 Antigravity CLI 상시 세션에 전송하고 응답 수신
   */
  async submitScreenshot(
    pngBuffer: Buffer,
    promptText: string,
    options: {
      savedImagePath?: string;
      model?: string;
      startNewChat?: boolean;
      timeoutMs?: number;
      onProgress?: (ev: AgyProgressEvent) => void;
    } = {}
  ): Promise<AgySubmitResult> {
    const model = options.model || this.lastStatus.selectedModel || 'gemini-helium-low';
    const timeoutMs = options.timeoutMs ?? 90000;

    let imagePath = options.savedImagePath && fs.existsSync(options.savedImagePath)
      ? options.savedImagePath
      : '';
    let tempCreated = false;
    if (!imagePath) {
      const capDir = this.captureDirProvider() || os.tmpdir();
      fs.mkdirSync(capDir, { recursive: true });
      imagePath = path.join(capDir, `tft-agy-tmp-${Date.now()}.png`);
      fs.writeFileSync(imagePath, pngBuffer);
      tempCreated = true;
    }

    const imageDir = path.dirname(imagePath);

    try {
      if (options.startNewChat) {
        this.killProcessOnly();
      }

      const runOnce = async (): Promise<AgySubmitResult> => {
        options.onProgress?.({
          stage: 'starting',
          message: `Antigravity(${model}) 세션 연결 중...`,
        });
        await this.ensureSession(model, imageDir);

        if (!this.proc || this.proc.stdin.destroyed) {
          throw new Error('Antigravity CLI 프로세스 파이프가 닫혀 있습니다.');
        }
        if (this.activeTurn) {
          throw new Error('이전 Antigravity 요청이 아직 진행 중입니다.');
        }

        const startedAt = Date.now();
        const fullPrompt = [
          `지금 즉시 read_file 도구로 이미지 파일 "${imagePath}" 을 MediaResolution="high" 로 읽어라.`,
          '다른 도구(run_command, write_file, edit_file 등)는 절대 호출하지 말고 오직 위 이미지를 눈으로 보고 아래 지시에만 답하라.',
          '',
          promptText,
        ].join('\n');

        return await new Promise<AgySubmitResult>((resolve, reject) => {
          const timer = setTimeout(() => {
            if (this.activeTurn) {
              this.activeTurn = null;
            }
            this.killProcessOnly();
            reject(
              new Error(
                `Antigravity 응답 시간이 초과되었습니다(${Math.round(timeoutMs / 1000)}초). 설정에서 더 빠른 모델(Gemini Helium Low)을 선택해 보세요.`
              )
            );
          }, timeoutMs);

          this.activeTurn = {
            resolve,
            reject,
            timer,
            startedAt,
            modelUsed: model,
            chars: 0,
            onProgress: options.onProgress,
          };

          const line = JSON.stringify({
            event: 'user',
            message: { content: fullPrompt },
          });
          this.proc!.stdin.write(line + '\n');
        });
      };

      try {
        return await runOnce();
      } catch (firstErr) {
        // 기존 상시 프로세스가 유휴 타임아웃 등으로 끊겼다면 1회 깨끗하게 재기동해 자동 복구
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        if (/종료되었습니다|파이프|EPIPE|broken/i.test(msg)) {
          this.killProcessOnly();
          return await runOnce();
        }
        throw firstErr;
      }
    } finally {
      if (tempCreated && imagePath) {
        try {
          fs.unlinkSync(imagePath);
        } catch {
          // ignore
        }
      }
    }
  }
}
