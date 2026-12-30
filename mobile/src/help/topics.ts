/**
 * Plain-English help for someone new to the app or to FPL stats. Each tab
 * gets a topic shown from its header "?" button; Settings shows them all
 * as one guide. Stat definitions come from FIELD_DEFS so the column picker
 * and the help never disagree.
 */
import { FIELD_DEFS } from '../players/fields';
import type { FieldKey } from '../players/types';

export type HelpEntry = {
  /** The word, symbol or label being explained, as it appears on screen. */
  term: string;
  meaning: string;
};

export type HelpSection = {
  title: string;
  /** Optional lead paragraph above the entries. */
  intro?: string;
  entries: readonly HelpEntry[];
};

export type HelpTopicKey = 'myTeam' | 'players' | 'transfers' | 'friends' | 'league';

export type HelpTopic = {
  title: string;
  sections: readonly HelpSection[];
};

// Minus sign glued to the amount so "−£1.5m" never wraps after the sign.
const NO_BREAK_MINUS = '−\u2060';

const fieldEntry = (key: FieldKey): HelpEntry => ({
  term: FIELD_DEFS[key].shortLabel,
  meaning: FIELD_DEFS[key].description,
});

const XP_SECTION: HelpSection = {
  title: 'Expected points (xP)',
  intro:
    "xP is this app's prediction of how many FPL points a player will score. It weighs the fixture, how likely they are to play, their underlying stats (expected goals and assists, defensive contributions) and recent form. It's a model, so it will sometimes disagree with the FPL site. It updates overnight and moves on to the next gameweek once a deadline passes.",
  entries: [fieldEntry('xp'), fieldEntry('xp_h3'), fieldEntry('xp_h5')],
};

const MATCH_STATUS_SECTION: HelpSection = {
  title: 'Symbols next to names',
  entries: [
    { term: '●', meaning: "The player's club is playing right now." },
    { term: '✓', meaning: "The player's club has finished its match this gameweek." },
    { term: 'C / V', meaning: 'Captain (scores double) and vice-captain.' },
  ],
};

const GAMEWEEK_BANNER_SECTION: HelpSection = {
  title: 'Gameweek bar',
  entries: [
    {
      term: 'Deadline',
      meaning:
        'Between gameweeks, the bar at the top shows when the next FPL deadline is. Make your transfers and captain pick before then.',
    },
    {
      term: 'Live',
      meaning:
        'During a gameweek it shows how many matches have been played. Tap it for the full fixture list. While a match is on, live points refresh about every minute.',
    },
  ],
};

const LIVE_GAMEWEEK_SECTION: HelpSection = {
  title: 'During a gameweek',
  intro: 'On the Yours pitch, each player shows what happened in their match.',
  entries: [
    {
      term: 'Tap a player',
      meaning:
        "Opens how their points add up, line by line from FPL's own scoring: minutes, goals, clean sheet, bonus and so on, per match, with captaincy and provisional bonus shown separately.",
    },
    {
      term: 'Key',
      meaning:
        'The Key button on the pitch lists every symbol, how it scores, and who in your team has each one this gameweek.',
    },
    {
      term: 'Icons under a player',
      meaning:
        'A ball for each goal, a boot for each assist, a mint shield for a clean sheet, a blue shield for defensive contribution points, and yellow or red cards. A ball ringed mint is a penalty save, ringed coral a penalty miss; a coral ball is an own goal.',
    },
    {
      term: 'Gold dots',
      meaning:
        "Bonus points, one dot each. Solid dots are confirmed. Hollow dots are provisional: worked out from the live Bonus Points System, they can change until FPL confirms them about an hour after full time. They're already counted in the player's points and your gameweek score.",
    },
    {
      term: 'Provisional',
      meaning:
        "On the score card, how much of your gameweek score is provisional bonus. It's why the score can dip during a match: the bonus moves as the Bonus Points System ranking changes.",
    },
    { term: 'Crown', meaning: "Your starting XI's top scorer this gameweek." },
    { term: 'Blue star', meaning: "In FPL's Dream Team for the gameweek." },
    { term: 'Mint glow', meaning: 'The player has returned: 5 points or more.' },
    {
      term: 'Rank arrow',
      meaning:
        'Under your overall rank: how many places you have climbed (green) or dropped (coral) since last gameweek.',
    },
  ],
};

const FIXTURES_SECTION: HelpSection = {
  title: 'Fixtures',
  intro:
    "The Next 3 column shows each player's next three opponents: mint is easy, coral is hard. The colours come from our own club ratings, built on goals and expected goals. The gameweeks are under the heading.",
  entries: [
    {
      term: 'Colour',
      meaning:
        'Goalkeepers and defenders: how hard the opponent makes a clean sheet. Midfielders and forwards: how hard it is to score. So two players from one club can have different colours for the same match.',
    },
    {
      term: 'Tap a fixture',
      meaning:
        'Shows the goals we expect each way, the chance of a clean sheet, and the rating for attackers and defenders.',
    },
    {
      term: 'MUN / mun',
      meaning: 'Capitals are a home game, lower case an away game.',
    },
    {
      term: 'Two stacked chips',
      meaning: 'A double gameweek: two matches in one gameweek.',
    },
    {
      term: '—',
      meaning: 'A blank gameweek: no match, so no points.',
    },
    {
      term: 'Sorting',
      meaning:
        'Sorts by the average rating, easiest run first. A blank counts as the hardest fixture.',
    },
  ],
};

export const HELP_TOPICS: Record<HelpTopicKey, HelpTopic> = {
  myTeam: {
    title: 'My Team',
    sections: [
      {
        title: 'Your squad',
        entries: [
          {
            term: 'Pitch / List / Gameweeks',
            meaning:
              "The three icons at the top switch views. Pitch shows your XI by position with the bench below. List shows all fifteen as a sortable table with any stats you like. Gameweeks shows each player's xP over the coming gameweeks.",
          },
          {
            term: 'pts',
            meaning:
              'On the Yours pitch, what each player has scored this gameweek, captaincy and provisional bonus included.',
          },
          {
            term: 'Yours / Suggested / Wildcard',
            meaning:
              'Yours is the lineup you picked on FPL. Suggested is the best starting XI and captain this app can make from your squad for the next gameweek. Wildcard is the best fifteen it can build from every player within your budget. Neither changes anything on FPL; copy them over yourself if you like them.',
          },
          {
            term: 'Details ›',
            meaning:
              'On Suggested and Wildcard, the line above the pitch sums up the lineup. Tap it to pick what it optimises for, set the wildcard budget, and see who comes in and out.',
          },
          {
            term: 'xP / Form / PPG',
            meaning:
              'What the suggested lineup optimises for. xP is the forward-looking choice; Form and PPG look back.',
          },
          {
            term: '↑ / ↓',
            meaning:
              'On the suggested pitch: ↑ is a bench player the suggestion starts, ↓ is a starter it benches. On Yours, the same arrows low on a shirt mark an FPL auto-sub, once FPL has made it after the gameweek.',
          },
          {
            term: 'Faded rows',
            meaning: 'In the list, faded players are on your bench.',
          },
        ],
      },
      LIVE_GAMEWEEK_SECTION,
      MATCH_STATUS_SECTION,
      XP_SECTION,
      FIXTURES_SECTION,
      GAMEWEEK_BANNER_SECTION,
    ],
  },
  players: {
    title: 'Players',
    sections: [
      {
        title: 'Using the table',
        entries: [
          {
            term: 'Views',
            meaning:
              'The chips along the top. Each view keeps its own columns, sort and filters, and anything you change saves into the view you’re on. Save view keeps a copy under a new name. Long-press a view to rename it, reset a preset, or delete one you saved.',
          },
          {
            term: 'Search',
            meaning: 'The magnifier before the views. Close it to clear the search.',
          },
          {
            term: 'Sorting',
            meaning:
              'Tap any column heading to sort by it. Tap again to flip the order. The arrow shows the current sort.',
          },
          {
            term: 'Column menu',
            meaning:
              'Long-press a column heading to sort it either way, filter on it, move it left or right, or hide it.',
          },
          {
            term: 'Quick filters',
            meaning:
              'Position, a price cap, Nailed (players who started at least three in four gameweeks so far) and Hide mine sit above the table.',
          },
          {
            term: 'Filter',
            meaning:
              'Everything else: club, and a range for any stat. Active filters appear as chips; tap a chip to remove it.',
          },
          {
            term: 'Columns',
            meaning:
              'Choose which stats to show. Swipe the table sideways when there are more than fit.',
          },
          {
            term: 'Faded rows',
            meaning: "Players already in your squad, so they aren't transfer targets.",
          },
          {
            term: 'GW under xP',
            meaning: 'The gameweek the xP column is predicting.',
          },
        ],
      },
      XP_SECTION,
      FIXTURES_SECTION,
      {
        title: 'Other stats',
        intro: 'All of these are available from Columns.',
        entries: (
          [
            'defcon',
            'defcon_per_90',
            'form',
            'points_per_game',
            'selected_by_percent',
            'bps',
            'ict_index',
            'expected_goals',
            'expected_assists',
            'cost_change_event',
          ] as const
        ).map(fieldEntry),
      },
      MATCH_STATUS_SECTION,
    ],
  },
  transfers: {
    title: 'Plan',
    sections: [
      {
        title: 'What this shows',
        intro:
          'The transfers that would add the most expected points to your squad over the next few gameweeks, best first. Nothing happens on FPL until you make the transfer there yourself.',
        entries: [
          {
            term: '1 / 3 / 5 GWs',
            meaning:
              'How far ahead to plan. One gameweek favours this week’s fixture; five favours players with a good run of games.',
          },
          {
            term: 'Max moves',
            meaning:
              'The largest plan to consider, from single swaps up to five players at once. Moves beyond your free transfers cost 4 points each, already taken off every score.',
          },
          {
            term: 'Card',
            meaning:
              'One transfer plan. Each row is a player out (left) and the player in (right). Tap a card to compare the players.',
          },
        ],
      },
      {
        title: 'Reading a card',
        entries: [
          {
            term: 'Net gain',
            meaning:
              'The extra points the whole plan is expected to earn over the chosen gameweeks, with any hit already subtracted.',
          },
          {
            term: '+xP on a move',
            meaning:
              "How many more points the incoming player is expected to score than the one leaving. A move can be negative when it's there to free up money for another.",
          },
          {
            term: 'Bank',
            meaning: `What the plan does to your money in the bank. ${NO_BREAK_MINUS}£1.5m means it costs £1.5m more than you get back.`,
          },
          {
            term: 'Hit',
            meaning:
              "FPL takes 4 points for each transfer beyond your free ones. Plans that need a hit say so; when there's no hit pill, the plan is free.",
          },
        ],
      },
      {
        title: 'When you tap a card',
        entries: [
          {
            term: 'Form',
            meaning:
              "This app's recent-form score for each player, one of the xP model's inputs.",
          },
          {
            term: 'Avg fixture difficulty',
            meaning:
              "Our 1–5 fixture rating for the player's position, averaged over the planning window. Lower is easier: green is kind, red is tough.",
          },
          {
            term: 'Horizon xP',
            meaning: 'Total expected points for each player over the chosen gameweeks.',
          },
          {
            term: 'Keep',
            meaning:
              'Stops suggesting plans that sell this player, for when you back him more than the numbers do. Undo it in Filter.',
          },
        ],
      },
      {
        title: 'Filter',
        entries: [
          {
            term: 'Free transfers',
            meaning:
              "Worked out from your FPL history. FPL doesn't publish transfers you've made this week until the deadline, so correct it here if you've already used some.",
          },
          {
            term: 'Position',
            meaning: 'Only suggest swaps in the positions you tick.',
          },
          {
            term: 'Keep players',
            meaning:
              'Plans never sell anyone you tick. Remembered on this device until you untick them.',
          },
        ],
      },
      {
        title: 'Chips',
        intro:
          'Switch to Chips at the top. Points are what each chip is expected to add for your current squad, with no transfers.',
        entries: [
          {
            term: 'Best bets',
            meaning:
              'Every chip you can still play, on the week it should add most, one chip a week as FPL allows. The outlined card is the next deadline. The pill says how many weeks you have to spare before the chips expire.',
          },
          {
            term: 'Doubles & blanks',
            meaning:
              'How many fixtures your 15 play in every gameweek left. Mint weeks have a double (a player plays twice), coral weeks a blank (a player has no game). FPL announces them as cup games push league matches around. Doubles suit a bench boost; a big blank is a free hit week. "Likely" weeks are our own estimate from the cup draws: a club in the EFL Cup final or FA Cup semi-finals can’t play its league match that weekend, so its opponent blanks too. The lost match comes back as a double: we name the week when past seasons point to one, and give a range when they don’t.',
          },
          {
            term: 'Wildcard',
            meaning:
              'What a wildcard played now adds over the next 3 gameweeks, beyond the best plan your free transfers allow (hits taken off). Worth it now from +8: in replays of past seasons, wildcarding at that line beat saving it for the last week. Tap the card to see the squad on My Team.',
          },
          {
            term: 'Extra points by week',
            meaning:
              'What each chip would add in each gameweek. Green is the plan; the crown marks each chip’s best week. Bench boost adds your bench, triple captain your captain once more, and free hit the gap between your XI and the best squad your budget can buy for that week.',
          },
          {
            term: 'Your season',
            meaning:
              'One tile per gameweek with your score, deeper for bigger weeks. Chip weeks are outlined with the chip’s mark; planned chips are dashed in gold.',
          },
        ],
      },
    ],
  },
  friends: {
    title: 'Friends',
    sections: [
      {
        title: 'Comparing with friends',
        entries: [
          {
            term: 'Manage',
            meaning:
              'Add a friend by their FPL team ID, import everyone from a classic league you share, or remove people.',
          },
          {
            term: 'Rank',
            meaning: 'Overall rank among every FPL manager. Lower is better.',
          },
          { term: 'GW', meaning: 'Points scored in the current gameweek.' },
          { term: 'Total', meaning: 'Points scored this season.' },
          {
            term: 'Card at the top',
            meaning:
              "Everyone's score this gameweek on one line: you in mint, and the tick is your friends' average.",
          },
          {
            term: 'What decided the gameweek',
            meaning:
              "Under the card: the players behind the gap between you and your friends' average, or one friend if you pick them. Each player's number is the points he gained or lost you: his points × (how much you had him − how much they did), with captains counting double. They add up to the gap, counting points on the pitch before transfer hits, so it can differ slightly from the scores above; 'Other players' covers everyone not listed. Tap a player to see why.",
          },
          {
            term: 'Who owns whom',
            meaning:
              "The group's most-owned players and who has them: mint is you, grey another manager, C a captain. Then the captain split, and the players only you own.",
          },
          {
            term: 'Tags',
            meaning:
              'Mark who stands out: top score this gameweek, best overall rank, biggest squad value, and the most and fewest transfers this season.',
          },
          {
            term: 'Shirt',
            meaning:
              'The club each manager supports, as set on FPL. It says nothing about their squad.',
          },
          {
            term: 'Tap a row',
            meaning: "See that manager's squad for this gameweek.",
          },
        ],
      },
    ],
  },
  league: {
    title: 'League',
    sections: [
      {
        title: 'The Premier League table',
        intro:
          'Live while matches are on: a match in play counts at its current score, so the table shows things as they stand and updates every minute. A mint dot marks a club playing now, its last-five strip ends in an outlined pill for the result so far, and the Ladder shows the live score.',
        entries: [
          {
            term: 'Sorting',
            meaning:
              "Tap a column heading on the Table to sort by it, and tap again to flip it. Last 5 sorts by points from the five results shown. The # column keeps each club's league position, so tap # to go back to table order.",
          },
          {
            term: 'Ladder',
            meaning:
              'One row per point, so empty rows are real gaps between clubs. Tap a row to shade the clubs within one win (strong) and two wins (faint): mint above for where wins could take you, coral below for who could catch you.',
          },
          {
            term: 'Form',
            meaning:
              "Each club's goals scored per game (across) against goals conceded per game (down, so the top is tight at the back), over the last few games. The latest games join overnight, once their xG is in. Change the window with − and +. The dashed lines are the league average, and the corners are coloured like the legend: tap a colour to see what it means.",
          },
          {
            term: 'xG and arrows',
            meaning:
              "xG (expected goals) rates how good the chances were, whether or not they went in. An arrow runs from where a club's xG puts it to the shirt, its actual goals. Its colour is the corner it points towards, stronger the bigger the gap: green for scoring more and conceding fewer than xG says, red for the reverse, yellow for more goals at both ends, blue for fewer. Green means results better than the chances, which often doesn't last, so it isn't a tip to buy. Form opens on the six biggest gaps. Tap a club, on the chart or in the row of shirts, for its results and next fixtures.",
          },
          {
            term: 'Points spread',
            meaning:
              'Every club placed on one line by points, so you can see how far apart they really are. Clubs level on points stack up.',
          },
          { term: 'P', meaning: 'Matches played.' },
          { term: 'GD', meaning: 'Goal difference: goals scored minus goals conceded.' },
          {
            term: 'Last 5',
            meaning:
              'The five most recent results, oldest on the left: win, draw or loss.',
          },
          {
            term: 'Coloured edge',
            meaning: 'Mint for the top four places, coral for the bottom three.',
          },
        ],
      },
    ],
  },
};

/** Sections several tabs share, so the full guide explains them once,
 *  up front, instead of under whichever tab happens to come first. */
const BASICS_TOPIC: HelpTopic = {
  title: 'Basics',
  sections: [XP_SECTION, MATCH_STATUS_SECTION, GAMEWEEK_BANNER_SECTION],
};

/** Basics, then every tab in tab order, for the full guide in Settings. */
export const ALL_HELP_TOPICS: readonly HelpTopic[] = [
  BASICS_TOPIC,
  HELP_TOPICS.myTeam,
  HELP_TOPICS.players,
  HELP_TOPICS.transfers,
  HELP_TOPICS.friends,
  HELP_TOPICS.league,
];
