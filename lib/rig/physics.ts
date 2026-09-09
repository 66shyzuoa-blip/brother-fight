import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { segmentTransform, solveTwoBone, vec } from './ik';

export const STEP = 1 / 120;
export type PoseName = 'ready' | 'guard' | 'reach';
export type TargetName = 'leftHand' | 'rightHand' | 'leftFoot' | 'rightFoot';
export type Part = {
  name: string;
  body: RAPIER.RigidBody;
  length: number;
  radius: number;
  shape: 'capsule' | 'head' | 'foot';
  goal: { position: Vector3; rotation: Quaternion };
  parent?: Part;
};
export type Ball = { id: number; body: RAPIER.RigidBody; radius: number; born: number };
export type Hit = { name: string; position: Vector3; speed: number };
const GROUP_WORLD = (1 << 16) | 6;
const GROUP_RIG = (2 << 16) | 5;
const GROUP_BALL = (4 << 16) | 7;
const POSES = {
  ready: { hip: [0, 1.04, 0], lean: .06, hands: [[-.48, 1.06, .18], [.48, 1.06, .18]], feet: [[-.27, .068, .02], [.27, .068, .02]] },
  guard: { hip: [0, .9, -.08], lean: .18, hands: [[-.37, 1.50, .38], [.37, 1.44, .43]], feet: [[-.36, .068, .2], [.36, .068, -.16]] },
  reach: { hip: [0, 1.03, 0], lean: .1, hands: [[-.46, 1.0, .12], [.51, 1.7, .54]], feet: [[-.28, .068, .1], [.29, .068, -.1]] },
};
let initPromise: Promise<void> | undefined;
export async function initPhysics() {
  initPromise ??= RAPIER.init();
  await initPromise;
}

/** Headless, fixed-step simulation. Rendering never writes physical transforms. */
export class RigSimulation {
  world: RAPIER.World;
  events: RAPIER.EventQueue;
  parts = new Map<string, Part>();
  balls: Ball[] = [];
  targets: Record<TargetName, Vector3>;
  resolvedTargets: Record<TargetName, Vector3>;
  pose: PoseName = 'ready';
  strength = .62;
  ragdoll = false;
  time = 0;
  hits = 0;
  onHit?: (hit: Hit) => void;
  private hip = vec(POSES.ready.hip);
  private lean = POSES.ready.lean;
  private ballId = 0;
  private colliderNames = new Map<number, string>();
  private colliderBalls = new Map<number, Ball>();
  private lastHitAt = new Map<string, number>();

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = STEP;
    this.world.numSolverIterations = 12;
    this.events = new RAPIER.EventQueue(true);
    this.targets = { leftHand: vec(POSES.ready.hands[0]), rightHand: vec(POSES.ready.hands[1]), leftFoot: vec(POSES.ready.feet[0]), rightFoot: vec(POSES.ready.feet[1]) };
    this.resolvedTargets = Object.fromEntries(Object.entries(this.targets).map(([k, v]) => [k, v.clone()])) as Record<TargetName, Vector3>;
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(20, .1, 20).setTranslation(0, -.1, 0).setFriction(.85).setRestitution(.45).setCollisionGroups(GROUP_WORLD));
    for (const [x, z, sx, sz] of [[-5, 0, .12, 5], [5, 0, .12, 5], [0, -5, 5, .12], [0, 5, 5, .12]]) {
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(sx, .13, sz).setTranslation(x, .13, z).setRestitution(.7).setCollisionGroups(GROUP_WORLD));
    }
    this.build();
    this.updateGoals(1);
  }

  private addPart(name: string, a: Vector3, b: Vector3, radius: number, mass: number, shape: Part['shape'] = 'capsule') {
    const tf = segmentTransform(a, b);
    if (shape !== 'capsule') tf.rotation.identity();
    const desc = RAPIER.RigidBodyDesc.dynamic().setTranslation(tf.position.x, tf.position.y, tf.position.z).setRotation(tf.rotation).setLinearDamping(.18).setAngularDamping(.8).setCcdEnabled(true).setAdditionalSolverIterations(4);
    const body = this.world.createRigidBody(desc);
    const cd = shape === 'head' ? RAPIER.ColliderDesc.ball(radius) : shape === 'foot' ? RAPIER.ColliderDesc.cuboid(.072, .06, .145) : RAPIER.ColliderDesc.capsule(Math.max(.01, tf.length / 2 - radius * .45), radius);
    const col = this.world.createCollider(cd.setMass(mass).setFriction(shape === 'foot' ? 1.5 : .5).setRestitution(.1).setCollisionGroups(GROUP_RIG).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
    const part: Part = { name, body, length: tf.length, radius, shape, goal: tf };
    this.parts.set(name, part);
    this.colliderNames.set(col.handle, name);
    return part;
  }

  private connect(parent: Part, child: Part, anchor: Vector3) {
    const local = (p: Part) => anchor.clone().sub(vec(p.body.translation())).applyQuaternion(new Quaternion().copy(p.body.rotation()).invert());
    const joint = this.world.createImpulseJoint(RAPIER.JointData.spherical(local(parent), local(child)), parent.body, child.body, true);
    joint.setContactsEnabled(false);
    child.parent = parent;
  }

  private build() {
    const p = this.computePose();
    const pelvis = this.addPart('pelvis', p.hip.clone().add(vec([-.13, 0, 0])), p.hip.clone().add(vec([.13, 0, 0])), .078, 3);
    const spine = this.addPart('spine', p.hip, p.waist, .063, 2);
    const chest = this.addPart('chest', p.waist, p.chest, .068, 3);
    const head = this.addPart('head', p.head.clone().add(vec([0, -.01, 0])), p.head.clone().add(vec([0, .01, 0])), .225, 1.4, 'head');
    this.connect(pelvis, spine, p.hip); this.connect(spine, chest, p.waist); this.connect(chest, head, p.chest.clone().add(vec([0, .09, 0])));
    // A short shoulder bar is part of the chest rigid body.
    const bar = RAPIER.ColliderDesc.capsule(.18, .048).setRotation(new Quaternion().setFromAxisAngle(vec([0, 0, 1]), Math.PI / 2)).setTranslation(0, chest.length / 2, 0).setMass(.2).setCollisionGroups(GROUP_RIG);
    this.colliderNames.set(this.world.createCollider(bar, chest.body).handle, 'chest');
    for (const side of ['left', 'right'] as const) {
      const arm = p[side].arm, leg = p[side].leg;
      const upperArm = this.addPart(`${side} upper arm`, p[side].shoulder, arm.middle, .052, .8);
      const forearm = this.addPart(`${side} forearm`, arm.middle, arm.end, .048, .65);
      this.connect(chest, upperArm, p[side].shoulder); this.connect(upperArm, forearm, arm.middle);
      const hand = RAPIER.ColliderDesc.ball(.073).setTranslation(0, forearm.length / 2, 0).setMass(.18).setCollisionGroups(GROUP_RIG).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
      this.colliderNames.set(this.world.createCollider(hand, forearm.body).handle, `${side} forearm`);
      const thigh = this.addPart(`${side} thigh`, p[side].hip, leg.middle, .061, 1.5);
      const shin = this.addPart(`${side} shin`, leg.middle, leg.end, .054, 1.1);
      const footPosition = leg.end.clone().add(vec([0, 0, .08]));
      const foot = this.addPart(`${side} foot`, footPosition.clone().add(vec([0, -.01, 0])), footPosition.clone().add(vec([0, .01, 0])), .06, .55, 'foot');
      this.connect(pelvis, thigh, p[side].hip); this.connect(thigh, shin, leg.middle); this.connect(shin, foot, leg.end);
    }
  }

  private computePose() {
    const hip = this.hip.clone();
    const direction = vec([0, Math.cos(this.lean), Math.sin(this.lean)]);
    const waist = hip.clone().addScaledVector(direction, .245);
    const chest = waist.clone().addScaledVector(direction, .245);
    const head = chest.clone().add(vec([0, .32, .02]));
    const sidePose = (side: 'left' | 'right') => {
      const sign = side === 'left' ? -1 : 1;
      const shoulder = chest.clone().add(vec([sign * .21, 0, 0]));
      const h = hip.clone().add(vec([sign * .12, 0, 0]));
      const arm = solveTwoBone(shoulder, this.targets[`${side}Hand`], vec([sign * .55, -.45, -.6]), .36, .34);
      const leg = solveTwoBone(h, this.targets[`${side}Foot`], vec([sign * .1, 0, 1]), .51, .50);
      this.resolvedTargets[`${side}Hand`].copy(arm.end);
      this.resolvedTargets[`${side}Foot`].copy(leg.end);
      return { shoulder, hip: h, arm, leg };
    };
    return { hip, waist, chest, head, left: sidePose('left'), right: sidePose('right') };
  }

  private updateGoals(blend: number) {
    const definition = POSES[this.pose];
    this.hip.lerp(vec(definition.hip), blend);
    this.lean += (definition.lean - this.lean) * blend;
    const p = this.computePose();
    const assign = (name: string, a: Vector3, b: Vector3, identity = false) => {
      const part = this.parts.get(name)!;
      const tf = segmentTransform(a, b);
      part.goal.position.copy(tf.position);
      part.goal.rotation.copy(identity ? new Quaternion() : tf.rotation);
    };
    assign('pelvis', p.hip.clone().add(vec([-.13, 0, 0])), p.hip.clone().add(vec([.13, 0, 0])));
    assign('spine', p.hip, p.waist); assign('chest', p.waist, p.chest);
    assign('head', p.head, p.head, true);
    for (const side of ['left', 'right'] as const) {
      const d = p[side];
      assign(`${side} upper arm`, d.shoulder, d.arm.middle);
      assign(`${side} forearm`, d.arm.middle, d.arm.end);
      assign(`${side} thigh`, d.hip, d.leg.middle);
      assign(`${side} shin`, d.leg.middle, d.leg.end);
      const f = d.leg.end.clone().add(vec([0, 0, .08]));
      assign(`${side} foot`, f, f, true);
    }
  }

  setPose(pose: PoseName) {
    this.pose = pose;
    const p = POSES[pose];
    (['left', 'right'] as const).forEach((s, i) => {
      this.targets[`${s}Hand`].copy(vec(p.hands[i]));
      this.targets[`${s}Foot`].copy(vec(p.feet[i]));
    });
  }

  setTarget(name: TargetName, point: Vector3) {
    const v = point.clone();
    v.x = Math.max(-1.3, Math.min(1.3, v.x));
    v.z = Math.max(-.9, Math.min(1.1, v.z));
    v.y = name.endsWith('Foot') ? .068 : Math.max(.3, Math.min(2.3, v.y));
    // Clamp to the reachable sphere; an unreachable target cannot stretch a limb.
    const side = name.startsWith('left') ? -1 : 1;
    const origin = name.endsWith('Foot') ? this.hip.clone().add(vec([side * .12, 0, 0])) : this.hip.clone().add(vec([side * .21, .49 * Math.cos(this.lean), .49 * Math.sin(this.lean)]));
    const reach = name.endsWith('Foot') ? 1.009 : .699;
    if (name.endsWith('Foot')) {
      const maxHorizontal = Math.sqrt(Math.max(.01, reach * reach - (origin.y - .068) ** 2));
      const offset = v.clone().sub(origin); offset.y = 0;
      if (offset.length() > maxHorizontal) offset.setLength(maxHorizontal);
      v.x = origin.x + offset.x; v.z = origin.z + offset.z;
    } else {
      const offset = v.clone().sub(origin);
      if (offset.length() > reach) v.copy(origin).add(offset.setLength(reach));
    }
    this.targets[name].copy(v);
  }

  spawnBall(position: Vector3, velocity = new Vector3(), radius = .145) {
    if (this.balls.length >= 24) this.removeBall(this.balls[0]);
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(position.x, position.y, position.z).setLinvel(velocity.x, velocity.y, velocity.z).setLinearDamping(.08).setAngularDamping(.12).setCcdEnabled(true));
    body.setAngvel({ x: velocity.z * .5, y: 1, z: -velocity.x * .5 }, true);
    const collider = this.world.createCollider(RAPIER.ColliderDesc.ball(radius).setMass(.72).setRestitution(.78).setFriction(.6).setCollisionGroups(GROUP_BALL).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
    const ball = { id: ++this.ballId, body, radius, born: this.time };
    this.balls.push(ball); this.colliderBalls.set(collider.handle, ball);
    return ball;
  }

  launchAt(target: Vector3, origin = target.clone().add(vec([0, .2, 3])), speed = 11) {
    const distance = origin.distanceTo(target);
    const travelTime = distance / speed;
    const velocity = target.clone().sub(origin).divideScalar(travelTime);
    velocity.y += 4.905 * travelTime;
    return this.spawnBall(origin, velocity);
  }

  hitArm() {
    const arm = this.parts.get('right forearm')!;
    const target = vec(arm.body.translation());
    return this.launchAt(target, target.clone().add(vec([.7, .12, 2.7])), 11);
  }

  removeBall(ball: Ball) {
    this.colliderBalls.delete(ball.body.collider(0).handle);
    this.world.removeRigidBody(ball.body);
    this.balls = this.balls.filter(b => b !== ball);
  }

  step() {
    this.time += STEP;
    this.updateGoals(1 - Math.exp(-8 * STEP));
    for (const part of this.parts.values()) {
      const body = part.body;
      body.resetForces(false); body.resetTorques(false);
      if (this.ragdoll) continue;
      const strength = Math.max(.04, this.strength);
      const isCore = ['pelvis', 'spine', 'chest'].includes(part.name);
      const isFoot = part.shape === 'foot';
      // Assisted balance: physical springs hold pelvis/feet near stance targets.
      // Arms receive torque only, so a hit can move them through their joints.
      if (part.name === 'pelvis' || isFoot) {
        const frequency = part.name === 'pelvis' ? 11 : 16;
        const mass = body.mass();
        const force = part.goal.position.clone().sub(vec(body.translation())).multiplyScalar(frequency ** 2 * mass).addScaledVector(vec(body.linvel()), -2 * .9 * frequency * mass);
        if (part.name === 'pelvis') force.y += 18.8 * 9.81;
        force.clampLength(0, isFoot ? 240 : 700);
        body.addForce(force, true);
      }
      const delta = part.goal.rotation.clone().multiply(new Quaternion().copy(body.rotation()).invert());
      if (delta.w < 0) delta.set(-delta.x, -delta.y, -delta.z, -delta.w);
      const axis = new Vector3(delta.x, delta.y, delta.z);
      const sin = axis.length();
      const angle = 2 * Math.atan2(sin, Math.max(0, delta.w));
      if (sin > 1e-6) axis.multiplyScalar(angle / sin); else axis.set(0, 0, 0);
      const freq = isCore ? 44 : isFoot ? 24 : 14 + strength * 44;
      const inertia = body.principalInertia();
      // Apply the full inertia tensor. A capsule's axial inertia is much smaller
      // than its bending inertia; one scalar destabilizes twist damping.
      const inertiaFrame = new Quaternion().copy(body.rotation()).multiply(new Quaternion().copy(body.principalInertiaLocalFrame()));
      const torque = axis.multiplyScalar(freq * freq).addScaledVector(vec(body.angvel()), -2 * .82 * freq);
      torque.applyQuaternion(inertiaFrame.clone().invert()).multiply(vec(inertia)).applyQuaternion(inertiaFrame);
      torque.clampLength(0, isCore ? 45 : 9);
      body.addTorque(torque, true);
    }
    this.world.step(this.events);
    this.events.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const ball = this.colliderBalls.get(h1) ?? this.colliderBalls.get(h2);
      const name = this.colliderNames.get(h1) ?? this.colliderNames.get(h2);
      if (!ball || !name) return;
      const key = `${ball.id}-${name}`;
      if (this.time - (this.lastHitAt.get(key) ?? -10) < .25) return;
      this.lastHitAt.set(key, this.time); this.hits++;
      this.onHit?.({ name, position: vec(ball.body.translation()), speed: vec(ball.body.linvel()).length() });
    });
    for (const ball of this.balls) {
      const p = ball.body.translation();
      if (p.y < -8 || Math.abs(p.x) > 18 || Math.abs(p.z) > 18 || this.time - ball.born > 60) this.removeBall(ball);
    }
  }

  reset() {
    this.ragdoll = false; this.setPose('ready'); this.hip.copy(vec(POSES.ready.hip)); this.lean = POSES.ready.lean;
    this.updateGoals(1);
    for (const part of this.parts.values()) {
      part.body.setTranslation(part.goal.position, true); part.body.setRotation(part.goal.rotation, true);
      part.body.setLinvel({ x: 0, y: 0, z: 0 }, true); part.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      part.body.resetForces(false); part.body.resetTorques(false);
    }
    for (const ball of this.balls) this.removeBall(ball);
    this.hits = 0; this.lastHitAt.clear();
  }

  diagnostics() {
    let maxJointError = 0;
    this.world.impulseJoints.forEach(joint => {
      const a = vec(joint.anchor1()).applyQuaternion(new Quaternion().copy(joint.body1().rotation())).add(vec(joint.body1().translation()));
      const b = vec(joint.anchor2()).applyQuaternion(new Quaternion().copy(joint.body2().rotation())).add(vec(joint.body2().translation()));
      maxJointError = Math.max(maxJointError, a.distanceTo(b));
    });
    return { maxJointError, hits: this.hits, pelvisHeight: this.parts.get('pelvis')!.body.translation().y, ballCount: this.balls.length };
  }

  dispose() { this.events.free(); this.world.free(); }
}
