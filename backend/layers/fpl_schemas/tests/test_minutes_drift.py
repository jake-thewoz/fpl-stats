import pytest

from minutes_drift import minutes_drift


def test_next_week_is_unchanged():
    assert minutes_drift(0.95, 0) == 1.0
    assert minutes_drift(0.05, 0) == 1.0


def test_regular_fades_and_fringe_player_comes_back():
    assert minutes_drift(0.95, 4) < minutes_drift(0.95, 1) < 1.0
    assert minutes_drift(0.05, 4) > minutes_drift(0.05, 1) > 1.0


@pytest.mark.parametrize("play_rate", [-0.1, 0.0, 1.0, 1.2])
def test_play_rate_edges_stay_in_the_table(play_rate):
    assert minutes_drift(play_rate, 2) > 0


def test_weeks_beyond_the_fit_hold_the_last_one():
    assert minutes_drift(0.95, 9) == minutes_drift(0.95, 4)
