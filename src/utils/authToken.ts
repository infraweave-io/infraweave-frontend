/**
 * Auth token lifecycle for the standalone app.
 *
 * Stores tokens in localStorage keyed as `auth_token` (id_token), `access_token`,
 * `refresh_token`, and the user object (with `providerId`). Refreshes the
 * tokens using the OAuth refresh_token grant before they expire, and on 401
 * responses. Concurrent fetches share a single in-flight refresh promise.
 *
 * The bearer sent to the API is chosen in one place, `selectBearerToken`: the
 * access token once it carries an `iw/` scope (the API then authorizes
 * by scope), otherwise the id_token as before. The id_token stays the source
 * for who the user is (display, owned storage).
 */

import { decodeJwtPayload, getProvider, refreshTokens } from './oauth';
import { clearResourceNameCache } from './resourceNameCache';
import { clearProjectCache } from './projectCache';
import { clearFleetCache } from './fleetCache';
import { clearQueryCache } from './queryCache';
import { clearDeploymentListCache } from './deploymentListCache';

const EXPIRY_SKEW_SECONDS = 60;
const AUTH_DISABLED_TOKEN = 'disabled_auth_dummy_token';

let refreshInFlight: Promise<string | null> | null = null;

export const readUserProviderId = (): string | null => {
  const raw = localStorage.getItem('user');
  if (!raw) return null;
  try {
    const user = JSON.parse(raw) as { providerId?: string };
    return user.providerId ?? null;
  } catch {
    return null;
  }
};

const getTokenExpirySeconds = (jwt: string): number | null => {
  try {
    const payload = decodeJwtPayload(jwt);
    const exp = payload.exp;
    return typeof exp === 'number' ? exp : null;
  } catch {
    return null;
  }
};

/**
 * The token's `scope` claim (space-separated, as Cognito writes it). Anything unreadable
 * counts as no scope.
 */
export const readTokenScopes = (jwt: string | null | undefined): string[] => {
  if (!jwt) return [];
  try {
    const { scope } = decodeJwtPayload(jwt);
    const scopes = Array.isArray(scope)
      ? scope
      : typeof scope === 'string'
        ? scope.split(/\s+/)
        : [];
    return scopes.filter((s): s is string => typeof s === 'string' && s !== '');
  } catch {
    return [];
  }
};

/** True when the token's `scope` claim holds at least one `iw/` scope. */
export const hasInfraweaveScope = (jwt: string | null | undefined): boolean =>
  readTokenScopes(jwt).some((s) => s.startsWith('iw/'));

/** The stored access token, when it is the one to send as the bearer. */
const bearerAccessToken = (): string | null => {
  const accessToken = localStorage.getItem('access_token');
  return accessToken && hasInfraweaveScope(accessToken) ? accessToken : null;
};

/**
 * The token every API request sends as `Authorization: Bearer`: the access token when
 * it has an `iw/` scope, otherwise the id_token. Null when signed out.
 */
export const selectBearerToken = (): string | null => {
  const idToken = localStorage.getItem('auth_token');
  if (!idToken) return null;
  // Dummy token used when AUTH_DISABLED: there is no access token to prefer.
  if (idToken === AUTH_DISABLED_TOKEN) return idToken;
  return bearerAccessToken() ?? idToken;
};

const isExpiringSoon = (jwt: string, skewSeconds = EXPIRY_SKEW_SECONDS): boolean => {
  const exp = getTokenExpirySeconds(jwt);
  if (exp === null) return false;
  const nowSeconds = Math.floor(Date.now() / 1000);
  return exp - nowSeconds <= skewSeconds;
};

/**
 * Stored for the signed-in user only: tokens and every persisted selection. The caches are
 * cleared by their own functions in `clearSession`. `theme_mode` and `__app_mode__` belong
 * to the device, so they stay.
 */
const SESSION_KEYS = [
  'auth_token',
  'access_token',
  'refresh_token',
  'user',
  'oauth_state',
  'selectedProviders',
  'selectedProjectNames',
  'selectedRegions',
  'selectedProjectName',
  'selectedRegion',
  'selectedRepositoryData',
];

/**
 * Called however a session ends (sign-out, a 401 a refresh could not fix, a failed refresh),
 * so the next user in this browser inherits nothing from the last one.
 */
export const clearSession = (): void => {
  for (const key of SESSION_KEYS) localStorage.removeItem(key);
  clearResourceNameCache();
  clearProjectCache();
  clearFleetCache();
  clearQueryCache();
  clearDeploymentListCache();
};

// Reload rather than go to '/': the login page renders at the current URL,
// so it is kept as the post-login return path.
const clearAuthAndRedirect = () => {
  clearSession();
  window.location.reload();
};

const performRefresh = async (): Promise<string | null> => {
  const refreshToken = localStorage.getItem('refresh_token');
  if (!refreshToken) return null;

  const providerId = readUserProviderId();
  if (!providerId) return null;

  const provider = getProvider(providerId);
  if (!provider) return null;

  const tokens = await refreshTokens(provider, refreshToken);
  if (!tokens.id_token) {
    throw new Error('Refresh response did not include id_token');
  }

  localStorage.setItem('auth_token', tokens.id_token);
  // Never keep an access token older than the id_token it was issued with: it would
  // expire first and could still be picked as the bearer.
  if (tokens.access_token) localStorage.setItem('access_token', tokens.access_token);
  else localStorage.removeItem('access_token');
  // Most providers (Cognito) do NOT rotate the refresh token; only overwrite if present.
  if (tokens.refresh_token) localStorage.setItem('refresh_token', tokens.refresh_token);

  return tokens.id_token;
};

const sharedRefresh = (): Promise<string | null> => {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = performRefresh()
    .catch((err) => {
      console.error('Token refresh failed:', err);
      clearAuthAndRedirect();
      return null;
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
};

/**
 * Refresh the id_token if it is missing, malformed, or within the expiry skew.
 * Safe to call before every authenticated fetch. Returns the (possibly fresh)
 * token, or null if no token / refresh failed.
 */
export const ensureFreshAuthToken = async (): Promise<string | null> => {
  const token = localStorage.getItem('auth_token');
  if (!token) return null;
  // Dummy token used when AUTH_DISABLED — never refresh.
  if (token === AUTH_DISABLED_TOKEN) return token;
  if (!isExpiringSoon(token)) return token;
  return sharedRefresh();
};

/**
 * Force a refresh regardless of expiry — used after a 401 response.
 */
export const forceRefreshAuthToken = (): Promise<string | null> => sharedRefresh();

/**
 * The bearer for the next API request (see `selectBearerToken`), refreshed first when
 * the id_token or the access token about to be sent is within the expiry skew. Null
 * when signed out or the refresh failed.
 */
export const ensureFreshBearerToken = async (): Promise<string | null> => {
  const idToken = localStorage.getItem('auth_token');
  if (!idToken) return null;
  if (idToken === AUTH_DISABLED_TOKEN) return idToken;
  const accessToken = bearerAccessToken();
  if (isExpiringSoon(idToken) || (accessToken && isExpiringSoon(accessToken))) {
    const refreshed = await sharedRefresh();
    if (!refreshed) return null;
  }
  return selectBearerToken();
};

/** Force a refresh (after a 401) and return the bearer to retry with, or null. */
export const forceRefreshBearerToken = async (): Promise<string | null> => {
  const refreshed = await sharedRefresh();
  return refreshed ? selectBearerToken() : null;
};
