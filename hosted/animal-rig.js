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
export function driveRig(p,held,dt){
 const v=p.rb.linvel(),speed=Math.hypot(v.x,v.z),ground=p.rb.translation().y<1.02;
 const active=p.stun<=0&&held?.b!==p&&p.rb.translation().y>-.35;
 p.gait=damp(p.gait,active&&ground?Math.min(speed/3.7,1):0,10,dt);
 p.walk+=dt*(5+speed*2)*p.gait;
 const wave=Math.sin(p.walk)*p.gait;
 let arm=[wave*.65,-wave*.65],leg=[-wave*.60,wave*.60],elbow=[-.26,-.26],knee=[.12,.12],spread=[-.30,.30],lean=.10*p.gait;
 if(p.anim>0&&p.duration>0){
  const t=clamp(1-p.anim/p.duration,0,1),stroke=t<.24?-.32*Math.sin(t/.24*Math.PI):Math.sin((t-.24)/.76*Math.PI);
  if(p.action==='kick'){leg[1]=-1.55*stroke;knee[1]=.12;arm=[-.7,.5];lean=-.23*stroke;}
  else if(p.action==='jump'){leg=[.28,.28];knee=[.55,.55];arm=[-.65,-.65];}
  else if(p.action==='grab'||p.action==='throw'){arm=[-1.4*stroke,-1.4*stroke];elbow=[-.35,-.35];}
  else{arm[1]=-1.48*stroke;elbow[1]=-.62*stroke;arm[0]=.25;lean=.12*stroke;}
 }
 if(held?.a===p){arm=[-1.3,-1.3];elbow=[-.22,-.22];spread=[-.13,.13];}
 if(active){
  const desired=heading(p.facing).multiply(rot(lean,0,wave*.07));
  motor(p.rb,desired,24,3.5,.45,dt);
  // Assisted balance keeps the torso supported; the actual limbs remain dynamic.
  const at=p.rb.translation();
  if(ground&&Math.hypot(at.x,at.z)<5.05&&v.y<1.0){
   const force=clamp((.83-at.y)*72-v.y*8,0,23);
   p.rb.applyImpulse(V(0,force*dt,0),true);
  }
 }
 for(const b of p.bones){
  if(!active)continue;
  const i=Number(b.name.slice(-1));let local;
  if(b.name==='head')local=rot(-lean*.5,0,wave*.09);
  else if(b.name.startsWith('arm'))local=rot(arm[i],0,spread[i]);
  else if(b.name.startsWith('paw'))local=rot(elbow[i]);
  else if(b.name.startsWith('leg'))local=rot(leg[i],0,(i===0?-.08:.08));
  else local=rot(knee[i]);
  const target=quat(b.parent.rb).multiply(local);
  const head=b.name==='head';motor(b.rb,target,head?6:3.1,head?.70:.28,head?.12:.072,dt);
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
export function strikingContact(world,a,b,kind){
 const limb=a.byName[kind==='kick'?'foot1':'paw1'];
 if(!limb)return false;
 for(const target of b.colliders){
  let contact=false;
  world.contactPair(limb.collider,target,m=>{if(m.numSolverContacts()>0)contact=true;});
  if(contact)return true;
 }
 return false;
}
export function grabJoint(world,a,b){
 const hand=a.byName.paw1,point=vec(hand.rb),center=vec(b.rb),local=point.clone().sub(center).applyQuaternion(quat(b.rb).invert());
 if(local.length()>.50)local.setLength(.50);
 return world.createImpulseJoint(RAPIER.JointData.spherical(V(0,-.10,.025),local),hand.rb,b.rb,true);
}
