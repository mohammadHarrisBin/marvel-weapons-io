// Build the runtime model payload in public/models from the downloaded CC0 sources.
// Usage: node scripts/build-assets.mjs <source-dir> [out-dir]
// Sources (all CC0 1.0, Quaternius):
//   - Universal Base Characters: base men / women + hairstyles (source-dir: human_male.glb, human_female.glb, hair/*.gltf)
//   - Universal Animation Library 1 + 2 clips, already merged into human_male.glb / human_female.glb
//   - shield_round.gltf (previous round, KayKit CC0) and blaster-k.glb (Kenney CC0) are kept as-is when present.
// Needs @gltf-transform/cli (devDependency) on PATH (npx).
import { NodeIO } from '@gltf-transform/core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const src = process.argv[2] || '/tmp/r8src';
const out = process.argv[3] || 'public/models';
fs.mkdirSync(out, { recursive: true });

// Source clip name -> short name used by src/game/assets.ts.
const HERO_ANIMS = {
  Idle_Loop: 'idle',
  Jog_Fwd_Loop: 'run',
  OverhandThrow: 'throw',
  Sword_Attack: 'chop',
  Pistol_Shoot: 'shoot',
  Spell_Simple_Shoot: 'spell',
  Spell_Simple_Idle_Loop: 'heal',
  Punch_Cross: 'punch',
  Idle_Shield_Loop: 'block',
  Hit_Chest: 'hit',
  Death01: 'death',
};

const io = new NodeIO();
const heroes = {
  hero_man: 'human_male.glb',
  hero_woman: 'human_female.glb',
};

for (const [name, file] of Object.entries(heroes)) {
  const doc = await io.read(path.join(src, file));
  const root = doc.getRoot();
  let kept = 0;
  for (const anim of root.listAnimations()) {
    const short = HERO_ANIMS[anim.getName()];
    if (!short) anim.dispose();
    else {
      anim.setName(short);
      kept++;
    }
  }
  const tmp = path.join(out, `${name}.pruned.glb`);
  await io.write(tmp, doc);
  execFileSync('npx', [
    'gltf-transform', 'optimize', tmp, path.join(out, `${name}.glb`),
    '--compress', 'meshopt',
    '--texture-compress', 'webp',
    '--texture-size', '1024',
    '--simplify', 'false',
  ], { stdio: 'inherit' });
  fs.rmSync(tmp);
  console.log(`${name}: kept ${kept} clips, ${(fs.statSync(path.join(out, `${name}.glb`)).size / 1024).toFixed(0)} KB`);
}

// Hairstyles: small static meshes positioned at the character origin in the rest pose.
const hairs = {
  hair_beard: 'Hair_Beard.gltf',
  hair_buzzed: 'Hair_Buzzed.gltf',
  hair_long: 'Hair_Long.gltf',
  hair_buns: 'Hair_Buns.gltf',
  brows_m: 'Eyebrows_Regular.gltf',
  brows_f: 'Eyebrows_Female.gltf',
};
for (const [name, file] of Object.entries(hairs)) {
  const inFile = path.join(src, 'hair', file);
  if (!fs.existsSync(inFile)) {
    console.warn(`missing ${inFile}, skipped`);
    continue;
  }
  execFileSync('npx', [
    'gltf-transform', 'optimize', inFile, path.join(out, `${name}.glb`),
    '--compress', 'meshopt',
    '--texture-compress', 'webp',
    '--texture-size', '512',
    '--simplify', 'false',
  ], { stdio: 'inherit' });
  console.log(`${name}: ${(fs.statSync(path.join(out, `${name}.glb`)).size / 1024).toFixed(1)} KB`);
}
