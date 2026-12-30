import { isValidFplTeamId } from '../storage/user';
import { EntryNotFoundError, fetchEntry, type Entry } from './entry';

export type TeamIdCheck =
  | { status: 'found'; entry: Entry }
  | { status: 'invalid'; message: string };

/**
 * Looks a typed team ID up on FPL, so a mistyped one is caught where it's
 * entered. `message` is ready to show under the input. Save `entry.id`
 * rather than the text: FPL reads '0012' as team 12.
 */
export async function checkTeamId(input: string): Promise<TeamIdCheck> {
  const teamId = input.trim();
  if (!isValidFplTeamId(teamId)) {
    return { status: 'invalid', message: 'Enter a positive number, the FPL team ID.' };
  }
  try {
    const { entry } = await fetchEntry(teamId);
    return { status: 'found', entry };
  } catch (error) {
    if (error instanceof EntryNotFoundError) {
      return {
        status: 'invalid',
        message: `No FPL team found with ID ${teamId}. Double-check the number on the team's Points page.`,
      };
    }
    return {
      status: 'invalid',
      message: "Couldn't check that ID. Check your connection and try again.",
    };
  }
}
