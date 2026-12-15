import { CoordinatorSocketError } from '@stream-io/ws/coordinator';

/** The message `connect()` has always rejected with when the socket did not connect in time. */
const CONNECT_TIMEOUT_MESSAGE = 'initial WS connection could not be established';

export const TOKEN_MISMATCH_MESSAGE =
  'userToken does not have a user_id or is not matching with user.id';

/** The errors of the token manager, worded as this SDK has always reported them. */
export const toTokenError = (error: unknown): unknown => {
  if (!(error instanceof CoordinatorSocketError)) return error;

  if (error.kind === 'token-provider') {
    return new Error(
      `Call to tokenProvider failed with message: ${error.cause ?? error.message}`,
      { cause: error.cause ?? error },
    );
  }

  if (error.kind === 'token-mismatch') {
    return new Error(TOKEN_MISMATCH_MESSAGE, { cause: error });
  }

  return error;
};

/**
 * The error a failed `connect()` rejects with: a JSON summary in the message (`code`, `StatusCode`,
 * `message`, `isWSFailure`), as this SDK has always reported it and `isWSFailure()` reads it, with
 * the socket's own error as the `cause`.
 *
 * `isWSFailure` says whether the socket is still trying: `false` when the server refused the client
 * for good or the token provider failed, `true` after a timeout, whatever the last dial failed
 * with, since the socket keeps dialling.
 */
export const toWSConnectError = (error: unknown): Error => {
  if (!(error instanceof CoordinatorSocketError)) {
    return error instanceof Error ? error : new Error(String(error));
  }

  if (error.kind === 'token-provider' || error.kind === 'token-mismatch') {
    return toTokenError(error) as Error;
  }

  if (error.kind === 'handshake-timeout') {
    return new Error(
      JSON.stringify({
        code: '',
        StatusCode: '',
        message: CONNECT_TIMEOUT_MESSAGE,
        isWSFailure: true,
      }),
      { cause: error },
    );
  }

  const refused = error.kind === 'refused';

  return new Error(
    JSON.stringify({
      code: refused ? error.code : (error.closeCode ?? ''),
      StatusCode: refused ? error.statusCode : '',
      message: error.message,
      isWSFailure: !refused,
    }),
    { cause: error },
  );
};
