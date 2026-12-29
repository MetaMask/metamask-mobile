import { createLogger } from '../../../logger.ts';

const logger = createLogger({ name: 'TestMuAIAPI' });
const API_BASE_URL =
  'https://mobile-api.lambdatest.com/mobile-automation/api/v1';
const DEFAULT_TIMEOUT_MS = 8000;
const SESSION_LOG_TIMEOUT_MS = 60_000;
const RETRYABLE_LOG_STATUSES = new Set([404, 408, 429, 500, 502, 503, 504]);
const MAX_RETRY_AFTER_MS = 30_000;

export class TestMuAIAPIError extends Error {
  status: number;
  body: string | null;

  constructor(message: string, status: number, body: string | null = null) {
    super(message);
    this.name = 'TestMuAIAPIError';
    this.status = status;
    this.body = body;
  }
}

const TESTMU_STATUS_MAP: Record<string, 'passed' | 'failed'> = {
  passed: 'passed',
  failed: 'failed',
  timedOut: 'failed',
  interrupted: 'failed',
};

export interface TestMuAISessionDetails {
  session_id?: string;
  name?: string;
  status?: string;
  build_name?: string;
  build_id?: string;
  device_name?: string;
  platform_version?: string;
  platform_name?: string;
  video_url?: string;
  app?: string;
}

/**
 * TestMu AI (LambdaTest) API client for mobile app automation sessions.
 */
export class TestMuAIAPI {
  private username: string | null;
  private accessKey: string | null;

  constructor() {
    // Copy process.env first so Babel does not bake credentials at transform time.
    const runtimeEnv = process.env;
    this.username = runtimeEnv.LT_USERNAME ?? null;
    this.accessKey = runtimeEnv.LT_ACCESS_KEY ?? null;

    if (!this.username || !this.accessKey) {
      logger.warn(
        'LT_USERNAME and/or LT_ACCESS_KEY environment variables are missing. API calls will return null.',
      );
    }
  }

  private hasCredentials(): boolean {
    return Boolean(this.username && this.accessKey);
  }

  private getAuthHeader(): string {
    return `Basic ${Buffer.from(`${this.username}:${this.accessKey}`).toString('base64')}`;
  }

  async getSession(sessionId: string): Promise<TestMuAISessionDetails | null> {
    if (!this.hasCredentials()) {
      logger.warn('Skipping getSession: missing TestMu AI credentials');
      return null;
    }

    const response = await fetch(`${API_BASE_URL}/sessions/${sessionId}`, {
      method: 'GET',
      headers: {
        Authorization: this.getAuthHeader(),
      },
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new TestMuAIAPIError(
        `Error fetching TestMu AI session: ${response.statusText}`,
        response.status,
        errorBody,
      );
    }

    const data = (await response.json()) as {
      data?: TestMuAISessionDetails;
    } & TestMuAISessionDetails;

    return data.data ?? data;
  }

  // Session logs are processed after the session ends, so these endpoints can
  // answer 404 (or transient 408/429/5xx / timeout errors) for a while right
  // after teardown (same as the video URL).
  private async getSessionLog(
    sessionId: string,
    logName: string,
    description: string,
    maxRetries: number,
    delayMs: number,
  ): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
      let response: Response;
      try {
        response = await fetch(
          `${API_BASE_URL}/sessions/${sessionId}/log/${logName}`,
          {
            method: 'GET',
            headers: {
              Authorization: this.getAuthHeader(),
            },
            signal: AbortSignal.timeout(SESSION_LOG_TIMEOUT_MS),
          },
        );
      } catch (error) {
        if (attempt < maxRetries) {
          const message =
            error instanceof Error ? error.message : String(error);
          logger.warn(
            `Attempt ${attempt}/${maxRetries} fetching TestMu AI ${description} failed (${message}); retrying in ${delayMs}ms`,
          );
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }
        throw error;
      }

      if (response.ok) {
        try {
          return await response.json();
        } catch (error) {
          if (attempt < maxRetries) {
            const message =
              error instanceof Error ? error.message : String(error);
            logger.warn(
              `Attempt ${attempt}/${maxRetries} reading TestMu AI ${description} body failed (${message}); retrying in ${delayMs}ms`,
            );
            await new Promise((resolve) => setTimeout(resolve, delayMs));
            continue;
          }
          throw error;
        }
      }

      if (RETRYABLE_LOG_STATUSES.has(response.status) && attempt < maxRetries) {
        const retryAfterHeader = response.headers?.get?.('retry-after');
        const retryAfterSec = retryAfterHeader
          ? Number.parseFloat(retryAfterHeader)
          : Number.NaN;
        const waitMs =
          Number.isFinite(retryAfterSec) && retryAfterSec >= 0
            ? Math.min(Math.round(retryAfterSec * 1000), MAX_RETRY_AFTER_MS)
            : delayMs;
        logger.warn(
          `Attempt ${attempt}/${maxRetries} fetching TestMu AI ${description} returned HTTP ${response.status}; retrying in ${waitMs}ms`,
        );
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }

      const errorBody = await response.text();
      throw new TestMuAIAPIError(
        `Error fetching TestMu AI ${description}: ${response.statusText}`,
        response.status,
        errorBody,
      );
    }
  }

  async getAppMetrics(
    sessionId: string,
    maxRetries = 10,
    delayMs = 3000,
  ): Promise<unknown> {
    if (!this.hasCredentials()) {
      logger.warn('Skipping getAppMetrics: missing TestMu AI credentials');
      return null;
    }
    return this.getSessionLog(
      sessionId,
      'appmetrics',
      'app metrics',
      maxRetries,
      delayMs,
    );
  }

  async getNetworkLogs(
    sessionId: string,
    maxRetries = 10,
    delayMs = 3000,
  ): Promise<unknown> {
    if (!this.hasCredentials()) {
      logger.warn('Skipping getNetworkLogs: missing TestMu AI credentials');
      return null;
    }
    return this.getSessionLog(
      sessionId,
      'network',
      'network logs',
      maxRetries,
      delayMs,
    );
  }

  async getVideoURL(
    sessionId: string,
    maxRetries = 60,
    delayMs = 3000,
  ): Promise<string | null> {
    if (!this.hasCredentials()) {
      logger.warn('Skipping getVideoURL: missing TestMu AI credentials');
      return null;
    }

    logger.info(
      `Starting TestMu AI video URL fetch: ${maxRetries} retries, ${delayMs}ms delays`,
    );

    await new Promise((resolve) => setTimeout(resolve, 5000));

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const session = await this.getSession(sessionId);
        if (session?.video_url) {
          logger.info(`TestMu AI video URL found on attempt ${attempt}`);
          return session.video_url;
        }

        if (attempt === maxRetries) {
          return this.buildSessionURL(sessionId);
        }
      } catch (error: unknown) {
        const status =
          error instanceof TestMuAIAPIError ? error.status : undefined;
        const message = error instanceof Error ? error.message : String(error);

        if (status === 404 && attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }

        logger.error(
          `TestMu AI video URL fetch failed after ${attempt} attempts: ${message}`,
        );
        return null;
      }

      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    return this.buildSessionURL(sessionId);
  }

  buildSessionURL(sessionId: string): string {
    return `https://appautomation.lambdatest.com/test?sessionID=${sessionId}`;
  }

  async getSessionDetails(sessionId: string): Promise<{
    buildId: string | null;
    sessionData: TestMuAISessionDetails;
  } | null> {
    const response = await this.getSession(sessionId);
    if (!response) return null;
    return {
      buildId: response.build_id ?? null,
      sessionData: response,
    };
  }

  async updateSession(
    sessionId: string,
    details: {
      status?: string;
      reason?: string;
      name?: string;
    },
  ): Promise<unknown> {
    if (!this.hasCredentials()) {
      logger.warn('Skipping updateSession: missing TestMu AI credentials');
      return null;
    }

    const body: Record<string, string> = {};
    if (details.name) body.name = details.name;
    if (details.status) {
      const mappedStatus = TESTMU_STATUS_MAP[details.status];
      if (mappedStatus) {
        body.status_ind = mappedStatus;
      } else if (details.status !== 'skipped') {
        logger.warn(
          `Unknown test status "${details.status}", defaulting to "failed"`,
        );
        body.status_ind = 'failed';
      }
    }
    if (details.reason) body.reason = details.reason;

    if (Object.keys(body).length === 0) {
      return null;
    }

    const response = await fetch(`${API_BASE_URL}/sessions/${sessionId}`, {
      method: 'PATCH',
      headers: {
        Authorization: this.getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new TestMuAIAPIError(
        `Error updating TestMu AI session: ${response.statusText}`,
        response.status,
        errorBody,
      );
    }

    return await response.json();
  }
}
