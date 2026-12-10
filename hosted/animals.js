import * as T from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

const $=id=>document.getElementById(id), V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const overlay=$('overlay'),start=$('start'),controls=$('controls'),notice=$('notice');
let world,scene,camera,renderer,players=[],phase='loading',remaining=90,scores=[0,0],last=0,acc=0,noticeUntil=0,now=0,held=null,shake=0,botNext=0;
const keys=new Set(),move={x:0,z:0},actions=[];
const radius=5.25, step=1/60, particles=[];
const palette={cream:0xffe2ad,dog:0xc77b37,dark:0x332d35,panda:0xeee8de,blue:0x238bd0,orange:0xef864c};
const mat=(color,roughness=.82)=>new T.MeshStandardMaterial({color,roughness});
const sphere=new T.SphereGeometry(1,24,16), box=new T.BoxGeometry(1,1,1);
function mesh(parent,geo,color,x,y,z,sx,sy,sz){const o=new T.Mesh(geo,mat(color));o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
function ell(parent,color,x,y,z,sx,sy,sz){return mesh(parent,sphere,color,x,y,z,sx,sy,sz);}
function group(parent,x=0,y=0,z=0){const o=new T.Group();o.position.set(x,y,z);parent.add(o);return o;}
function animal(id){
 const root=group(scene), yaw=group(root), coat=id?palette.panda:palette.dog, limb=id?palette.dark:palette.dog;
 const body=ell(yaw,coat,0,-.10,0,.48,.59,.40);
 ell(yaw,id?0xfaf2e5:palette.cream,0,-.12,.27,.37,.45,.19);
 const head=group(yaw,0,.48,.035);
 ell(head,coat,0,0,0,.51,.43,.43);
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
 const arms=[],legs=[];
 for(const s of [-1,1]){
  const arm=group(yaw,s*.43,.14,0);ell(arm,limb,0,-.21,.015,.20,.32,.21);ell(arm,id?limb:palette.cream,0,-.40,.045,.21,.18,.22);arms.push(arm);
  const leg=group(yaw,s*.25,-.48,.01);ell(leg,limb,0,-.13,.015,.20,.24,.21);ell(leg,id?limb:palette.cream,0,-.26,.115,.22,.13,.29);legs.push(leg);
 }
 const tail=ell(yaw,limb,0,-.22,-.38,id?.16:.17,id?.16:.24,.20);tail.rotation.x=-.6;
 const scarf=mesh(yaw,new T.TorusGeometry(.35,.065,10,32),id?palette.orange:palette.blue,0,.21,0,1,1,1);scarf.rotation.x=Math.PI/2;
 const tag=ell(yaw,id?0xffcf72:0xbaf4ff,0,.18,.37,.10,.10,.04);
 return {root,yaw,head,arms,legs,body,tail};
}
function setupScene(){
 scene=new T.Scene();scene.background=new T.Color(0x9ed7ed);scene.fog=new T.Fog(0x9ed7ed,22,58);
 renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.18;$('stage').append(renderer.domElement);
 camera=new T.PerspectiveCamera(42,1,.1,100);camera.position.set(0,9,15);camera.lookAt(0,0,0);
 scene.add(new T.HemisphereLight(0xfff5df,0x536e82,2.7));const sun=new T.DirectionalLight(0xffe7c2,3.0);sun.position.set(-7,12,6);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-9,right:9,top:9,bottom:-9,near:.5,far:35});sun.shadow.bias=-.0003;scene.add(sun);
 mesh(scene,new T.PlaneGeometry(200,200),0x67b9d1,0,-3.6,0,1,1,1).rotation.x=-Math.PI/2;
 mesh(scene,new T.CylinderGeometry(radius,radius-.18,.44,64),0xd2a061,0,-.22,0,1,1,1);
 mesh(scene,new T.CylinderGeometry(radius-.09,radius-.09,.05,64),0xe8c38a,0,-.025,0,1,1,1);
 for(let i=0;i<20;i++){const a=i*Math.PI/10;const m=mesh(scene,box,i%2?0xf3dfb4:0xb66c43,Math.cos(a)*4.98,.015,Math.sin(a)*4.98,.26,.035,1.05);m.rotation.y=-a;}
 const ring=mesh(scene,new T.TorusGeometry(3.6,.045,8,96),0xc58c58,0,.012,0,1,1,1);ring.rotation.x=-Math.PI/2;
 for(const s of [-1,1]){mesh(scene,box,0xc17b4b,s*3.3,-1.7,0,.65,3,.65);mesh(scene,box,0xc17b4b,0,-1.7,s*3.3,.65,3,.65);}
 for(let i=0;i<9;i++){const a=i*Math.PI*2/9;const x=Math.cos(a)*13,z=Math.sin(a)*13;const island=mesh(scene,new T.CylinderGeometry(2.1,2.6,1.1,12),0x74a76d,x,-3,z,1,1,1);ell(scene,0x5b996a,x,-2.25,z,2,.35,2);}
 for(let i=0;i<8;i++){const a=i*Math.PI/4;let x=Math.cos(a)*8,z=Math.sin(a)*8;const pole=mesh(scene,box,0x925f3d,x,-1.5,z,.14,4,.14);const flag=mesh(scene,box,i%2?0x4597be:0xef9b45,x+.40,.3,z,.8,.5,.05);flag.rotation.y=-a;}
 addEventListener('resize',resize);resize();
}
function resize(){if(!renderer)return;const w=innerWidth,h=innerHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.fov=w/h<1?55:42;camera.updateProjectionMatrix();}
function createPhysics(){
 world=new RAPIER.World({x:0,y:-12,z:0});world.timestep=step;
 world.createCollider(RAPIER.ColliderDesc.cylinder(.22,radius).setTranslation(0,-.22,0).setFriction(.9));
 players=[0,1].map(id=>{
  const x=id?2:-2;
  const rb=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x,.80,0).setLinearDamping(.3).setAngularDamping(2).setCcdEnabled(true));
  world.createCollider(RAPIER.ColliderDesc.capsule(.30,.48).setMass(1.4).setFriction(.7).setRestitution(.1),rb);
  return {id,rb,model:animal(id),hp:100,stun:0,cd:0,anim:0,action:'',facing:id?-Math.PI/2:Math.PI/2,walk:0,hitFlash:0};
 });
}
function pos(p){const q=p.rb.translation();return V(q.x,q.y,q.z);}
function flatDir(a,b){const d=pos(b).sub(pos(a));d.y=0;return d.lengthSq()>.0001?d.normalize():V(Math.sin(a.facing),0,Math.cos(a.facing));}
function tell(s){notice.textContent=s;noticeUntil=now+1.2;}
function fx(p){for(let i=0;i<9;i++){const m=ell(scene,i%2?0xffe9a0:0xffffff,p.x,p.y,p.z,.085,.085,.085);particles.push({m,v:V((Math.random()-.5)*5,Math.random()*3+1,(Math.random()-.5)*5),life:.4});}}
function release(throwIt=false){if(!held)return;const {a,b}=held;held=null;if(throwIt){const d=V(Math.sin(a.facing),0,Math.cos(a.facing));b.stun=1.8;b.hp=Math.max(0,b.hp-12);b.rb.setLinvel({x:d.x*9,y:4.6,z:d.z*9},true);b.rb.setAngvel({x:d.z*7,y:2,z:-d.x*7},true);a.anim=.35;a.action='throw';tell('飛出去啦！');shake=.18;fx(pos(b));}else{b.stun=Math.max(b.stun,.35);}}
function attack(a,kind){
 if(phase!=='playing'||a.stun>0||a.cd>0||held?.b===a)return;
 const b=players[1-a.id],p=pos(a),q=pos(b),d=q.clone().sub(p),dist=Math.hypot(d.x,d.z);
 if(kind==='jump'){if(p.y<.87){const vel=a.rb.linvel();a.rb.setLinvel({x:vel.x,y:5.8,z:vel.z},true);a.anim=.4;a.action='jump';a.cd=.35;}return;}
 if(kind==='grab'){
  if(held?.a===a){release(true);a.cd=.6;return;}
  if(!held&&dist<1.45&&Math.abs(d.y)<1.1){a.facing=Math.atan2(d.x,d.z);held={a,b,life:2.5};a.cd=.22;b.stun=Math.max(b.stun,.4);tell('抓到啦！再按一次丟出去');}else{a.action='grab';a.anim=.28;a.cd=.35;}return;
 }
 if(held?.a===a)release(false);
 a.action=kind;a.anim=kind==='kick'?.46:.32;a.cd=kind==='kick'?.70:.38;
 if(dist> (kind==='kick'?1.8:1.43)||Math.abs(d.y)>.92)return;
 const direction=flatDir(a,b);a.facing=Math.atan2(direction.x,direction.z);
 if(held?.a===b)release(false);
 const kick=kind==='kick',damage=kick?20:12;
 b.hp=Math.max(0,b.hp-damage);b.hitFlash=.18;
 const force=kick?6.4:3.8,vel=b.rb.linvel();
 b.rb.setLinvel({x:direction.x*force+vel.x*.2,y:kick?2.1:1.1,z:direction.z*force+vel.z*.2},true);
 if(kick||b.hp<=0){b.stun=b.hp<=0?3:1.25;b.rb.setAngvel({x:direction.z*6,y:1.2,z:-direction.x*6},true);}
 if(b.hp<=0)b.hp=45;
 fx(q);shake=kick?.15:.07;tell(kick?'飛踢命中！': '砰！');
}
function drive(p,x,z,dt){
 p.cd=Math.max(0,p.cd-dt);p.anim=Math.max(0,p.anim-dt);p.hitFlash=Math.max(0,p.hitFlash-dt);
 const old=p.stun;p.stun=Math.max(0,p.stun-dt);
 if(held?.b===p)return;
 if(p.stun>0)return;
 const q=pos(p);if(q.y<-.35||Math.hypot(q.x,q.z)>radius+.28)return;
 if(old>0){p.rb.setRotation({x:0,y:0,z:0,w:1},true);if(q.y<.78)p.rb.setTranslation({x:q.x,y:.80,z:q.z},true);}
 p.rb.setRotation({x:0,y:0,z:0,w:1},true);p.rb.setAngvel({x:0,y:0,z:0},true);
 const len=Math.hypot(x,z);if(len>.08){x/=Math.max(1,len);z/=Math.max(1,len);p.facing=Math.atan2(x,z);p.walk+=dt*10;}
 const v=p.rb.linvel(),speed=held?.a===p?2.2:3.8, blend=len>.08?.19:.09;
 p.rb.setLinvel({x:v.x+(x*speed-v.x)*blend,y:v.y,z:v.z+(z*speed-v.z)*blend},true);
}
function bot(dt){
 const p=players[1],a=players[0],q=pos(p),t=pos(a),d=t.clone().sub(q),dist=Math.hypot(d.x,d.z);let x=0,z=0;
 if(dist>.9){x=d.x/dist;z=d.z/dist;}
 if(Math.hypot(q.x,q.z)>4.25){x=-q.x/Math.hypot(q.x,q.z);z=-q.z/Math.hypot(q.x,q.z);}
 drive(p,x,z,dt);
 if(held?.a===p){if(held.life<1.5)attack(p,'grab');return;}
 if(p.stun>0||now<botNext)return;botNext=now+.55+Math.random()*.65;
 if(dist<1.65){p.facing=Math.atan2(d.x,d.z);attack(p,Math.random()<.24?'grab':Math.random()<.40?'kick':'punch');}
}
function roundEnd(winner,reason){if(phase!=='playing')return;phase='ended';release();scores[winner]++;$('score').textContent=scores.join(' : ');$('title').innerHTML=winner===0?'你贏啦！':'熊貓獲勝！';$('desc').textContent=reason;start.textContent='再打一場';overlay.hidden=false;controls.hidden=true;}
function sim(dt){
 if(phase!=='playing')return;
 remaining-=dt;if(remaining<=0){remaining=0;roundEnd(players[0].hp>=players[1].hp?0:1,'時間到！依剩餘體力判定。');return;}
 let x=move.x+Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft')),z=move.z+Number(keys.has('s')||keys.has('arrowdown'))-Number(keys.has('w')||keys.has('arrowup'));
 drive(players[0],x,z,dt);while(actions.length)attack(players[0],actions.shift());bot(dt);
 if(held){const {a,b}=held;held.life-=dt;const p=pos(a),q=pos(b),d=V(Math.sin(a.facing),0,Math.cos(a.facing));const target=p.clone().addScaledVector(d,1.08);target.y+=.46;const delta=target.sub(q);b.rb.setLinvel({x:clamp(delta.x*12,-8,8),y:clamp(delta.y*12,-8,8),z:clamp(delta.z*12,-8,8)},true);b.rb.setAngvel({x:0,y:0,z:0},true);if(held.life<=0||a.stun>0||p.y<0)release();}
 world.step();
 for(const p of players)if(pos(p).y< -3){roundEnd(1-p.id,p.id===0?'你被丟出擂台了！':'熊貓掉出擂台！');break;}
}
function visual(dt){
 for(const p of players){
  const {root,yaw,head,arms,legs,tail}=p.model,q=p.rb.rotation(),v=p.rb.linvel(),speed=Math.hypot(v.x,v.z);
  root.position.copy(pos(p));root.quaternion.set(q.x,q.y,q.z,q.w);
  yaw.rotation.y=p.facing;
  const wave=Math.sin(p.walk)*Math.min(speed/3,1);
  arms[0].rotation.x=wave*.5;arms[1].rotation.x=-wave*.5;arms[0].rotation.z=-.18;arms[1].rotation.z=.18;
  legs[0].rotation.x=-wave*.55;legs[1].rotation.x=wave*.55;
  head.rotation.z=p.stun>0?.27:wave*.045;tail.rotation.z=wave*.5;
  if(p.anim>0){if(p.action==='kick'){legs[1].rotation.x=-1.45*Math.sin(p.anim/.46*Math.PI);}else{arms[1].rotation.x=-1.9*Math.sin(Math.min(1,p.anim/.35)*Math.PI);}}
  if(held?.a===p){arms[0].rotation.x=arms[1].rotation.x=-1.35;}
  if(p.stun>0){arms[0].rotation.z=-.8;arms[1].rotation.z=.8;legs[0].rotation.x=.5;legs[1].rotation.x=-.4;}
  p.model.body.material.emissive.setHex(p.hitFlash>0?0x88341c:0x000000);
  $('hp'+p.id).style.width=p.hp+'%';$('state'+p.id).textContent=held?.b===p?'被抓住！':p.stun>0?'暈頭轉向':held?.a===p?'抓住對手':'正常';
 }
 for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;p.v.y-=7*dt;p.m.position.addScaledVector(p.v,dt);p.m.scale.setScalar(Math.max(.001,p.life*.22));if(p.life<=0){scene.remove(p.m);p.m.material.dispose();particles.splice(i,1);}}
 const a=pos(players[0]),b=pos(players[1]),center=a.clone().add(b).multiplyScalar(.5);center.y=0;center.x=clamp(center.x,-1.7,1.7);center.z=clamp(center.z,-1.7,1.7);
 const portrait=camera.aspect<1,dist=portrait?17:12.8;const target=V(center.x,portrait?13:8.7,center.z+dist);
 shake=Math.max(0,shake-dt);if(shake)target.x+=(Math.random()-.5)*shake*2;
 camera.position.lerp(target,Math.min(1,dt*5));camera.lookAt(center.x,.25,center.z);
 $('clock').textContent=String(Math.floor(Math.ceil(remaining)/60)).padStart(2,'0')+':'+String(Math.ceil(remaining)%60).padStart(2,'0');
 if(now>noticeUntil)notice.textContent='';
 renderer.render(scene,camera);
}
function frame(t){requestAnimationFrame(frame);const dt=Math.min(.05,(t-(last||t))/1000);last=t;now=t/1000;acc+=dt;while(acc>=step){sim(step);acc-=step;}visual(dt);}
function reset(){
 release();for(const p of players){p.rb.setTranslation({x:p.id?2:-2,y:.8,z:0},true);p.rb.setLinvel({x:0,y:0,z:0},true);p.rb.setAngvel({x:0,y:0,z:0},true);p.rb.setRotation({x:0,y:0,z:0,w:1},true);p.hp=100;p.stun=p.cd=p.anim=p.hitFlash=0;p.facing=p.id?-Math.PI/2:Math.PI/2;}remaining=90;botNext=now+.8;actions.length=0;keys.clear();move.x=move.z=0;$('knob').style.transform='';phase='playing';overlay.hidden=true;controls.hidden=false;tell('開打！');
}
let pointer=null;const stick=$('stick'),knob=$('knob');
function joystick(e){const r=stick.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,m=Math.max(1,Math.hypot(x,y)/(r.width*.34));move.x=x/m/(r.width*.34);move.z=y/m/(r.width*.34);knob.style.transform='translate('+x/m+'px,'+y/m+'px)';}
stick.addEventListener('pointerdown',e=>{if(pointer!==null)return;pointer=e.pointerId;stick.setPointerCapture(pointer);joystick(e);});stick.addEventListener('pointermove',e=>{if(pointer===e.pointerId)joystick(e);});function clearStick(e){if(e.pointerId!==pointer)return;pointer=null;move.x=move.z=0;knob.style.transform='';}for(const event of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(event,clearStick);
document.querySelectorAll('[data-act]').forEach(b=>b.addEventListener('pointerdown',e=>{e.preventDefault();if(phase==='playing')actions.push(b.dataset.act);}));
const keyActions={j:'punch',k:'kick',l:'grab',' ':'jump'};
addEventListener('keydown',e=>{const k=e.key.toLowerCase();if(k in keyActions||['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();keys.add(k);if(!e.repeat&&keyActions[k]&&phase==='playing')actions.push(keyActions[k]);if(k==='escape'&&phase==='playing')pause();});
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
function pause(){if(phase!=='playing')return;phase='paused';keys.clear();move.x=move.z=0;knob.style.transform='';actions.length=0;$('title').textContent='暫停';$('desc').textContent='準備好了就繼續打！';start.textContent='繼續對戰';overlay.hidden=false;controls.hidden=true;}
$('menu').onclick=pause;document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
start.onclick=()=>{if(phase==='paused'){phase='playing';overlay.hidden=true;controls.hidden=false;}else if(phase!=='loading')reset();};
start.disabled=true;controls.hidden=true;start.textContent='載入物理引擎…';
try{await RAPIER.init();setupScene();createPhysics();phase='ready';start.disabled=false;start.textContent='開始對戰';requestAnimationFrame(frame);}catch(e){console.error(e);$('desc').textContent='3D 遊戲載入失敗，請重新整理並確認瀏覽器支援 WebGL。';start.textContent='載入失敗';}
