import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { RigSimulation, initPhysics } from '../lib/rig/physics';
import { solveTwoBone, vec } from '../lib/rig/ik';

await initPhysics();
const steps = (sim: RigSimulation, count: number) => { for (let i = 0; i < count; i++) sim.step(); };
const hand = (sim: RigSimulation) => {
  const part = sim.parts.get('right forearm')!;
  return vec([0, part.length / 2, 0]).applyQuaternion(new Quaternion().copy(part.body.rotation())).add(vec(part.body.translation()));
};

await test('IK preserves both bone lengths at normal, unreachable, coincident, and collinear targets', () => {
  const start = vec([.2, 1.5, 0]);
  for (const target of [vec([.5, 1.1, .3]), vec([5, 8, 4]), start.clone(), vec([.2, 1.1, 0])]) {
    for (const pole of [vec([0, -1, 0]), vec([1, 0, 0])]) {
      const result = solveTwoBone(start, target, pole, .36, .34);
      assert.ok(Math.abs(result.middle.distanceTo(start) - .36) < 1e-6);
      assert.ok(Math.abs(result.middle.distanceTo(result.end) - .34) < 1e-6);
      assert.ok(result.end.distanceTo(start) <= .7);
      assert.ok(result.end.toArray().every(Number.isFinite));
    }
  }
});

await test('all supported poses maintain stable physical joints and floor contact', () => {
  const sim = new RigSimulation();
  try {
    assert.equal(sim.parts.size, 14);
    for (const pose of ['ready', 'guard', 'reach'] as const) {
      sim.setPose(pose); steps(sim, 900);
      const d = sim.diagnostics();
      assert.ok(d.maxJointError < .015, `${pose}: joint drift ${d.maxJointError}`);
      assert.ok(d.pelvisHeight > .75 && d.pelvisHeight < 1.2);
      for (const part of sim.parts.values()) {
        const p = part.body.translation();
        assert.ok([p.x, p.y, p.z].every(Number.isFinite));
        assert.ok(part.body.isDynamic(), `${part.name} must respond to physics`);
      }
      for (const side of ['left', 'right']) assert.ok(sim.parts.get(`${side} foot`)!.body.translation().y >= .035);
    }
  } finally { sim.dispose(); }
});

await test('a real ball collision moves the forearm, then muscles recover its pose', () => {
  const sim = new RigSimulation();
  try {
    steps(sim, 600);
    const arm = sim.parts.get('right forearm')!, before = vec(arm.body.translation());
    sim.hitArm(); let displacement = 0;
    for (let i = 0; i < 240; i++) { sim.step(); displacement = Math.max(displacement, vec(arm.body.translation()).distanceTo(before)); }
    assert.ok(sim.hits > 0, 'projectile must actually collide');
    assert.ok(displacement > .15, `impact displacement only ${displacement}`);
    for (const ball of sim.balls) sim.removeBall(ball);
    steps(sim, 900);
    assert.ok(vec(arm.body.translation()).distanceTo(before) < .04, 'arm should recover after impact');
    assert.ok(sim.diagnostics().maxJointError < .015);
  } finally { sim.dispose(); }
});

await test('dragging hand and foot targets changes the physical pose without stretching the rig', () => {
  const sim = new RigSimulation();
  try {
    steps(sim, 600); const before = hand(sim);
    sim.setTarget('rightHand', vec([.55, 1.6, .48]));
    sim.setTarget('leftFoot', vec([-8, 5, 4]));
    assert.equal(sim.targets.leftFoot.y, .068);
    assert.ok(sim.targets.leftFoot.distanceTo(vec([-.12, 1.04, 0])) < 1.011);
    steps(sim, 900);
    assert.ok(hand(sim).distanceTo(before) > .25);
    assert.ok(hand(sim).distanceTo(sim.targets.rightHand) < .16, 'physical hand should follow its IK target');
    assert.ok(sim.diagnostics().maxJointError < .015);
  } finally { sim.dispose(); }
});

await test('balls bounce, the pool remains bounded, and ragdoll/reset change physical behavior', () => {
  const sim = new RigSimulation();
  try {
    const ball = sim.spawnBall(vec([2, 2, 0])); let bounced = false;
    for (let i = 0; i < 240; i++) { sim.step(); if (ball.body.linvel().y > 1) bounced = true; }
    assert.ok(bounced, 'ball must bounce off the floor');
    for (let i = 0; i < 35; i++) sim.spawnBall(vec([2, 3 + i * .31, 0]), new Vector3());
    assert.equal(sim.balls.length, 24);
    sim.ragdoll = true; steps(sim, 600);
    assert.ok(sim.diagnostics().pelvisHeight < .3, 'ragdoll must fall without balance assistance');
    sim.reset(); steps(sim, 600);
    assert.equal(sim.balls.length, 0); assert.equal(sim.hits, 0); assert.equal(sim.ragdoll, false);
    assert.ok(sim.diagnostics().pelvisHeight > .95);
  } finally { sim.dispose(); }
});
