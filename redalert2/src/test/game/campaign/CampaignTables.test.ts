import { describe, expect, test } from "bun:test";
import { CampaignTables, loadCampaignTables } from "@/game/campaign/CampaignTables";
import { CampaignProgress } from "@/game/campaign/CampaignProgress";
import { IniFile } from "@/data/IniFile";
import { stepTeamScript, TeamScriptState, TeamStepKind, teamScriptAction } from "@/game/campaign/MapTeamScript";
import { buildCampaignRoster, readCampaignHouses, resolveCampaignCountry } from "@/game/campaign/CampaignSetup";
import { SideType } from "@/game/SideType";

const battle = new IniFile(`
[Battles]
1=ALL1
2=SOV1

[ALL1]
Scenario=ALL01t.MAP
Description=DESC:ALL1
FinalMovie=A01_f00e
CD=1

[SOV1]
Scenario=SOV01t.MAP
Description=DESC:SOV1
`);

const mission = new IniFile(`
[ALL01T.MAP]
UIName=NAME:ALL01
Briefing=Brief:ALL01
LSLoadBriefing=Load:ALL01
LSLoadMessage=LoadMsg:ALL01

[ALL02T.MAP]
UIName=NAME:ALL02
Briefing=Brief:ALL02
`);

const mapsel = new IniFile(`
[GDI]
1=ALL01
2=ALL02

[Nod]
1=SOV01

[ALL01]
Scenario=ALL01t.MAP
2=ALL02

[ALL02]
Scenario=ALL02t.MAP

[SOV01]
Scenario=SOV01t.MAP
`);

describe("CampaignTables", () => {
    test("lists sides, missions and mission text in stage order", () => {
        const tables = CampaignTables.fromInis(battle, mission, mapsel);
        expect(tables.getSideIds()).toEqual(["GDI", "Nod"]);
        const allied = tables.getMissions("GDI");
        expect(allied.map((m) => m.scenario)).toEqual(["ALL01t.MAP", "ALL02t.MAP"]);
        expect(allied[0].uiName).toBe("NAME:ALL01");
        expect(allied[0].briefing).toBe("Brief:ALL01");
        expect(allied[1].uiName).toBe("NAME:ALL02");
        expect(tables.getSideLabel("GDI")).toBe("Allied");
        expect(tables.getSideLabel("Nod")).toBe("Soviet");
    });

    test("follows the mapsel stage chain for the next scenario", () => {
        const tables = CampaignTables.fromInis(battle, mission, mapsel);
        expect(tables.nextScenario("GDI", "ALL01t.MAP")).toBe("ALL02t.MAP");
        expect(tables.nextScenario("GDI", "all02t.map")).toBeUndefined();
        expect(tables.nextScenario("Nod", "SOV01t.MAP")).toBeUndefined();
    });

    test("reads battle entries", () => {
        const tables = CampaignTables.fromInis(battle, mission, mapsel);
        const entries = tables.getBattleEntries();
        expect(entries.map((e) => [e.id, e.scenario, e.debugOnly])).toEqual([
            ["ALL1", "ALL01t.MAP", false],
            ["SOV1", "SOV01t.MAP", false],
        ]);
    });

    test("loads from a VFS and fails soft when the tables are missing", async () => {
        const files: Record<string, string> = {
            "battle.ini": "[Battles]\n1=ALL1\n[ALL1]\nScenario=ALL01t.MAP\n",
            "mapsel.ini": "[GDI]\n1=ALL01\n[ALL01]\nScenario=ALL01t.MAP\n",
        };
        const vfs = {
            fileExists: (name: string) => name in files,
            openFile: (name: string) => ({ readAsString: () => files[name] }),
        };
        const tables = await loadCampaignTables(vfs);
        expect(tables?.getMissions("GDI").map((m) => m.scenario)).toEqual(["ALL01t.MAP"]);
        expect(await loadCampaignTables({ fileExists: () => false, openFile: () => { throw new Error("x"); } })).toBeUndefined();
        expect(await loadCampaignTables(null)).toBeUndefined();
    });
});

describe("CampaignProgress", () => {
    function memoryPrefs() {
        const store = new Map<string, string>();
        return {
            getItem: (key: string) => store.get(key),
            setItem: (key: string, value: string) => { store.set(key, value); },
        };
    }

    test("unlocks the next mission only after the previous one is finished", () => {
        const progress = new CampaignProgress(memoryPrefs());
        const missions = [
            { stageName: "ALL01", scenario: "ALL01t.MAP" },
            { stageName: "ALL02", scenario: "ALL02t.MAP" },
            { stageName: "ALL03", scenario: "ALL03t.MAP" },
        ];
        expect(progress.isUnlocked("GDI", missions, 0)).toBe(true);
        expect(progress.isUnlocked("GDI", missions, 1)).toBe(false);
        progress.markCompleted("GDI", "ALL01t.MAP");
        expect(progress.isUnlocked("GDI", missions, 1)).toBe(true);
        expect(progress.getContinueIndex("GDI", missions)).toBe(1);
        progress.markCompleted("gdi", "all02t.map");
        expect(progress.isCompleted("GDI", "ALL02t.MAP")).toBe(true);
        expect(progress.getContinueIndex("Nod", missions)).toBe(0);
        progress.reset("GDI");
        expect(progress.getCompleted("GDI")).toEqual([]);
    });
});

describe("CampaignSetup", () => {
    const rules = {
        colors: new Map(Object.entries({ DarkBlue: {}, Red: {}, LightGrey: {} })),
        getCountry(id: string) {
            const countries: Record<string, any> = {
                Americans: { id: "Americans", side: SideType.GDI, multiplay: true },
                Russians: { id: "Russians", side: SideType.Nod, multiplay: true },
                Civilian: { id: "Civilian", side: SideType.Civilian, multiplay: false },
                // Map-added countries are in the rules list but are not playable.
                Player: { id: "Player", side: SideType.GDI, multiplay: false },
                BadGuy: { id: "BadGuy", side: SideType.Nod, multiplay: false },
            };
            const country = countries[[...Object.keys(countries)].find((name) => name.toLowerCase() === id.toLowerCase()) ?? ""];
            if (!country) {
                throw new Error("Unknown country " + id);
            }
            return country;
        },
        getNeutralCountry() {
            return { id: "Civilian", side: SideType.Civilian };
        },
    };

    const mapFile = new IniFile(`
[Basic]
Player=Player House

[Houses]
0=BadGuy House
1=Player House
2=Civ House

[BadGuy House]
Country=BadGuy
Color=Red
Credits=50
PlayerControl=no

[Player House]
Country=Player
Color=DarkBlue
Credits=100

[Civ House]
Country=Civilian

[BadGuy]
Side=Nod
ParentCountry=Russians

[Player]
Side=GDI
ParentCountry=Americans
`);

    test("reads houses with the player house first", () => {
        const houses = readCampaignHouses(mapFile);
        expect(houses.map((h) => h.name)).toEqual(["Player House", "BadGuy House", "Civ House"]);
        expect(houses[0]).toMatchObject({ country: "Player", color: "DarkBlue", credits: 10000, isPlayer: true });
        expect(houses[1]).toMatchObject({ country: "BadGuy", color: "Red", credits: 5000, isPlayer: false });
    });

    test("resolves map countries to rules countries of the same side", () => {
        const houses = readCampaignHouses(mapFile);
        expect(resolveCampaignCountry(rules, houses[0], mapFile)).toBe("Americans");
        expect(resolveCampaignCountry(rules, houses[1], mapFile)).toBe("Russians");
        expect(resolveCampaignCountry(rules, houses[2], mapFile)).toBe("Civilian");
    });

    test("ignores SOV01's ParentCountry when it is on the wrong side", () => {
        const sovMap = new IniFile(`
[Basic]
Player=Player House

[Houses]
0=Player House

[Player House]
Country=Player

[Player]
Side=Nod
ParentCountry=Americans
`);
        const houses = readCampaignHouses(sovMap);
        expect(resolveCampaignCountry(rules, houses[0], sovMap)).toBe("Russians");
    });

    test("builds the player roster", () => {
        const roster = buildCampaignRoster(mapFile, rules);
        expect(roster.map((p) => [p.name, p.countryId, p.colorName, p.isHuman, p.isAi])).toEqual([
            ["Player House", "Americans", "DarkBlue", true, false],
            ["BadGuy House", "Russians", "Red", false, true],
            ["Civ House", "Civilian", "LightGrey", false, true],
        ]);
    });
});

describe("MapTeamScript", () => {
    test("moves to a waypoint, then guards, then jumps", () => {
        const state: TeamScriptState = { pc: 0, issued: false };
        const actions = [
            { action: teamScriptAction.moveWaypoint, arg: 5 },
            { action: teamScriptAction.guard, arg: 2 },
            { action: teamScriptAction.jump, arg: 4 },
            { action: teamScriptAction.win, arg: 0 },
        ];
        let step = stepTeamScript(state, actions, { now: 0, arrived: false, hasMembers: true });
        expect(step.kind).toBe(TeamStepKind.Move);
        expect(step.fresh).toBe(true);
        expect(step.arg).toBe(5);
        step = stepTeamScript(state, actions, { now: 10, arrived: false, hasMembers: true });
        expect(step.kind).toBe(TeamStepKind.Move);
        expect(step.fresh).toBe(false);
        step = stepTeamScript(state, actions, { now: 20, arrived: true, hasMembers: true });
        expect(step.kind).toBe(TeamStepKind.Guard);
        step = stepTeamScript(state, actions, { now: 21, arrived: false, hasMembers: true });
        expect(step.kind).toBe(TeamStepKind.Guard);
        step = stepTeamScript(state, actions, { now: 20 + 30, arrived: false, hasMembers: true });
        expect(step.kind).toBe(TeamStepKind.None);
        expect(state.pc).toBe(3);
        step = stepTeamScript(state, actions, { now: 20 + 31, arrived: false, hasMembers: true });
        expect(step.kind).toBe(TeamStepKind.Win);
        expect(state.pc).toBe(4);
        step = stepTeamScript(state, actions, { now: 100, arrived: false, hasMembers: true });
        expect(step.kind).toBe(TeamStepKind.None);
    });

    test("stops when no member is alive", () => {
        const state: TeamScriptState = { pc: 0, issued: false };
        const actions = [{ action: teamScriptAction.win, arg: 0 }];
        expect(stepTeamScript(state, actions, { now: 0, arrived: false, hasMembers: false }).kind).toBe(TeamStepKind.None);
    });

    test("jump is one-based and skips unsupported actions", () => {
        const state: TeamScriptState = { pc: 0, issued: false };
        const actions = [
            { action: 99, arg: 0 },
            { action: teamScriptAction.jump, arg: 4 },
            { action: teamScriptAction.win, arg: 0 },
            { action: teamScriptAction.lose, arg: 0 },
        ];
        let step = stepTeamScript(state, actions, { now: 0, arrived: false, hasMembers: true });
        expect(step.kind).toBe(TeamStepKind.Skip);
        step = stepTeamScript(state, actions, { now: 1, arrived: false, hasMembers: true });
        expect(step.kind).toBe(TeamStepKind.None);
        expect(state.pc).toBe(3);
        step = stepTeamScript(state, actions, { now: 2, arrived: false, hasMembers: true });
        expect(step.kind).toBe(TeamStepKind.Lose);
    });
});
