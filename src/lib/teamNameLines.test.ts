import { describe, expect, it } from "vitest";
import { splitTeamNameLines } from "./teamNameLines";

describe("splitTeamNameLines", () => {
  it("keeps single-word names on one line", () => {
    expect(splitTeamNameLines("KLASMETAL")).toEqual(["KLASMETAL"]);
    expect(splitTeamNameLines("  SAUBERMACHER  ")).toEqual(["SAUBERMACHER"]);
    expect(splitTeamNameLines("")).toEqual([]);
  });

  it("splits two-word names at the space", () => {
    expect(splitTeamNameLines("PIVOVARNA VARDAM")).toEqual(["PIVOVARNA", "VARDAM"]);
    expect(splitTeamNameLines("BAR 10")).toEqual(["BAR", "10"]);
  });

  it("keeps connector phrases and trailing numbers together", () => {
    expect(splitTeamNameLines("N & N SAUNE 2")).toEqual(["N & N", "SAUNE 2"]);
    expect(splitTeamNameLines("N & N SAUNE 1")).toEqual(["N & N", "SAUNE 1"]);
    expect(splitTeamNameLines("N&N SAUNAS 2")).toEqual(["N&N", "SAUNAS 2"]);
    expect(splitTeamNameLines("N & N SAUNAS 2")).toEqual(["N & N", "SAUNAS 2"]);
  });

  it("balances three- and four-word team names into two lines", () => {
    expect(splitTeamNameLines("POŽARNI INŽINERING MURŠEC")).toEqual([
      "POŽARNI",
      "INŽINERING MURŠEC",
    ]);
    expect(splitTeamNameLines("BOWLING KLUB LENART 2")).toEqual([
      "BOWLING KLUB",
      "LENART 2",
    ]);
  });

  it("avoids leaving a short trailing number orphaned", () => {
    expect(splitTeamNameLines("ŠD LENART 2")).toEqual(["ŠD", "LENART 2"]);
    expect(splitTeamNameLines("LENART BOWLING 2")).toEqual(["LENART", "BOWLING 2"]);
  });
});
