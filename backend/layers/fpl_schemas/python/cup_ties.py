"""Read a domestic cup's ties out of its Wikipedia season article.

FPL's API has no cup fixtures and the free football APIs don't cover the
English cups, so this parses the match templates (``{{Football box}}``)
that editors fill in as each round is drawn and played.
"""
from __future__ import annotations

import re
from collections.abc import Collection
from dataclasses import dataclass

TOP_TIER = 1

_HEADING = re.compile(r"^==(?!=)\s*(.*?)\s*==\s*$", re.MULTILINE)
_MATCH_TEMPLATE = re.compile(r"\{\{\s*football ?box(?: collapsible)?", re.IGNORECASE)
_LINK = re.compile(r"\[\[([^\]|]*)(?:\|([^\]]*))?\]\]")
_TIER = re.compile(r"\((\d+)\)")
_SCORE = re.compile(r"(\d+)\s*[–-]\s*(\d+)")
_CLUB_SUFFIX = re.compile(r"^A\.?F\.?C\.? | A?\.?F\.C\.$")

# Clubs whose FPL name isn't the start of their full name.
_FPL_NAMES = {
    "Manchester City": "Man City",
    "Manchester United": "Man Utd",
    "Nottingham Forest": "Nott'm Forest",
    "Sheffield United": "Sheffield Utd",
    "Tottenham Hotspur": "Spurs",
    "Wolverhampton Wanderers": "Wolves",
}


@dataclass(frozen=True)
class CupClub:
    name: str
    tier: int


@dataclass(frozen=True)
class CupTie:
    """One tie, home side of the (first) match first. Goals are summed
    over the legs played; ``winner`` is None until it's settled."""

    first: CupClub
    second: CupClub
    legs: int = 1
    legs_played: int = 0
    first_goals: int = 0
    second_goals: int = 0
    winner: CupClub | None = None


def parse_rounds(wikitext: str) -> dict[str, list[CupTie]]:
    """Every round's ties by lower-case section heading ("semi-finals").
    Two matches between the same clubs in a round are the legs of one tie.
    A match whose clubs aren't both known yet is left out."""
    parts = _HEADING.split(wikitext)
    rounds: dict[str, list[CupTie]] = {}
    for heading, body in zip(parts[1::2], parts[2::2]):
        by_clubs: dict[frozenset[CupClub], list[_Match]] = {}
        for template in _MATCH_TEMPLATE.split(body)[1:]:
            match = _parse_match(template)
            if match:
                by_clubs.setdefault(frozenset((match.home, match.away)), []).append(match)
        if by_clubs:
            rounds[heading.lower()] = [_tie(matches) for matches in by_clubs.values()]
    return rounds


def fpl_club_name(cup_name: str, fpl_names: Collection[str]) -> str | None:
    """The FPL name of a club Wikipedia calls ``cup_name``."""
    alias = _FPL_NAMES.get(cup_name)
    if alias in fpl_names:
        return alias
    return next(
        (name for name in fpl_names if cup_name == name or cup_name.startswith(f"{name} ")), None,
    )


@dataclass(frozen=True)
class _Match:
    home: CupClub
    away: CupClub
    score: tuple[int, int] | None
    penalties: tuple[int, int] | None


def _parse_match(template: str) -> _Match | None:
    home, away = _club(_field(template, "team1")), _club(_field(template, "team2"))
    if home is None or away is None or home == away:
        return None
    return _Match(home, away, _score(_field(template, "score")),
                  _score(_field(template, "penaltyscore")))


def _field(template: str, name: str) -> str:
    found = re.search(rf"\|[ \t]*{name}[ \t]*=([^\n]*)", template)
    return found.group(1) if found else ""


def _club(text: str) -> CupClub | None:
    link, tier = _LINK.search(text), _TIER.search(text)
    if not link or not tier:
        return None
    # The link's target, not its label: labels get shortened and styled.
    return CupClub(_CLUB_SUFFIX.sub("", link.group(1).strip()), int(tier.group(1)))


def _score(text: str) -> tuple[int, int] | None:
    found = _SCORE.search(text)
    return (int(found.group(1)), int(found.group(2))) if found else None


def _tie(matches: list[_Match]) -> CupTie:
    first, second = matches[0].home, matches[0].away
    first_goals = second_goals = legs_played = 0
    penalties = None
    for match in matches:
        if match.score is None:
            continue
        legs_played += 1
        swapped = match.home != first
        first_goals += match.score[swapped]
        second_goals += match.score[not swapped]
        if match.penalties:
            penalties = match.penalties[::-1] if swapped else match.penalties
    winner = None
    if legs_played == len(matches):
        decider = (first_goals, second_goals) if first_goals != second_goals else penalties
        if decider:
            winner = first if decider[0] > decider[1] else second
    return CupTie(first, second, legs=len(matches), legs_played=legs_played,
                  first_goals=first_goals, second_goals=second_goals, winner=winner)
