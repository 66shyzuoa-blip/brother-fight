import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {makeRig,resetRig,captureRig,driveRig,renderRig,strikingContact,grabJoint,heading,launchRig,dropRig,syncRig,setRagdoll} from './animal-rig.js';

const $=id=>document.getElementById(id), V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const overlay=$('overlay'),start=$('start'),controls=$('controls'),notice=$('notice');
let world,scene,camera,renderer,players=[],phase='loading',remaining=90,scores=[0,0],last=0,acc=0,noticeUntil=0,now=0,held=null,shake=0,botNext=0,practice=false;
const keys=new Set(),move={x:0,z:0},actions=[];
const radius=5.25, step=1/60, particles=[];
const damp=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
const angle=(a,b,k,dt)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*(1-Math.exp(-k*dt));
let focus=V(0,1,0),cameraDistance=8.5,uiAt=0; const matCache=new Map();
const palette={cream:0xffe2ad,dog:0xc77b37,dark:0x332d35,panda:0xeee8de,blue:0x238bd0,orange:0xef864c};
let furMap;
function makeFurMap(){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=128;const c=canvas.getContext('2d');c.fillStyle='#888';c.fillRect(0,0,128,128);
 let seed=173;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<7000;i++){const x=random()*128,y=random()*128,k=70+Math.floor(random()*115);c.strokeStyle='rgb('+k+','+k+','+k+')';c.lineWidth=.6;c.beginPath();c.moveTo(x,y);c.lineTo(x+(random()-.5)*2,y+1.5+random()*3);c.stroke();}
 const t=new T.CanvasTexture(canvas);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(3,3);return t;
}
const mat=(color,roughness=.88)=>new T.MeshStandardMaterial({color,roughness});
const furColors=new Set([0xffe2ad,0xc77b37,0x332d35,0xeee8de,0xfaf2e5,0xf8f1df]);
function furMaterial(color){const m=mat(color);if(furMap&&furColors.has(color)){m.bumpMap=furMap;m.bumpScale=.045;}return m;}
const sharedMat=color=>{if(!matCache.has(color))matCache.set(color,furMaterial(color));return matCache.get(color);};
const sphere=new T.SphereGeometry(1,28,20), box=new T.BoxGeometry(1,1,1);
function mesh(parent,geo,color,x,y,z,sx,sy,sz){const o=new T.Mesh(geo,sharedMat(color));o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
function ell(parent,color,x,y,z,sx,sy,sz){return mesh(parent,sphere,color,x,y,z,sx,sy,sz);}
function group(parent,x=0,y=0,z=0){const o=new T.Group();o.position.set(x,y,z);parent.add(o);return o;}
function animal(id){
 const root=group(scene), yaw=group(root), coat=id?palette.panda:palette.dog, limb=id?palette.dark:palette.dog;
 const body=ell(yaw,coat,0,-.10,0,.54,.60,.46);body.material=furMaterial(coat);
 ell(yaw,id?0xfaf2e5:palette.cream,0,-.12,.32,.41,.47,.19);
 const head=group(yaw,0,.48,.035);
 ell(head,coat,0,0,0,.53,.46,.46);
 if(id){for(const s of [-1,1]){ell(head,palette.dark,s*.36,.31,-.02,.18,.18,.12);const patch=ell(head,palette.dark,s*.205,.025,.342,.158,.19,.08);patch.rotation.z=s*.3;}}
 else {for(const s of [-1,1]){const ear=ell(head,coat,s*.34,.35,-.03,.18,.32,.13);ear.rotation.z=s*-.24;const inner=ell(head,0xe9a394,s*.34,.38,.066,.108,.22,.053);inner.rotation.z=s*-.24;}ell(head,palette.cream,0,-.12,.34,.32,.23,.20);ell(head,palette.cream,0,.14,.36,.12,.22,.07);}
 if(id)ell(head,0xf8f1df,0,-.13,.34,.23,.17,.15);
 for(const s of [-1,1]){
  ell(head,id?0x17191d:0x392c23,s*.19,.045,.405,.058,.075,.043);
  ell(head,0xffffff,s*.19-.014,.073,.440,.019,.020,.012);
  const brow=ell(head,id?0x2c282b:0x795026,s*.19,.16,.365,.10,.025,.03);brow.rotation.z=s*.22;
 }
 ell(head,0x252126,0,-.085,.51,.10,.065,.06);
 ell(head,0x402b28,0,-.18,.474,.085,.032,.028);
 const arms=[],legs=[],forearms=[],shins=[];
 for(const s of [-1,1]){
  const arm=group(yaw,s*.43,.14,0);ell(arm,limb,0,-.15,.015,.225,.25,.23);arms.push(arm);
  const forearm=group(arm,0,-.30,0);ell(forearm,limb,0,-.08,.015,.21,.19,.22);ell(forearm,id?limb:palette.cream,0,-.17,.045,.23,.18,.24);forearms.push(forearm);
  const leg=group(yaw,s*.25,-.48,.01);ell(leg,limb,0,-.09,.015,.205,.18,.21);legs.push(leg);
  const shin=group(leg,0,-.20,0);ell(shin,id?limb:palette.cream,0,-.065,.115,.22,.13,.29);shins.push(shin);
  const pad=id?0xa67d7f:0xe4a3a0;ell(forearm,pad,0,-.19,.275,.092,.068,.012);
  for(let j=-1;j<=1;j++)ell(forearm,pad,j*.057,-.125,.27,.023,.030,.012);
 }
 const tail=ell(yaw,limb,0,-.22,-.38,id?.16:.17,id?.16:.24,.20);tail.rotation.x=-.6;
 const scarf=mesh(yaw,new T.TorusGeometry(.35,.065,10,32),id?palette.orange:palette.blue,0,.21,0,1,1,1);scarf.rotation.x=Math.PI/2;
 const tag=ell(yaw,id?0xffcf72:0xbaf4ff,0,.18,.37,.10,.10,.04);
 const shadow=new T.Mesh(new T.CircleGeometry(1,32),new T.MeshBasicMaterial({color:0x594530,transparent:true,opacity:.19,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.scale.set(.65,.46,1);scene.add(shadow);
 const stars=group(root,0,1.14,0);for(let i=0;i<3;i++){let a=i*Math.PI*2/3;const star=mesh(stars,new T.OctahedronGeometry(.10),0xffd447,Math.cos(a)*.4,0,Math.sin(a)*.4,1,1,1);star.rotation.z=.4;}stars.visible=false;
 return {root,yaw,head,arms,legs,forearms,shins,body,tail,shadow,stars};
}
function setupScene(){
 furMap=makeFurMap();scene=new T.Scene();scene.background=new T.Color(0x9ed7ed);scene.fog=new T.Fog(0x9ed7ed,22,58);
 renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));renderer.shadowMap.enabled=false;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;$('stage').append(renderer.domElement);
 camera=new T.PerspectiveCamera(42,1,.1,100);camera.position.set(0,5.0,8.2);camera.lookAt(0,.9,0);
 scene.add(new T.HemisphereLight(0xfff5df,0x536e82,1.9));const rim=new T.DirectionalLight(0xc5eaff,1.65);rim.position.set(4,5,-6);scene.add(rim);const sun=new T.DirectionalLight(0xffe7c2,3.0);sun.position.set(-7,12,6);sun.castShadow=false;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-9,right:9,top:9,bottom:-9,near:.5,far:35});sun.shadow.bias=-.0003;scene.add(sun);
 mesh(scene,new T.PlaneGeometry(200,200),0x67b9d1,0,-3.6,0,1,1,1).rotation.x=-Math.PI/2;
 mesh(scene,new T.CylinderGeometry(radius,radius-.18,.44,64),0xd2a061,0,-.22,0,1,1,1);
 mesh(scene,new T.CylinderGeometry(radius-.09,radius-.09,.05,64),0xe8c38a,0,.006,0,1,1,1);
 for(let i=0;i<20;i++){const a=i*Math.PI/10;const m=mesh(scene,box,i%2?0xf3dfb4:0xb66c43,Math.cos(a)*4.98,.053,Math.sin(a)*4.98,.26,.035,1.05);m.rotation.y=-a;}
 const ring=mesh(scene,new T.TorusGeometry(3.6,.045,8,96),0xc58c58,0,.066,0,1,1,1);ring.rotation.x=-Math.PI/2;
 for(const s of [-1,1]){mesh(scene,box,0xc17b4b,s*3.3,-1.7,0,.65,3,.65);mesh(scene,box,0xc17b4b,0,-1.7,s*3.3,.65,3,.65);}
 for(let i=0;i<9;i++){const a=i*Math.PI*2/9;const x=Math.cos(a)*13,z=Math.sin(a)*13;const island=mesh(scene,new T.CylinderGeometry(2.1,2.6,1.1,12),0x74a76d,x,-3,z,1,1,1);ell(scene,0x5b996a,x,-2.25,z,2,.35,2);}
 for(let i=0;i<8;i++){const a=i*Math.PI/4;let x=Math.cos(a)*8,z=Math.sin(a)*8;const pole=mesh(scene,box,0x925f3d,x,-1.5,z,.14,4,.14);const flag=mesh(scene,box,i%2?0x4597be:0xef9b45,x+.40,.3,z,.8,.5,.05);flag.rotation.y=-a;}
 addEventListener('resize',resize);resize();
}
function resize(){if(!renderer)return;const w=innerWidth,h=innerHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.fov=w/h<1?55:44;camera.updateProjectionMatrix();}
function createPhysics(){
 world=new RAPIER.World({x:0,y:-12,z:0});world.timestep=step;world.numSolverIterations=10;
 world.createCollider(RAPIER.ColliderDesc.cylinder(.22,radius).setTranslation(0,-.22,0).setFriction(.9));
 players=[0,1].map(id=>{
  const x=id?2:-2;
  const facing=id?-Math.PI/2:Math.PI/2,q=heading(facing),groups=id?((4<<16)|3):((2<<16)|5);
  const rb=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x,.94,0).setRotation(q).setLinearDamping(.45).setAngularDamping(2.5).setCcdEnabled(true));
  const collider=world.createCollider(RAPIER.ColliderDesc.capsule(.30,.38).setMass(1.6).setFriction(.60).setRestitution(.08).setCollisionGroups(groups),rb);
  const p={id,rb,collider,model:animal(id),hp:100,stun:0,cd:0,anim:0,duration:0,action:'',pending:null,buffer:null,facing,walk:0,gait:0,hitFlash:0,recoil:0,prev:V(x,.94,0),prevQ:q.clone(),renderPos:V(x,.94,0),renderQ:q.clone(),upright:1,liftLock:0,grabWindow:0,strikeSide:0,recover:0,grabHeading:facing};makeRig(world,p,groups);return p;
 });
}
function pos(p){const q=p.rb.translation();return V(q.x,q.y,q.z);}
function flatDir(a,b){const d=pos(b).sub(pos(a));d.y=0;return d.lengthSq()>.0001?d.normalize():V(Math.sin(a.facing),0,Math.cos(a.facing));}
function tell(s){notice.textContent=s;noticeUntil=now+1.2;}
function fx(p){for(let i=0;i<9;i++){const m=ell(scene,i%2?0xffe9a0:0xffffff,p.x,p.y,p.z,.085,.085,.085);particles.push({m,v:V((Math.random()-.5)*5,Math.random()*3+1,(Math.random()-.5)*5),life:.4});}}
function release(throwIt=false){if(!held)return;const {a,b,joint}=held;held=null;if(joint)world.removeImpulseJoint(joint,true);if(throwIt){const d=V(Math.sin(a.facing),0,Math.cos(a.facing));b.stun=2.6;b.recover=0;b.anim=0;b.pending=b.buffer=null;b.grabWindow=0;b.recoil=.5;b.hp=Math.max(0,b.hp-12);b.liftLock=.65;launchRig(b,V(d.x*6.4,4.5,d.z*6.4),V(d.z*3.8,1.4,-d.x*3.8));a.anim=a.duration=.45;a.action='throw';tell('飛出去啦！');shake=.18;fx(pos(b));}else{b.stun=Math.max(b.stun,.35);}}
function inFront(a,b,face,min=.42){const delta=pos(b).sub(pos(a));delta.y=0;return delta.lengthSq()>.0001&&delta.normalize().dot(V(Math.sin(face),0,Math.cos(face)))>=min;}
function knockOut(p,seconds,direction){p.stun=Math.max(p.stun,seconds);p.recover=0;p.anim=0;p.pending=p.buffer=null;p.grabWindow=0;p.liftLock=0;dropRig(p,direction);}
function attack(a,kind){
 if(phase!=='playing'||a.stun>0||a.recover>0||held?.b===a)return;
 if(a.cd>0){if(a.id===0)a.buffer={kind,life:Math.min(.85,a.cd+.24)};return;}
 const b=players[1-a.id],p=pos(a),q=pos(b),d=q.clone().sub(p),dist=Math.hypot(d.x,d.z);
 if(kind==='jump'){if(p.y<1.19&&a.liftLock<=0&&Math.abs(a.rb.linvel().y)<2){const v=a.rb.linvel();a.liftLock=.35;launchRig(a,V(v.x,5.5,v.z),V());a.anim=a.duration=.56;a.action='jump';a.cd=.36;}return;}
 if(kind==='grab'){
  if(held?.a===a){release(true);a.cd=.55;return;}
  a.action='grab';a.anim=a.duration=.60;a.cd=.56;
  if(!held){a.grabHeading=a.facing;a.grabWindow=.57;}
  return;
 }
 if(held?.a===a)release(false);
 const kick=kind==='kick';
 // Player attack direction is exclusively controlled by the movement stick; no target snapping.
 a.action=kind;if(!kick)a.strikeSide=1-a.strikeSide;
 a.anim=a.duration=kick?.72:.56;a.cd=kick?.75:.56;
 a.pending={kind,at:kick?.15:.13,life:kick?.55:.46,heading:a.facing,side:a.strikeSide};
 if(kick&&p.y<1.19&&a.liftLock<=0){const v=a.rb.linvel(),f=V(Math.sin(a.facing),0,Math.cos(a.facing));a.liftLock=.30;launchRig(a,V(v.x*.4+f.x*3.4,2.8,v.z*.4+f.z*3.4),V());a.recoil=.23;}
}
function resolveAttack(a,hit){
 const b=players[1-a.id],p=pos(a),q=pos(b),d=q.clone().sub(p),dist=Math.hypot(d.x,d.z),kick=hit.kind==='kick';
 const forward=V(Math.sin(hit.heading),0,Math.cos(hit.heading)),direction=flatDir(a,b);
 if(dist>2.10||Math.abs(d.y)>1.35||forward.dot(direction)<.42||!strikingContact(world,a,b,hit.kind,hit.side))return false;
 if(held?.a===b)release(false);
 b.pending=null;b.buffer=null;b.anim=0;b.hp=Math.max(0,b.hp-(kick?18:11));b.hitFlash=.22;b.recoil=kick?.48:.29;
 const force=kick?4.5:2.5;
 const bv=b.rb.linvel();if(kick||b.hp<=0)setRagdoll(b,true);launchRig(b,V(direction.x*force+bv.x*.2,kick?2.1:.48,direction.z*force+bv.z*.2),kick?V(direction.z*3.2,.8,-direction.x*3.2):V());
 if(b.hp<=0){knockOut(b,3.3,direction);b.hp=45;tell('擊暈！');}
 else if(kick){knockOut(b,1.8,direction);}
 fx(q);shake=kick?.14:.065;tell(b.stun>2?'擊暈！':kick?'飛踢命中！':'砰！');return true;
}
function drive(p,x,z,dt){
 p.recover=Math.max(0,p.recover-dt);p.liftLock=Math.max(0,p.liftLock-dt);p.grabWindow=Math.max(0,p.grabWindow-dt);p.cd=Math.max(0,p.cd-dt);p.anim=Math.max(0,p.anim-dt);p.hitFlash=Math.max(0,p.hitFlash-dt);p.recoil=Math.max(0,p.recoil-dt);
 if(p.pending){p.pending.at-=dt;p.pending.life-=dt;if(p.pending.life<=0||p.stun>0)p.pending=null;}
 if(p.buffer){p.buffer.life-=dt;if(p.buffer.life<=0)p.buffer=null;else if(p.cd<=0){const kind=p.buffer.kind;p.buffer=null;attack(p,kind);}}
 const old=p.stun;p.stun=Math.max(0,p.stun-dt);
 if(held?.b===p)return;
 if(p.stun>0)return;
 const q=pos(p);if(q.y<-.35||Math.hypot(q.x,q.z)>radius+.28)return;
 if(old>0){p.grabWindow=0;p.recover=.85;p.recoil=Math.max(p.recoil,.85);p.anim=0;}
 if(p.recover>0||p.recoil>0)return;
 const len=Math.hypot(x,z);if(len>.08){x/=Math.max(1,len);z/=Math.max(1,len);if(!p.pending&&p.grabWindow<=0)p.facing=angle(p.facing,Math.atan2(x,z),22,dt);}
 const v=p.rb.linvel(),speed=held?.a===p?2.0:p.pending?2.5:4.1,blend=1-Math.exp(-(len>.08?13:10)*dt);
 const swing=p.pending?.kind==='punch'&&p.pending.at<.05&&p.anim>p.duration*.36?1.05:0;
 const tx=x*speed+Math.sin(p.facing)*swing,tz=z*speed+Math.cos(p.facing)*swing;
 p.rb.setLinvel({x:v.x+(tx-v.x)*blend,y:v.y,z:v.z+(tz-v.z)*blend},true);
}
function bot(dt){
 const p=players[1],a=players[0],q=pos(p),t=pos(a),d=t.clone().sub(q),dist=Math.hypot(d.x,d.z);let x=0,z=0;
 if(dist>1.13){x=d.x/dist;z=d.z/dist;}else if(dist<.78&&dist>.01){x=-d.x/dist*.35;z=-d.z/dist*.35;}
 if(Math.hypot(q.x,q.z)>4.25){x=-q.x/Math.hypot(q.x,q.z);z=-q.z/Math.hypot(q.x,q.z);}
 drive(p,x,z,dt);
 if(held?.a===p){if(held.life<1.5)attack(p,'grab');return;}
 if(p.stun>0||p.recover>0||now<botNext)return;botNext=now+1.1+Math.random()*.70;
 if(dist<1.65){p.facing=Math.atan2(d.x,d.z);attack(p,Math.random()<.10?'grab':Math.random()<.32?'kick':'punch');}
}
function roundEnd(winner,reason){if(phase!=='playing')return;phase='ended';release();scores[winner]++;$('score').textContent=scores.join(' : ');$('title').innerHTML=winner===0?'你贏啦！':'熊貓獲勝！';$('desc').textContent=reason;start.textContent='再打一場';overlay.hidden=false;controls.hidden=true;}
function sim(dt){
 if(phase!=='playing')return;
 for(const p of players){p.prev.copy(pos(p));const q=p.rb.rotation();p.prevQ.set(q.x,q.y,q.z,q.w);captureRig(p);}
 remaining-=dt;if(remaining<=0){remaining=0;roundEnd(players[0].hp>=players[1].hp?0:1,'時間到！依剩餘體力判定。');return;}
 let x=move.x+Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft')),z=move.z+Number(keys.has('s')||keys.has('arrowdown'))-Number(keys.has('w')||keys.has('arrowup'));
 drive(players[0],x,z,dt);while(actions.length)attack(players[0],actions.shift());if(practice)drive(players[1],0,0,dt);else bot(dt);
 if(held){held.life-=dt;if(held.life<=0||held.a.stun>0||pos(held.a).y<0)release();}
 for(const p of players)driveRig(p,held,dt);
 world.step();
 for(const p of players)syncRig(p);
 for(const p of players){if(p.pending&&p.pending.at<=0&&p.stun<=0&&resolveAttack(p,p.pending))p.pending=null;}
 if(!held)for(const a of players){if(a.grabWindow<=0||a.stun>0)continue;const b=players[1-a.id];if(!inFront(a,b,a.grabHeading,.38))continue;const joint=grabJoint(world,a,b);if(joint){held={a,b,life:2.8,joint};a.grabWindow=0;a.cd=.20;b.stun=Math.max(b.stun,.4);b.pending=null;b.anim=0;b.grabWindow=0;tell('抓住了！再按一次投擲');break;}}
 for(const p of players)if(pos(p).y< -3){roundEnd(1-p.id,p.id===0?'你被丟出擂台了！':'熊貓掉出擂台！');break;}
}
function visual(dt){
 const interp=phase==='playing'?clamp(acc/step,0,1):1;
 for(const p of players){
  const {root,yaw,head,arms,legs,tail,shadow,stars}=p.model,q=p.rb.rotation(),v=p.rb.linvel(),speed=Math.hypot(v.x,v.z);
  p.renderPos.copy(p.prev).lerp(pos(p),interp);const currentQ=new T.Quaternion(q.x,q.y,q.z,q.w);
  const targetQ=p.prevQ.clone().slerp(currentQ,interp);
  p.renderQ.copy(targetQ);
  root.position.copy(p.renderPos);root.quaternion.copy(p.renderQ);
  yaw.rotation.set(0,0,0);yaw.position.set(0,0,0);
  renderRig(p,interp,dt);
  tail.rotation.z=damp(tail.rotation.z,Math.sin(p.walk)*p.gait*.65,14,dt);
  shadow.position.set(p.renderPos.x,.078,p.renderPos.z);shadow.visible=Math.hypot(p.renderPos.x,p.renderPos.z)<radius-.30&&p.renderPos.y>-.15;shadow.material.opacity=.20/(1+Math.max(0,p.renderPos.y-.8)*1.4);
  stars.visible=p.stun>0&&p.renderPos.y>-.2;stars.rotation.y+=dt*4;
  p.model.body.material.emissive.setHex(p.hitFlash>0?0x88341c:0x000000);
 }
 for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;p.v.y-=7*dt;p.m.position.addScaledVector(p.v,dt);p.m.scale.setScalar(Math.max(.001,p.life*.22));if(p.life<=0){scene.remove(p.m);particles.splice(i,1);}}
 const a=players[0].renderPos,b=players[1].renderPos,center=a.clone().add(b).multiplyScalar(.5);
 center.y=clamp(center.y,.65,1.5);center.x=clamp(center.x,-4.3,4.3);center.z=clamp(center.z,-4.3,4.3);
 const sep=Math.hypot(a.x-b.x,a.z-b.z),portrait=camera.aspect<1;
 const desired=clamp((portrait?8.3:5.25)+sep*(portrait?.80:.68),portrait?8.8:6.0,portrait?16:11.8);
 cameraDistance=damp(cameraDistance,desired,3.2,dt);focus.lerp(center,1-Math.exp(-6*dt));
 const target=V(focus.x,focus.y+cameraDistance*.43,focus.z+cameraDistance*.88);
 shake=Math.max(0,shake-dt);if(shake)target.x+=(Math.random()-.5)*shake*1.0;
 camera.position.lerp(target,1-Math.exp(-7*dt));camera.lookAt(focus.x,focus.y,focus.z);
 if(now>=uiAt){uiAt=now+.10;for(const p of players){$('hp'+p.id).style.width=p.hp+'%';$('state'+p.id).textContent=held?.b===p?'被抓住！':p.stun>0?'昏倒中':held?.a===p?'抓住對手':p.recover>0?'起身中':p.anim>0?({punch:'揮拳中',kick:'飛踢中',grab:'伸手抓取',throw:'投擲中',jump:'跳躍中'}[p.action]||'正常'):'正常';}
 $('clock').textContent=String(Math.floor(Math.ceil(remaining)/60)).padStart(2,'0')+':'+String(Math.ceil(remaining)%60).padStart(2,'0');}
 if(now>noticeUntil&&notice.textContent)notice.textContent='';
 renderer.render(scene,camera);
}
function frame(t){requestAnimationFrame(frame);const dt=Math.min(.05,(t-(last||t))/1000);last=t;now=t/1000;acc+=dt;while(acc>=step){sim(step);acc-=step;}visual(dt);}
function reset(){
 release();for(const p of players){setRagdoll(p,false);p.rb.setTranslation({x:p.id?2:-2,y:.94,z:0},true);p.rb.setLinvel({x:0,y:0,z:0},true);p.rb.setAngvel({x:0,y:0,z:0},true);p.rb.setRotation({x:0,y:0,z:0,w:1},true);p.hp=100;p.stun=p.cd=p.anim=p.hitFlash=p.recoil=p.gait=0;p.pending=p.buffer=null;p.liftLock=p.grabWindow=p.strikeSide=p.recover=0;p.grabHeading=p.facing;p.prev.set(p.id?2:-2,.94,0);p.prevQ.identity();p.renderPos.copy(p.prev);p.renderQ.identity();p.facing=p.id?-Math.PI/2:Math.PI/2;p.model.yaw.rotation.set(0,0,0);resetRig(p,p.id?2:-2,.94,0);}remaining=90;$('modeLabel').textContent=practice?'熊貓 · 練習':'熊貓 · 電腦';botNext=now+1.5;actions.length=0;keys.clear();move.x=move.z=0;$('knob').style.transform='';phase='playing';overlay.hidden=true;controls.hidden=false;tell('開打！');
}
let pointer=null;const stick=$('stick'),knob=$('knob');
function joystick(e){const r=stick.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,m=Math.max(1,Math.hypot(x,y)/(r.width*.34));move.x=x/m/(r.width*.34);move.z=y/m/(r.width*.34);knob.style.transform='translate('+x/m+'px,'+y/m+'px)';}
stick.addEventListener('pointerdown',e=>{if(pointer!==null)return;pointer=e.pointerId;stick.setPointerCapture(pointer);joystick(e);});stick.addEventListener('pointermove',e=>{if(pointer===e.pointerId)joystick(e);});function clearStick(e){if(e.pointerId!==pointer)return;pointer=null;move.x=move.z=0;knob.style.transform='';}for(const event of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(event,clearStick);
const actionButtons=[...document.querySelectorAll('[data-act]')];
function queueAction(kind){if(phase!=='playing')return;actions.length=0;actions.push(kind);}
for(const b of actionButtons){
 let ptr=null;
 const clear=e=>{if(e.pointerId===ptr){ptr=null;b.classList.remove('pressed');}};
 b.addEventListener('pointerdown',e=>{e.preventDefault();if(ptr!==null)return;ptr=e.pointerId;b.setPointerCapture(ptr);b.classList.add('pressed');queueAction(b.dataset.act);});
 for(const evt of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(evt,clear);
 b.addEventListener('click',e=>{if(e.detail===0)queueAction(b.dataset.act);});
}
const keyActions={j:'punch',k:'kick',l:'grab',' ':'jump'};
addEventListener('keydown',e=>{const k=e.key.toLowerCase();if(k in keyActions||['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();keys.add(k);if(!e.repeat&&keyActions[k])queueAction(keyActions[k]);if(k==='escape'&&phase==='playing')pause();});
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
function pause(){if(phase!=='playing')return;phase='paused';keys.clear();move.x=move.z=0;knob.style.transform='';actions.length=0;$('title').textContent='暫停';$('desc').textContent='準備好了就繼續打！';start.textContent='繼續對戰';overlay.hidden=false;controls.hidden=true;}
$('menu').onclick=pause;document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
start.onclick=()=>{if(phase==='paused'){phase='playing';overlay.hidden=true;controls.hidden=false;}else if(phase!=='loading')reset();};
$('practice').onclick=()=>{if(phase!=='loading'){practice=true;reset();}};
$('versus').onclick=()=>{if(phase!=='loading'){practice=false;reset();}};
start.disabled=true;$('practice').disabled=true;$('versus').disabled=true;controls.hidden=true;start.textContent='載入物理引擎…';
try{await RAPIER.init();setupScene();createPhysics();phase='ready';start.disabled=false;$('practice').disabled=false;$('versus').disabled=false;start.textContent='開始對戰';requestAnimationFrame(frame);}catch(e){console.error(e);$('desc').textContent='3D 遊戲載入失敗，請重新整理並確認瀏覽器支援 WebGL。';start.textContent='載入失敗';}
