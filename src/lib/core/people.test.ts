import { describe, expect, test } from "vitest";
import {
  activeTeams,
  byTeamName,
  initialsFor,
  type PersonTeam,
} from "./people";

const team = (name: string, deactivated = false): PersonTeam => ({
  id: name,
  name,
  deactivated,
});

describe("byTeamName", () => {
  test("orders French names with their accents", () => {
    expect(
      byTeamName([team("Poussines"), team("Étoiles"), team("Benjamins")]).map(
        ({ name }) => name,
      ),
    ).toEqual(["Benjamins", "Étoiles", "Poussines"]);
  });

  test("leaves the rows it was given alone", () => {
    const teams = [team("Poussines"), team("Benjamins")];
    byTeamName(teams);
    expect(teams.map(({ name }) => name)).toEqual(["Poussines", "Benjamins"]);
  });
});

describe("activeTeams", () => {
  test("keeps the active teams, in the order it read them", () => {
    expect(
      activeTeams([team("Poussines"), team("Minimes", true)]).map(
        ({ name }) => name,
      ),
    ).toEqual(["Poussines"]);
  });

  test("has nothing to show for no active team", () => {
    expect(activeTeams([])).toEqual([]);
    expect(activeTeams([team("Minimes", true)])).toEqual([]);
  });
});

describe("initialsFor", () => {
  test("takes the first letter of the first two words", () => {
    expect(initialsFor("Camille Exemple")).toBe("CE");
    expect(initialsFor("  dominique   exemple ")).toBe("DE");
  });

  test("handles one word, accents and repeated spaces", () => {
    expect(initialsFor("Élodie")).toBe("É");
    expect(initialsFor("Noa")).toBe("N");
    expect(initialsFor("")).toBe("");
  });
});
