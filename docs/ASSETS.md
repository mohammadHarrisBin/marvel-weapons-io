# Third-party 3D assets and licences

Armory Yard uses a small set of free **CC0 1.0 Universal** (public domain) 3D models for the fighters, their hair, and two of the weapons. Everything else in the game is generated in code. No ripped, fan-made, film or Marvel-owned models, textures, sounds or names are used, and no fighter is a likeness of a real person or a film character.

## Downloaded models (all CC0 1.0)

| In game | File in `public/models/` | Source model | Pack | Author | Licence | Source |
| --- | --- | --- | --- | --- | --- | --- |
| Realistic fighter bodies (male, female) | `hero_man.glb`, `hero_woman.glb` | hero_man, hero_woman | Quaternius Universal Base Characters | Quaternius (quaternius.com) | CC0 1.0 | https://quaternius.com/packs/universalbasecharacters.html |
| Hair, beard and eyebrows | `hair_buzzed.glb`, `hair_long.glb`, `hair_buns.glb`, `hair_beard.glb`, `brows_m.glb`, `brows_f.glb` | Hairstyles pack | Quaternius Universal Base Characters (Hairstyles) | Quaternius | CC0 1.0 | same as above |
| Animation clips inside the body files | (same files) | Universal Animation Library 1 and 2 | Quaternius Universal Animation Library | Quaternius | CC0 1.0 | https://quaternius.com/packs/universalanimationlibrary.html |
| Captain's Shield | `shield_round.glb` | shield_round | KayKit Character Pack: Adventurers 1.0 | Kay Lousberg (kaylousberg.com) | CC0 1.0 | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 / https://kaylousberg.itch.io/kaykit-adventurers |
| Repulsor arm cannon | `repulsor.glb` | blaster-k | Kenney Blaster Kit 2.1 | Kenney (www.kenney.nl) | CC0 1.0 | https://kenney.nl/assets/blaster-kit |

The body files are the Quaternius Universal Base Characters merged with the Universal Animation Library 1 + 2 clips by the community "Animate Rigged Humanoid (No Blender)" mirror (https://github.com/NafisRayan/Animate-Rigged-Humanoid-No-Blender); the hair files come from the same CC0 Universal Base Characters download. Both sources are the original Quaternius CC0 assets.

Licence text:
- CC0 1.0 Universal: https://creativecommons.org/publicdomain/zero/1.0/
- KayKit licence text: https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/blob/main/LICENSE.txt ("Creative Commons Zero, CC0", free for personal, educational and commercial use, credit optional).
- Kenney Blaster Kit `LICENSE` inside the pack ("License: (Creative Commons Zero, CC0)", credit optional).
- Quaternius packs state CC0 1.0 on their pack pages (public domain, credit optional).

Attribution is not required by CC0; the game still credits Quaternius, Kay Lousberg and Kenney on the entry screen and in the README.

## Three hero looks

The game builds three realistic hero looks from the two CC0 bodies, the hair meshes and the armour built in code (`src/game/armour.ts`), each tinted per player:

| Look | Body | Hair / beard | Outfit |
| --- | --- | --- | --- |
| Warden | `hero_man` | `hair_buzzed`, `brows_m`, beard | black chest rig, six round steel plates, shoulder plates, quilted sleeves, belt with pouches |
| Raider | `hero_man` | `hair_long`, `brows_m`, beard | same plates plus a red cape with a gold clasp |
| Sentinel | `hero_woman` | `hair_buns`, `brows_f` | quilted armour, leather bracers, same plates, belt and boots |

## Models built in code (not third-party)

- **Armour** (`src/game/armour.ts`): black chest rig, six round metal plates with trim rings, shoulder caps, quilted sleeves, bracers, belt with pouches and buckles, trousers and boots, and the red cape. Built from cylinders, spheres, boxes and tori. Since Round 9 all parts are merged into two skinned meshes per hero (one vertex-coloured cloth material, one vertex-coloured metal material with environment reflection), bound to the base body skeleton (1 bone per outfit vertex). Hair, brows, beard and the short-hair cap are merged into one head-pinned mesh with a 3x3 canvas atlas.
- **Weapons** (`src/game/props.ts`): the Mjolnir war hammer (lathe-turned haft, steel head, gold rings), Infinity Gauntlet (chamfered plates, six faceted stones), Sling Ring (rune torus), Ten Rings (metal tori), and the **Healing Staff** (lathe-turned dark wood shaft, gold claw head, glowing green-teal gem, ground heal ring, floating plus particles).
- **Arena, effects and textures** (`src/game/yard.ts`, `fx.ts`, `textures.ts`): procedural canvas textures and geometry; all sounds are synthesized in `src/game/audio.ts`.

## How the payload is built

Sources are downloaded outside the repo and converted with [`scripts/build-assets.mjs`](../scripts/build-assets.mjs):

```bash
npm run assets -- <source-dir> public/models
```

The script:
1. Keeps only the 11 clips the game uses (renamed `idle`, `run`, `throw`, `chop`, `shoot`, `spell`, `heal`, `punch`, `block`, `hit`, `death`) from the Universal Animation Library and drops the rest.
2. Runs `@gltf-transform/cli optimize` with `--compress meshopt --texture-compress webp --texture-size 1024 --simplify false` for the two bodies (512 px for the small hair meshes).

| File | Raw source | Shipped | Notes |
| --- | --- | --- | --- |
| `hero_man.glb` | merged base body + anim packs (~14 MB, 36 clips) | 871 KB | 65 bones, ~14.3k triangles, 1024 px webp textures + normal map, 11 clips |
| `hero_woman.glb` | merged base body + anim packs | 900 KB | 65 bones, ~15k triangles, same clips |
| `hair_buzzed.glb` | | 52 KB | 512 px texture |
| `hair_long.glb` | | 92 KB | |
| `hair_buns.glb` | | 96 KB | |
| `hair_beard.glb` | | 54 KB | |
| `brows_m.glb` | | 54 KB | |
| `brows_f.glb` | | 69 KB | |
| `shield_round.glb` | 15 KB | 28 KB | KayKit, texture embedded |
| `repulsor.glb` | 36 KB | 26 KB | Kenney |
| **Total** | **~40 MB of sources** | **2.2 MB** | well under the 12 MB budget |

Runtime loading: `src/game/assets.ts` loads the files lazily while the entry screen is open, with a progress bar. Any failed file logs a warning and the game falls back to the procedural fighter / weapon for that part.

## Fonts

| Font | Files | Author | Licence | Source |
| --- | --- | --- | --- | --- |
| Barlow (500, 600, 700) | `public/fonts/barlow-{500,600,700}.woff2` | Jeremy Tribby | SIL Open Font License 1.1 | https://github.com/google/fonts/tree/main/ofl/barlow |
| Barlow Condensed (600, 700, 800) | `public/fonts/barlow-condensed-{600,700,800}.woff2` | Jeremy Tribby | SIL Open Font License 1.1 | https://github.com/google/fonts/tree/main/ofl/barlowcondensed |

The licence text ships next to the files as `public/fonts/OFL.txt`. The fonts are self-hosted (about 133 KB in total) and load before the join screen text paints.
