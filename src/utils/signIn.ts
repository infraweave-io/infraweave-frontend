/**
 * The OAuth provider the current user signed in with.
 */

import { getProvider, type OAuthProvider } from './oauth';
import { readUserProviderId } from './authToken';

/** The provider the current user signed in with. */
export const signedInProvider = (): OAuthProvider | undefined => {
  const providerId = readUserProviderId();
  return providerId ? getProvider(providerId) : undefined;
};
