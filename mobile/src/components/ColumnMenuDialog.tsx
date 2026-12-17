import { ScrollView } from 'react-native';
import { FIELD_DEFS } from '../players/fields';
import type { FieldKey, SortDir, SortState } from '../players/types';
import { ActionRow } from './dialog/ActionRow';
import { DialogShell } from './dialog/DialogShell';
import { Section } from './dialog/Section';

type Props = {
  /** The column whose header was long-pressed; null hides the dialog. */
  field: FieldKey | null;
  columns: readonly FieldKey[];
  sort: SortState;
  onSort: (dir: SortDir) => void;
  onFilter: () => void;
  onMove: (direction: 'left' | 'right') => void;
  onHide: () => void;
  /** Opens the column picker. */
  onChooseColumns?: () => void;
  onClose: () => void;
};

/**
 * What a long-pressed column header offers: sort either way, filter on
 * the column, move it, hide it, or pick columns. Each action closes the
 * menu.
 */
export function ColumnMenuDialog({
  field,
  columns,
  sort,
  onSort,
  onFilter,
  onMove,
  onHide,
  onChooseColumns,
  onClose,
}: Props) {
  const def = field == null ? null : FIELD_DEFS[field];
  const index = field == null ? -1 : columns.indexOf(field);
  const sortedBy = (dir: SortDir) => sort.field === field && sort.dir === dir;
  const run = (action: () => void) => () => {
    action();
    onClose();
  };

  return (
    <DialogShell
      visible={field != null}
      onClose={onClose}
      title={def?.label ?? ''}
      rightAction={{ label: 'Done', onPress: onClose }}
    >
      <ScrollView>
        <Section hint={def?.description}>
          <ActionRow
            label="Sort high to low"
            detail={sortedBy('desc') ? 'Current' : undefined}
            onPress={run(() => onSort('desc'))}
          />
          <ActionRow
            label="Sort low to high"
            detail={sortedBy('asc') ? 'Current' : undefined}
            onPress={run(() => onSort('asc'))}
          />
          <ActionRow label="Filter…" onPress={run(onFilter)} />
        </Section>
        <Section>
          <ActionRow
            label="Move left"
            disabled={index <= 0}
            onPress={run(() => onMove('left'))}
          />
          <ActionRow
            label="Move right"
            disabled={index < 0 || index >= columns.length - 1}
            onPress={run(() => onMove('right'))}
          />
          {onChooseColumns ? (
            <ActionRow label="Choose columns…" onPress={run(onChooseColumns)} />
          ) : null}
          <ActionRow label="Hide column" destructive onPress={run(onHide)} />
        </Section>
      </ScrollView>
    </DialogShell>
  );
}
