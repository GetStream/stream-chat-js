import { chatLoggerSystem } from './logger';
import { UserFromToken } from './signing';
import { isFunction } from './utils';
import type { TokenOrProvider } from './types';

const logger = chatLoggerSystem.getLogger('token-manager');

export type TokenManagerMinimalUser = { id: string; anon?: boolean };
/** Holds the user token, either static or loaded from a provider. */
export class TokenManager {
  loadTokenPromise: Promise<string> | null;
  type: 'static' | 'provider';
  token?: string;
  tokenProvider?: TokenOrProvider;
  user?: TokenManagerMinimalUser;
  private _isAnonymous = false;
  /** Counts `loadToken()` calls, so only the latest one stores its token. */
  private loads = 0;
  constructor() {
    this.loadTokenPromise = null;

    this.type = 'static';
  }

  get isAnonymous() {
    return this._isAnonymous;
  }

  /**
   * Sets a static token or a token provider, then loads the token.
   *
   * @param tokenOrProvider - A token string, or an async provider that resolves to one.
   * @param user - The user the token belongs to.
   * @throws When the token is not a string or function, or a string token does not match `user.id`.
   */
  setTokenOrProvider = async (
    tokenOrProvider: TokenOrProvider,
    user: TokenManagerMinimalUser,
  ) => {
    this.validateToken(tokenOrProvider, user);
    this.user = user;
    this._isAnonymous = !!user.anon;

    if (isFunction(tokenOrProvider)) {
      this.tokenProvider = tokenOrProvider;
      this.type = 'provider';
    }

    if (typeof tokenOrProvider === 'string') {
      this.token = tokenOrProvider;
      this.type = 'static';
    }

    await this.loadToken();
  };

  /**
   * Clears the token, the provider and the user. Called by the client on `disconnectUser()` and
   * after an anonymous `createGuest()`.
   *
   * @internal
   */
  reset = () => {
    this._isAnonymous = false;
    this.token = undefined;
    this.tokenProvider = undefined;
    this.type = 'static';
    this.user = undefined;
    this.loadTokenPromise = null;
  };

  validateToken = (tokenOrProvider: TokenOrProvider, user: TokenManagerMinimalUser) => {
    // Anonymous users may have an empty token.
    if (user && user.anon && !tokenOrProvider) return;

    if (
      tokenOrProvider &&
      typeof tokenOrProvider !== 'string' &&
      !isFunction(tokenOrProvider)
    ) {
      throw new Error('user token should either be a string or a function');
    }

    if (typeof tokenOrProvider === 'string') {
      if (user.anon && tokenOrProvider === '') return;

      const tokenUserId = UserFromToken(tokenOrProvider);
      if (
        tokenOrProvider != null &&
        (tokenUserId == null || tokenUserId === '' || tokenUserId !== user.id)
      ) {
        throw new Error(
          'userToken does not have a user_id or is not matching with user.id',
        );
      }
    }
  };

  // The in-flight token load, for callers that must wait for it.
  tokenReady = () => this.loadTokenPromise;

  // Fetches the token from the provider and stores it. A static token resolves as is.
  loadToken = () => {
    const load = ++this.loads;
    // eslint-disable-next-line no-async-promise-executor
    this.loadTokenPromise = new Promise(async (resolve, reject) => {
      if (this.type === 'static') {
        return resolve(this.token as string);
      }

      if (this.tokenProvider && typeof this.tokenProvider !== 'string') {
        let token: string;
        try {
          token = await this.tokenProvider();
        } catch (e) {
          logger
            .withExtraTags('loadToken')
            .error('The token provider threw an error.', { error: e });
          return reject(
            new Error(`Call to tokenProvider failed with message: ${e}`, { cause: e }),
          );
        }
        // A load that a newer one has overtaken must not put back an older token.
        if (load === this.loads) this.token = token;
        resolve(token);
      }
    });

    return this.loadTokenPromise;
  };

  getToken = () => {
    if (this.token) {
      return this.token;
    }

    if (this._isAnonymous) {
      return '';
    }

    throw new Error(
      `User token is not set. Either client.connectUser wasn't called or client.disconnectUser was called`,
    );
  };

  isStatic = () => this.type === 'static';
}
