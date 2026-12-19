# Native engine plan (C++17 + SDL2, Red Alert 2)

## Goal

A from-scratch native Red Alert 2 engine for Windows, Linux, macOS and Android.
It runs directly on the user's own retail game files at a path the user chooses.
It does not copy, bundle or distribute game data.

## Scope

- Red Alert 2 only. No Yuri's Revenge files or rules.
- Allied and Soviet campaigns.
- Skirmish against the AI.
- Multiplayer: LAN and online, including replays.
- Mods through editable `rules.ini`, art and maps in the game folder.
- Settings and saves in the app data folder, never in the game folder.

## Sources

- `omarelarab/ra2-engine` (C++17, SDL2, GPL-3): the main base.
  Campaign mission flow, asset formats (`ra2assets`), rules parsing,
  deterministic fixed-step simulation, `RA2.INI` settings, save format.
  We copy code from here for missions and assets.
- `YuriPlanet/vera20k` (Rust, GPL-3): the reference for skirmish AI,
  the command layer, lockstep networking, replays and the multi-platform shell
  layout. Rust code cannot be copied into C++, so this part is a port.

Both sources are GPL-3, and this repository is already GPL-3. A copy of the
licence and the third-party notices must list both projects.

## The game-folder rule

The engine opens the user's game folder with normal file calls. No import step,
no copy into app storage.

- Windows and Linux: the folder holds `ra2.mix`, `local.mix`, `conquer.mix`,
  `rules.ini`, and the expansion archives. The engine also accepts the folder
  through `--data <dir>`, the `RA2_INSTALL_DIR` variable, or a `GameDir=` key
  in the settings file. A Windows build can sit inside the game folder itself.
- Android: the app asks once for the "All files access" permission. The user
  picks a real folder such as `/storage/emulated/0/RA2`. The engine opens that
  path directly, so edits to `rules.ini` or the assets by any file manager are
  seen on the next launch. If the permission is missing, the app shows a help
  page and does not fall back to copying.
- Settings (`RA2.INI`), logs and saves live in the SDL preference folder
  (`SDL_GetPrefPath`). The game folder stays clean.

## Layers

```
src/                      asset library (MIX, SHP, VXL/HVA, TMP, PAL, CSF, audio, INI)
engine/
  core/                   math, fixed-step clock, deterministic RNG, hashes
  rules/                  rules.ini and art.ini model
  map/                    .map reader, terrain, cell grid
  world/                  objects, houses, economy, warhead/combat, pathfinding
  ai/                     base brain, teams, aimd.ini triggers
  trigger/                map triggers and team scripts (campaign)
  campaign/               battle.ini, mission.ini, mapsel.ini, win/lose flow
  sim/                    fixed 1/15 s tick; same input gives the same state
  net/                    command layer, lockstep scheduler, transport
  render/                 isometric terrain, sprites, voxels, shroud, UI layer
  app/                    scenes, menus, input (mouse, keyboard, touch), audio
android/                  SDL2 Android project, Kotlin permission + folder picker
```

Rules for the simulation: no wall-clock time, no `rand()`, no float-dependent
branching that differs between platforms. Use a fixed-point or integer math
path for anything that enters the state hash.

## Networking (ported from vera20k)

- One command layer: every player action (move, build, sell, order, chat) is a
  small command record. The simulation applies commands, never raw input.
- Lockstep: each peer sends commands for tick N, all peers apply them at tick N.
  A state hash every few ticks detects a desync. The game pauses on a desync and
  reports it.
- Transport: UDP for LAN, with a relay/room server for online play. The server
  does not simulate the game; it only matches players and relays packets.
- Replays are the recorded command stream plus the map and settings.
- A desynced or disconnected player can be dropped without ending the match,
  as in vera20k.

## Milestones

1. **Asset library.** Open a MIX set from a folder, read INI, PAL, SHP, TMP, CSF.
   Command-line tool that lists the game folder and extracts one sprite.
2. **Map view.** Load one stock temperate map, draw terrain and one unit, scroll
   and zoom. Desktop window with SDL2. First Android APK with folder permission.
3. **Simulation.** `rules.ini` model, units and buildings, selection, move,
   pathfinding, produce, combat, economy, shroud. Fixed-step clock.
4. **Skirmish.** Build bar, sidebar, AI base and attack teams, win/lose.
5. **Campaign.** `battle.ini` / `mission.ini` / `mapsel.ini`, mission select,
   triggers, team scripts, cinematic text, next mission flow.
6. **Network.** Command layer, lockstep, LAN discovery, relay server, replays.
7. **Polish.** Options, `RA2.INI` persistence, mods, touch controls, packaging.

## Known risks

- The full retail file set is not available in CI, so tests must use synthetic
  fixtures; real checks happen on the user's own copy.
- Determinism across Windows, Linux and Android needs a gate that compares state
  hashes from every platform, like ra2-engine does.
- Google Play may reject the "All files access" permission. A Play build would
  need the picker-and-copy path as an option; sideload builds use the direct path.
