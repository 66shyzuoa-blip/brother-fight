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
  const rb=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x,at.y,at.z).setRotation(pq).setLinearDamping(.65).setAngularDamping(3).setCcdEnabled(true));
  const collider=world.createCollider(shape.setMass(mass).setFriction(.45).setRestitution(.05).setCollisionGroups(groups),rb);
  const joint=world.createImpulseJoint(RAPIER.JointData.spherical(anchor.clone().sub(parent.offset),offset.clone().negate()),parent.rb,rb,true);
  const bone={name,node,parent,anchor,offset,rb,collider,joint,prev:at.clone(),prevQ:pq.clone(),renderPos:at.clone(),renderQ:pq.clone()};bones.push(bone);byName[name]=bone;return bone;
 };
 const m=p.model;
 add('head',m.head,base,V(0,.48,.035),V(0,.04,0),RAPIER.ColliderDesc.ball(.39),.50);
 for(let i=0;i<2;i++){
  const sign=i===0?-1:1;
  const arm=add('arm'+i,m.arms[i],base,V(sign*.43,.14,0),V(0,-.125,0),RAPIER.ColliderDesc.capsule(.075,.15),.15);
  add('paw'+i,m.forearms[i],arm,V(0,-.25,0),V(0,-.13,.025),RAPIER.ColliderDesc.capsule(.075,.17),.20);
  const leg=add('leg'+i,m.legs[i],base,V(sign*.25,-.48,.01),V(0,-.10,0),RAPIER.ColliderDesc.capsule(.045,.15),.17);
  add('foot'+i,m.shins[i],leg,V(0,-.20,0),V(0,-.075,.075),RAPIER.ColliderDesc.ball(.16),.20);
 }
 p.bones=bones;p.byName=byName;p.colliders=[p.collider,...bones.map(b=>b.collider)];
}
export function resetRig(p,x,y,z){
 const q=heading(p.facing);p.rb.setRotation(q,true);p.prevQ.copy(q);p.renderQ.copy(q);
 for(const b of p.bones){
  const pq=quat(b.parent.rb),at=vec(b.parent.rb).add(b.anchor.clone().sub(b.parent.offset).applyQuaternion(pq)).add(b.offset.clone().applyQuaternion(pq));
  b.rb.setTranslation(at,true);b.rb.setRotation(pq,true);b.rb.setLinvel(V(),true);b.rb.setAngvel(V(),true);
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
// Velocity-driven pose servo for active limbs. Dynamic bodies and joints still
// resolve contacts; knocked-out limbs are not driven by this servo.
function limbServo(rb,target,dt,attack){
 const error=target.clone().multiply(quat(rb).invert()).normalize();
 if(error.w<0)error.set(-error.x,-error.y,-error.z,-error.w);
 const axis=V(error.x,error.y,error.z),len=axis.length();
 if(len>1e-6)axis.multiplyScalar(2*Math.atan2(len,error.w)/len);
 axis.multiplyScalar(attack?23:13);if(axis.length()>(attack?18:11))axis.setLength(attack?18:11);
 const v=rb.angvel(),blend=1-Math.exp(-(attack?34:22)*dt);
 rb.setAngvel(V(v.x,v.y,v.z).lerp(axis,blend),true);
}
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export function actionStroke(t){
 if(t<.22)return -.35*smooth(t/.22);
 if(t<.43)return -.35+1.35*smooth((t-.22)/.21);
 if(t<.66)return 1;
 return 1-smooth((t-.66)/.34);
}
export function driveRig(p,held,dt){
 const v=p.rb.linvel(),at=p.rb.translation(),speed=Math.hypot(v.x,v.z),ground=at.y<1.13&&Math.hypot(at.x,at.z)<5.03;
 const active=p.stun<=0&&held?.b!==p&&at.y>-.35;
 const recovering=active&&p.recover>0;
 const strength=recovering?Math.max(.12,1-p.recover/.75):1;
 const limbDamping=active?3:.35;
 for(const b of p.bones)b.rb.setAngularDamping(limbDamping);
 p.rb.setAngularDamping(active?2.5:.35);
 p.gait=damp(p.gait,active&&ground&&!recovering?Math.min(speed/3.2,1):0,9,dt);
 p.walk+=dt*(5.8+speed*2.0)*p.gait;
 const wave=Math.sin(p.walk)*p.gait,side=Math.cos(p.walk)*p.gait;
 let arm=[wave*.88,-wave*.88],leg=[-wave*.86,wave*.86],elbow=[-.35-Math.max(0,-wave)*.38,-.35-Math.max(0,wave)*.38],knee=[.12+Math.max(0,wave)*.78,.12+Math.max(0,-wave)*.78],spread=[-.31,.31],lean=.14*p.gait,twist=wave*.18,roll=side*.15;
 let armYaw=[0,0];
 if(p.anim>0&&p.duration>0){
  const t=clamp(1-p.anim/p.duration,0,1),stroke=actionStroke(t);
  if(p.action==='kick'){leg[1]=-1.85*stroke;knee[1]=.08;leg[0]=.30*stroke;arm=[-.9,.7];lean=-.42*stroke;}
  else if(p.action==='jump'){leg=[.28,.28];knee=[.55,.55];arm=[-.65,-.65];}
  else if(p.action==='grab'||p.action==='throw'){arm=[-1.6*stroke,-1.6*stroke];elbow=[-.18,-.18];spread=[-.05,.05];}
  else{
   // A wide hook: shoulder winds out, torso twists, then the paw sweeps across the front.
   const i=p.strikeSide??1,sign=i===0?-1:1;
   const load=t<.26?smooth(t/.26):1-smooth((t-.26)/.18);
   const swing=t<.24?0:smooth((t-.24)/.26)*(1-smooth((t-.66)/.34));
   arm[i]=-.88-.70*swing+.40*load;
   armYaw[i]=sign*(.95*load-.65*swing);
   elbow[i]=-.94*load-.12*swing-.22;
   spread[i]=sign*(.62*load+.12);
   arm[1-i]=-.40-.45*load;elbow[1-i]=-.62;
   twist=sign*(-.38*load+.48*swing);roll=-sign*.13*swing;lean=.09+.27*swing;
  }
 }
 if(held?.a===p){arm=[-1.45,-1.45];elbow=[-.22,-.22];spread=[-.13,.13];armYaw=[0,0];}
 if(recovering){arm=[-.65,-.65];elbow=[-.70,-.70];leg=[.35,.35];knee=[.65,.65];lean=.22;twist=roll=0;}
 if(active){
  const desired=heading(p.facing).multiply(rot(lean,twist,roll));
  // Balance assistance acts on the complete articulated mass, not only the torso.
  motor(p.rb,desired,62*strength,10*strength,.95*strength,dt);
  if(ground&&v.y<1.2&&p.liftLock<=0){
   const wanted=.94+Math.abs(Math.sin(p.walk))*.055*p.gait-(recovering?.16*(1-strength):0);
   const force=clamp(39+(wanted-at.y)*150-v.y*18,0,78)*strength;
   p.rb.applyImpulse(V(0,force*dt,0),true);
  }
 }
 for(const b of p.bones){
  const i=Number(b.name.slice(-1));let local;
  if(b.name==='head')local=rot(-lean*.5,0,wave*.09);
  else if(b.name.startsWith('arm'))local=rot(arm[i],armYaw[i],spread[i]);
  else if(b.name.startsWith('paw'))local=rot(elbow[i]);
  else if(b.name.startsWith('leg'))local=rot(leg[i],0,(i===0?-.11:.11));
  else local=rot(knee[i]);
  const parentQ=quat(b.parent.rb),head=b.name==='head';
  if(!active){
   // A soft angular limit prevents a limp joint from spinning all the way around.
   const rel=parentQ.clone().invert().multiply(quat(b.rb)).normalize();
   if(rel.w<0)rel.set(-rel.x,-rel.y,-rel.z,-rel.w);
   const a=2*Math.acos(clamp(rel.w,-1,1)),max=head?1.05:b.name.startsWith('paw')||b.name.startsWith('foot')?1.9:2.25;
   if(a>max){const limited=Q().slerp(rel,max/a);motor(b.rb,parentQ.multiply(limited),3,.15,.045,dt);}
   continue;
  }
  const target=parentQ.multiply(local);
  limbServo(b.rb,target,dt*strength,p.anim>0||held?.a===p);
 }
}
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
 const limb=a.byName[kind==='kick'?'foot1':'paw'+side];
 if(!limb)return false;
 for(const target of b.colliders){
  let contact=false;
  world.contactPair(limb.collider,target,m=>{if(m.numSolverContacts()>0)contact=true;});
  if(contact)return true;
 }
 // Forgiving swept-limb hit volume, limited to the actual hand/foot position.
 // This accommodates render/physics discrepancies without rewarding distant swings.
 const tip=vec(limb.rb).add(V(0,-.065,0).applyQuaternion(quat(limb.rb)));
 for(const target of [{rb:b.rb,rad:.36},...b.bones.map(x=>({rb:x.rb,rad:x.name==='head'?.39:.18}))]){
  const current=vec(target.rb),from=limb.prev||tip,delta=tip.clone().sub(from);
  const t=clamp(current.clone().sub(from).dot(delta)/Math.max(.00001,delta.lengthSq()),0,1);
  if(from.clone().addScaledVector(delta,t).distanceTo(current)<target.rad+(kind==='kick'?.27:.25))return true;
 }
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
  return world.createImpulseJoint(RAPIER.JointData.spherical(anchor,local),hand.rb,b.rb,true);
 }
 return null;
}

// Give every segment the same launch velocity; preserve articulated tumbling rather than dragging the trunk through its limbs.
export function launchRig(p,velocity,spin){
 for(const rb of [p.rb,...p.bones.map(b=>b.rb)]){
  const offset=vec(rb).sub(vec(p.rb)),v=velocity.clone().add(spin.clone().cross(offset).multiplyScalar(.35));
  rb.setLinvel(v,true);rb.setAngvel(spin,true);
 }
}

// Knockout does not retain a standing pose or a movement target.
export function dropRig(p,direction,power=1){
 const spin=V(direction.z*3.5, .55, -direction.x*3.5).multiplyScalar(power);
 const v=p.rb.linvel();launchRig(p,V(v.x,Math.max(.25,v.y),v.z),spin);
 for(const b of p.bones){b.rb.setAngularDamping(.35);b.rb.applyTorqueImpulse(V((Math.random()-.5)*.075,(Math.random()-.5)*.075,(Math.random()-.5)*.075),true);}
}
