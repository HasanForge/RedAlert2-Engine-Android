export interface MapScriptAction {
    action: number;
    arg: number;
}

export enum TeamStepKind {
    None = 'none',
    Move = 'move',
    Patrol = 'patrol',
    Attack = 'attack',
    AttackWaypoint = 'attackWaypoint',
    Guard = 'guard',
    Win = 'win',
    Lose = 'lose',
    DoMission = 'doMission',
    SetGlobal = 'setGlobal',
    ClearGlobal = 'clearGlobal',
    SetLocal = 'setLocal',
    ClearLocal = 'clearLocal',
    Scatter = 'scatter',
    Deploy = 'deploy',
    DeleteMembers = 'deleteMembers',
    Skip = 'skip',
}

export interface TeamStep {
    kind: TeamStepKind;
    arg: number;
    action: number;
    fresh: boolean;
}

export interface TeamScriptState {
    pc: number;
    issued: boolean;
    waitUntil?: number;
}

export interface TeamScriptView {
    now: number;
    /** True when every live member is near the current waypoint / attack goal. */
    arrived: boolean;
    /** Some members are still alive. */
    hasMembers: boolean;
}

export const teamScriptAction = {
    attack: 0,
    attackWaypoint: 1,
    moveWaypoint: 3,
    moveCell: 4,
    guard: 5,
    jump: 6,
    win: 7,
    unload: 8,
    deploy: 9,
    doMission: 11,
    setGlobal: 12,
    load: 14,
    patrol: 16,
    scatter: 21,
    lose: 23,
    deleteMembers: 37,
    clearGlobal: 38,
    setLocal: 39,
    clearLocal: 40,
};

const GUARD_TICKS_PER_ARG = 15;
const MOVE_WAIT_TICKS = 1800;
const ATTACK_WAIT_TICKS = 300;

function emptyStep(kind: TeamStepKind = TeamStepKind.None, action: number = -1, arg: number = 0, fresh: boolean = false): TeamStep {
    return { kind, arg, action, fresh };
}

/**
 * Steps the team script interpreter (RE §7 numbering). Only actions that can
 * be carried out with the engine's order system are emitted; the rest are
 * skipped like in the original interpreter.
 */
export function stepTeamScript(state: TeamScriptState, actions: MapScriptAction[], view: TeamScriptView): TeamStep {
    if (!view.hasMembers || state.pc < 0 || state.pc >= actions.length) {
        return emptyStep();
    }

    for (let guard = 0; guard < 64; guard++) {
        if (state.pc < 0 || state.pc >= actions.length) {
            return emptyStep();
        }
        const current = actions[state.pc];
        const fresh = !state.issued;
        const advance = (): void => {
            state.pc++;
            state.issued = false;
            state.waitUntil = undefined;
        };

        switch (current.action) {
            case teamScriptAction.moveWaypoint:
            case teamScriptAction.patrol:
            case teamScriptAction.moveCell:
            case teamScriptAction.attack:
            case teamScriptAction.attackWaypoint: {
                if (state.issued) {
                    const timedOut = state.waitUntil !== undefined && view.now >= state.waitUntil;
                    if (view.arrived || timedOut) {
                        advance();
                        continue;
                    }
                }
                else {
                    state.issued = true;
                    state.waitUntil = view.now + (current.action === teamScriptAction.attack || current.action === teamScriptAction.attackWaypoint
                        ? ATTACK_WAIT_TICKS
                        : MOVE_WAIT_TICKS);
                }
                const kind = current.action === teamScriptAction.attack
                    ? TeamStepKind.Attack
                    : current.action === teamScriptAction.attackWaypoint
                        ? TeamStepKind.AttackWaypoint
                        : current.action === teamScriptAction.patrol
                            ? TeamStepKind.Patrol
                            : TeamStepKind.Move;
                return emptyStep(kind, current.action, current.arg, fresh);
            }
            case teamScriptAction.guard: {
                if (!state.issued) {
                    state.issued = true;
                    state.waitUntil = view.now + Math.max(0, current.arg) * GUARD_TICKS_PER_ARG;
                    return emptyStep(TeamStepKind.Guard, current.action, current.arg, true);
                }
                if (state.waitUntil !== undefined && view.now >= state.waitUntil) {
                    advance();
                    continue;
                }
                return emptyStep(TeamStepKind.Guard, current.action, current.arg, false);
            }
            case teamScriptAction.jump: {
                state.pc = current.arg > 0 ? current.arg - 1 : 0;
                state.issued = false;
                state.waitUntil = undefined;
                return emptyStep(TeamStepKind.None, current.action, current.arg, true);
            }
            case teamScriptAction.win:
                advance();
                return emptyStep(TeamStepKind.Win, current.action, current.arg, fresh);
            case teamScriptAction.lose:
                advance();
                return emptyStep(TeamStepKind.Lose, current.action, current.arg, fresh);
            case teamScriptAction.doMission:
                advance();
                return emptyStep(TeamStepKind.DoMission, current.action, current.arg, fresh);
            case teamScriptAction.setGlobal:
                advance();
                return emptyStep(TeamStepKind.SetGlobal, current.action, current.arg, fresh);
            case teamScriptAction.clearGlobal:
                advance();
                return emptyStep(TeamStepKind.ClearGlobal, current.action, current.arg, fresh);
            case teamScriptAction.setLocal:
                advance();
                return emptyStep(TeamStepKind.SetLocal, current.action, current.arg, fresh);
            case teamScriptAction.clearLocal:
                advance();
                return emptyStep(TeamStepKind.ClearLocal, current.action, current.arg, fresh);
            case teamScriptAction.scatter:
                advance();
                return emptyStep(TeamStepKind.Scatter, current.action, current.arg, fresh);
            case teamScriptAction.deploy:
                advance();
                return emptyStep(TeamStepKind.Deploy, current.action, current.arg, fresh);
            case teamScriptAction.deleteMembers:
                advance();
                return emptyStep(TeamStepKind.DeleteMembers, current.action, current.arg, fresh);
            case teamScriptAction.unload:
            case teamScriptAction.load:
                advance();
                continue;
            default:
                advance();
                return emptyStep(TeamStepKind.Skip, current.action, current.arg, fresh);
        }
    }
    return emptyStep();
}
