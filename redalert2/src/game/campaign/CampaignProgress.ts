import type { CampaignMission } from '@/game/campaign/CampaignTables';

const PROGRESS_KEY = 'r_campaignProgress_v1';

interface ProgressData {
    completed: Record<string, string[]>;
}

interface PrefsLike {
    getItem(key: string): string | undefined;
    setItem(key: string, value: string): boolean | void;
}

/**
 * Remembers finished campaign missions per side in local storage.
 * A mission is unlocked when it is the first mission or the previous mission
 * of the side chain is finished.
 */
export class CampaignProgress {
    constructor(private prefs?: PrefsLike) { }

    private read(): ProgressData {
        try {
            const raw = this.prefs?.getItem(PROGRESS_KEY);
            if (!raw) {
                return { completed: {} };
            }
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || typeof parsed.completed !== 'object') {
                return { completed: {} };
            }
            return { completed: parsed.completed };
        }
        catch (error) {
            console.warn('[Campaign] Could not read saved progress', error);
            return { completed: {} };
        }
    }

    private write(data: ProgressData): void {
        try {
            this.prefs?.setItem(PROGRESS_KEY, JSON.stringify(data));
        }
        catch (error) {
            console.warn('[Campaign] Could not save progress', error);
        }
    }

    getCompleted(side: string): string[] {
        return [...(this.read().completed[side.toUpperCase()] ?? [])];
    }

    isCompleted(side: string, scenario: string): boolean {
        return this.getCompleted(side).includes(scenario.toUpperCase());
    }

    markCompleted(side: string, scenario: string): void {
        const data = this.read();
        const key = side.toUpperCase();
        const list = new Set(data.completed[key] ?? []);
        list.add(scenario.toUpperCase());
        data.completed[key] = [...list];
        this.write(data);
    }

    reset(side?: string): void {
        if (!side) {
            this.write({ completed: {} });
            return;
        }
        const data = this.read();
        delete data.completed[side.toUpperCase()];
        this.write(data);
    }

    isUnlocked(side: string, missions: CampaignMission[], index: number): boolean {
        if (index <= 0) {
            return true;
        }
        const previous = missions[index - 1];
        return Boolean(previous && this.isCompleted(side, previous.scenario));
    }

    /** First mission of the side that is not finished yet (or the last one). */
    getContinueIndex(side: string, missions: CampaignMission[]): number {
        if (!missions.length) {
            return 0;
        }
        const index = missions.findIndex((mission) => !this.isCompleted(side, mission.scenario));
        return index < 0 ? missions.length - 1 : index;
    }
}
