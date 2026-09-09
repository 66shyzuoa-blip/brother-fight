# Stick Lab

A Three.js + Rapier MVP for a small, expressive character with physical limbs.

## Run

```sh
npm install
npm run dev
```

Open the local URL printed by the server. The Sites/Vinext shell hosts a client-only Three.js scene. No account, API key, model download, or GPU service is needed for the simulation itself.

## Try it

- **Throw:** click the character to launch a basketball at that spot. Throw power controls speed.
- **Test arm impact:** aims a physical projectile at the right forearm.
- **Pose:** drag blue hand targets in the camera plane. Foot targets slide on the ground. Goals clamp to reachable positions.
- **Ready / Guard / Reach:** try the same rig in different poses.
- **Muscle strength:** adjust how strongly limbs recover toward the IK pose.
- **Ragdoll:** release the pose and balance controllers; all 14 bodies fall under gravity.
- **Slow motion / pause / reset:** inspect contacts and start over.
- Right-drag to orbit; scroll to zoom. On touch devices select View to orbit or use two fingers to zoom.

## Structure

- `lib/rig/ik.ts`: two-bone IK with stable bend poles and reach limits.
- `lib/rig/physics.ts`: headless simulation, 14 dynamic bodies, spherical joints, balls, collision events, and a fixed 120 Hz step.
- `lib/rig/scene.ts`: Three.js rendering, picking, target dragging, camera, and effect lifecycle.
- `app/page.tsx`: controls. The renderer follows physical transforms; it never teleports limbs to animate them.

The simulation is reusable independently of the page: initialize with `initPhysics()`, construct `RigSimulation`, call `setPose()` / `setTarget()`, then call `step()` at a fixed rate. `parts`, `balls`, `onHit`, and `diagnostics()` expose state. Always call `dispose()` when finished.

## Physical model and current limits

IK calculates the desired pose. Bounded PD torques drive physical segments toward that pose. Spring forces at the pelvis and feet provide **assisted balance**. Projectiles collide with actual limb colliders and transfer impulses through joints. Ragdoll disables every pose and balance force.

This is a physics interaction MVP, not an autonomous athletic controller. There is no reinforcement learning, locomotion, full sports action library, or learned balance. Joints are spherical; anatomical hinge/twist limits and character self-collision are not implemented. Balls collide with each other, the character, the floor, and the low court boundary. Ball count is bounded at 24 and distant/old balls are removed. Turning muscles back on uses assisted recovery; Reset restores a clean stance immediately.

For a future learning experiment, keep this fixed-step environment and replace the pose controller with policy actions, observation/reward definitions, and repeatable episode resets. Training is outside this MVP.

## Validation

```sh
npm test
npx tsc --noEmit
npm run lint
npm run build
```

Tests check IK lengths, all three stances, joint drift, actual projectile collisions and recovery, physical target following, ball bounce, pool limits, ragdoll, and reset.
