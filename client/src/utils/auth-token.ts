/**
 * Browser storage for the API bearer token.
 * The API verifies tokens but does not issue them, so the user pastes one in
 * (see AccessTokenPanel). Storage can be unavailable or throw (private
 * windows, blocked site data); every access is guarded and falls back to "no token".
 */

/** The e2e suite seeds this exact key (see e2e/auth.ts); keep the two in sync. */
export const ACCESS_TOKEN_STORAGE_KEY: string = "campushub.accessToken";

export const getAccessToken = (): string | null => {
  try {
    const stored: string | null = window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
    if (stored === null || stored.trim() === "") {
      return null;
    }
    return stored.trim();
  } catch (error: unknown) {
    if (error instanceof DOMException) {
      return null;
    }
    throw error;
  }
};

/** Returns true when the token was persisted. */
export const saveAccessToken = (token: string): boolean => {
  try {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token.trim());
    return true;
  } catch (error: unknown) {
    if (error instanceof DOMException) {
      return false;
    }
    throw error;
  }
};

export const clearAccessToken = (): void => {
  try {
    window.localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
  } catch (error: unknown) {
    if (!(error instanceof DOMException)) {
      throw error;
    }
  }
};
