/** Ids of the active-filter chips, shared by the chip strip and the
 *  quick filters that hide the chips they already show. */
import type { FieldKey } from './types';

export const POSITIONS_CHIP_ID = 'positions';
export const TEAMS_CHIP_ID = 'teams';
export const NAILED_CHIP_ID = 'nailed';
export const HIDE_OWNED_CHIP_ID = 'hideOwned';
export const rangeChipId = (key: FieldKey): string => `range:${key}`;
