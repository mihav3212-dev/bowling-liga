import { describe, expect, it } from "vitest";
import {
  FINAL_SCORE_HOLD_MS,
  buildLiveMatchView,
  pickLiveBoardMatch,
  withFinalScoreHold,
} from "./liveBoard";
import { emptyRounds } from "./pairings";
import type { LeagueState, Match, Player, Team } from "./types";

const teams: Team[] = [
  { id: "h", name: "Vardam" },
  { id: "a", name: "Parma" },
];

const players: Player[] = [
  { id: "p1", teamId: "h", firstName: "", surname: "", name: "M. Novak", gender: "M", bzsMember: false },
  { id: "p2", teamId: "h", firstName: "", surname: "", name: "J. Horvat", gender: "M", bzsMember: false },
  { id: "p3", teamId: "h", firstName: "", surname: "", name: "T. Kralj", gender: "M", bzsMember: false },
  { id: "p4", teamId: "h", firstName: "", surname: "", name: "S. Breznik", gender: "M", bzsMember: false },
  { id: "p5", teamId: "a", firstName: "", surname: "", name: "A. Kovač", gender: "M", bzsMember: false },
  { id: "p6", teamId: "a", firstName: "", surname: "", name: "P. Zupan", gender: "M", bzsMember: false },
  { id: "p7", teamId: "a", firstName: "", surname: "", name: "L. Vidmar", gender: "M", bzsMember: false },
  { id: "p8", teamId: "a", firstName: "", surname: "", name: "M. Hribar", gender: "M", bzsMember: false },
];

function matchAt(startsAt: string, patch?: Partial<Match>): Match {
  const home = ["p1", "p2", "p3", "p4"];
  const away = ["p5", "p6", "p7", "p8"];
  return {
    id: "m1",
    round: 3,
    homeTeamId: "h",
    awayTeamId: "a",
    startsAt,
    homeStarters: home,
    awayStarters: away,
    homeBench: [],
    awayBench: [],
    rounds: emptyRounds(home, away),
    status: "scheduled",
    ...patch,
  };
}

describe("pickLiveBoardMatch", () => {
  it("picks match in current slot", () => {
    const start = "2026-10-13T17:00:00.000Z";
    const now = new Date("2026-10-13T17:30:00.000Z").getTime();
    const pick = pickLiveBoardMatch([matchAt(start)], players, now);
    expect(pick.status).toBe("live");
    if (pick.status !== "idle") expect(pick.match.id).toBe("m1");
  });

  it("stays idle before the first match instead of showing an empty one", () => {
    const start = "2026-10-13T19:00:00.000Z";
    const now = new Date("2026-10-13T17:00:00.000Z").getTime();
    const pick = pickLiveBoardMatch([matchAt(start)], players, now);
    expect(pick.status).toBe("idle");
  });

  it("keeps the finished match on TV until the next slot is live", () => {
    const done = matchAt("2026-10-13T17:00:00.000Z", { id: "done", status: "done" });
    done.rounds = done.rounds.map((round) => ({
      games: round.games.map((g) => ({ ...g, homePins: 180, awayPins: 160 })),
    }));
    const upcoming = matchAt("2026-10-13T19:00:00.000Z", { id: "later" });
    const gap = new Date("2026-10-13T18:45:00.000Z").getTime();
    const pick = pickLiveBoardMatch([done, upcoming], players, gap);
    expect(pick.status).toBe("live");
    if (pick.status !== "idle") expect(pick.match.id).toBe("done");

    const slot = new Date("2026-10-13T19:10:00.000Z").getTime();
    const next = pickLiveBoardMatch([done, upcoming], players, slot);
    expect(next.status).toBe("live");
    if (next.status !== "idle") expect(next.match.id).toBe("later");
  });

  it("is idle when nothing scheduled", () => {
    const pick = pickLiveBoardMatch([], players, Date.now());
    expect(pick.status).toBe("idle");
  });

  it("prefers admin liveOnTv before the scheduled slot", () => {
    const early = matchAt("2026-10-13T19:00:00.000Z", { id: "early", liveOnTv: true });
    const now = new Date("2026-10-13T17:00:00.000Z").getTime();
    const pick = pickLiveBoardMatch([early], players, now);
    expect(pick.status).toBe("live");
    if (pick.status !== "idle") expect(pick.match.id).toBe("early");
  });

  it("keeps liveOnTv match on TV past its 90-minute slot", () => {
    const late = matchAt("2026-10-13T17:00:00.000Z", { id: "late", liveOnTv: true });
    const next = matchAt("2026-10-13T18:30:00.000Z", { id: "next-slot" });
    const now = new Date("2026-10-13T18:45:00.000Z").getTime();
    const pick = pickLiveBoardMatch([late, next], players, now);
    expect(pick.status).toBe("live");
    if (pick.status !== "idle") expect(pick.match.id).toBe("late");
  });

  it("keeps the incomplete match until it finishes before showing another in the same slot", () => {
    const start = "2026-10-13T17:00:00.000Z";
    const now = new Date("2026-10-13T17:30:00.000Z").getTime();
    const done = matchAt(start, { id: "done", status: "done" });
    // Fill all pins so matchTotals.complete is true.
    done.rounds = done.rounds.map((round) => ({
      games: round.games.map((g) => ({ ...g, homePins: 180, awayPins: 160 })),
    }));
    const open = matchAt(start, { id: "open" });
    const pick = pickLiveBoardMatch([done, open], players, now);
    expect(pick.status).toBe("live");
    if (pick.status !== "idle") expect(pick.match.id).toBe("open");
  });

  it("holds the just-finished match so final points stay on TV before switching", () => {
    const start = "2026-10-13T17:00:00.000Z";
    const now = new Date("2026-10-13T17:30:00.000Z").getTime();
    const done = matchAt(start, { id: "done", status: "done" });
    done.rounds = done.rounds.map((round) => ({
      games: round.games.map((g) => ({ ...g, homePins: 180, awayPins: 160 })),
    }));
    const open = matchAt(start, { id: "open" });
    const base = pickLiveBoardMatch([done, open], players, now);
    expect(base.status).toBe("live");
    if (base.status !== "idle") expect(base.match.id).toBe("open");

    const held = withFinalScoreHold(base, [done, open], players, now, null, "done");
    expect(held.pick.status).toBe("live");
    if (held.pick.status !== "idle") expect(held.pick.match.id).toBe("done");
    expect(held.hold?.matchId).toBe("done");
    expect(held.hold?.until).toBe(now + FINAL_SCORE_HOLD_MS);

    const after = withFinalScoreHold(
      base,
      [done, open],
      players,
      now + FINAL_SCORE_HOLD_MS,
      held.hold,
      "done",
    );
    expect(after.pick.status).toBe("live");
    if (after.pick.status !== "idle") expect(after.pick.match.id).toBe("open");
    expect(after.hold).toBeNull();
  });

  it("switches as soon as the next slot starts instead of holding the finished match", () => {
    const done = matchAt("2026-10-13T17:00:00.000Z", { id: "done", status: "done" });
    done.rounds = done.rounds.map((round) => ({
      games: round.games.map((g) => ({ ...g, homePins: 180, awayPins: 160 })),
    }));
    const later = matchAt("2026-10-13T19:00:00.000Z", { id: "later" });
    const now = new Date("2026-10-13T19:05:00.000Z").getTime();
    const base = pickLiveBoardMatch([done, later], players, now);
    const held = withFinalScoreHold(base, [done, later], players, now, null, "done");
    expect(held.pick.status).toBe("live");
    if (held.pick.status !== "idle") expect(held.pick.match.id).toBe("later");
    expect(held.hold).toBeNull();
  });
});

describe("buildLiveMatchView", () => {
  it("maps team names and empty pins", () => {
    const m = matchAt("2026-10-13T17:00:00.000Z");
    const state: LeagueState = { teams, players, matches: [m] };
    const view = buildLiveMatchView(state, m);
    expect(view.homeName).toBe("Vardam");
    expect(view.awayName).toBe("Parma");
    expect(view.complete).toBe(false);
    expect(view.homeMatch).toBeNull();
    expect(view.roundSummaries).toHaveLength(4);
    expect(view.roundSummaries[0]?.duels[0]?.homeName).toBe("NOVAK M.");
    expect(view.roundSummaries[0]?.duels[0]?.homeFirstName).toBe("M.");
    expect(view.roundSummaries[0]?.duels[0]?.homeSurname).toBe("NOVAK");
  });

  it("keeps first-round pairings for forced live before kickoff", () => {
    const early = matchAt("2026-10-13T19:00:00.000Z", { id: "early", liveOnTv: true });
    const view = buildLiveMatchView({ teams, players, matches: [early] }, early);
    expect(view.roundSummaries[0]?.duels).toHaveLength(4);
    expect(view.roundSummaries[0]?.duels.map((d) => d.homeName)).toEqual([
      "NOVAK M.",
      "HORVAT J.",
      "KRALJ T.",
      "BREZNIK S.",
    ]);
  });

  it("drops all duel rows when player ids were blanked (masked pre-kickoff)", () => {
    const blanked = matchAt("2026-10-13T19:00:00.000Z", {
      homeStarters: ["", "", "", ""],
      awayStarters: ["", "", "", ""],
      rounds: emptyRounds(["", "", "", ""], ["", "", "", ""]),
    });
    const view = buildLiveMatchView({ teams, players, matches: [blanked] }, blanked);
    expect(view.roundSummaries[0]?.duels).toEqual([]);
  });

  it("shows duel pins with +8 / −8 applied", () => {
    const roster: Player[] = [
      { id: "p1", teamId: "h", firstName: "", surname: "", name: "A. Ženska", gender: "F", bzsMember: false },
      { id: "p2", teamId: "h", firstName: "", surname: "", name: "B. BZS", gender: "M", bzsMember: true },
      { id: "p3", teamId: "h", firstName: "", surname: "", name: "C. Navadni", gender: "M", bzsMember: false },
      { id: "p4", teamId: "h", firstName: "", surname: "", name: "D. Navadni", gender: "M", bzsMember: false },
      { id: "p5", teamId: "a", firstName: "", surname: "", name: "E. Navadni", gender: "M", bzsMember: false },
      { id: "p6", teamId: "a", firstName: "", surname: "", name: "F. Navadni", gender: "M", bzsMember: false },
      { id: "p7", teamId: "a", firstName: "", surname: "", name: "G. Navadni", gender: "M", bzsMember: false },
      { id: "p8", teamId: "a", firstName: "", surname: "", name: "H. Navadni", gender: "M", bzsMember: false },
    ];
    const m = matchAt("2026-10-13T17:00:00.000Z");
    m.rounds[0]!.games[0] = {
      ...m.rounds[0]!.games[0]!,
      homePlayerId: "p1",
      awayPlayerId: "p5",
      homePins: 180,
      awayPins: 180,
    };
    m.rounds[0]!.games[1] = {
      ...m.rounds[0]!.games[1]!,
      homePlayerId: "p2",
      awayPlayerId: "p6",
      homePins: 180,
      awayPins: 180,
    };
    const view = buildLiveMatchView({ teams, players: roster, matches: [m] }, m);
    const d0 = view.roundSummaries[0]?.duels[0];
    const d1 = view.roundSummaries[0]?.duels[1];
    expect(d0?.homePins).toBe(188); // +8
    expect(d0?.awayPins).toBe(180);
    expect(d1?.homePins).toBe(172); // −8
    expect(d1?.awayPins).toBe(180);
  });
});
