"""Pure computation for the transfer-suggestion read endpoint.

Side-effect-free so candidate generation, constraint checking, and
ranking can be unit-tested with hand-built squads and player pools per
the issue's AC. The handler wires these against DDB I/O and HTTP.
"""
from __future__ import annotations

import heapq
from collections import defaultdict
from dataclasses import dataclass
from itertools import combinations
from typing import Callable, Collection, Iterable, Iterator

from schemas import EntryChip, EntryHistory, Player

# FPL squad rule: max 3 players from any one Premier League team.
MAX_PLAYERS_PER_TEAM = 3

# Banked-FT cap, raised from 2 to 5 in 2025/26 and unchanged for 2026/27
# (checked Oct 2026). If FPL changes the cap again, this constant is the
# only place to update.
MAX_BANKED_FREE_TRANSFERS = 5

# Hit cost per extra transfer (FPL: −4 points per transfer beyond your free count).
HIT_COST_POINTS = 4

# Hard ceiling on bundle size we'll consider. Matches the banked-FT cap, so
# a manager sitting on five free transfers can see a five-move plan. The
# search grows as (15 choose k) × K^k; at 5 it stays well inside the
# Lambda timeout only because of the prunes in suggest_transfer_bundles.
# Handler clamps user input (``max_transfers`` query param) to this.
MAX_BUNDLE_SIZE = 5

# Top-K replacement candidates by xP kept per position for bundle assembly.
# Bundle search enumerates combinations across slots, so total work scales
# as (squad_size choose k) × K^k. With squad=15, K=25, k=3 → ~7M combos —
# fits within the 5s Lambda budget. Larger K rarely changes top-N output:
# the optimal multi-move bundle almost always uses each slot's top few moves.
PER_POSITION_TOP_K = 25

# Extra candidates per squad slot: the best upgrades that slot can afford
# on a single swap from the current bank. Without them a tight bank can
# leave every top-K candidate unaffordable, and the search returns nothing
# even when affordable upgrades exist (#254). A handful is enough: a lone
# swap only ever wants the slot's best affordable move.
AFFORDABLE_PER_SLOT = 5


@dataclass(frozen=True)
class TransferCandidate:
    """One suggested out -> in swap with its projected delta-xP and the
    bank-affecting cost change. ``cost_change`` is in 0.1m units (FPL's
    native unit, e.g. 95 == £9.5m), positive when the swap *costs* you
    money — matches FPL's own bank arithmetic."""

    out_player_id: int
    in_player_id: int
    delta_xp: float
    cost_change: int


@dataclass(frozen=True)
class TransferBundle:
    """A set of one or more out->in moves applied together as one
    transfer decision.

    ``hit_cost`` is the points penalty for transfers beyond the user's
    free count: ``max(0, num_transfers − free_transfers) × 4``.
    ``delta_xp_net`` = sum(move.delta_xp) − hit_cost — the actual net
    points value of executing the bundle. Sorted output uses ``delta_xp_net``;
    a 2-move bundle that requires a hit only ranks higher than a 1-move
    free bundle when its gross gain outweighs the −4.
    """

    moves: tuple[TransferCandidate, ...]
    hit_cost: int
    delta_xp_net: float

    @property
    def num_transfers(self) -> int:
        return len(self.moves)

    @property
    def delta_xp_gross(self) -> float:
        return sum(m.delta_xp for m in self.moves)

    @property
    def total_cost_change(self) -> int:
        return sum(m.cost_change for m in self.moves)


def team_counts(players: Iterable[Player]) -> dict[int, int]:
    """{team_id: count} across the given players. Used as a baseline for
    the 3-per-team check; the handler then adjusts for the swap."""
    counts: dict[int, int] = defaultdict(int)
    for p in players:
        counts[p.team] += 1
    return dict(counts)


def is_valid_swap(
    out_player: Player,
    in_player: Player,
    squad_ids: set[int],
    counts: dict[int, int],
    bank: int,
) -> bool:
    """Apply FPL's hard constraints: same position, in-player not already
    in squad, budget covers the cost change, max 3-per-team after the swap.

    All four are *hard* — no scoring, no soft penalties. A pair that
    fails any constraint isn't a candidate at all.
    """
    if in_player.id in squad_ids:
        return False
    if in_player.element_type != out_player.element_type:
        return False
    cost_change = in_player.now_cost - out_player.now_cost
    if cost_change > bank:
        return False
    # 3-per-team rule: out's team loses 1, in's team gains 1. If they're
    # the same team, counts don't change. Otherwise the in-team's
    # post-swap count is current + 1.
    if in_player.team == out_player.team:
        return True
    new_in_count = counts.get(in_player.team, 0) + 1
    return new_in_count <= MAX_PLAYERS_PER_TEAM


def is_valid_bundle(
    moves: tuple[TransferCandidate, ...],
    counts: dict[int, int],
    bank: int,
    player_by_id: dict[int, Player],
) -> bool:
    """Apply FPL's hard constraints across a multi-move bundle.

    ``is_valid_swap`` checks one swap in isolation; a bundle of two
    individually-valid swaps can still bust budget or the 3-per-team
    rule when applied together (e.g. each swap brings in a player from
    team 5, pushing the post-bundle count to 4). This function applies
    all moves to a simulated post-bundle state.

    Same-position-per-pair is enforced earlier (per-slot move generation
    only proposes same-position replacements), so we don't re-check here.

    Defensive: rejects bundles with duplicate in- or out-player ids,
    even though combination-based generation shouldn't produce them.
    """
    out_ids = [m.out_player_id for m in moves]
    if len(set(out_ids)) != len(out_ids):
        return False
    in_ids = [m.in_player_id for m in moves]
    if len(set(in_ids)) != len(in_ids):
        return False

    if sum(m.cost_change for m in moves) > bank:
        return False

    # Simulate team-count deltas across all moves.
    new_counts = dict(counts)
    clubs_bought_into: set[int] = set()
    for m in moves:
        out_p = player_by_id[m.out_player_id]
        in_p = player_by_id[m.in_player_id]
        new_counts[out_p.team] = new_counts.get(out_p.team, 0) - 1
        new_counts[in_p.team] = new_counts.get(in_p.team, 0) + 1
        clubs_bought_into.add(in_p.team)
    # Only clubs bought into are checked: a squad player's real-life move
    # can leave four from one club, which FPL lets a manager keep.
    return all(new_counts[club] <= MAX_PLAYERS_PER_TEAM for club in clubs_bought_into)


def derive_free_transfers(
    history_current: Iterable[EntryHistory],
    chips: Iterable[EntryChip],
) -> int:
    """Walk a season's per-GW history to derive the FT count going INTO
    the next GW.

    25/26 rules applied:

    - Each completed non-chip GW deadline rolls over: ``ft = min(5, ft + 1)``.
    - Transfers within a non-chip GW consume FTs down to 0 (extras are
      −4 hits, tracked in ``event_transfers_cost``; we don't double-count
      them here because the FT walk only cares about FT consumption,
      and FTs can't go below 0).
    - Wildcard / Free Hit GWs preserve banked FTs **and** skip that GW's
      +1 rollover entirely. The chip replaces the GW's free transfer,
      so the user neither consumes nor accrues an FT for that GW.
      Empirically validated against Jakob's own team history (team 192273):
      with the +1 rollover incorrectly applied on chip GWs, the algorithm
      over-counted by 2 (gave 5 vs. FPL's 3 across two chip uses).
    - Triple Captain / Bench Boost are pure scoring multipliers — they
      don't affect transfer activity, so this walk treats them like any
      other GW (consume FTs, +1 rollover).

    Starting balance: 0 FTs. The first GW in history is squad creation
    (unlimited changes, none counted), and its deadline grants the 1 FT
    for the following GW. Starting at 1 over-counted by one until a hit
    floored the balance at 0, which is how it hid in 25/26.

    Caveat (not handled here): transfers made *during* the current GW
    lead-up but not yet visible in history. ``last_deadline_total_transfers``
    on the Entry could disambiguate, but this function intentionally stays
    pure; the handler is the right place to apply that correction if it
    proves necessary in practice.
    """
    chip_by_event = {c.event: c.name for c in chips}
    ft = 0
    for entry in sorted(history_current, key=lambda h: h.event):
        chip = chip_by_event.get(entry.event)
        if chip in ("wildcard", "freehit"):
            # WC/FH preserve banked FTs and skip the per-GW +1.
            continue
        transfers_made = entry.event_transfers or 0
        ft = max(0, ft - transfers_made)
        ft = min(MAX_BANKED_FREE_TRANSFERS, ft + 1)
    return ft


def _per_slot_candidate_moves(
    *,
    squad: list[Player],
    candidate_pool: Iterable[Player],
    squad_ids: set[int],
    horizon_xps: dict[int, float],
    bank: int,
    kept_ids: Collection[int],
) -> list[list[TransferCandidate]]:
    """For each squad slot, its replacement candidates ranked by gross
    delta-xp.

    Candidates are shortlisted per position, not per slot: the position's
    top ``PER_POSITION_TOP_K`` by xP, plus the best ``AFFORDABLE_PER_SLOT``
    each of its slots can afford on a single swap. Every slot of a
    position gets the same in-players in the same order, which the
    bundle walk's same-position symmetry rule relies on.

    Bank and team-count constraints are otherwise NOT applied here.
    They're bundle-level concerns checked later, since a single
    expensive swap might be valid only in combination with a cheaper
    sell elsewhere in the same bundle.

    A kept player's slot gets no candidates, so no bundle sells him."""
    slots_by_position: dict[int, list[Player]] = defaultdict(list)
    for out_p in squad:
        slots_by_position[out_p.element_type].append(out_p)

    ranked_by_position: dict[int, list[Player]] = defaultdict(list)
    for in_p in candidate_pool:
        if in_p.id not in squad_ids and in_p.element_type in slots_by_position:
            ranked_by_position[in_p.element_type].append(in_p)

    shortlist_by_position: dict[int, list[Player]] = {}
    for position, ranked in ranked_by_position.items():
        ranked.sort(key=lambda p: (-horizon_xps.get(p.id, 0.0), p.id))
        shortlisted_ids = {p.id for p in ranked[:PER_POSITION_TOP_K]}
        for out_p in slots_by_position[position]:
            affordable = [p for p in ranked if p.now_cost - out_p.now_cost <= bank]
            shortlisted_ids.update(p.id for p in affordable[:AFFORDABLE_PER_SLOT])
        shortlist_by_position[position] = [p for p in ranked if p.id in shortlisted_ids]

    per_slot: list[list[TransferCandidate]] = []
    for out_p in squad:
        if out_p.id in kept_ids:
            per_slot.append([])
            continue
        out_xp = horizon_xps.get(out_p.id, 0.0)
        per_slot.append([
            TransferCandidate(
                out_player_id=out_p.id,
                in_player_id=in_p.id,
                delta_xp=horizon_xps.get(in_p.id, 0.0) - out_xp,
                cost_change=in_p.now_cost - out_p.now_cost,
            )
            for in_p in shortlist_by_position.get(out_p.element_type, [])
        ])
    return per_slot


def _move_combos_above_threshold(
    slot_options: list[list[TransferCandidate]],
    slot_positions: list[int],
    hit_cost: int,
    bank: int,
    current_threshold: Callable[[], float],
) -> Iterator[tuple[TransferCandidate, ...]]:
    """Depth-first walk of the cartesian product of ``slot_options``,
    yielding only combos whose net could still beat the top-N threshold.

    Each slot's options are sorted by delta desc, so at every depth the
    bound ``partial + this move + best of each remaining slot − hit`` only
    falls as we move down the list. The first option that can't beat the
    threshold ends that slot's loop — every later option is worse. The
    threshold is re-read on each check because the caller raises it as
    the heap fills.

    Slots of the same position share one candidate list (each is ranked
    by the in-player's xP minus a constant), so handing the same
    in-players to those slots in any order is the same bundle: same
    total delta, cost and team counts. Only the assignment whose
    in-player ids rise with slot order is walked. That also rules out
    picking one in-player twice, and it is what keeps 4- and 5-move
    searches tractable: k same-position slots would otherwise repeat
    every bundle k! times.

    Bundles the bank can't cover are cut as early as possible too: a
    branch ends once its spend so far plus the cheapest option of every
    remaining slot is over budget. Most upgrades cost money, so without
    this a weak squad on a small bank walks millions of unaffordable
    bundles before the threshold rises."""
    # previous_same_position[i] = the nearest earlier slot sharing slot
    # i's position, or None.
    previous_same_position: list[int | None] = []
    last_slot_by_position: dict[int, int] = {}
    for i, position in enumerate(slot_positions):
        previous_same_position.append(last_slot_by_position.get(position))
        last_slot_by_position[position] = i

    # best_remaining[i] = sum of the top move of every slot from i onward.
    best_remaining = [0.0] * (len(slot_options) + 1)
    for i in range(len(slot_options) - 1, -1, -1):
        best_remaining[i] = best_remaining[i + 1] + slot_options[i][0].delta_xp
    # cheapest_remaining[i] = the least every slot from i onward can cost.
    cheapest_remaining = [0] * (len(slot_options) + 1)
    for i in range(len(slot_options) - 1, -1, -1):
        cheapest_remaining[i] = cheapest_remaining[i + 1] + min(
            move.cost_change for move in slot_options[i]
        )

    chosen: list[TransferCandidate] = []

    def walk(
        depth: int, partial: float, spent: int
    ) -> Iterator[tuple[TransferCandidate, ...]]:
        if depth == len(slot_options):
            yield tuple(chosen)
            return
        for move in slot_options[depth]:
            bound = partial + move.delta_xp + best_remaining[depth + 1] - hit_cost
            if bound <= current_threshold():
                break
            previous = previous_same_position[depth]
            if previous is not None and move.in_player_id <= chosen[previous].in_player_id:
                continue
            if spent + move.cost_change + cheapest_remaining[depth + 1] > bank:
                continue
            chosen.append(move)
            yield from walk(
                depth + 1, partial + move.delta_xp, spent + move.cost_change
            )
            chosen.pop()

    yield from walk(0, 0.0, 0)


def suggest_transfer_bundles(
    squad: list[Player],
    bank: int,
    candidate_pool: Iterable[Player],
    horizon_xps: dict[int, float],
    free_transfers: int,
    max_transfers: int,
    top_n: int,
    kept_ids: Collection[int] = frozenset(),
) -> list[TransferBundle]:
    """Generate, filter, and rank multi-transfer bundles by net delta-xp.

    For each bundle size 1..``max_transfers``: enumerate every combination
    of squad slots, then for each slot pick from its shortlisted
    replacement candidates (cartesian product). Apply bundle-level
    constraints (combined budget, post-bundle team counts, no overlapping
    in-players). Score each valid bundle by gross delta-xp minus the FT-aware
    hit cost; rank descending.

    The shortlist (top ``PER_POSITION_TOP_K`` by xP plus each slot's best
    ``AFFORDABLE_PER_SLOT`` single-swap upgrades) is the throttle that
    keeps this tractable. The optimal multi-move bundle almost always
    uses each slot's top few moves; widening K beyond ~25 rarely changes
    top-N output but multiplies work geometrically.

    ``max_transfers`` is clamped to ``MAX_BUNDLE_SIZE``.

    ``kept_ids`` are squad players never to sell. They belong in ``squad``
    all the same: they still count toward the 3-per-team rule and can't be
    bought again.

    Tiebreaker by num_transfers ascending (prefer fewer moves at equal
    net) and by player_id sequence (stable across runs).
    """
    if max_transfers < 1:
        return []
    capped_max = min(max_transfers, MAX_BUNDLE_SIZE)
    pool = list(candidate_pool)

    squad_ids = {p.id for p in squad}
    counts = team_counts(squad)
    per_slot_moves = _per_slot_candidate_moves(
        squad=squad,
        candidate_pool=pool,
        squad_ids=squad_ids,
        horizon_xps=horizon_xps,
        bank=bank,
        kept_ids=kept_ids,
    )

    # Lookup for is_valid_bundle's team-count simulation. Includes both
    # squad and pool members so any move's player resolves.
    player_by_id: dict[int, Player] = {p.id: p for p in squad}
    for p in pool:
        player_by_id[p.id] = p

    # Branch-and-bound + heap-based top-N. Without pruning, max_transfers=3
    # explores ~7M (15C3 × 25^3) combinations and times the Lambda out;
    # max_transfers=5 would be ~29B (15C5 × 25^5).
    # Two prunes: the slot-subset bound below skips whole subsets, and
    # _move_combos_above_threshold cuts each subset's product short once
    # the remaining moves can't reach the top N. That walk also yields each
    # bundle once, rather than once per ordering of its same-position moves.
    #
    # heap entries: (delta_xp_net, counter, bundle). The min-heap's root
    # is the *worst* bundle currently in the top-N; once the heap is full
    # we replace the root only when a new bundle beats it. ``counter``
    # is a unique tiebreaker so the heap never has to compare TransferBundle
    # objects (which aren't ordered).
    heap: list[tuple[float, int, TransferBundle]] = []
    counter = 0
    threshold = float("-inf")

    for size in range(1, capped_max + 1):
        hit_cost = max(0, size - free_transfers) * HIT_COST_POINTS
        for slot_indices in combinations(range(len(squad)), size):
            slot_options = [per_slot_moves[i] for i in slot_indices]
            if any(not opts for opts in slot_options):
                continue
            # Each slot's candidates are sorted by delta desc, so opts[0] is each
            # slot's best move. The sum is an upper bound on any bundle
            # we could build from this slot subset (constraints can only
            # lower it). If even that ceiling can't beat the current
            # top-N threshold, skip the entire cartesian product.
            max_gross = sum(opts[0].delta_xp for opts in slot_options)
            if max_gross - hit_cost <= threshold:
                continue
            slot_positions = [squad[i].element_type for i in slot_indices]
            for move_combo in _move_combos_above_threshold(
                slot_options, slot_positions, hit_cost, bank, lambda: threshold
            ):
                if not is_valid_bundle(move_combo, counts, bank, player_by_id):
                    continue
                net = sum(m.delta_xp for m in move_combo) - hit_cost
                bundle = TransferBundle(
                    moves=move_combo,
                    hit_cost=hit_cost,
                    delta_xp_net=net,
                )
                if len(heap) < top_n:
                    heapq.heappush(heap, (net, counter, bundle))
                    if len(heap) == top_n:
                        threshold = heap[0][0]
                elif net > threshold:
                    heapq.heappushpop(heap, (net, counter, bundle))
                    threshold = heap[0][0]
                counter += 1

    bundles = [b for _, _, b in heap]
    bundles.sort(
        key=lambda b: (
            -b.delta_xp_net,
            b.num_transfers,
            tuple((m.out_player_id, m.in_player_id) for m in b.moves),
        )
    )
    return bundles
