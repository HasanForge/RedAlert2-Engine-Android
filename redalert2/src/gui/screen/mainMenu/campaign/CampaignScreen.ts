import { jsx } from '@/gui/jsx/jsx';
import { HtmlView } from '@/gui/jsx/HtmlView';
import { MainMenuScreen } from '@/gui/screen/mainMenu/MainMenuScreen';
import { MainMenuScreenType } from '@/gui/screen/ScreenType';
import { MainMenuRoute } from '@/gui/screen/mainMenu/MainMenuRoute';
import { CampaignView, CampaignMissionView } from '@/gui/screen/mainMenu/campaign/CampaignView';
import { CampaignTables, CampaignMission, loadCampaignTables } from '@/game/campaign/CampaignTables';
import { CampaignProgress } from '@/game/campaign/CampaignProgress';
import { readCampaignHouses } from '@/game/campaign/CampaignSetup';
import { MapFile } from '@/data/MapFile';
import { Engine } from '@/engine/Engine';
import { MusicType } from '@/engine/sound/Music';

interface CampaignResult {
    won: boolean;
    scenario: string;
    side?: string;
}

function normalize(value: any): string {
    return String(value ?? '').trim().toUpperCase();
}

/**
 * RA2 campaign mission list. Reads battle/mission/mapsel.ini from the imported
 * game files, shows the mission chain of the selected side (Allied / Soviet)
 * and launches the chosen mission with the campaign flag in the game options.
 */
export class CampaignScreen extends MainMenuScreen {
    declare public title: string;
    public musicType: MusicType = MusicType.Intro;
    private tables?: CampaignTables;
    private progress: CampaignProgress;
    private side = '';
    private missions: CampaignMission[] = [];
    private selectedScenario?: string;
    private form?: any;
    private loading = false;

    constructor(
        private rootController: any,
        private strings: any,
        private jsxRenderer: any,
        private messageBoxApi: any,
        localPrefs: any,
        private mapFileLoader: any,
    ) {
        super();
        this.progress = new CampaignProgress(localPrefs);
        this.title = this.strings?.get?.('GUI:Campaign') || 'Campaign';
    }

    async onEnter(params?: any): Promise<void> {
        this.controller?.toggleMainVideo(false);
        this.title = this.strings?.get?.('GUI:Campaign') || 'Campaign';
        const result: CampaignResult | undefined = params?.result;
        if (result?.won && result.scenario) {
            this.progress.markCompleted(result.side || params?.side || this.side || '', result.scenario);
        }
        this.tables = await loadCampaignTables(Engine.vfs);
        if (!this.tables) {
            this.controller?.setSidebarButtons([
                {
                    label: this.strings?.get?.('GUI:Back') || 'Back',
                    isBottom: true,
                    onClick: () => this.controller?.goToScreen(MainMenuScreenType.Home),
                },
            ]);
            this.controller?.showSidebarButtons();
            this.controller?.setMainComponent();
            await this.messageBoxApi?.alert?.(
                'Campaign data was not found in your game files.\n\nImport Red Alert 2 game files that contain battle.ini, mission.ini and mapsel.ini, then open Campaign again.',
                this.strings?.get?.('GUI:OK') || 'OK',
            );
            return;
        }
        const sideIds = this.tables.getSideIds();
        const requestedSide = sideIds.find((id) => normalize(id) === normalize(params?.side));
        this.side = requestedSide ?? sideIds[0];
        this.loadSide(params?.result?.scenario);
        this.renderView();
        this.updateSidebarButtons();
    }

    async onStack(): Promise<void> {
        await this.onLeave();
    }

    onUnstack(): void {
        void this.onEnter();
    }

    async onLeave(): Promise<void> {
        this.controller?.toggleSidebarPreview(false);
        this.controller?.setMainComponent();
        await this.controller?.hideSidebarButtons?.();
    }

    private loadSide(completedScenario?: string): void {
        this.missions = this.tables?.getMissions(this.side) ?? [];
        const side = this.side;
        let preferred: CampaignMission | undefined;
        if (completedScenario) {
            const completedIndex = this.missions.findIndex((mission) => normalize(mission.scenario) === normalize(completedScenario));
            preferred = completedIndex >= 0 ? this.missions[completedIndex + 1] : undefined;
            if (!preferred) {
                preferred = this.missions[completedIndex];
            }
        }
        if (!preferred) {
            preferred = this.missions[this.progress.getContinueIndex(side, this.missions)];
        }
        this.selectedScenario = preferred?.scenario ?? this.missions[0]?.scenario;
    }

    private getMissionTitle(mission: CampaignMission): string {
        const translated = mission.uiName ? this.strings?.get?.(mission.uiName) : undefined;
        if (translated && translated !== mission.uiName) {
            return translated;
        }
        return mission.stageName || mission.scenario.replace(/\.[^.]+$/, '');
    }

    private getMissionBriefing(mission: CampaignMission): string | undefined {
        const label = mission.loadBriefing || mission.briefing;
        if (!label) {
            return undefined;
        }
        const translated = this.strings?.get?.(label);
        if (translated && translated !== label) {
            return translated;
        }
        return label;
    }

    private buildMissionViews(): CampaignMissionView[] {
        return this.missions.map((mission, index) => ({
            scenario: mission.scenario,
            stageName: mission.stageName,
            title: this.getMissionTitle(mission),
            briefing: this.getMissionBriefing(mission),
            completed: this.progress.isCompleted(this.side, mission.scenario),
            unlocked: true,
        }));
    }

    private renderView(): void {
        if (!this.controller || !this.jsxRenderer) {
            return;
        }
        const component = this.jsxRenderer.render(jsx(HtmlView, {
            width: '100%',
            height: '100%',
            innerRef: (ref: any) => (this.form = ref),
            component: CampaignView,
            props: {
                strings: this.strings,
                sideLabel: this.tables?.getSideLabel(this.side) ?? this.side,
                missions: this.buildMissionViews(),
                selectedScenario: this.selectedScenario,
                onSelectMission: (scenario: string) => {
                    this.selectMission(scenario);
                },
            },
        }))[0];
        this.controller.setMainComponent(component);
    }

    private selectMission(scenario: string): void {
        const index = this.missions.findIndex((mission) => mission.scenario === scenario);
        if (index < 0) {
            return;
        }
        this.selectedScenario = scenario;
        this.renderView();
        this.updateSidebarButtons();
    }

    private updateSidebarButtons(): void {
        if (!this.controller || !this.tables) {
            return;
        }
        const buttons: any[] = [];
        for (const sideId of this.tables.getSideIds()) {
            buttons.push({
                label: `${this.tables.getSideLabel(sideId)} ${this.strings?.get?.('GUI:Campaign') || 'Campaign'}`,
                tooltip: `Play the ${this.tables.getSideLabel(sideId)} campaign`,
                disabled: sideId === this.side,
                onClick: () => {
                    this.side = sideId;
                    this.loadSide();
                    this.renderView();
                    this.updateSidebarButtons();
                },
            });
        }
        buttons.push({
            label: this.strings?.get?.('GUI:StartGame') || 'Start Mission',
            tooltip: 'Start the selected campaign mission',
            disabled: !this.selectedScenario || this.loading,
            onClick: () => {
                void this.startMission();
            },
        });
        buttons.push({
            label: this.strings?.get?.('GUI:Back') || 'Back',
            isBottom: true,
            onClick: () => {
                this.controller?.goToScreen(MainMenuScreenType.Home);
            },
        });
        this.controller.setSidebarButtons(buttons);
        this.controller.showSidebarButtons();
    }

    private async startMission(): Promise<void> {
        const mission = this.missions.find((entry) => entry.scenario === this.selectedScenario);
        if (!mission || !this.tables || this.loading) {
            return;
        }
        this.loading = true;
        this.updateSidebarButtons();
        try {
            let mapData;
            try {
                mapData = await this.mapFileLoader.load(mission.scenario);
            }
            catch (error) {
                const entries = typeof (Engine.vfs as any)?.listRfsFiles === 'function'
                    ? await (Engine.vfs as any).listRfsFiles()
                    : [];
                const mapArchives = entries
                    .map((entry: any) => (typeof entry === 'string' ? entry : entry?.path))
                    .filter((path: any) => typeof path === 'string' && /^maps(?:md|mo)?\d*\.mix$/i.test(path.split('/').pop() ?? path));
                throw new Error(`${(error as any)?.message ?? error}\n\nMap MIX files in your import: ${mapArchives.length ? mapArchives.join(', ') : 'none'}. Import the full Red Alert 2 folder, including Maps01.mix and MAPS02.MIX.`);
            }
            const mapFile = new MapFile(mapData);
            const houses = readCampaignHouses(mapFile);
            const playerHouse = houses.find((house) => house.isPlayer) ?? houses[0];
            const playerName = playerHouse?.name || 'Player';
            const title = this.getMissionTitle(mission);
            const gameModes = Engine.getMpModes?.();
            const gameModeId = gameModes?.getAll?.().length ? gameModes.getAll()[0].id : 0;
            const gameOpts = {
                gameMode: gameModeId,
                gameSpeed: 2,
                credits: 0,
                unitCount: 0,
                shortGame: false,
                superWeapons: true,
                buildOffAlly: false,
                mcvRepacks: false,
                cratesAppear: false,
                hostTeams: false,
                destroyableBridges: false,
                multiEngineer: false,
                noDogEngiKills: false,
                mapName: mission.scenario,
                mapTitle: title,
                mapDigest: '',
                mapSizeBytes: 0,
                maxSlots: Math.max(1, houses.length),
                mapOfficial: true,
                humanPlayers: [{
                    name: playerName,
                    countryId: 0,
                    colorId: 0,
                    startPos: 0,
                    teamId: 0,
                }],
                aiPlayers: [],
                isCampaign: true,
                campaign: {
                    side: this.side,
                    scenario: mission.scenario,
                    playerHouse: playerName,
                },
            };
            const gameId = '0';
            const timestamp = Math.floor(Date.now() / 1000) * 1000;
            const returnRoute = new MainMenuRoute(MainMenuScreenType.Campaign, {
                side: this.side,
            });
            this.rootController.createGame(gameId, timestamp, '', playerName, gameOpts, true, false, false, false, returnRoute);
        }
        catch (error) {
            console.error('[CampaignScreen] Could not start campaign mission', error);
            this.loading = false;
            this.updateSidebarButtons();
            await this.messageBoxApi?.alert?.(
                `Could not load campaign map "${mission.scenario}".\n\nCheck that the Red Alert 2 campaign maps (maps01.mix / maps02.mix) are in your imported game files.\n\n${(error as any)?.message ?? error}`,
                this.strings?.get?.('GUI:OK') || 'OK',
            );
        }
    }
}
