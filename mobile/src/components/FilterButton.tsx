import { ControlButton } from './ControlButton';

/** Opens the Filter dialog; shows how many filters it holds. */
export function FilterButton({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <ControlButton
      label={count > 0 ? `Filter (${count})` : 'Filter'}
      active={count > 0}
      onPress={onPress}
    />
  );
}
