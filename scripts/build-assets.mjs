// Build the runtime model payload in public/models from the downloaded CC0 sources.
// Usage: node scripts/build-assets.mjs <source-dir> [out-dir]
// Sources: KayKit Adventurers (CC0) characters + round shield, Kenney Blaster Kit (CC0) blaster-k.
// Needs @gltf-transform/cli (devDependency) on PATH (npx).
import { NodeIO } from '@gltf-transform/core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const src = process.argv[2] || '/tmp/assets';
const out = process.argv[3] || 'public/models';
fs.mkdirSync(out, { recursive: true });

const HERO_ANIMS = new Set([
  'Idle',
  'Running_A',
  '1H_Melee_Attack_Chop',
  '2H_Melee_Attack_Chop',
  '1H_Ranged_Shoot',
  'Throw',
  'Spellcast_Shoot',
  'Spellcast_Raise',
  'Unarmed_Melee_Attack_Punch_A',
  'Block',
  'Hit_A',
  'Death_A',
]);

const io = new NodeIO();
const heroes = {
  'hero_knight': 'kaykit/Characters/Knight.glb',
  'hero_barbarian': 'kaykit/Characters/Barbarian.glb',
  'hero_mage': 'kaykit/Characters/Mage.glb',
  'hero_rogue': 'kaykit/Characters/Rogue.glb',
  'hero_rogue_hooded': 'kaykit/Characters/Rogue_Hooded.glb',
};

for (const [name, rel] of Object.entries(heroes)) {
  const doc = await io.read(path.join(src, rel));
  const root = doc.getRoot();
  let kept = 0;
  for (const anim of root.listAnimations()) {
    if (!HERO_ANIMS.has(anim.getName())) anim.dispose();
    else kept++;
  }
  // The pack ships its own swords and shields attached to the hands; drop them so only the hero remains.
  // Every hero carries a different set of pack weapons in its hand slots; clear all of them.
  const drop = /(sword|shield|axe|wand|staff|quiver|spellbook|dagger|mug|smokebomb|crossbow|bow|arrow)/i;
  for (const node of root.listNodes()) {
    if (/^handslot\.?[lr]$/i.test(node.getName())) {
      for (const child of node.listChildren()) {
        if (child.getMesh() !== null) child.dispose();
      }
    } else if (drop.test(node.getName()) && node.getMesh() !== null) {
      node.dispose();
    }
  }
  const tmp = path.join(out, `${name}.pruned.glb`);
  await io.write(tmp, doc);
  execFileSync('npx', [
    'gltf-transform', 'optimize', tmp, path.join(out, `${name}.glb`),
    '--compress', 'meshopt',
    '--texture-size', '256',
  ], { stdio: 'inherit' });
  fs.rmSync(tmp);
  console.log(`${name}: kept ${kept} animations, ${(fs.statSync(path.join(out, `${name}.glb`)).size / 1024).toFixed(0)} KB`);
}

// Weapons: KayKit round shield (CC0) and Kenney blaster-k (CC0).
const simple = [
  ['shield_round', 'kaykit/weapons/shield_round.gltf'],
  ['repulsor', 'kenney_blaster/kenney-blaster-kit/Models/GLB format/blaster-k.glb'],
];
for (const [name, rel] of simple) {
  execFileSync('npx', [
    'gltf-transform', 'optimize', path.join(src, rel), path.join(out, `${name}.glb`),
    '--compress', 'meshopt',
    '--texture-size', '256',
  ], { stdio: 'inherit' });
  console.log(`${name}: ${(fs.statSync(path.join(out, `${name}.glb`)).size / 1024).toFixed(1)} KB`);
}
