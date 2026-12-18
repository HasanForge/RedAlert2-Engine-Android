export interface CampaignHouse {
    name: string;
    country: string;
    color?: string;
    credits: number;
    allies: string[];
    playerControl: boolean;
    isPlayer: boolean;
}

export interface CampaignPlayerDef {
    name: string;
    countryId: string;
    colorName?: string;
    credits: number;
    isHuman: boolean;
    playerControl: boolean;
    isAi: boolean;
    allies: string[];
}

const FALLBACK_COLORS = ['DarkBlue', 'Red', 'Green', 'Yellow', 'Orange', 'Purple', 'Cyan', 'Pink'];
const ALLIED_COUNTRIES = ['Americans', 'Alliance', 'British', 'French', 'Germans', 'Alliance'];
const SOVIET_COUNTRIES = ['Russians', 'Confederation', 'Africans', 'Arabs'];

function normalize(value: string): string {
    return value.trim().toUpperCase();
}

function sectionText(mapFile: any, sectionName: string, key: string, defaultValue: string = ''): string {
    const section = mapFile.getSection?.(sectionName);
    if (!section) {
        return defaultValue;
    }
    const value = section.getString(key, defaultValue);
    return typeof value === 'string' ? value.trim() : defaultValue;
}

function readYes(value: string): boolean {
    const upper = value.trim().toUpperCase();
    return upper.length > 0 && (upper[0] === 'Y' || upper[0] === 'T' || upper[0] === '1');
}

function getRulesCountry(rules: any, id: string): any {
    if (!id) {
        return undefined;
    }
    try {
        return rules.getCountry(id);
    }
    catch {
        return undefined;
    }
}

function firstExistingCountry(rules: any, candidates: string[]): string | undefined {
    for (const candidate of candidates) {
        const country = getRulesCountry(rules, candidate);
        if (country) {
            return country.id;
        }
    }
    return undefined;
}

/**
 * Reads the map [Houses] list. The player house ([Basic] Player=, matched by
 * house name or by Country=) is moved to the front.
 */
export function readCampaignHouses(mapFile: any): CampaignHouse[] {
    const section = mapFile.getSection?.('Houses');
    if (!section) {
        return [];
    }
    const names: string[] = [];
    for (const raw of section.entries.values()) {
        const value = Array.isArray(raw) ? raw[0] : raw;
        const name = String(value ?? '').trim();
        if (name) {
            names.push(name);
        }
    }
    if (!names.length) {
        return [];
    }

    const playerToken = normalize(sectionText(mapFile, 'Basic', 'Player', 'Americans'));
    let playerIndex = names.findIndex((name) => normalize(name) === playerToken);
    if (playerIndex < 0) {
        playerIndex = names.findIndex((name) => normalize(sectionText(mapFile, name, 'Country')) === playerToken);
    }
    if (playerIndex < 0) {
        playerIndex = 0;
    }

    const houses: CampaignHouse[] = names.map((name) => {
        const allies = sectionText(mapFile, name, 'Allies')
            .split(',')
            .map((ally) => ally.trim())
            .filter((ally) => ally.length > 0);
        const creditsValue = Number(sectionText(mapFile, name, 'Credits', '0'));
        return {
            name,
            country: sectionText(mapFile, name, 'Country', name) || name,
            color: sectionText(mapFile, name, 'Color') || undefined,
            credits: Number.isFinite(creditsValue) ? creditsValue * 100 : 0,
            allies,
            playerControl: readYes(sectionText(mapFile, name, 'PlayerControl', 'no')),
            isPlayer: false,
        };
    });
    houses[playerIndex].isPlayer = true;
    const [playerHouse] = houses.splice(playerIndex, 1);
    return [playerHouse, ...houses];
}

export function resolveCampaignCountry(rules: any, house: CampaignHouse, mapFile: any, alliedFallbackId?: string): string {
    const direct = getRulesCountry(rules, house.country);
    if (direct) {
        return direct.id;
    }
    const side = normalize(sectionText(mapFile, house.country, 'Side'));
    if (side === 'GDI') {
        return firstExistingCountry(rules, [alliedFallbackId ?? '', ...ALLIED_COUNTRIES]) ?? alliedFallbackId ?? house.country;
    }
    if (side === 'NOD') {
        return firstExistingCountry(rules, SOVIET_COUNTRIES) ?? house.country;
    }
    if (side === 'CIVILIAN' || side === 'NEUTRAL') {
        try {
            return rules.getNeutralCountry().id;
        }
        catch {
            // fall through to the allied fallback
        }
    }
    if (alliedFallbackId) {
        return alliedFallbackId;
    }
    try {
        return rules.getNeutralCountry().id;
    }
    catch {
        return house.country;
    }
}

export function resolveCampaignColor(rules: any, colorName: string | undefined, index: number): string | undefined {
    const colors: Map<string, any> | undefined = rules.colors;
    if (!colors || typeof colors.keys !== 'function' || colors.size === 0) {
        return undefined;
    }
    const has = (name: string): boolean => {
        try {
            return colors.has(name) || getColorKey(colors, name) !== undefined;
        }
        catch {
            return false;
        }
    };
    if (colorName && has(colorName)) {
        return getColorKey(colors, colorName) ?? colorName;
    }
    const neutralColor = getColorKey(colors, 'LightGrey');
    if (neutralColor) {
        return neutralColor;
    }
    for (let offset = 0; offset < FALLBACK_COLORS.length; offset++) {
        const candidate = FALLBACK_COLORS[(index + offset) % FALLBACK_COLORS.length];
        const key = getColorKey(colors, candidate);
        if (key) {
            return key;
        }
    }
    return colors.keys().next().value;
}

function getColorKey(colors: Map<string, any>, name: string): string | undefined {
    if (colors.has(name)) {
        return name;
    }
    const lower = name.toLocaleLowerCase('en-US');
    for (const key of colors.keys()) {
        if (key.toLocaleLowerCase('en-US') === lower) {
            return key;
        }
    }
    return undefined;
}

/**
 * Turns map [Houses] into player definitions for a campaign match.
 * Houses whose Country= is a map-added country (e.g. "Player", "BadGuy1")
 * reuse a standard rules country of the same side.
 */
export function buildCampaignRoster(mapFile: any, rules: any): CampaignPlayerDef[] {
    const houses = readCampaignHouses(mapFile);
    if (!houses.length) {
        return [];
    }
    const playerHouse = houses.find((house) => house.isPlayer) ?? houses[0];
    const playerCountryId = resolveCampaignCountry(rules, playerHouse, mapFile);
    return houses.map((house, index) => ({
        name: house.name,
        countryId: resolveCampaignCountry(rules, house, mapFile, playerCountryId),
        colorName: resolveCampaignColor(rules, house.color, index),
        credits: house.credits,
        isHuman: house.isPlayer,
        playerControl: house.playerControl,
        isAi: !house.isPlayer,
        allies: house.allies,
    }));
}
