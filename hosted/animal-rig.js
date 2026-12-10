import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const Q=()=>new T.Quaternion();
const quat=b=>{const q=b.rotation();return new T.Quaternion(q.x,q.y,q.z,q.w);};
const vec=b=>{const p=b.translation();return V(p.x,p.y,p.z);};
const yaxis=V(0,1,0);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const damp=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
const rot=(x=0,y=0,z=0)=>Q().setFromEuler(new T.Euler(x,y,z,'XYZ'));
export const heading=y=>Q().setFromAxisAngle(yaxis,y);
// Each animal has ten dynamic rigid bodies: trunk, head, four arm segments and four leg segments.
// Spherical joints constrain their pivots; limited torque tracks a procedural pose, rather than teleporting limbs.
export function makeRig(world,p,groups){
 const bones=[],byName={},base={rb:p.rb,offset:V(),renderPos:p.renderPos,renderQ:p.renderQ};
 const add=(name,node,parent,anchor,offset,shape,mass)=>{
  const pq=quat(parent.rb), at=vec(parent.rb).add(anchor.clone().sub(parent.offset).applyQuaternion(pq)).add(offset.clone().applyQuaternion(pq));
  const rb=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x,at.y,at.z).setRotation(pq));
  const collider=world.createCollider(shape.setMass(mass).setFriction(.45).setRestitution(.05).setCollisionGroups(groups).setSensor(true),rb);
  const joint=null;
  const bone={name,node,parent,anchor,offset,rb,collider,joint,prev:at.clone(),prevQ:pq.clone(),renderPos:at.clone(),renderQ:pq.clone(),localQ:Q(),recoverQ:Q()};bones.push(bone);byName[name]=bone;return bone;
 };
 const m=p.model;
 add('head',m.head,base,V(0,.48,.035),V(0,.04,0),RAPIER.ColliderDesc.ball(.39),.50);
 for(let i=0;i<2;i++){
  const sign=i===0?-1:1;
  const arm=add('arm'+i,m.arms[i],base,V(sign*.43,.14,0),V(0,-.15,0),RAPIER.ColliderDesc.capsule(.085,.17),.15);
  add('paw'+i,m.forearms[i],arm,V(0,-.30,0),V(0,-.15,.025),RAPIER.ColliderDesc.capsule(.085,.18),.20);
  const leg=add('leg'+i,m.legs[i],base,V(sign*.25,-.48,.01),V(0,-.10,0),RAPIER.ColliderDesc.capsule(.045,.15),.17);
  add('foot'+i,m.shins[i],leg,V(0,-.20,0),V(0,-.075,.075),RAPIER.ColliderDesc.ball(.16),.20);
 }
 p.bones=bones;p.byName=byName;p.colliders=[p.collider,...bones.map(b=>b.collider)];p.world=world;p.ragdoll=false;p.recoverRoot=quat(p.rb);p.rb.lockRotations(true,true);
}
export function resetRig(p,x,y,z){
 setRagdoll(p,false);const q=heading(p.facing);p.rb.setRotation(q,true);p.prevQ.copy(q);p.renderQ.copy(q);
 for(const b of p.bones){
  const pq=quat(b.parent.rb),at=vec(b.parent.rb).add(b.anchor.clone().sub(b.parent.offset).applyQuaternion(pq)).add(b.offset.clone().applyQuaternion(pq));
  b.rb.setTranslation(at,true);b.rb.setRotation(pq,true);b.rb.setNextKinematicTranslation(at);b.rb.setNextKinematicRotation(pq);b.localQ.identity();
  b.prev.copy(at);b.prevQ.copy(pq);b.renderPos.copy(at);b.renderQ.copy(pq);
 }
}
export function captureRig(p){for(const b of p.bones){b.prev.copy(vec(b.rb));b.prevQ.copy(quat(b.rb));}}
function motor(rb,target,k,drag,cap,dt){
 const error=target.clone().multiply(quat(rb).invert()).normalize();if(error.w<0)error.set(-error.x,-error.y,-error.z,-error.w);
 const axis=V(error.x,error.y,error.z),len=axis.length();if(len>1e-6)axis.multiplyScalar(2*Math.atan2(len,Math.max(0,error.w))/len);
 const v=rb.angvel();axis.multiplyScalar(k).addScaledVector(V(v.x,v.y,v.z),-drag).multiplyScalar(dt);if(axis.length()>cap)axis.setLength(cap);
 rb.applyTorqueImpulse(axis,true);
}
// Conscious poses are directly authored. Only the torso is dynamic in this mode;
// all limbs switch to dynamic jointed bodies when the character goes limp.
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const mix=(a,b,t)=>a.clone().slerp(b,smooth(t));
const toward=(x,y,z)=>Q().setFromUnitVectors(V(0,-1,0),V(x,y,z).normalize());
export function setRagdoll(p,on){
 if(p.ragdoll===on)return;
 p.ragdoll=on;const world=p.world;
 if(on){
  p.rb.lockRotations(false,true);p.rb.setAngularDamping(.28);const v=p.rb.linvel();
  for(const b of p.bones){
   const old=vec(b.rb),q=quat(b.rb),vel=b.rb.linvel();
   b.rb.setBodyType(RAPIER.RigidBodyType.Dynamic,true);b.collider.setSensor(false);
   b.rb.setTranslation(old,true);b.rb.setRotation(q,true);
   const inherited=V(vel.x-v.x,vel.y-v.y,vel.z-v.z);if(inherited.length()>3)inherited.setLength(3);
   b.rb.setLinvel(V(v.x,v.y,v.z).addScaledVector(inherited,.5),true);
   b.rb.setAngvel(V(),true);b.rb.setLinearDamping(.2);b.rb.setAngularDamping(.3);
   b.joint=world.createImpulseJoint(RAPIER.JointData.spherical(b.anchor.clone().sub(b.parent.offset),b.offset.clone().negate()),b.parent.rb,b.rb,true);
  }
 }else{
  p.recoverRoot.copy(quat(p.rb));
  for(const b of p.bones)b.recoverQ.copy(quat(b.parent.rb).invert().multiply(quat(b.rb)));
  for(const b of p.bones){
   if(b.joint){world.removeImpulseJoint(b.joint,true);b.joint=null;}
   b.collider.setSensor(true);b.rb.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
   b.rb.setNextKinematicTranslation(vec(b.rb));b.rb.setNextKinematicRotation(quat(b.rb));
  }
  p.rb.lockRotations(true,true);p.rb.setAngvel(V(),true);p.rb.setAngularDamping(2.5);
 }
}
function poseTargets(p,held,dt){
 const v=p.rb.linvel(),speed=Math.hypot(v.x,v.z),at=p.rb.translation(),ground=at.y<1.15&&p.liftLock<=0;
 p.gait=damp(p.gait,ground&&!p.recover?Math.min(speed/3.2,1):0,13,dt);
 p.walk+=dt*(4.8+speed*2.1)*p.gait;
 const wave=Math.sin(p.walk)*p.gait,side=Math.cos(p.walk)*p.gait;
 const arms=[rot(wave*.82,0,-.25),rot(-wave*.82,0,.25)],paws=[rot(-.15-Math.max(0,-wave)*.42),rot(-.15-Math.max(0,wave)*.42)];
 const legs=[rot(-wave*.85,0,-.08),rot(wave*.85,0,.08)],feet=[rot(.10+Math.max(0,wave)*.82),rot(.10+Math.max(0,-wave)*.82)];
 let lean=.13*p.gait,twist=-wave*.15,roll=side*.13,head=rot(-lean*.65,-twist*.6,-roll*.7),bob=Math.abs(Math.sin(p.walk))*.075*p.gait;
 const setArm=(i,upper,lower,t)=>{arms[i]=mix(arms[i],upper,t);paws[i]=mix(paws[i],upper.clone().invert().multiply(lower),t);};
 if(p.anim>0&&p.duration>0){
  const t=clamp(1-p.anim/p.duration,0,1),fade=smooth(t/.11)*(1-smooth((t-.78)/.22));
  if(p.action==='punch'){
   const i=p.strikeSide??1,sign=i===0?-1:1;
   const loadU=toward(sign*.92,-.18,-.62),loadF=toward(-sign*.12,-.10,.98);
   const hitU=toward(-sign*.37,.04,.96),hitF=toward(-sign*.53,.10,.87);
   const followU=toward(-sign*.85,-.12,.55),followF=toward(-sign*.95,-.20,.26);
   const qU=t<.24?loadU:t<.43?mix(loadU,hitU,(t-.24)/.19):mix(hitU,followU,(t-.43)/.34);
   const qF=t<.24?loadF:t<.43?mix(loadF,hitF,(t-.24)/.19):mix(hitF,followF,(t-.43)/.34);
   setArm(i,qU,qF,fade);setArm(1-i,toward(-sign*.28,-.47,.85),toward(sign*.18,.35,.90),fade*.8);
   const bodyTurn=t<.24?-.46:smooth((t-.24)/.19)*.99-.46;
   twist=sign*bodyTurn*fade;lean+=.19*fade;roll-=sign*.13*fade;
   legs[1-i]=mix(legs[1-i],rot(-.33),fade);feet[1-i]=mix(feet[1-i],rot(.35),fade);
   head=rot(-.12*fade,-twist*.4,roll*.45);bob+=.035*fade;
  }else if(p.action==='kick'){
   const extend=smooth(t/.27)*(1-smooth((t-.67)/.33));
   legs[1]=mix(legs[1],rot(-1.95),extend);feet[1]=mix(feet[1],rot(.05),extend);
   legs[0]=mix(legs[0],rot(-.45),fade);feet[0]=mix(feet[0],rot(.90),fade);
   setArm(0,toward(-.6,-.1,.8),toward(-.4,.45,.6),fade);setArm(1,toward(.7,-.1,-.6),toward(.55,.10,.8),fade);
   lean=-.48*fade;twist=-.18*fade;roll=.15*fade;head=rot(.28*fade);
  }else if(p.action==='jump'){
   for(let i=0;i<2;i++){legs[i]=mix(legs[i],rot(-.32),fade);feet[i]=mix(feet[i],rot(.85),fade);arms[i]=mix(arms[i],rot(-.90,0,i===0?-.45:.45),fade);}
   lean=.10*fade;
  }else if(p.action==='grab'||p.action==='throw'){
   for(let i=0;i<2;i++){const sign=i===0?-1:1;setArm(i,toward(-sign*.12,-.05,.99),toward(-sign*.19,.13,.98),fade);}
   lean=.20*fade;
  }
 }
 if(held?.a===p){for(let i=0;i<2;i++){const sign=i===0?-1:1;setArm(i,toward(-sign*.13,.08,.99),toward(-sign*.2,.18,.96),1);}lean=.10;}
 if(p.hitFlash>0&&p.stun<=0){const f=clamp(p.hitFlash/.22,0,1);lean-=.32*f;roll+=.18*f;head=rot(.30*f,0,-.18*f);}
 return {root:heading(p.facing).multiply(rot(lean,twist,roll)),local:{head,arm0:arms[0],arm1:arms[1],paw0:paws[0],paw1:paws[1],leg0:legs[0],leg1:legs[1],foot0:feet[0],foot1:feet[1]},bob};
}
function placeRig(p,dt,predict,teleport=false){
 const rootQ=quat(p.rb),rootP=vec(p.rb);
 if(predict){const v=p.rb.linvel();rootP.addScaledVector(V(v.x,v.y,v.z),dt);}
 const placed=new Map([[p.rb,{pos:rootP,q:rootQ}]]);
 for(const b of p.bones){
  const parent=placed.get(b.parent.rb),q=parent.q.clone().multiply(b.localQ);
  const pos=parent.pos.clone().add(b.anchor.clone().sub(b.parent.offset).applyQuaternion(parent.q)).add(b.offset.clone().applyQuaternion(q));
  if(teleport){b.rb.setTranslation(pos,true);b.rb.setRotation(q,true);}
  b.rb.setNextKinematicTranslation(pos);b.rb.setNextKinematicRotation(q);placed.set(b.rb,{pos,q});
 }
}
export function driveRig(p,held,dt){
 const at=p.rb.translation(),v=p.rb.linvel(),outside=at.y<-.25||Math.hypot(at.x,at.z)>5.48;
 const limp=p.stun>0||held?.b===p||outside;
 setRagdoll(p,limp);
 if(limp){
  for(const b of p.bones){
   const parent=quat(b.parent.rb),rel=parent.clone().invert().multiply(quat(b.rb)).normalize();
   if(rel.w<0)rel.set(-rel.x,-rel.y,-rel.z,-rel.w);
   const a=2*Math.acos(clamp(rel.w,-1,1)),limit=b.name==='head'?1.1:2.35;
   if(a>limit){const target=parent.multiply(Q().slerp(rel,limit/a)),err=target.multiply(quat(b.rb).invert());if(err.w<0)err.set(-err.x,-err.y,-err.z,-err.w);b.rb.applyTorqueImpulse(V(err.x,err.y,err.z).multiplyScalar(.045),true);}
  }return;
 }
 const pose=poseTargets(p,held,dt),recover=p.recover>0,t=recover?smooth(1-p.recover/.85):1;
 p.rb.setRotation(recover?p.recoverRoot.clone().slerp(pose.root,t):pose.root,true);p.rb.setAngvel(V(),true);
 for(const b of p.bones)b.localQ.copy(recover?b.recoverQ.clone().slerp(pose.local[b.name],t):pose.local[b.name]);
 if(p.liftLock<=0&&at.y<1.17&&Math.hypot(at.x,at.z)<5.0&&v.y<2){
  const want=.94+pose.bob-(recover?.22*(1-t):0),force=clamp(19.2+(want-at.y)*105-v.y*15,0,65);
  p.rb.applyImpulse(V(0,force*dt,0),true);
 }
 placeRig(p,dt,true);
}
export function syncRig(p){if(!p.ragdoll)placeRig(p,0,false,true);}
export function renderRig(p,alpha,dt){
 for(const b of p.bones){
  b.renderPos.copy(b.prev).lerp(vec(b.rb),alpha);
  b.renderQ.copy(b.prevQ).slerp(quat(b.rb),alpha);
  const pq=b.parent.renderQ, pp=b.parent.renderPos;
  const pivot=b.renderPos.clone().sub(b.offset.clone().applyQuaternion(b.renderQ));
  const parentPivot=pp.clone().sub(b.parent.offset.clone().applyQuaternion(pq));
  b.node.position.copy(pivot.sub(parentPivot).applyQuaternion(pq.clone().invert()));
  b.node.quaternion.copy(pq.clone().invert().multiply(b.renderQ));
 }
}
export function strikingContact(world,a,b,kind,side=1){
 const limb=a.byName[kind==='kick'?'foot1':'paw'+side];if(!limb)return false;
 const off=kind==='kick'?V(0,-.02,.13):V(0,-.09,.025);
 const from=limb.prev.clone().add(off.clone().applyQuaternion(limb.prevQ)),tip=vec(limb.rb).add(off.clone().applyQuaternion(quat(limb.rb))),delta=tip.clone().sub(from);
 const targets=[{rb:b.rb,rad:.43},...b.bones.map(x=>({rb:x.rb,rad:x.name==='head'?.42:.20}))];
 for(const target of targets){const current=vec(target.rb),t=clamp(current.clone().sub(from).dot(delta)/Math.max(.00001,delta.lengthSq()),0,1);if(from.clone().addScaledVector(delta,t).distanceTo(current)<target.rad+(kind==='kick'?.23:.22))return true;}
 return false;
}
export function grabJoint(world,a,b){
 const center=vec(b.rb),anchor=V(0,-.05,.025);
 const hands=[a.byName.paw0,a.byName.paw1].map(hand=>({hand,point:vec(hand.rb).add(anchor.clone().applyQuaternion(quat(hand.rb)))}));
 hands.sort((x,y)=>x.point.distanceToSquared(center)-y.point.distanceToSquared(center));
 for(const {hand,point} of hands){
  const local=point.clone().sub(center).applyQuaternion(quat(b.rb).invert());
  if(local.length()>.65)continue;
  // Preserve current anchor on both bodies to prevent a teleport at attachment.
  setRagdoll(b,true);return world.createImpulseJoint(RAPIER.JointData.spherical(anchor,local),hand.rb,b.rb,true);
 }
 return null;
}

// Give every segment the same launch velocity; preserve articulated tumbling rather than dragging the trunk through its limbs.
export function launchRig(p,velocity,spin){
 p.rb.setLinvel(velocity,true);if(!p.ragdoll)return;
 for(const rb of [p.rb,...p.bones.map(b=>b.rb)]){
  const offset=vec(rb).sub(vec(p.rb)),v=velocity.clone().add(spin.clone().cross(offset).multiplyScalar(.35));
  rb.setLinvel(v,true);rb.setAngvel(spin,true);
 }
}

// Knockout does not retain a standing pose or a movement target.
export function dropRig(p,direction,power=1){
 setRagdoll(p,true);const spin=V(direction.z*3.5, .55, -direction.x*3.5).multiplyScalar(power);
 const v=p.rb.linvel();launchRig(p,V(v.x,Math.max(.25,v.y),v.z),spin);
 for(const b of p.bones){b.rb.setAngularDamping(.35);b.rb.applyTorqueImpulse(V((Math.random()-.5)*.075,(Math.random()-.5)*.075,(Math.random()-.5)*.075),true);}
}
