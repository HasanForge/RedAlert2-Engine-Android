import { OrderFactory } from '@/game/order/OrderFactory';
import { OrderType } from '@/game/order/OrderType';
import { ObjectType } from '@/engine/type/ObjectType';
import { TargetBridgeMode } from '@/game/Target';
import { MapScriptAction, stepTeamScript, TeamScriptState, TeamStepKind } from '@/game/campaign/MapTeamScript';
import type { ScriptType } from '@/data/map/team/ScriptTypesReader';
import type { TeamType } from '@/data/map/team/TeamTypesReader';
import type { TaskForce } from '@/data/map/team/TaskForcesReader';

interface CampaignTeam {
    teamTypeId: string;
    player: any;
    members: any[];
    script: MapScriptAction[];
    state: TeamScriptState;
    done: boolean;
}

interface CreateTeamOptions {
    reinforcement?: boolean;
    waypoint?: number;
    ownerName?: string;
}

function normalize(value: any): string {
    return String(value ?? '').trim().toUpperCase();
}

/**
 * Runs campaign map teams: spawns TaskForce units for a TeamType and executes
 * its ScriptTypes actions (move, attack, guard, jump, win/lose, variables...).
 */
export class CampaignRuntime {
    private teams: CampaignTeam[] = [];
    private orderFactory: OrderFactory;

    constructor(private game: any) {
        this.orderFactory = new OrderFactory(game, game.map);
    }

    private getMapFile(): any {
        return this.game.map.getMapFile?.();
    }

    private getTeamTypes(): Map<string, TeamType> {
        return this.game.map.getTeamTypes?.() ?? this.getMapFile()?.teamTypes ?? new Map();
    }

    private getScriptTypes(): Map<string, ScriptType> {
        return this.game.map.getScriptTypes?.() ?? this.getMapFile()?.scriptTypes ?? new Map();
    }

    private getTaskForces(): Map<string, TaskForce> {
        return this.game.map.getTaskForces?.() ?? this.getMapFile()?.taskForces ?? new Map();
    }

    private findEntry<T>(entries: Map<string, T> | undefined, token: string): T | undefined {
        if (!entries) {
            return undefined;
        }
        const direct = entries.get(token);
        if (direct !== undefined) {
            return direct;
        }
        const target = normalize(token);
        for (const [id, value] of entries) {
            if (normalize(id) === target) {
                return value;
            }
        }
        return undefined;
    }

    resolvePlayerByName(name: any): any {
        const target = normalize(name);
        if (!target || target === '<NONE>') {
            return undefined;
        }
        return this.game.getAllPlayers().find((player: any) =>
            normalize(player.name) === target ||
            normalize(player.country?.name) === target ||
            normalize(player.country?.id) === target);
    }

    resolveTeamType(token: string | number): TeamType | undefined {
        const raw = String(token ?? '').trim();
        if (!raw) {
            return undefined;
        }
        const teamTypes = this.getTeamTypes();
        const direct = this.findEntry(teamTypes, raw);
        if (direct) {
            return direct;
        }
        if (/^\d+$/.test(raw)) {
            const section = this.getMapFile()?.getSection?.('TeamTypes');
            if (section) {
                const keys = [...section.entries.keys()]
                    .filter((key: string) => /^\d+$/.test(key))
                    .sort((a: string, b: string) => Number(a) - Number(b));
                const key = keys[Number(raw)];
                const id = key !== undefined ? String(section.entries.get(key) ?? '').trim() : '';
                if (id) {
                    return this.findEntry(teamTypes, id);
                }
            }
        }
        return undefined;
    }

    createTeam(token: string | number, options: CreateTeamOptions = {}): boolean {
        const teamType = this.resolveTeamType(token);
        if (!teamType) {
            console.warn(`[Campaign] Unknown TeamType "${token}"`);
            return false;
        }
        const player = this.resolvePlayerByName(teamType.house) ??
            this.resolvePlayerByName(options.ownerName) ??
            this.game.getCombatants?.().find((p: any) => !p.isNeutral);
        if (!player) {
            console.warn(`[Campaign] No house found for TeamType "${teamType.id}" (House=${teamType.house})`);
            return false;
        }
        const waypoint = options.waypoint !== undefined && options.waypoint >= 0
            ? options.waypoint
            : teamType.waypoint ?? 0;
        const originTile = this.game.map.getTileAtWaypoint(waypoint) ?? this.game.map.tiles.getByMapCoords(0, 0);
        if (!originTile) {
            console.warn(`[Campaign] Waypoint ${waypoint} not found for TeamType "${teamType.id}"`);
            return false;
        }
        const taskForce = this.findEntry(this.getTaskForces(), teamType.taskForceId ?? '');
        const members = this.spawnTaskForce(taskForce, player, originTile, teamType);
        if (!members.length) {
            return false;
        }
        const scriptType = this.findEntry(this.getScriptTypes(), teamType.scriptId ?? '');
        const script: MapScriptAction[] = (scriptType?.actions ?? []).map((entry) => ({
            action: Number(entry.action),
            arg: Number(entry.argument) || 0,
        }));
        this.teams.push({
            teamTypeId: teamType.id,
            player,
            members,
            script,
            state: { pc: 0, issued: false },
            done: false,
        });
        return true;
    }

    destroyTeam(token: string | number): void {
        const teamType = this.resolveTeamType(token);
        const targetId = normalize(teamType?.id ?? token);
        for (const team of this.teams) {
            if (team.done || normalize(team.teamTypeId) !== targetId) {
                continue;
            }
            this.destroyMembers(team);
            team.done = true;
        }
    }

    private destroyMembers(team: CampaignTeam): void {
        for (const member of team.members) {
            if (member && !member.isDestroyed && !member.isDisposed) {
                this.game.destroyObject(member, undefined, true);
            }
        }
    }

    private spawnTaskForce(taskForce: TaskForce | undefined, player: any, originTile: any, teamType: TeamType): any[] {
        if (!taskForce) {
            return [];
        }
        const members: any[] = [];
        let offset = 0;
        for (const entry of taskForce.entries) {
            const rules = this.findUnitRules(entry.unitType);
            if (!rules) {
                console.warn(`[Campaign] Unknown unit type "${entry.unitType}" in TaskForce "${taskForce.id}"`);
                continue;
            }
            for (let i = 0; i < entry.count; i++) {
                const tile = this.findFreeTile(originTile, offset++);
                if (!tile) {
                    continue;
                }
                try {
                    const unit = this.game.createUnitForPlayer(rules, player);
                    if (teamType.veteranLevel && unit.veteranTrait?.setRelativeXP) {
                        unit.veteranTrait.setRelativeXP(teamType.veteranLevel);
                    }
                    this.game.spawnObject(unit, tile);
                    members.push(unit);
                }
                catch (error) {
                    console.warn(`[Campaign] Could not spawn "${entry.unitType}"`, error);
                }
            }
        }
        return members;
    }

    private findUnitRules(unitType: string): any {
        for (const type of [ObjectType.Vehicle, ObjectType.Infantry, ObjectType.Aircraft]) {
            if (this.game.rules.hasObject(unitType, type)) {
                return this.game.rules.getObject(unitType, type);
            }
        }
        return undefined;
    }

    private findFreeTile(origin: any, offset: number): any {
        const rings = Math.min(8, 2 + Math.floor(offset / 8));
        for (let radius = 0; radius <= rings; radius++) {
            for (let dx = -radius; dx <= radius; dx++) {
                for (let dy = -radius; dy <= radius; dy++) {
                    if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) {
                        continue;
                    }
                    const tile = this.game.map.tiles.getByMapCoords(origin.rx + dx, origin.ry + dy);
                    if (!tile) {
                        continue;
                    }
                    if (this.game.map.isWithinBounds && !this.game.map.isWithinBounds(tile)) {
                        continue;
                    }
                    if (!this.game.map.getGroundObjectsOnTile(tile).length) {
                        return tile;
                    }
                }
            }
        }
        return undefined;
    }

    update(): void {
        if (!this.teams.length) {
            return;
        }
        const now = this.game.currentTick ?? 0;
        for (const team of this.teams) {
            if (team.done) {
                continue;
            }
            const live = team.members.filter((member) => member && !member.isDestroyed && !member.isDisposed);
            if (!live.length || team.state.pc >= team.script.length) {
                team.done = true;
                continue;
            }
            const current = team.script[team.state.pc];
            const goalTile = this.getWaypointTile(current);
            const arrived = goalTile
                ? live.every((member) => member.tile &&
                    Math.abs(member.tile.rx - goalTile.rx) <= 2 &&
                    Math.abs(member.tile.ry - goalTile.ry) <= 2)
                : false;
            const step = stepTeamScript(team.state, team.script, { now, arrived, hasMembers: true });
            this.runStep(team, live, step.kind, step.arg, step.fresh);
        }
        this.teams = this.teams.filter((team) => !team.done);
    }

    private getWaypointTile(action: MapScriptAction | undefined): any {
        if (!action) {
            return undefined;
        }
        if (action.action === 3 || action.action === 16 || action.action === 1) {
            return this.game.map.getTileAtWaypoint(action.arg);
        }
        return undefined;
    }

    private runStep(team: CampaignTeam, live: any[], kind: TeamStepKind, arg: number, fresh: boolean): void {
        switch (kind) {
            case TeamStepKind.Move:
            case TeamStepKind.Patrol:
            case TeamStepKind.AttackWaypoint: {
                if (!fresh) {
                    return;
                }
                const tile = this.game.map.getTileAtWaypoint(arg);
                if (!tile) {
                    return;
                }
                const target = this.game.createTarget(undefined, tile, TargetBridgeMode.Ground);
                this.issueOrder(live, OrderType.Move, target);
                return;
            }
            case TeamStepKind.Attack: {
                if (!fresh) {
                    return;
                }
                const target = this.findNearestEnemyTarget(team, live);
                this.issueOrder(live, target ? OrderType.Attack : OrderType.AttackMove, target?.target ?? target?.tileTarget);
                return;
            }
            case TeamStepKind.Guard: {
                if (!fresh) {
                    return;
                }
                for (const member of live) {
                    if (!member.tile) {
                        continue;
                    }
                    const target = this.game.createTarget(undefined, member.tile, TargetBridgeMode.Ground);
                    this.issueOrder([member], OrderType.GuardArea, target);
                }
                return;
            }
            case TeamStepKind.DoMission: {
                this.runMission(team, live, arg);
                return;
            }
            case TeamStepKind.SetGlobal:
                this.game.triggers.toggleGlobalVariable(arg, true);
                return;
            case TeamStepKind.ClearGlobal:
                this.game.triggers.toggleGlobalVariable(arg, false);
                return;
            case TeamStepKind.SetLocal:
                this.game.triggers.toggleLocalVariable(arg, true);
                return;
            case TeamStepKind.ClearLocal:
                this.game.triggers.toggleLocalVariable(arg, false);
                return;
            case TeamStepKind.Scatter:
                this.issueOrder(live, OrderType.Scatter, undefined);
                return;
            case TeamStepKind.Deploy:
                this.issueOrder(live, OrderType.DeploySelected, undefined);
                return;
            case TeamStepKind.DeleteMembers:
                this.destroyMembers(team);
                team.done = true;
                return;
            case TeamStepKind.Win:
                this.game.flagCampaignOutcome?.('won');
                return;
            case TeamStepKind.Lose:
                this.game.flagCampaignOutcome?.('lost');
                return;
            default:
                return;
        }
    }

    private runMission(team: CampaignTeam, live: any[], mission: number): void {
        // RA2 Mission numbers: 1 Attack, 2 Move/QMove, 5 Guard, 11 Area Guard,
        // 13 Stop, 15 Hunt, 25 Patrol.
        if (mission === 13) {
            this.issueOrder(live, OrderType.Stop, undefined);
            return;
        }
        if (mission === 5 || mission === 11) {
            for (const member of live) {
                if (member.tile) {
                    this.issueOrder([member], OrderType.GuardArea, this.game.createTarget(undefined, member.tile, TargetBridgeMode.Ground));
                }
            }
            return;
        }
        if (mission === 1 || mission === 2 || mission === 3 || mission === 15 || mission === 25) {
            const enemy = this.findNearestEnemyTarget(team, live);
            if (enemy?.target?.tile) {
                this.issueOrder(live, OrderType.AttackMove, enemy.tileTarget);
            }
        }
    }

    private findNearestEnemyTarget(team: CampaignTeam, live: any[]): { target?: any; tileTarget?: any } | undefined {
        const origin = live.find((member) => member.tile)?.tile;
        if (!origin) {
            return undefined;
        }
        let best: any;
        let bestDistance = Infinity;
        for (const player of this.game.getCombatants?.() ?? []) {
            if (player === team.player || this.game.alliances?.areAllied?.(player, team.player)) {
                continue;
            }
            for (const obj of player.getOwnedObjects?.(true) ?? []) {
                if (!obj.tile || obj.isDestroyed || obj.isDisposed) {
                    continue;
                }
                const distance = Math.abs(obj.tile.rx - origin.rx) + Math.abs(obj.tile.ry - origin.ry);
                if (distance < bestDistance) {
                    bestDistance = distance;
                    best = obj;
                }
            }
        }
        if (!best) {
            return undefined;
        }
        return {
            target: this.game.createTarget(best, best.tile, TargetBridgeMode.Auto),
            tileTarget: this.game.createTarget(undefined, best.tile, TargetBridgeMode.Ground),
        };
    }

    private issueOrder(units: any[], orderType: OrderType, target: any): void {
        for (const unit of units) {
            try {
                const order: any = this.orderFactory.create(orderType);
                order.set(unit, target);
                if (order.isValid && !order.isValid()) {
                    continue;
                }
                if (order.isAllowed && !order.isAllowed()) {
                    continue;
                }
                unit.unitOrderTrait?.addOrder(order, false);
            }
            catch (error) {
                console.warn(`[Campaign] Could not issue order ${OrderType[orderType]}`, error);
            }
        }
    }
}
