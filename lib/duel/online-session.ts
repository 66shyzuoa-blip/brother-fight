import type { Matchmaking } from '@genex-ai/multiplayer';
import type { Profile } from './network';
// Do not request a session for the original publisher's game.
export async function joinOnlineSession(isCurrent: () => boolean): Promise<Matchmaking<Profile> | null> {
  if (!isCurrent()) return null;
  throw new Error('Our private multiplayer server is not connected yet. Choose Play with a Bot.');
}
