import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { TextInput } from './Text';
import { ActionRow } from './dialog/ActionRow';
import { DialogShell } from './dialog/DialogShell';
import { Section } from './dialog/Section';
import { isModifiedPreset, type PlayersView } from '../players/views';
import {
  fontSize,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../theme';

/** Long enough for "Cheap defenders, easy run", short enough for a chip. */
const VIEW_NAME_MAX_LENGTH = 28;

export type ViewDialogMode =
  | { kind: 'save'; suggestedName: string }
  | { kind: 'edit'; view: PlayersView };

type Props = {
  /** Null hides the dialog. */
  mode: ViewDialogMode | null;
  onSaveAs: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onReset: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
};

/**
 * Saves the current table as a new view, or edits one: rename it, put a
 * preset back to how it ships, or delete a saved view.
 */
export function ViewDialog({
  mode,
  onSaveAs,
  onRename,
  onReset,
  onDelete,
  onClose,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const [name, setName] = useState('');
  useEffect(() => {
    if (mode == null) return;
    setName(mode.kind === 'save' ? mode.suggestedName : mode.view.name);
  }, [mode]);

  const trimmed = name.trim();
  const onDone = () => {
    if (mode?.kind === 'save') onSaveAs(trimmed);
    else if (mode?.kind === 'edit' && trimmed !== mode.view.name) {
      onRename(mode.view.id, trimmed);
    }
    onClose();
  };
  const edited = mode?.kind === 'edit' ? mode.view : null;

  return (
    <DialogShell
      visible={mode != null}
      onClose={onClose}
      title={mode?.kind === 'save' ? 'Save view' : 'Edit view'}
      leftAction={{ label: 'Cancel', onPress: onClose }}
      rightAction={{
        label: mode?.kind === 'save' ? 'Save' : 'Done',
        onPress: onDone,
        disabled: trimmed === '',
      }}
    >
      <ScrollView keyboardShouldPersistTaps="handled">
        <Section
          title="Name"
          hint={
            mode?.kind === 'save'
              ? 'Saves the columns, their order, the sort and the filters you have now.'
              : 'Changes you make to the table save into the view you’re on.'
          }
        >
          <View style={styles.nameBody}>
            <TextInput
              style={styles.nameInput}
              value={name}
              onChangeText={setName}
              maxLength={VIEW_NAME_MAX_LENGTH}
              placeholder="View name"
              placeholderTextColor={colors.textMuted}
              autoFocus={mode?.kind === 'save'}
              returnKeyType="done"
              onSubmitEditing={trimmed === '' ? undefined : onDone}
            />
          </View>
        </Section>
        {edited != null ? (
          <Section>
            {edited.presetId != null ? (
              <ActionRow
                label="Reset to default"
                disabled={!isModifiedPreset(edited)}
                onPress={() => {
                  onReset(edited.id);
                  onClose();
                }}
              />
            ) : (
              <ActionRow
                label="Delete view"
                destructive
                onPress={() => {
                  onDelete(edited.id);
                  onClose();
                }}
              />
            )}
          </Section>
        ) : null}
      </ScrollView>
    </DialogShell>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    nameBody: { paddingHorizontal: spacing.xl, paddingVertical: spacing.lg },
    nameInput: {
      fontSize: fontSize.lg,
      color: c.textPrimary,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      backgroundColor: c.background,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: c.border,
    },
  });
