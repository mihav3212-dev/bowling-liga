import { describe, expect, it } from "vitest";
import {
  bestMatchStandings,
  computePlayerStandings,
  computeStandings,
  keptMatchCount,
  playerRoundCell,
  qualifiedPlayerRows,
  requiredQualifyGames,
  scheduledTeamRounds,
  shouldSplitPlayerStandings,
  splitPlayerStandingsByQualify,
  stateThroughRound,
  teamCompletedGameCounts,
} from "./standings";
import type { LeagueState, Match, Player, Team } from "./types";

function team(id: string, name = id): Team {
  return { id, name };
}

function player(id: string, teamId: string): Player {
  return { id, teamId, firstName: "", surname: "", name: id, gender: "M", bzsMember: false };
}

/** Polna 4×4 tekma z enakimi keglji na vseh stezah → zmagovalec ima 2:0. */
function sweepMatch(
  id: string,
  homeTeamId: string,
  awayTeamId: string,
  homePlayerId: string,
  awayPlayerId: string,
  homePins: number,
  awayPins: number,
  round = 1,
): Match {
  const games = Array.from({ length: 16 }, (_, i) => ({
    homePlayerId,
    awayPlayerId,
    lane: (i % 4) + 1,
    homePins,
    awayPins,
  }));
  const rounds = [0, 1, 2, 3].map((r) => ({
    games: games.slice(r * 4, r * 4 + 4),
  }));
  return {
    id,
    round,
    homeTeamId,
    awayTeamId,
    homeStarters: [homePlayerId, homePlayerId, homePlayerId, homePlayerId],
    awayStarters: [awayPlayerId, awayPlayerId, awayPlayerId, awayPlayerId],
    homeBench: [],
    awayBench: [],
    rounds,
    status: "done",
  };
}

/**
 * Realistična 4×4: vsak starter igra svojo stezo v vseh 4 krogih (= 4 igre).
 * homeIds/awayIds morata imeti po 4 igralce.
 */
function lineupMatch(
  id: string,
  homeTeamId: string,
  awayTeamId: string,
  homeIds: [string, string, string, string],
  awayIds: [string, string, string, string],
  homePins: number,
  awayPins: number,
  round = 1,
): Match {
  const rounds = [0, 1, 2, 3].map(() => ({
    games: [0, 1, 2, 3].map((lane) => ({
      homePlayerId: homeIds[lane],
      awayPlayerId: awayIds[lane],
      lane: lane + 1,
      homePins,
      awayPins,
    })),
  }));
  return {
    id,
    round,
    homeTeamId,
    awayTeamId,
    homeStarters: [...homeIds],
    awayStarters: [...awayIds],
    homeBench: [],
    awayBench: [],
    rounds,
    status: "done",
  };
}

function state(teams: Team[], players: Player[], matches: Match[]): LeagueState {
  return { teams, players, matches };
}

describe("lestvica ekip — razvrstitev", () => {
  it("razvrsti po zmagovalnih točkah", () => {
    const teams = [team("a", "A"), team("b", "B"), team("c", "C")];
    const players = [player("pa", "a"), player("pb", "b"), player("pc", "c")];
    const matches = [
      sweepMatch("m1", "a", "b", "pa", "pb", 150, 100),
      sweepMatch("m2", "a", "c", "pa", "pc", 150, 100, 2),
      sweepMatch("m3", "b", "c", "pb", "pc", 150, 100, 3),
    ];
    const rows = computeStandings(state(teams, players, matches));
    expect(rows.map((r) => r.team.id)).toEqual(["a", "b", "c"]);
    expect(rows.map((r) => r.big)).toEqual([4, 2, 0]);
  });

  it("ob enakih zmagovalnih točkah odloči medsebojno srečanje", () => {
    const teams = [team("a", "A"), team("b", "B"), team("c", "C"), team("d", "D")];
    const players = [
      player("pa", "a"),
      player("pb", "b"),
      player("pc", "c"),
      player("pd", "d"),
    ];
    // A in B imata po 2 točki; A je premagala B, B ima sicer več velikih/kegljev proti D
    const matches = [
      sweepMatch("ab", "a", "b", "pa", "pb", 120, 100), // A 2, B 0
      sweepMatch("ac", "a", "c", "pa", "pc", 100, 150, 2), // C 2, A 0 → A = 2
      sweepMatch("bd", "b", "d", "pb", "pd", 200, 100, 3), // B 2, D 0 → B = 2, več velikih
    ];
    const rows = computeStandings(state(teams, players, matches));
    const a = rows.find((r) => r.team.id === "a")!;
    const b = rows.find((r) => r.team.id === "b")!;
    expect(a.big).toBe(2);
    expect(b.big).toBe(2);
    // B ima več kegljev (in vsaj enako velikih), a A je višje zaradi medsebojnega
    expect(b.pins).toBeGreaterThan(a.pins);
    expect(rows.indexOf(a)).toBeLessThan(rows.indexOf(b));
  });

  it("brez medsebojnega razvrsti po velikih, potem kegljih", () => {
    const teams = [team("a", "A"), team("b", "B"), team("c", "C")];
    const players = [player("pa", "a"), player("pb", "b"), player("pc", "c")];
    // A in B nista igrali; obe zmagata proti C z različnimi razlikami
    const matches = [
      sweepMatch("ac", "a", "c", "pa", "pc", 180, 100),
      sweepMatch("bc", "b", "c", "pb", "pc", 140, 100, 2),
    ];
    const rows = computeStandings(state(teams, players, matches));
    expect(rows[0].team.id).toBe("a");
    expect(rows[1].team.id).toBe("b");
    expect(rows[0].big).toBe(rows[1].big);
    expect(rows[0].velike).toBeGreaterThanOrEqual(rows[1].velike);
  });
});

describe("lestvica igralcev — 70 % iger", () => {
  it("zahteva ceil(70 %) priložnosti (tekme × 4)", () => {
    expect(requiredQualifyGames(0)).toBe(0);
    expect(requiredQualifyGames(10)).toBe(7);
    // 5 tekem × 4 = 20 → 70 % = 14
    expect(requiredQualifyGames(20)).toBe(14);
    expect(requiredQualifyGames(1)).toBe(1);
  });

  it("pred polovico sezone ne loči lestvic", () => {
    const teams = [team("a", "A"), team("b", "B")];
    const players = [player("pa", "a"), player("pb", "b")];
    // 13 krogov v razporedu, zaključena samo 3 → pod 50 %
    const matches = Array.from({ length: 13 }, (_, i) =>
      sweepMatch(`m${i + 1}`, "a", "b", "pa", "pb", 150, 100, i + 1),
    ).map((m, i) => (i < 3 ? m : { ...m, rounds: [], status: "scheduled" as const }));
    const s = state(teams, players, matches);
    expect(shouldSplitPlayerStandings(s)).toBe(false);
    const split = splitPlayerStandingsByQualify(s, computePlayerStandings(s));
    expect(split.split).toBe(false);
    expect(split.rest).toEqual([]);
  });

  it("po polovici sezone loči ≥ 70 % in preostale (5 tekem → treba 14 od 20)", () => {
    const teams = [team("a", "A"), team("b", "B")];
    const players = [
      player("a1", "a"),
      player("a2", "a"),
      player("a3", "a"),
      player("a4", "a"),
      player("b1", "b"),
      player("b2", "b"),
      player("b3", "b"),
      player("b4", "b"),
      // pa igra samo 2 tekmi, pa2 samo 3 — ostale zapolni a1–a4
      player("pa", "a"),
      player("pa2", "a"),
    ];
    // 10 krogov; 5 zaključenih. Vsak starter = 4 igre/tekmo.
    // pa v 2 tekmah (8 iger), pa2 v 3 (12), b1 v vseh 5 (20).
    const matches = Array.from({ length: 10 }, (_, i) => {
      const round = i + 1;
      const homeLane1 = i < 2 ? "pa" : i < 5 ? "pa2" : "a1";
      const m = lineupMatch(
        `m${round}`,
        "a",
        "b",
        [homeLane1, "a2", "a3", "a4"],
        ["b1", "b2", "b3", "b4"],
        160,
        100,
        round,
      );
      if (i >= 5) return { ...m, rounds: [], status: "scheduled" as const };
      return m;
    });
    const s = state(teams, players, matches);
    expect(shouldSplitPlayerStandings(s)).toBe(true);
    // 5 × 4 = 20 → treba 14. pa=8, pa2=12 → rest; b1=20 → qualified
    expect(teamCompletedGameCounts(s).get("a")).toBe(20);
    expect(teamCompletedGameCounts(s).get("b")).toBe(20);
    const rows = computePlayerStandings(s);
    expect(rows.find((r) => r.player.id === "pa")?.games).toBe(8);
    expect(rows.find((r) => r.player.id === "pa2")?.games).toBe(12);
    expect(rows.find((r) => r.player.id === "b1")?.games).toBe(20);
    const split = splitPlayerStandingsByQualify(s, rows);
    expect(split.split).toBe(true);
    expect(split.qualified.map((r) => r.player.id).sort()).toEqual([
      "a2",
      "a3",
      "a4",
      "b1",
      "b2",
      "b3",
      "b4",
    ]);
    expect(split.rest.map((r) => r.player.id).sort()).toEqual(["pa", "pa2"]);
  });

  it("1–2 igri na tekmo ne dosežeta 70 % (5 tekem → treba 14)", () => {
    const teams = [team("a", "A"), team("b", "B")];
    const players = [
      player("pa", "a"),
      player("a2", "a"),
      player("a3", "a"),
      player("a4", "a"),
      player("b1", "b"),
      player("b2", "b"),
      player("b3", "b"),
      player("b4", "b"),
    ];
    // 5 zaključenih: pa igra samo 2 od 4 krogov na stezi 1, a2 zapolni kroge 3–4.
    const matches = Array.from({ length: 10 }, (_, i) => {
      const round = i + 1;
      const base = lineupMatch(
        `m${round}`,
        "a",
        "b",
        ["a2", "a2", "a3", "a4"],
        ["b1", "b2", "b3", "b4"],
        160,
        100,
        round,
      );
      if (i >= 5) return { ...base, rounds: [], status: "scheduled" as const };
      return {
        ...base,
        homeStarters: ["pa", "a2", "a3", "a4"],
        rounds: base.rounds.map((matchRound, ri) => ({
          games: matchRound.games.map((game, gi) =>
            gi === 0
              ? { ...game, homePlayerId: ri < 2 ? "pa" : "a2" }
              : game,
          ),
        })),
      };
    });
    const s = state(teams, players, matches);
    const rows = computePlayerStandings(s);
    const pa = rows.find((r) => r.player.id === "pa")!;
    const b1 = rows.find((r) => r.player.id === "b1")!;
    // 5 × 2 = 10 iger (< 14); polni starter = 20
    expect(pa.games).toBe(10);
    expect(b1.games).toBe(20);
    expect(teamCompletedGameCounts(s).get("a")).toBe(20);
    const split = splitPlayerStandingsByQualify(s, rows);
    expect(split.qualified.map((r) => r.player.id)).toContain("b1");
    expect(split.rest.map((r) => r.player.id)).toContain("pa");
  });
});

describe("lestvica igralcev — 60 % najboljših tekem", () => {
  it("obdrži najbližjih 60 % tekem, vsaj eno", () => {
    expect(keptMatchCount(0)).toBe(0);
    expect(keptMatchCount(1)).toBe(1);
    expect(keptMatchCount(2)).toBe(1);
    expect(keptMatchCount(3)).toBe(2);
    expect(keptMatchCount(5)).toBe(3);
    expect(keptMatchCount(10)).toBe(6);
  });

  it("iz povprečja vrže najšibkejšo tekmo", () => {
    const teams = [team("a", "A"), team("b", "B")];
    const players = [player("pa", "a"), player("pb", "b")];
    const pins = [100, 200, 50];
    const matches = pins.map((homePins, i) =>
      sweepMatch(`m${i + 1}`, "a", "b", "pa", "pb", homePins, 80, i + 1),
    );
    const s = state(teams, players, matches);
    const rows = computePlayerStandings(s);
    const qualified = qualifiedPlayerRows(s, rows);
    expect(qualified.map((row) => row.player.id)).toEqual(["pa", "pb"]);
    const best = bestMatchStandings(qualified);
    const pa = best.find((row) => row.player.id === "pa");
    // 3 tekme → ostaneta 2 najboljši (200 in 100), 50 izpade
    expect(pa?.droppedRounds).toEqual([2]);
    expect(pa?.games).toBe(32);
    expect(pa?.pins).toBe(200 * 16 + 100 * 16);
    expect(pa?.avg).toBe((200 * 16 + 100 * 16) / 32);
    expect(best[0].player.id).toBe("pa");
  });
});

describe("lestvica igralcev — kolo brez tekme", () => {
  it("prazno polje, če ekipa v kolu nima tekme", () => {
    const scheduled = scheduledTeamRounds([
      { round: 1, homeTeamId: "a", awayTeamId: "b" },
    ]);
    expect(scheduled.has("1:a")).toBe(true);
    expect(scheduled.has("1:c")).toBe(false);
    expect(playerRoundCell([], false)).toBe("");
    expect(playerRoundCell([], true)).toBe("—");
    expect(playerRoundCell([200, 180], true)).toBe("380");
  });
});

describe("stanje po izbranem kolu", () => {
  it("šteje samo tekme do tega kola", () => {
    const teams = [team("a", "A"), team("b", "B")];
    const players = [player("pa", "a"), player("pb", "b")];
    const matches = [
      sweepMatch("m1", "a", "b", "pa", "pb", 150, 100, 1),
      sweepMatch("m2", "a", "b", "pa", "pb", 180, 100, 2),
    ];
    const full = state(teams, players, matches);
    const afterFirst = stateThroughRound(full, 1);

    expect(afterFirst.matches.map((match) => match.round)).toEqual([1]);
    expect(computeStandings(afterFirst).find((row) => row.team.id === "a")?.played).toBe(1);
    expect(computeStandings(full).find((row) => row.team.id === "a")?.played).toBe(2);

    const early = computePlayerStandings(afterFirst).find((row) => row.player.id === "pa");
    const now = computePlayerStandings(full).find((row) => row.player.id === "pa");
    expect(early?.games).toBe(16);
    expect(now?.games).toBe(32);
    expect(early?.byRound).toHaveLength(1);
  });
});
