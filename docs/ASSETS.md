# Third-party 3D assets and licences

Armory Yard uses a small set of free **CC0 1.0 Universal** (public domain) 3D models for the fighters and two of the weapons. Everything else in the game is generated in code. No ripped, fan-made or Marvel-owned models, textures, sounds or names are used.

## Downloaded models

| In game | File in `public/models/` | Source model | Pack | Author | Licence | Source |
| --- | --- | --- | --- | --- | --- | --- |
| Fighter body 1 (armoured knight) | `hero_knight.glb` | Knight | KayKit Character Pack: Adventurers 1.0 | Kay Lousberg (kaylousberg.com) | CC0 1.0 | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 / https://kaylousberg.itch.io/kaykit-adventurers |
| Fighter body 2 (barbarian in bear hood) | `hero_barbarian.glb` | Barbarian | KayKit Character Pack: Adventurers 1.0 | Kay Lousberg | CC0 1.0 | same as above |
| Fighter body 3 (mage) | `hero_mage.glb` | Mage | KayKit Character Pack: Adventurers 1.0 | Kay Lousberg | CC0 1.0 | same as above |
| Fighter body 4 (rogue) | `hero_rogue.glb` | Rogue | KayKit Character Pack: Adventurers 1.0 | Kay Lousberg | CC0 1.0 | same as above |
| Fighter body 5 (hooded rogue) | `hero_rogue_hooded.glb` | Rogue_Hooded | KayKit Character Pack: Adventurers 1.0 | Kay Lousberg | CC0 1.0 | same as above |
| Captain's Shield | `shield_round.glb` | shield_round | KayKit Character Pack: Adventurers 1.0 | Kay Lousberg | CC0 1.0 | same as above (Assets/gltf) |
| Repulsor arm cannon | `repulsor.glb` | blaster-k | Kenney Blaster Kit 2.1 | Kenney (www.kenney.nl) | CC0 1.0 | https://kenney.nl/assets/blaster-kit (pack mirror: https://corevault.dev/examples/kenney-blaster-kit) |

Licence text:
- CC0 1.0 Universal: https://creativecommons.org/publicdomain/zero/1.0/
- KayKit licence text: https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/blob/main/LICENSE.txt ("Creative Commons Zero, CC0", free for personal, educational and commercial use, credit optional).
- Kenney Blaster Kit `LICENSE` inside the pack ("License: (Creative Commons Zero, CC0)", credit optional).

Attribution is not required by CC0; the game credits both authors on the entry screen and in the README.

## Models built in code (not third-party)

These weapons have no matching free model in the packs, so they are modelled in code in `src/game/props.ts` with real geometry (lathe, extrude/bevel, capsule, torus, octahedron) and procedural canvas textures from `src/game/textures.ts`:

- **Mjolnir** war hammer: lathe-turned haft, leather wrap rings, gold collars, chamfered steel head with round end caps, gold rings, rune plates.
- **Infinity Gauntlet**: lathed flared cuff, layered chamfered plates, articulated fingers, six faceted stones in gold bezels.
- **Sling Ring**: gold torus with engraved rune band and claw-set studs, orbiting spark motes.
- **Ten Rings**: torus ring meshes with a brushed metal texture (orbit and thrown rings), plus all projectiles, beams, portals and particles.

Fighter animation, weapon attachment and effects use Three.js only. No paid or subscription assets are used.

## How the payload is built

Sources are downloaded outside the repo and converted with [`scripts/build-assets.mjs`](../scripts/build-assets.mjs):

```bash
npm run assets -- <source-dir> public/models
```

The script:
1. Keeps only the 12 animations the game uses (Idle, Running_A, 1H_Melee_Attack_Chop, 2H_Melee_Attack_Chop, 1H_Ranged_Shoot, Throw, Spellcast_Shoot, Spellcast_Raise, Unarmed_Melee_Attack_Punch_A, Block, Hit_A, Death_A) and removes the pack's own swords/shields from the hand slots.
2. Runs `@gltf-transform/cli optimize` (deduplicate, prune, resample, resize textures to 256 px, meshopt compression).

| File | Raw source | Shipped | Notes |
| --- | --- | --- | --- |
| `hero_knight.glb` | 3.66 MB | 417 KB | 8 skinned meshes, 1 texture atlas, 12 clips |
| `hero_barbarian.glb` | 3.61 MB | 415 KB | same |
| `hero_mage.glb` | 3.59 MB | 416 KB | same |
| `hero_rogue.glb` | 3.62 MB | 411 KB | same |
| `hero_rogue_hooded.glb` | 3.60 MB | 407 KB | same |
| `shield_round.glb` | 15 KB (glTF + bin) | 28 KB | texture embedded |
| `repulsor.glb` | 36 KB | 26 KB | |
| **Total** | **~18.4 MB** | **~2.1 MB** | |

Runtime loading: `src/game/assets.ts` loads the seven files lazily while the entry screen is open, with a progress bar. Any failed file logs a warning and the game falls back to the procedural fighter / weapon for that part.

## Fonts

| Font | Files | Author | Licence | Source |
| --- | --- | --- | --- | --- |
| Barlow (500, 600, 700) | `public/fonts/barlow-{500,600,700}.woff2` | Jeremy Tribby | SIL Open Font License 1.1 | https://github.com/google/fonts/tree/main/ofl/barlow |
| Barlow Condensed (600, 700, 800) | `public/fonts/barlow-condensed-{600,700,800}.woff2` | Jeremy Tribby | SIL Open Font License 1.1 | https://github.com/google/fonts/tree/main/ofl/barlowcondensed |

The licence text ships next to the files as `public/fonts/OFL.txt`. The fonts are self-hosted (about 133 KB in total) and load before the join screen text paints.
