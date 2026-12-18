import { IniFile } from '@/data/IniFile';

export interface CampaignStage {
    name: string;
    scenario: string;
    next: string[];
}

export interface CampaignMission {
    stageName: string;
    scenario: string;
    uiName?: string;
    briefing?: string;
    loadBriefing?: string;
    loadMessage?: string;
    background?: string;
}

export interface CampaignBattleEntry {
    id: string;
    scenario: string;
    description: string;
    finalMovie: string;
    debugOnly: boolean;
}

export interface CampaignVfs {
    fileExists(filename: string): boolean;
    openFile(filename: string): { readAsString(): string };
}

const sideLabels: Record<string, string> = {
    GDI: 'Allied',
    NOD: 'Soviet',
};

function readText(section: any, key: string, defaultValue: string = ''): string {
    if (!section) {
        return defaultValue;
    }
    const value = section.getString(key, defaultValue);
    return typeof value === 'string' ? value.trim() : defaultValue;
}

function isNumericKey(key: string): boolean {
    return /^\d+$/.test(key);
}

function sortedNumericKeys(section: any): string[] {
    return [...section.entries.keys()]
        .filter((key: string) => isNumericKey(key))
        .sort((a: string, b: string) => Number(a) - Number(b));
}

/**
 * Reads the RA2 campaign control tables (battle.ini / mission.ini / mapsel.ini).
 *
 * missionsel data: the side sections ([GDI] = Allied, [Nod] = Soviet) list the
 * stages of a campaign in order. Every stage section has Scenario= (the map
 * file) and numbered keys that name the next stage(s).
 */
export class CampaignTables {
    constructor(private battle: IniFile, private mission: IniFile, private mapsel: IniFile) { }

    static fromInis(battle: IniFile, mission: IniFile, mapsel: IniFile): CampaignTables {
        return new CampaignTables(battle, mission, mapsel);
    }

    getBattleEntries(): CampaignBattleEntry[] {
        const listSection = this.battle.getSection('Battles');
        if (!listSection) {
            return [];
        }
        const entries: CampaignBattleEntry[] = [];
        for (const rawId of sortedNumericKeys(listSection).map((key) => readText(listSection, key))) {
            if (!rawId) {
                continue;
            }
            const section = this.battle.getSection(rawId);
            if (!section) {
                continue;
            }
            entries.push({
                id: rawId,
                scenario: readText(section, 'Scenario'),
                description: readText(section, 'Description'),
                finalMovie: readText(section, 'FinalMovie'),
                debugOnly: this.readYes(section, 'DebugOnly'),
            });
        }
        return entries;
    }

    isStage(name: string): boolean {
        const section = this.mapsel.getSection(name);
        return Boolean(section && readText(section, 'Scenario'));
    }

    getSideIds(): string[] {
        return this.mapsel.getOrderedSections()
            .map((section: any) => section.name)
            .filter((name: string) => !this.isStage(name) && this.getStageNames(name).length > 0);
    }

    getSideLabel(side: string): string {
        return sideLabels[side.toUpperCase()] ?? side;
    }

    private getStageNames(side: string): string[] {
        const section = this.mapsel.getSection(side);
        if (!section) {
            return [];
        }
        return sortedNumericKeys(section)
            .map((key) => readText(section, key))
            .filter((name: string) => name.length > 0);
    }

    getStage(name: string): CampaignStage | undefined {
        const section = this.mapsel.getSection(name);
        if (!section) {
            return undefined;
        }
        const scenario = readText(section, 'Scenario');
        if (!scenario) {
            return undefined;
        }
        const next = sortedNumericKeys(section)
            .map((key) => readText(section, key))
            .filter((value: string) => value.length > 0);
        return {
            name: section.name ?? name,
            scenario,
            next,
        };
    }

    getMissionInfo(scenario: string): Omit<CampaignMission, 'stageName' | 'scenario'> {
        const section = this.mission.getSection(scenario.trim().toUpperCase());
        if (!section) {
            return {};
        }
        const optional = (key: string): string | undefined => readText(section, key) || undefined;
        return {
            uiName: optional('UIName'),
            briefing: optional('Briefing'),
            loadBriefing: optional('LSLoadBriefing'),
            loadMessage: optional('LSLoadMessage'),
            background: optional('LS800BkgdName'),
        };
    }

    getMissions(side: string): CampaignMission[] {
        const missions: CampaignMission[] = [];
        for (const stageName of this.getStageNames(side)) {
            const stage = this.getStage(stageName);
            if (!stage) {
                continue;
            }
            missions.push({
                stageName: stage.name,
                scenario: stage.scenario,
                ...this.getMissionInfo(stage.scenario),
            });
        }
        return missions;
    }

    /** Scenario file of the next stage after the given map, or undefined at the end. */
    nextScenario(side: string, currentScenario: string): string | undefined {
        const current = currentScenario.trim().toUpperCase();
        for (const stageName of this.getStageNames(side)) {
            const stage = this.getStage(stageName);
            if (!stage || stage.scenario.toUpperCase() !== current) {
                continue;
            }
            for (const nextName of stage.next) {
                const nextStage = this.getStage(nextName);
                if (nextStage?.scenario) {
                    return nextStage.scenario;
                }
            }
            return undefined;
        }
        return undefined;
    }

    private readYes(section: any, key: string): boolean {
        const value = readText(section, key).toUpperCase();
        return value.length > 0 && (value[0] === 'Y' || value[0] === 'T' || value[0] === '1');
    }
}

function readIni(vfs: CampaignVfs, names: string[]): IniFile | undefined {
    for (const name of names) {
        try {
            if (vfs.fileExists(name)) {
                return new IniFile(vfs.openFile(name).readAsString());
            }
        }
        catch (error) {
            console.warn(`[Campaign] Could not read "${name}"`, error);
        }
    }
    return undefined;
}

/**
 * Loads the campaign tables from the imported game files. RA2 files come
 * first; the Yuri's Revenge *md files are a fallback.
 */
export async function loadCampaignTables(vfs?: CampaignVfs | null): Promise<CampaignTables | undefined> {
    if (!vfs) {
        return undefined;
    }
    const battle = readIni(vfs, ['battle.ini', 'battlemd.ini']);
    const mapsel = readIni(vfs, ['mapsel.ini', 'mapselmd.ini']);
    if (!battle || !mapsel) {
        return undefined;
    }
    const mission = readIni(vfs, ['mission.ini', 'missionmd.ini']) ?? new IniFile('');
    const tables = CampaignTables.fromInis(battle, mission, mapsel);
    return tables.getSideIds().length ? tables : undefined;
}
