import { FileNotFoundError } from '@/data/vfs/FileNotFoundError';
import { VirtualFile } from '@/data/vfs/VirtualFile';
import { Engine } from '@/engine/Engine';

const CAMPAIGN_MAP_ARCHIVES = [
    'maps01.mix',
    'maps02.mix',
    'maps03.mix',
    'maps04.mix',
    'mapsmd01.mix',
    'mapsmd02.mix',
    'mapsmd03.mix',
    'mapsmd04.mix',
];

function isMapArchiveName(name: string): boolean {
    const leaf = name.replace(/\\/g, '/').split('/').pop() ?? name;
    return /^maps(?:md|mo)?\d*\.mix$/i.test(leaf);
}

export class MapFileLoader {
    constructor(private resourceLoader: any, private vfs?: any) { }

    /**
     * Campaign maps live in separate MIX files (maps01.mix, MAPS02.MIX,
     * mapsmd03.mix, ...). Make sure every map MIX in the imported files is
     * mounted before a campaign map is opened.
     */
    private async mountCampaignMapArchives(): Promise<string[]> {
        if (!this.vfs || Engine.isGameResCdn()) {
            return [];
        }
        const candidates = new Set<string>(CAMPAIGN_MAP_ARCHIVES);
        try {
            const entries = typeof this.vfs.listRfsFiles === 'function'
                ? await this.vfs.listRfsFiles()
                : [];
            for (const entry of entries) {
                const path = typeof entry === 'string' ? entry : entry?.path;
                if (typeof path === 'string' && isMapArchiveName(path)) {
                    candidates.add(path);
                }
            }
        }
        catch (error) {
            console.warn('[MapFileLoader] Could not list imported files for map archives', error);
        }
        const mounted: string[] = [];
        for (const archive of candidates) {
            try {
                if (await this.vfs.loadNestedMixFile(archive)) {
                    mounted.push(archive);
                }
            }
            catch (error) {
                console.warn(`[MapFileLoader] Could not mount map archive "${archive}"`, error);
            }
        }
        return mounted;
    }

    async load(filename: string, cancellationToken?: any): Promise<VirtualFile> {
        let mapFile: VirtualFile | undefined;
        if (this.vfs) {
            try {
                if (!Engine.isGameResCdn()) {
                    await this.vfs.loadDeferredMapArchives?.(Engine.getActiveEngine(), Engine.getActiveProfile?.());
                }
                mapFile = await this.vfs.openFileWithRfs(filename);
                if (!mapFile) {
                    await this.mountCampaignMapArchives();
                    mapFile = await this.vfs.openFileWithRfs(filename);
                }
            }
            catch (error) {
                if (!(error instanceof FileNotFoundError)) {
                    console.error(error);
                }
            }
        }
        if (!mapFile) {
            if (!Engine.isGameResCdn()) {
                throw new FileNotFoundError(`Map "${filename}" not found in imported game resources`);
            }
            const bytes = await this.resourceLoader.loadBinary(filename, cancellationToken);
            mapFile = VirtualFile.fromBytes(bytes, filename);
        }
        return mapFile;
    }
}
