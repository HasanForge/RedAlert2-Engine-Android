import { TriggerExecutor } from '@/game/trigger/TriggerExecutor';

/** Trigger action 1: Win. Campaign missions use it to win the mission. */
export class CampaignWinExecutor extends TriggerExecutor {
    execute(context: any): void {
        context.flagCampaignOutcome?.('won');
    }
}

/** Trigger action 2: Lose. Campaign missions use it to fail the mission. */
export class CampaignLoseExecutor extends TriggerExecutor {
    execute(context: any): void {
        context.flagCampaignOutcome?.('lost');
    }
}

/** Trigger actions 4 (CreateTeam), 7 (Reinforcement) and 80 (ReinforcementAt). */
export class CreateCampaignTeamExecutor extends TriggerExecutor {
    constructor(action: any, trigger: any, private reinforcement: boolean) {
        super(action, trigger);
    }
    execute(context: any): void {
        const token = this.action.params?.[1];
        const waypoint = Number(this.action.params?.[6]);
        context.campaignRuntime?.createTeam(token, {
            reinforcement: this.reinforcement,
            waypoint: Number.isFinite(waypoint) ? waypoint : undefined,
            ownerName: this.trigger?.houseName,
        });
    }
}

/** Trigger action 5: DestroyTeam. */
export class DestroyCampaignTeamExecutor extends TriggerExecutor {
    execute(context: any): void {
        context.campaignRuntime?.destroyTeam(this.action.params?.[1]);
    }
}
