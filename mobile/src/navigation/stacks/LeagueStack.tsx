import { createNativeStackNavigator } from '@react-navigation/native-stack';
import LeagueScreen from '../../screens/LeagueScreen';
import type { LeagueStackParamList } from '../types';
import { HelpButton } from '../../help/HelpButton';
import { gameweekBannerLayout } from './gameweekBannerLayout';
import { useStackHeaderOptions } from './headerOptions';

const Stack = createNativeStackNavigator<LeagueStackParamList>();

export function LeagueStack() {
  const header = useStackHeaderOptions();
  return (
    <Stack.Navigator screenLayout={gameweekBannerLayout} screenOptions={header.stack}>
      <Stack.Screen
        name="League"
        component={LeagueScreen}
        options={header.tabRoot('League', () => (
          <HelpButton topic="league" />
        ))}
      />
    </Stack.Navigator>
  );
}
