/**
 * The pitch key: every symbol a Yours tile can carry, what it means and
 * how it scores, split into the ones on the pitch right now (with who
 * has them) and the ones that can also appear.
 */
import type { MatchStatus } from '../../gameweek/status';
import type { Lineup, LineupSlot } from './lineup';
import { RETURN_POINTS, type TileDecor, type TileEvent } from './tileDecor';

export type KeySymbol =
  | TileEvent
  | 'bonusConfirmed'
  | 'bonusProvisional'
  | 'captain'
  | 'viceCaptain'
  | 'topScorer'
  | 'dreamTeam'
  | 'returned'
  | 'autoSubIn'
  | 'autoSubOut'
  | 'live'
  | 'done';

export type KeyEntry = {
  symbol: KeySymbol;
  term: string;
  meaning: string;
  /** How it scores, when it does. */
  rule: string | null;
};

export const PITCH_KEY: readonly KeyEntry[] = [
  {
    symbol: 'goal',
    term: 'Goal',
    meaning: 'One ball for each goal.',
    rule: 'GK 10 · DEF 6 · MID 5 · FWD 4',
  },
  { symbol: 'assist', term: 'Assist', meaning: 'One boot for each assist.', rule: '+3' },
  {
    symbol: 'cleanSheet',
    term: 'Clean sheet',
    meaning: 'No goals conceded while on the pitch for 60 minutes or more.',
    rule: 'GK/DEF +4 · MID +1',
  },
  {
    symbol: 'defensiveContribution',
    term: 'Defensive contribution',
    meaning:
      'Enough clearances, blocks, interceptions and tackles (plus recoveries for midfielders and forwards).',
    rule: '+2 at DEF 10 · MID/FWD 12',
  },
  {
    symbol: 'bonusConfirmed',
    term: 'Bonus',
    meaning:
      'One gold dot per bonus point FPL has confirmed from the Bonus Points System.',
    rule: '1–3',
  },
  {
    symbol: 'bonusProvisional',
    term: 'Provisional bonus',
    meaning:
      'Hollow dots: bonus the player is in line for now. It can change until FPL confirms it, about an hour after full time. Already counted in the points.',
    rule: null,
  },
  {
    symbol: 'penaltySave',
    term: 'Penalty save',
    meaning: 'A ball ringed mint.',
    rule: '+5',
  },
  {
    symbol: 'penaltyMiss',
    term: 'Penalty miss',
    meaning: 'A ball ringed coral.',
    rule: '−2',
  },
  { symbol: 'ownGoal', term: 'Own goal', meaning: 'A coral ball.', rule: '−2' },
  { symbol: 'yellowCard', term: 'Yellow card', meaning: 'Booked.', rule: '−1' },
  { symbol: 'redCard', term: 'Red card', meaning: 'Sent off.', rule: '−3' },
  {
    symbol: 'captain',
    term: 'Captain',
    meaning: 'Gold C on the shoulder: their points count double.',
    rule: '×2',
  },
  {
    symbol: 'viceCaptain',
    term: 'Vice-captain',
    meaning: "Gold V: takes the armband if your captain doesn't play.",
    rule: null,
  },
  {
    symbol: 'topScorer',
    term: 'Top scorer',
    meaning: "Crown: your starting XI's top scorer this gameweek.",
    rule: null,
  },
  {
    symbol: 'dreamTeam',
    term: 'Dream Team',
    meaning: "Blue star: in FPL's Dream Team for the gameweek.",
    rule: null,
  },
  {
    symbol: 'returned',
    term: 'Returned',
    meaning: `Mint glow: ${RETURN_POINTS} points or more.`,
    rule: null,
  },
  {
    symbol: 'autoSubIn',
    term: 'Auto-sub on',
    meaning: 'Low ↑ on a bench shirt: FPL brought them on for a starter who didn’t play.',
    rule: null,
  },
  {
    symbol: 'autoSubOut',
    term: 'Auto-sub off',
    meaning: 'Low ↓, faded: didn’t play, so FPL took them off.',
    rule: null,
  },
  {
    symbol: 'live',
    term: 'Playing now',
    meaning: '● before the name: their club is playing right now.',
    rule: null,
  },
  {
    symbol: 'done',
    term: 'Finished',
    meaning: '✓ before the name: their club has played this gameweek.',
    rule: null,
  },
];

/** Who on the lineup carries each symbol, in lineup order, starters
 *  first. Symbols nobody carries are absent. */
export function pitchKeyHolders(
  lineup: Lineup,
  decor: ReadonlyMap<number, TileDecor>,
  clubStatuses: ReadonlyMap<string, MatchStatus> = new Map(),
): Map<KeySymbol, string[]> {
  const holders = new Map<KeySymbol, string[]>();
  const add = (symbol: KeySymbol, name: string) => {
    const names = holders.get(symbol) ?? [];
    if (!names.includes(name)) names.push(name);
    holders.set(symbol, names);
  };
  const visit = (slot: LineupSlot) => {
    const { name } = slot.row;
    if (slot.isCaptain) add('captain', name);
    if (slot.isViceCaptain) add('viceCaptain', name);
    const status = clubStatuses.get(slot.row.team);
    if (status === 'live' || status === 'done') add(status, name);
    const d = decor.get(slot.row.id);
    if (d == null) return;
    for (const event of d.events) add(event, name);
    if (d.bonusConfirmed > 0) add('bonusConfirmed', name);
    if (d.bonusProvisional > 0) add('bonusProvisional', name);
    if (d.isTopScorer) add('topScorer', name);
    if (d.inDreamTeam) add('dreamTeam', name);
    if (d.returned) add('returned', name);
    if (d.autoSub === 'in') add('autoSubIn', name);
    if (d.autoSub === 'out') add('autoSubOut', name);
  };
  lineup.starters.forEach(visit);
  lineup.bench.forEach(visit);
  return holders;
}

/** The key split for the sheet: what's on the pitch now, then the rest. */
export function splitPitchKey(holders: ReadonlyMap<KeySymbol, readonly string[]>): {
  onPitch: (KeyEntry & { holders: readonly string[] })[];
  others: KeyEntry[];
} {
  const onPitch = PITCH_KEY.filter((entry) => holders.has(entry.symbol)).map((entry) => ({
    ...entry,
    holders: holders.get(entry.symbol) ?? [],
  }));
  const others = PITCH_KEY.filter((entry) => !holders.has(entry.symbol));
  return { onPitch, others };
}

/** "Haaland, Silva and 2 more" for a key row. */
export function formatHolders(names: readonly string[], max = 3): string {
  if (names.length <= max) {
    return names.length <= 1
      ? (names[0] ?? '')
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}
