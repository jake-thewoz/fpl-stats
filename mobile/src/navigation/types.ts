/**
 * Centralised param-list types for the bottom-tab + per-tab-stack
 * navigation structure. Defining these once keeps screen prop typing
 * consistent across the app and makes cross-tab navigation type-safe via
 * `CompositeScreenProps`.
 *
 * Layout:
 *
 *   RootStack
 *     ├─ Onboarding   (single screen, gates entry to the app)
 *     ├─ Main         (bottom-tab navigator)
 *     │    ├─ MyTeamTab    -> MyTeamStack    (MyTeam)
 *     │    ├─ PlayersTab   -> PlayersStack   (Players)
 *     │    ├─ TransfersTab -> TransfersStack (Transfers)
 *     │    ├─ FriendsTab   -> FriendsStack   (Friends, FriendTeam, ManageFriends, AddFriend, ImportLeague)
 *     │    └─ LeagueTab    -> LeagueStack    (League)
 *     ├─ Gameweek     (fixtures, opened from the banner on every tab)
 *     └─ Settings     (opened from the gear in every tab's header)
 *
 * Gameweek and Settings sit above the tabs so the banner or gear pushes
 * them over whichever tab is open and back returns there. Inside one tab's stack, opening it from
 * another tab would switch tabs first, leaving nothing to go back to.
 */
import type { LineupSource } from '../screens/MyTeam/LineupControls';
import type { WildcardMetric } from '../screens/MyTeam/wildcard';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type {
  CompositeScreenProps,
  NavigatorScreenParams,
} from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type MyTeamStackParamList = {
  /** Set to open the pitch on a lineup, e.g. the wildcard squad from the
   *  Plan tab's wildcard card. */
  MyTeam: { lineup?: LineupSource; wildcardMetric?: WildcardMetric } | undefined;
};

export type PlayersStackParamList = {
  Players: undefined;
};

export type TransfersStackParamList = {
  Transfers: undefined;
};

export type FriendsStackParamList = {
  Friends: undefined;
  /** `name` is the squad name, shown as the title before the squad loads. */
  FriendTeam: { teamId: string; name: string };
  ManageFriends: undefined;
  AddFriend: undefined;
  ImportLeague: undefined;
};

export type LeagueStackParamList = {
  League: undefined;
};

export type MainTabParamList = {
  MyTeamTab: NavigatorScreenParams<MyTeamStackParamList>;
  PlayersTab: NavigatorScreenParams<PlayersStackParamList>;
  TransfersTab: NavigatorScreenParams<TransfersStackParamList>;
  FriendsTab: NavigatorScreenParams<FriendsStackParamList>;
  LeagueTab: NavigatorScreenParams<LeagueStackParamList>;
};

export type RootStackParamList = {
  Onboarding: undefined;
  Main: NavigatorScreenParams<MainTabParamList>;
  Gameweek: undefined;
  Settings: undefined;
};

// Per-screen prop helpers. Cross-tab navigation (e.g. MyTeam's NoTeamId
// view jumping to the Settings tab) uses `navigation.getParent()` to
// reach the tab navigator, so screens just need their own stack's typing.

export type MyTeamScreenProps = CompositeScreenProps<
  NativeStackScreenProps<MyTeamStackParamList, 'MyTeam'>,
  CompositeScreenProps<
    BottomTabScreenProps<MainTabParamList, 'MyTeamTab'>,
    NativeStackScreenProps<RootStackParamList>
  >
>;

export type GameweekScreenProps = NativeStackScreenProps<RootStackParamList, 'Gameweek'>;

export type PlayersScreenProps = NativeStackScreenProps<PlayersStackParamList, 'Players'>;

export type TransfersScreenProps = NativeStackScreenProps<
  TransfersStackParamList,
  'Transfers'
>;

export type FriendsScreenProps = CompositeScreenProps<
  NativeStackScreenProps<FriendsStackParamList, 'Friends'>,
  CompositeScreenProps<
    BottomTabScreenProps<MainTabParamList, 'FriendsTab'>,
    NativeStackScreenProps<RootStackParamList>
  >
>;

export type FriendTeamScreenProps = NativeStackScreenProps<
  FriendsStackParamList,
  'FriendTeam'
>;
export type ManageFriendsScreenProps = NativeStackScreenProps<
  FriendsStackParamList,
  'ManageFriends'
>;
export type AddFriendScreenProps = NativeStackScreenProps<
  FriendsStackParamList,
  'AddFriend'
>;
export type ImportLeagueScreenProps = NativeStackScreenProps<
  FriendsStackParamList,
  'ImportLeague'
>;
export type LeagueScreenProps = NativeStackScreenProps<LeagueStackParamList, 'League'>;
export type SettingsScreenProps = NativeStackScreenProps<RootStackParamList, 'Settings'>;
export type OnboardingScreenProps = NativeStackScreenProps<
  RootStackParamList,
  'Onboarding'
>;
