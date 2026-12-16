import {
  clearSession,
  ensureFreshBearerToken,
  forceRefreshBearerToken,
  hasInfraweaveScope,
  selectBearerToken,
} from './authToken';
import { _resetProviderCache } from './oauth';

describe('clearSession', () => {
  it('removes the tokens and everything stored for the user', () => {
    for (const key of [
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
      'infraweave.projects.v1',
      'infraweave.resource-names.v1.module',
      'infraweave.fleet.v2',
    ]) {
      localStorage.setItem(key, 'x');
    }
    localStorage.setItem('__app_mode__', 'real');
    localStorage.setItem('theme_mode', 'dark');

    clearSession();

    expect(Object.keys(localStorage).sort()).toEqual(['__app_mode__', 'theme_mode']);
  });
});

const b64url = (value: object) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (payload: Record<string, unknown>) =>
  `${b64url({ alg: 'none' })}.${b64url(payload)}.sig`;
const inOneHour = () => Math.floor(Date.now() / 1000) + 3600;
const expired = () => Math.floor(Date.now() / 1000) - 10;

const idToken = (exp = inOneHour()) => jwt({ token_use: 'id', sub: 'u1', exp });
const accessToken = (scope: string, exp = inOneHour()) => jwt({ token_use: 'access', scope, exp });

describe('hasInfraweaveScope', () => {
  it.each([
    ['an iw/ scope among others', 'openid iw/read email', true],
    ['only an iw/ scope', 'iw/apply', true],
    ['OIDC scopes only', 'openid profile email aws.cognito.signin.user.admin', false],
    ['a scope that merely contains the word', 'openid xiw/read', false],
    ['an empty scope', '', false],
  ])('%s', (_, scope, expected) => {
    expect(hasInfraweaveScope(accessToken(scope))).toBe(expected);
  });

  it('is false for a missing claim or an unreadable token', () => {
    expect(hasInfraweaveScope(jwt({ token_use: 'access' }))).toBe(false);
    expect(hasInfraweaveScope('not-a-jwt')).toBe(false);
    expect(hasInfraweaveScope(null)).toBe(false);
  });
});

describe('selectBearerToken', () => {
  beforeEach(() => localStorage.clear());

  it('sends the access token once it carries an iw/ scope', () => {
    const access = accessToken('openid iw/read iw/plan');
    localStorage.setItem('auth_token', idToken());
    localStorage.setItem('access_token', access);
    expect(selectBearerToken()).toBe(access);
  });

  it('keeps sending the id token when the access token has no iw/ scope', () => {
    const id = idToken();
    localStorage.setItem('auth_token', id);
    localStorage.setItem('access_token', accessToken('openid profile email'));
    expect(selectBearerToken()).toBe(id);
  });

  it('sends the id token when there is no access token', () => {
    const id = idToken();
    localStorage.setItem('auth_token', id);
    expect(selectBearerToken()).toBe(id);
  });

  it('is null when signed out, even with a stray access token', () => {
    localStorage.setItem('access_token', accessToken('iw/read'));
    expect(selectBearerToken()).toBeNull();
  });

  it('passes the auth-disabled dummy token through', () => {
    localStorage.setItem('auth_token', 'disabled_auth_dummy_token');
    expect(selectBearerToken()).toBe('disabled_auth_dummy_token');
  });
});

describe('ensureFreshBearerToken', () => {
  const tokenEndpoint = 'https://auth.example.com/oauth2/token';

  beforeEach(() => {
    localStorage.clear();
    window._env_ = {
      REACT_APP_OAUTH_PROVIDERS: JSON.stringify([
        { id: 'aws', type: 'cognito', domain: 'auth.example.com', clientId: 'client' },
      ]),
    };
    _resetProviderCache();
    localStorage.setItem('user', JSON.stringify({ providerId: 'aws' }));
    localStorage.setItem('refresh_token', 'refresh-1');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete window._env_;
    _resetProviderCache();
  });

  const mockTokenEndpoint = (response: Record<string, string>) =>
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      expect(String(input)).toBe(tokenEndpoint);
      return new Response(JSON.stringify(response), { status: 200 });
    });

  it('returns the fresh access token without a refresh', async () => {
    const access = accessToken('iw/read');
    localStorage.setItem('auth_token', idToken());
    localStorage.setItem('access_token', access);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    expect(await ensureFreshBearerToken()).toBe(access);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refreshes when the access token it would send expires, and sends the new one', async () => {
    localStorage.setItem('auth_token', idToken());
    localStorage.setItem('access_token', accessToken('iw/read', expired()));
    const newId = idToken();
    const newAccess = accessToken('openid iw/read');
    const fetchSpy = mockTokenEndpoint({ id_token: newId, access_token: newAccess });

    expect(await ensureFreshBearerToken()).toBe(newAccess);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('auth_token')).toBe(newId);
    expect(localStorage.getItem('access_token')).toBe(newAccess);
    // Cognito does not rotate the refresh token, so the old one stays.
    expect(localStorage.getItem('refresh_token')).toBe('refresh-1');
  });

  it('refreshes an expiring id token and keeps sending the id token without iw/ scopes', async () => {
    localStorage.setItem('auth_token', idToken(expired()));
    localStorage.setItem('access_token', accessToken('openid email'));
    const newId = idToken();
    mockTokenEndpoint({ id_token: newId, access_token: accessToken('openid email') });

    expect(await ensureFreshBearerToken()).toBe(newId);
  });

  it('drops a stored access token the refresh did not replace', async () => {
    localStorage.setItem('auth_token', idToken(expired()));
    localStorage.setItem('access_token', accessToken('iw/read', expired()));
    const newId = idToken();
    mockTokenEndpoint({ id_token: newId });

    expect(await ensureFreshBearerToken()).toBe(newId);
    expect(localStorage.getItem('access_token')).toBeNull();
  });

  it('forceRefreshBearerToken returns the bearer to retry with', async () => {
    localStorage.setItem('auth_token', idToken());
    localStorage.setItem('access_token', accessToken('iw/read'));
    const newAccess = accessToken('iw/read iw/apply');
    mockTokenEndpoint({ id_token: idToken(), access_token: newAccess });

    expect(await forceRefreshBearerToken()).toBe(newAccess);
  });
});
