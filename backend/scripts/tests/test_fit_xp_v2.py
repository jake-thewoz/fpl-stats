from __future__ import annotations

from dataclasses import replace

import pytest

from fit_xp_v2 import parse_only, restrict_fit
from xp_v2 import load_default_coefficients


def test_parse_only_component_and_position() -> None:
    assert parse_only("cs:1, cs:2,concede") == {("cs", 1), ("cs", 2), ("concede", None)}


def test_parse_only_rejects_unknown_component() -> None:
    with pytest.raises(ValueError, match="Unknown component"):
        parse_only("clean_sheets")


def test_restrict_fit_takes_only_selected_weights() -> None:
    before = load_default_coefficients()
    after = replace(
        before,
        cs_w={pos: w + 1 for pos, w in before.cs_w.items()},
        concede_w={pos: w + 1 for pos, w in before.concede_w.items()},
        goals_w={pos: w + 1 for pos, w in before.goals_w.items()},
    )

    restricted = restrict_fit(before, after, {("cs", 2), ("concede", None)})

    assert restricted.cs_w[2] == after.cs_w[2]
    assert restricted.cs_w[1] == before.cs_w[1]
    assert restricted.cs_w[3] == before.cs_w[3]
    assert restricted.concede_w == after.concede_w
    assert restricted.goals_w == before.goals_w
    assert restricted.opp_strength_w_concede == before.opp_strength_w_concede
