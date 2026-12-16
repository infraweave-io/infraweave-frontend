import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SCOPES,
  _resetProviderCache,
  buildAuthorizeUrl,
  buildLogoutUrl,
  getProvider,
  revokeRefreshToken,
  safeReturnTo,
} from './oauth';

describe('safeReturnTo', () => {
  it('keeps same-origin paths with query and hash', () => {
    expect(safeReturnTo('/deployments/abc?tab=outputs#logs')).toBe(
      '/deployments/abc?tab=outputs#logs',
    );
  });

  it.each([
    ['empty', undefined],
    ['absolute URL', 'https://evil.com'],
    ['javascript: URL', 'javascript:alert(1)'],
    ['protocol-relative', '//evil.com'],
    ['backslash host', '/\\evil.com'],
    ['tab-smuggled host', '/\t/evil.com'],
    ['unparseable', '/\\['],
    ['callback route', '/callback?code=x'],
    ['auth callback route', '/auth/callback'],
    ['callback route, other case', '/CALLBACK'],
  ])('rejects %s', (_, input) => {
    expect(safeReturnTo(input)).toBeNull();
  });
});

describe('login scopes', () => {
  beforeEach(() => {
    window._env_ = {
      REACT_APP_OAUTH_PROVIDERS: JSON.stringify([
        { id: 'aws', type: 'cognito', domain: 'auth.example.com', clientId: 'client' },
        {
          id: 'okta',
          authorizationEndpoint: 'https://okta.example.com/authorize',
          tokenEndpoint: 'https://okta.example.com/token',
          clientId: 'okta-client',
          scopes: ['openid', 'email', 'offline_access'],
        },
      ]),
    };
    _resetProviderCache();
  });

  afterEach(() => {
    delete window._env_;
    _resetProviderCache();
  });

  it('asks for read and the sensitive reads by default', () => {
    expect(getProvider('aws')!.scopes).toBe(
      'openid email profile iw/read iw/graph iw/logs iw/changes iw/cost',
    );
    expect(DEFAULT_SCOPES).not.toMatch(/iw\/(plan|apply|reapply|destroy)/);
  });

  it("lets a provider entry's scopes replace the default", () => {
    expect(getProvider('okta')!.scopes).toBe('openid email offline_access');
  });

  it("puts the provider's scopes in the authorize URL by default", () => {
    const url = new URL(
      buildAuthorizeUrl(getProvider('aws')!, 'https://app.example.com/callback', 's', 'c'),
    );
    expect(url.origin + url.pathname).toBe('https://auth.example.com/oauth2/authorize');
    expect(url.searchParams.get('scope')).toBe(DEFAULT_SCOPES);
    expect(url.searchParams.has('prompt')).toBe(false);
  });
});

describe('sign-out', () => {
  beforeEach(() => {
    window._env_ = {
      REACT_APP_OAUTH_PROVIDERS: JSON.stringify([
        { id: 'aws', type: 'cognito', domain: 'auth.example.com', clientId: 'client' },
        {
          id: 'okta',
          authorizationEndpoint: 'https://okta.example.com/authorize',
          tokenEndpoint: 'https://okta.example.com/token',
          clientId: 'okta-client',
        },
      ]),
    };
    _resetProviderCache();
  });

  afterEach(() => {
    delete window._env_;
    _resetProviderCache();
    vi.unstubAllGlobals();
  });

  it('derives the revocation and logout endpoints for cognito only', () => {
    expect(getProvider('aws')!.revocationEndpoint).toBe('https://auth.example.com/oauth2/revoke');
    expect(getProvider('okta')!.revocationEndpoint).toBeUndefined();
    expect(buildLogoutUrl(getProvider('okta')!, 'https://app.example.com/logout')).toBeNull();

    const url = new URL(buildLogoutUrl(getProvider('aws')!, 'https://app.example.com/logout')!);
    expect(url.origin + url.pathname).toBe('https://auth.example.com/logout');
    expect(url.searchParams.get('client_id')).toBe('client');
    expect(url.searchParams.get('logout_uri')).toBe('https://app.example.com/logout');
  });

  it('posts the refresh token to the revocation endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await revokeRefreshToken(getProvider('aws')!, 'r/t');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://auth.example.com/oauth2/revoke');
    expect(init.method).toBe('POST');
    expect(init.keepalive).toBe(true);
    expect(init.body).toBe('token=r%2Ft&client_id=client');
  });

  it('does not call out when the provider has no revocation endpoint', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await revokeRefreshToken(getProvider('okta')!, 'r');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
