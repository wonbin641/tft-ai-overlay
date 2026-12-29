import * as http from 'node:http';
import * as crypto from 'node:crypto';
import {
  AppConfig,
  CoachingAdvice,
  GeminiBridgeStatus,
  LatestMetaSnapshot,
  Set19IntelPack,
  UrgencyLevel,
} from '../shared/types';

export interface GeminiBridgeJobPayload {
  jobId: string;
  imageBase64: string;
  mimeType: 'image/png';
  fileName: string;
  promptText: string;
  startNewChat: boolean;
  createdAt: number;
}

export interface GeminiBridgeProgressEvent {
  jobId: string;
  stage: string;
  message: string;
  chars?: number;
  preview?: string;
}

export interface GeminiBridgeResultPayload {
  jobId: string;
  ok: boolean;
  responseText?: string;
  errorCode?: string;
  errorMessage?: string;
  elapsedMs?: number;
}

interface PendingJob {
  payload: GeminiBridgeJobPayload;
  resolve: (result: GeminiBridgeResultPayload) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
  onProgress?: (ev: GeminiBridgeProgressEvent) => void;
  dispatched: boolean;
}

interface WaitingPoll {
  res: http.ServerResponse;
  timer: NodeJS.Timeout;
}

const POLL_HOLD_MS = 22000;
const CLIENT_ALIVE_TTL_MS = 35000;
const MAX_BODY_BYTES = 2 * 1024 * 1024;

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
 * Gemini 웹 앱에 캡처 스크린샷과 함께 보낼 세트 19 (19.2b) 한국어 훈수 프롬프트 생성
 * - 첫 턴(또는 새 채팅): 최신 19.2b 핵심 메타 + 패치 요약 포함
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
      '첨부한 인게임 캡처 화면(스테이지, 골드, 레벨, 체력, 필드/대기석 기물, 아이템, 상점, 증강체, 은하계)을 직접 보고 지금 당장 할 최적의 행동만 한국어로 훈수해줘.',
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
 * Gemini 웹 앱이 반환한 텍스트를 오버레이 카드 + 음성 TTS용 CoachingAdvice 구조로 파싱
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
    `Gemini 앱 화면 분석 (${sourceName})`;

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

  // 태그 형식이 깨졌거나 Gemini가 자연어로 답한 경우 지능형 폴백 파싱
  const nonEmptyLines = cleaned
    .split('\n')
    .map((l) => stripMarkdownForSpeech(l))
    .filter((l) => l.length > 0 && !/^\[(상황|긴급도|한줄결론|행동\d|음성훈수)\]/.test(l));

  if (!headline) {
    headline = (nonEmptyLines[0] || 'Gemini 화면 분석 완료').slice(0, 90);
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

/**
 * Chrome / Edge의 Gemini 앱 확장(`gemini-bridge-extension`)과 통신하는 로컬 루프백 브릿지 서버
 * - 127.0.0.1 로컬 전용 (외부 노출 없음)
 * - HTTP Long-Polling으로 대기 CPU 0% & F10 시 <10ms 즉시 전달
 */
export class GeminiWebBridge {
  private server: http.Server | null = null;
  private port: number;
  private readonly extensionDir: string;
  private readonly onStatusChange?: (status: GeminiBridgeStatus) => void;
  private readonly bridgeVersion: string;

  private running = false;
  private lastError: string | undefined;
  private lastSeenTs = 0;
  private geminiTabOpen = false;
  private browserLabel = '';
  private extensionVersion = '';

  private waitingPolls: WaitingPoll[] = [];
  private pendingJobs = new Map<string, PendingJob>();
  private lastStage = '';
  private lastMessage = '';
  private recentEvents: Array<{ at: string; jobId: string; stage: string; message: string }> = [];

  private recordEvent(jobId: string, stage: string, message: string): void {
    this.lastStage = stage;
    this.lastMessage = message;
    this.recentEvents.push({
      at: new Date().toISOString(),
      jobId: jobId.slice(0, 8),
      stage,
      message: message.slice(0, 160),
    });
    if (this.recentEvents.length > 25) {
      this.recentEvents.shift();
    }
  }

  constructor(
    port: number,
    extensionDir: string,
    onStatusChange?: (status: GeminiBridgeStatus) => void,
    bridgeVersion = '2.0.1'
  ) {
    this.port = port;
    this.extensionDir = extensionDir;
    this.onStatusChange = onStatusChange;
    this.bridgeVersion = bridgeVersion;
  }

  getStatus(): GeminiBridgeStatus {
    const now = Date.now();
    const connected = this.lastSeenTs > 0 && now - this.lastSeenTs < CLIENT_ALIVE_TTL_MS;
    const extVer = connected ? this.extensionVersion : '';
    const extensionOutdated = connected && extVer !== this.bridgeVersion;
    return {
      running: this.running,
      port: this.port,
      connected,
      geminiTabOpen: connected && this.geminiTabOpen,
      browserLabel: connected ? this.browserLabel || 'Chrome/Edge' : '',
      extensionVersion: extVer || undefined,
      extensionOutdated,
      lastSeenAt: this.lastSeenTs > 0 ? new Date(this.lastSeenTs).toISOString() : null,
      extensionDir: this.extensionDir,
      error: this.lastError,
    };
  }

  private notifyStatus(): void {
    this.onStatusChange?.(this.getStatus());
  }

  async start(): Promise<void> {
    if (this.server) return;

    await new Promise<void>((resolve) => {
      const srv = http.createServer((req, res) => {
        void this.handleRequest(req, res);
      });

      srv.on('error', (err: NodeJS.ErrnoException) => {
        this.running = false;
        this.lastError =
          err.code === 'EADDRINUSE'
            ? `포트 ${this.port}가 이미 다른 프로그램(구버전 TFT 오버레이 또는 프로그램 직통/오르카)에서 사용 중입니다. 기존 오버레이를 종료한 뒤 다시 실행해 주세요.`
            : err.message;
        this.notifyStatus();
        resolve();
      });

      srv.listen(this.port, '127.0.0.1', () => {
        this.server = srv;
        this.running = true;
        this.lastError = undefined;
        const addr = srv.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
        }
        this.notifyStatus();
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    for (const poll of this.waitingPolls) {
      clearTimeout(poll.timer);
      try {
        poll.res.writeHead(204);
        poll.res.end();
      } catch {
        // ignore
      }
    }
    this.waitingPolls = [];

    for (const [, job] of this.pendingJobs) {
      clearTimeout(job.timer);
      job.reject(new Error('Gemini 브릿지 서버가 종료되었습니다.'));
    }
    this.pendingJobs.clear();

    if (this.server) {
      const srv = this.server;
      this.server = null;
      this.running = false;
      await new Promise<void>((resolve) => srv.close(() => resolve()));
      this.notifyStatus();
    }
  }

  /**
   * 캡처된 PNG 스크린샷과 프롬프트를 연결된 Chrome/Edge Gemini 앱으로 전송하고 응답 대기
   */
  async submitScreenshotJob(
    pngBuffer: Buffer,
    promptText: string,
    options: {
      startNewChat?: boolean;
      timeoutMs?: number;
      onProgress?: (ev: GeminiBridgeProgressEvent) => void;
    } = {}
  ): Promise<GeminiBridgeResultPayload> {
    const status = this.getStatus();
    if (!status.running) {
      throw new Error('로컬 Gemini 브릿지 서버가 실행 중이지 않습니다.');
    }
    if (!status.connected) {
      const err = new Error('BRIDGE_NOT_CONNECTED');
      err.name = 'BridgeNotConnectedError';
      throw err;
    }

    const jobId = crypto.randomUUID();
    const timeoutMs = options.timeoutMs ?? 120000;
    const payload: GeminiBridgeJobPayload = {
      jobId,
      imageBase64: pngBuffer.toString('base64'),
      mimeType: 'image/png',
      fileName: `tft-capture-${Date.now()}.png`,
      promptText,
      startNewChat: Boolean(options.startNewChat),
      createdAt: Date.now(),
    };
    this.recordEvent(jobId, 'queued', `캡처 전송 대기 (${Math.round(pngBuffer.length / 1024)}KB PNG)`);

    return await new Promise<GeminiBridgeResultPayload>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingJobs.delete(jobId);
        const stageHint = this.lastMessage
          ? ` [마지막 단계: ${this.lastStage || 'unknown'} - ${this.lastMessage}]`
          : '';
        this.recordEvent(jobId, 'timeout', `서버 타임아웃 (${Math.round(timeoutMs / 1000)}초)`);
        reject(
          new Error(
            `Gemini 앱 응답 시간이 초과되었습니다(${Math.round(
              timeoutMs / 1000
            )}초).${stageHint} Edge의 Gemini 탭을 새로고침(F5)하거나 확장 프로그램을 새로고침(↻)해 주세요.`
          )
        );
      }, timeoutMs);

      const pending: PendingJob = {
        payload,
        resolve,
        reject,
        timer,
        onProgress: options.onProgress,
        dispatched: false,
      };
      this.pendingJobs.set(jobId, pending);
      this.flushPendingJobToWaiter();
    });
  }

  private flushPendingJobToWaiter(): void {
    if (this.waitingPolls.length === 0) return;

    let nextJob: PendingJob | undefined;
    for (const job of this.pendingJobs.values()) {
      if (!job.dispatched) {
        nextJob = job;
        break;
      }
    }
    if (!nextJob) return;

    const waiter = this.waitingPolls.shift();
    if (!waiter) return;

    clearTimeout(waiter.timer);
    nextJob.dispatched = true;
    this.sendJson(waiter.res, 200, { job: nextJob.payload });
  }

  private setCorsHeaders(res: http.ServerResponse): void {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Cache-Control', 'no-store');
  }

  private sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
    if (res.writableEnded) return;
    this.setCorsHeaders(res);
    res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  }

  private readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let total = 0;
      req.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > MAX_BODY_BYTES) {
          reject(new Error('요청 본문 크기 초과'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        try {
          const text = Buffer.concat(chunks).toString('utf-8').trim();
          resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
        } catch {
          reject(new Error('JSON 파싱 실패'));
        }
      });
      req.on('error', reject);
    });
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (req.method === 'OPTIONS') {
      this.setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    const urlObj = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
    const pathname = urlObj.pathname;

    if (req.method === 'GET' && pathname === '/api/bridge/status') {
      this.sendJson(res, 200, {
        ok: true,
        bridgeVersion: this.bridgeVersion,
        status: this.getStatus(),
        pendingJobs: this.pendingJobs.size,
        lastStage: this.lastStage,
        lastMessage: this.lastMessage,
        recentEvents: this.recentEvents,
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/bridge/poll') {
      const prevConnected = this.getStatus().connected;
      const prevTab = this.geminiTabOpen;
      const prevExtVer = this.extensionVersion;

      this.lastSeenTs = Date.now();
      this.geminiTabOpen = urlObj.searchParams.get('tabOpen') === '1';
      const browser = urlObj.searchParams.get('browser');
      if (browser) this.browserLabel = browser.slice(0, 40);
      this.extensionVersion = (urlObj.searchParams.get('extVersion') || '').slice(0, 20);

      if (!prevConnected || prevTab !== this.geminiTabOpen || prevExtVer !== this.extensionVersion) {
        this.notifyStatus();
      }

      // 이미 대기 중인 작업이 있으면 즉시 반환
      for (const job of this.pendingJobs.values()) {
        if (!job.dispatched) {
          job.dispatched = true;
          this.sendJson(res, 200, { job: job.payload });
          return;
        }
      }

      // 작업이 없으면 최대 22초 동안 Long-Poll 대기
      const timer = setTimeout(() => {
        this.waitingPolls = this.waitingPolls.filter((w) => w.res !== res);
        this.sendJson(res, 200, { job: null });
      }, POLL_HOLD_MS);

      const waiter: WaitingPoll = { res, timer };
      this.waitingPolls.push(waiter);

      req.on('close', () => {
        clearTimeout(timer);
        this.waitingPolls = this.waitingPolls.filter((w) => w.res !== res);
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/bridge/progress') {
      try {
        const body = await this.readJsonBody(req);
        this.lastSeenTs = Date.now();
        const jobId = String(body.jobId || '');
        const stage = String(body.stage || 'generating');
        const message = String(body.message || 'Gemini가 화면을 분석하는 중...');
        this.recordEvent(jobId, stage, message);
        const pending = this.pendingJobs.get(jobId);
        if (pending?.onProgress) {
          pending.onProgress({
            jobId,
            stage,
            message,
            chars: typeof body.chars === 'number' ? body.chars : undefined,
            preview: typeof body.preview === 'string' ? body.preview : undefined,
          });
        }
        this.sendJson(res, 200, { ok: true });
      } catch {
        this.sendJson(res, 400, { ok: false });
      }
      return;
    }

    if (req.method === 'POST' && pathname === '/api/bridge/result') {
      try {
        const body = await this.readJsonBody(req);
        this.lastSeenTs = Date.now();
        const jobId = String(body.jobId || '');
        const ok = Boolean(body.ok);
        this.recordEvent(
          jobId,
          ok ? 'done' : String(body.errorCode || 'error'),
          ok
            ? `응답 수신 완료 (${typeof body.responseText === 'string' ? body.responseText.length : 0}자)`
            : String(body.errorMessage || '실패')
        );
        const pending = this.pendingJobs.get(jobId);
        if (pending) {
          clearTimeout(pending.timer);
          this.pendingJobs.delete(jobId);
          pending.resolve({
            jobId,
            ok: Boolean(body.ok),
            responseText: typeof body.responseText === 'string' ? body.responseText : undefined,
            errorCode: typeof body.errorCode === 'string' ? body.errorCode : undefined,
            errorMessage: typeof body.errorMessage === 'string' ? body.errorMessage : undefined,
            elapsedMs: typeof body.elapsedMs === 'number' ? body.elapsedMs : undefined,
          });
        }
        this.sendJson(res, 200, { ok: true });
      } catch {
        this.sendJson(res, 400, { ok: false });
      }
      return;
    }

    this.sendJson(res, 404, { ok: false, error: 'Not Found' });
  }
}
