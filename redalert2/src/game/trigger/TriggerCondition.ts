export class TriggerCondition {
    [key: string]: any;
    public event: any;
    public trigger: any;
    public blocking: boolean;
    public targets: any[];
    public player?: any;
    constructor(event: any, trigger: any) {
        this.event = event;
        this.trigger = trigger;
        this.blocking = false;
        this.targets = [];
    }
    init(game: any): void {
        const triggerHouse = String(this.trigger.houseName ?? '').toUpperCase();
        const player = game
            .getAllPlayers()
            .find((p: any) => String(p.country?.name ?? '').toUpperCase() === triggerHouse ||
                String(p.name ?? '').toUpperCase() === triggerHouse);
        if (player) {
            this.player = player;
        }
    }
    setTargets(targets: any[]): void {
        this.targets = targets;
    }
    reset(): void { }
    getDebugName(): string {
        return `${this.event.triggerId}[${this.event.eventIndex}] (${this.trigger.name}).`;
    }
}
