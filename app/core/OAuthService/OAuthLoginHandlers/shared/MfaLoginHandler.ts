import type {
  AuthConnection,
  AuthRequestParams,
  AuthResponse,
  HandleFlowParams,
  LoginHandlerResult,
  OAuthLoginUserInfo,
} from '../../OAuthInterface';
import type {
  MfaIdentifierLoginOptions,
  MfaIdentifierLoginResult,
} from '../../../MfaRecovery/mfaIdentifierLogin';
import { BaseLoginHandler } from '../baseHandler';

/**
 * Login handler used when the MFA recovery flag is on.
 *
 * It stands in for the provider handler it wraps, so `OAuthService` runs the
 * same `login` -> `getAuthTokens` -> `getUserInfo` steps for both paths. The
 * difference is that `login()` delegates the whole provider sign-in and
 * auth-server token exchange to one `MfaRecoveryController.authenticateIdentifier`
 * call. The controller builds its own nonce-bound provider handler through
 * `createLoginHandler(..., { nonce })`, which never carries `mfaLogin`, so this
 * wrapper is never applied to itself.
 *
 * Each instance serves one login attempt: `login()` stores the result that
 * `getAuthTokens()` and `getUserInfo()` return afterwards.
 */
export class MfaLoginHandler extends BaseLoginHandler {
  readonly #provider: BaseLoginHandler;

  readonly #mfaLogin: MfaIdentifierLoginOptions;

  #result?: MfaIdentifierLoginResult;

  constructor(provider: BaseLoginHandler, mfaLogin: MfaIdentifierLoginOptions) {
    super(provider.options);
    this.#provider = provider;
    this.#mfaLogin = mfaLogin;
  }

  get authConnection(): AuthConnection {
    return this.#provider.authConnection;
  }

  get scope(): string[] {
    return this.#provider.scope;
  }

  get authServerPath(): string {
    return this.#provider.authServerPath;
  }

  getAuthTokenRequestData(params: HandleFlowParams): AuthRequestParams {
    return this.#provider.getAuthTokenRequestData(params);
  }

  async login(): Promise<LoginHandlerResult> {
    // Lazy import: MfaRecovery imports Engine, and Engine reaches this module
    // through the MFA identifier auth provider, so a static import would cycle.
    const { authenticateViaMfaIdentifier } = await import(
      '../../../MfaRecovery/mfaIdentifierLogin'
    );
    const result = await authenticateViaMfaIdentifier(this.#mfaLogin);
    this.#result = result;

    return {
      authConnection: this.authConnection,
      idToken: result.authResponse.id_token,
      clientId: this.options.clientId,
    };
  }

  /**
   * The auth-server tokens already came back from `login()`, so this makes no
   * network request.
   */
  async getAuthTokens(): Promise<AuthResponse> {
    return this.#getResult().authResponse;
  }

  getUserInfo(): OAuthLoginUserInfo {
    const { userId, accountName } = this.#getResult();
    return { userId, accountName: accountName ?? '' };
  }

  #getResult(): MfaIdentifierLoginResult {
    if (!this.#result) {
      throw new Error('MFA login handler: login() has not completed');
    }
    return this.#result;
  }
}
