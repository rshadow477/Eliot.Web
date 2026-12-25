class Painter{
  constructor(sheet){this.sheet=sheet;this.cache=new Map()}
  snowflake(ctx,x,y,r,brightness,kind){
    const size=Math.max(5,Math.round(r*SNOW_SHAPE_SIZE)),b=Math.round(clamp(brightness)*8),key=size*100+b*10+kind;
    let s=this.cache.get(key);
    if(!s){const n=this.sheet.height,level=Math.floor(b*255/8);s=newCanvas(size,size);const c=s.getContext('2d');
      c.drawImage(this.sheet,kind*n,0,n,n,0,0,size,size);c.globalCompositeOperation='multiply';c.fillStyle=`rgb(${level},${level},${level})`;c.fillRect(0,0,size,size);this.cache.set(key,s)}
    ctx.globalCompositeOperation='lighter';ctx.drawImage(s,x-size/2,y-size/2);ctx.globalCompositeOperation='source-over';
  }
  steam(ctx,x,y,r,brightness){
    const rad=Math.max(2,Math.floor(Math.floor(r)/2)*2),level=Math.floor(clamp(brightness)*64);if(!level)return;
    const key='s'+rad+'_'+level;let s=this.cache.get(key);
    if(!s){const n=rad*2+1;s=newCanvas(n,n);const c=s.getContext('2d'),img=c.createImageData(n,n);
      for(let j=0;j<n;j++)for(let i=0;i<n;i++){const k=clamp(1-Math.hypot(i-rad,j-rad)/rad)**2*(level/64*.9),o=(j*n+i)*4;
        img.data.set([200*k,228*k,245*k,255],o)}
      c.putImageData(img,0,0);this.cache.set(key,s)}
    ctx.globalCompositeOperation='lighter';ctx.drawImage(s,x-rad,y-rad);ctx.globalCompositeOperation='source-over';
  }
}
class Mood{
  constructor(){this.touch()}
  touch(){this.drowsy=false;this.idle=0;this.nextYawn=IDLE_BEFORE_YAWN+rand(0,8)}
  sleepiness(){return clamp((this.idle-IDLE_BEFORE_YAWN)/Math.max(1,DROWSY_FULL_AFTER-IDLE_BEFORE_YAWN))}
  update(dt){this.idle+=dt;if(this.idle>=IDLE_BEFORE_YAWN)this.drowsy=true}
  wantsToYawn(){return this.drowsy&&this.idle>=this.nextYawn}
  yawned(){const k=this.sleepiness(),[lo,hi]=YAWN_PAUSE_FRESH.map((a,i)=>a+(YAWN_PAUSE_TIRED[i]-a)*k);this.nextYawn=this.idle+YAWN_LASTS+rand(lo,hi)}
}
const HEADPARTS=['head','ear_left','ear_right'];
class Scene{
  constructor(data,sheet,w,h){
    this.data=data;this.mouthData=buildMouthData(data);this.painter=new Painter(sheet);this.resize(w,h);
    Object.assign(this,{t:0,nextBlink:2,blinkStart:-9,blinkHold:.07,nextTwitch:4,twitchStart:-9,whichEar:0,shakeStart:-99,
      nextShake:rand(...SHAKE_EVERY),snowDebt:0,steamDebt:0,yawnStart:null,yawnSpeed:1,yawnPower:1,yawnTilt:1,steamSide:1,
      dozeTime:null,sleepAfterYawn:true,calm:0,dozeLid:0,dozeHead:0,breathPhase:0,pressSource:null,pressStart:0,sliding:false,nextSlide:0,
      tailSnow:[],nextTailDrop:rand(...TAIL_DROP_EVERY),dropWave:-9,landing:[],settled:[],puffs:[]});
    this.pose={breath:0,blink:0,angle:0,shift:0,ear_left:0,ear_right:0,face:0,lift:0};
    this.mood=new Mood();this.tail=new Tail(data.mask.data);this.spots=this.findSpots();
    this.falling=Array.from({length:SNOWFLAKES_IN_AIR},()=>this.newFlake(true));
    for(let i=0;i<SNOW_AT_START;i++){const s=this.freeSpot();if(s)this.settle(s,rand(1.6,3),randInt(3))}
  }
  resize(w,h){
    this.w=w;this.h=h;const s=Math.max(.2,Math.min(w/390,(h-60)/240));
    this.origin=[Math.trunc(w/2-122*s),Math.trunc(h-WORLD_H*s)];
    if(s!==this.s){this.s=s;this.leopard=new Leopard(this.data,this.mouthData,s)}
  }
  toScreen(x,y){return[this.origin[0]+x*this.s,this.origin[1]+y*this.s]}
  placeScreen(x,y,paw){return this.toScreen(...this.leopard.place(x,y,this.pose,paw))}
  findSpots(){
    const spots=[],add=(x,y,part,layers=1)=>{for(let i=0;i<layers;i++)spots.push({x,y:y+i*1.6,part,n:0})};
    const topOf=(g,x)=>{const c=Math.floor(x/WORLD_W*COLS);for(let r=0;r<ROWS;r++)if(g[r*COLS+c]>128)return r*CELL_H;return null};
    for(let x=24;x<235;x+=3){const y=topOf(this.data.mask.data,x);if(y===null||y>=205)continue;
      const part=y<75&&x<72?'ear_left':y<75&&x>172?'ear_right':y<140?'head':'body';add(x,y+1.5,part,part=='body'?1:3)}
    for(let x=70;x<167;x+=3){const y=topOf(this.data.paw.data,x);if(y!==null)add(x,y+1.5,'paw')}
    for(let i=0;i<10;i++){const x=110+i*2.6;add(x,108+Math.abs(x-122)*.25+rand(0,5),'head')}
    for(let i=0;i<55;i++){const x=rand(66,178);add(x,rand(40,68)+Math.abs(x-122)*.12,'head')}
    return spots;
  }
  newFlake(anywhere){
    const z=rand(.25,1),sum=SNOW_SHAPES.reduce((a,b)=>a+b);let k=Math.random()*sum,kind=0;
    while(kind<2&&k>=SNOW_SHAPES[kind])k-=SNOW_SHAPES[kind++];
    return{x:rand(0,this.w),y:anywhere?rand(0,this.h):-20,z,vy:14+z*34,vx:0,ph:rand(0,6.3),r:1.5+z*z*4,kind,thrown:false};
  }
  freeSpot(){for(let i=0;i<8;i++){const s=choice(this.spots);if(s.n<5)return s}return null}
  settle(spot,r,kind){this.settled.push({spot,x:spot.x+rand(-1.8,1.8),y:spot.y-Math.min(spot.n,5)*.8+rand(-1,1),r,kind,b:rand(.65,1)});spot.n++}
  dropSnow(parts,chance,push){
    this.settled=this.settled.filter(f=>{
      const falls=parts===null?(f.fallAt??Infinity)<=this.t:parts.includes(f.spot.part)&&Math.random()<=chance;
      if(!falls)return true;
      const[x,y]=this.placeScreen(f.x,f.y,f.spot.part=='paw');
      this.falling.push({x,y,z:.8,vy:rand(-35,20),vx:push*((f.x-122)*.9+rand(-45,45)),ph:rand(0,6.3),r:f.r*this.s*.5,kind:f.kind,thrown:true});
      f.spot.n--;return false});
  }
  shake(){
    if(this.t-this.shakeStart<SHAKE_LASTS||this.yawnStart!==null)return;
    this.shakeStart=this.tail.flickStart=this.t;this.nextShake=this.t+rand(...SHAKE_EVERY);
  }
  blink(){
    const sleepy=Math.random()<SLEEPY_CHANCE+.5*this.mood.sleepiness();
    this.blinkStart=this.t;this.blinkHold=sleepy?rand(...SLEEPY_LASTS):.07;
    const wait=Math.random()<DOUBLE_BLINK_CHANCE?.55:rand(...BLINK_EVERY);this.nextBlink=this.t+this.blinkHold+wait;
  }
  updateBreath(dt){
    const p=this.breathPhase=(this.breathPhase+dt/(BREATH_CYCLE*(1+.6*this.calm)))%1;
    this.pose.breath=p<.42?smooth(0,.42,p):1-smooth(.46,.92,p);return p;
  }
  updateEyes(){
    if(this.t>this.nextBlink)this.blink();
    const u=this.t-this.blinkStart,c=BLINK_SPEED;
    this.pose.blink=u<c?smooth(0,c,u):1-smooth(c+this.blinkHold,c*2.5+this.blinkHold,u);
  }
  updateEars(){
    if(this.t>this.nextTwitch){
      this.twitchStart=this.t;this.whichEar=randInt(3);this.nextTwitch=this.t+rand(...EAR_TWITCH_EVERY)*(1+2*this.calm);
      if(this.dozeTime===null){if(this.whichEar!=1)this.dropSnow(['ear_left'],.55,.6);if(this.whichEar!=0)this.dropSnow(['ear_right'],.55,.6)}
    }
    const e=this.t-this.twitchStart,d=(e<.55?Math.sin(e/.55*Math.PI)*Math.sin(e*30)*EAR_ANGLE:0)*(1-.7*this.calm);
    this.pose.ear_left=this.whichEar!=1?-d:0;this.pose.ear_right=this.whichEar!=0?d:0;
  }
  updateShake(dt){
    const tooMuch=this.settled.filter(f=>f.spot.part!='paw').length>SHAKE_SNOW_LIMIT;
    if(this.dozeTime===null&&(this.t>this.nextShake||(tooMuch&&this.t-this.shakeStart>10)))this.shake();
    const k=this.t-this.shakeStart,p=this.pose;p.angle=p.shift=0;
    if(k>=SHAKE_LASTS)return false;
    const power=Math.sin(k/SHAKE_LASTS*Math.PI)**1.5,wave=Math.sin(k*21)*power;
    p.angle=wave*SHAKE_ANGLE;p.shift=wave*3.5;p.ear_left+=Math.sin(k*30)*7*power;p.ear_right-=Math.sin(k*27)*7*power;
    if(k>.25&&k<1.15){this.dropSnow(HEADPARTS,dt*6,1.3);this.dropSnow(['body','paw'],dt*1.6,.5)}
    p.blink=Math.max(p.blink,smooth(.05,.25,k)*(1-smooth(SHAKE_LASTS-.35,SHAKE_LASTS,k)));return true;
  }
  yawn(now){
    if(this.yawnStart!==null)return;
    if(this.t-this.shakeStart<SHAKE_LASTS){if(!now)return;this.shakeStart=this.tail.flickStart=-99}
    this.yawnStart=this.t;this.sleepAfterYawn=true;this.yawnSpeed=rand(.9,1.08);this.yawnPower=rand(.82,1);this.yawnTilt=choice([-1,1]);
    this.mood.yawned();
    const head=this.settled.filter(f=>HEADPARTS.includes(f.spot.part)),count=Math.ceil(head.length*rand(...YAWN_SNOW_PART));
    for(let i=0;i<count;i++)head.splice(randInt(head.length),1)[0].fallAt=this.t+rand(1.3,3.6)/this.yawnSpeed;
  }
  updateYawn(dt){
    const p=this.pose;p.face=p.lift=0;
    if(this.settled.some(f=>(f.fallAt??Infinity)<=this.t))this.dropSnow(null,1,.25);
    if(this.yawnStart===null)return;
    const e=(this.t-this.yawnStart)*this.yawnSpeed;
    if(e>=YAWN_LASTS){this.yawnStart=null;if(this.sleepAfterYawn)this.fallAsleep();return}
    const last=this.leopard.mouthCount-1;p.face=Math.min(Math.round(glide(YAWN_TIMES,e)*YAWN_STEPS),last);if(p.face==last)p.face=0;
    p.blink=Math.max(p.blink,track(YAWN_EYES,e));this.nextBlink=Math.max(this.nextBlink,this.t+1);
    const head=track(YAWN_HEAD,e)*this.yawnPower;
    p.lift=3*head;p.angle+=1.2*head*this.yawnTilt;p.ear_left-=6*head;p.ear_right+=6*head;p.breath=Math.max(p.breath,1.5*head);
    if(e>2.2&&e<3.9){
      this.steamDebt+=dt*YAWN_STEAM_AMOUNT*smooth(2.2,2.5,e)*(1-smooth(3.45,3.9,e));
      const[mx,my]=this.leopard.mouthCenter;
      while(this.steamDebt>=1){this.steamDebt--;const side=this.steamSide=-this.steamSide;
        const[x,y]=this.leopard.place(mx+YAWN_STEAM_X+side*rand(0,4),my+YAWN_STEAM_Y+rand(-4,4),p);
        this.puffs.push({x,y,vx:side*YAWN_STEAM_SPREAD*rand(.05,1.6),vy:rand(-10,16),age:0,life:rand(1.2,2.2),r:rand(9,14),b:YAWN_STEAM_BRIGHTNESS})}
    }
  }
  fallAsleep(){
    if(!SLEEP_ENABLED||this.dozeTime!==null||this.yawnStart!==null)return;
    this.dozeTime=0;this.shakeStart=this.tail.flickStart=-99;this.sliding=false;
  }
  updateDoze(dt){
    if(this.dozeTime===null){this.calm=Math.max(0,this.calm-.7*dt);this.dozeLid=Math.max(0,this.dozeLid-2.5*dt);this.dozeHead=Math.max(0,this.dozeHead-2*dt)}
    else{this.dozeTime+=dt;const g=clamp(this.dozeTime/DOZE_LASTS);this.calm=Math.max(this.calm,smooth(0,.85,g));
      this.dozeLid=track(DOZE_EYES,g);this.dozeHead=track(DOZE_HEAD,g);this.nextBlink=Math.max(this.nextBlink,this.t+1)}
    const p=this.pose;p.blink=Math.max(p.blink,this.dozeLid);p.lift-=SLEEP_NOD*this.dozeHead;p.angle+=1.5*this.dozeHead;
    p.ear_left-=4*this.calm;p.ear_right+=4*this.calm;
  }
  slideSnow(){
    if(this.dozeTime===null)return;
    const limit=Math.min(SLEEP_SNOW_LIMIT,Math.floor(this.spots.length*5*.7));
    if(this.settled.length>=limit)this.sliding=true;else if(this.settled.length<limit*.6)this.sliding=false;
    if(this.sliding&&this.t>=this.nextSlide){this.nextSlide=this.t+rand(.4,1.1);const c=choice(this.settled);
      for(const f of this.settled)if(Math.abs(f.x-c.x)<16&&Math.abs(f.y-c.y)<22)f.fallAt??=this.t+rand(0,.5)}
  }
  wake(){this.dozeTime=null;this.sliding=false;this.mood.touch();this.shake();for(const f of this.tailSnow)f.fallAt=this.t+rand(.3,1)}
  interact(){if(this.dozeTime!==null){this.wake();return}this.sleepAfterYawn=false;this.mood.touch();this.shake()}
  press(src){if(this.pressSource===null){this.pressSource=src;this.pressStart=this.t}}
  release(src){
    if(this.pressSource!==src)return;this.pressSource=null;
    if(src=='pointer'||this.dozeTime!==null)this.interact();else{this.mood.touch();this.yawn(true);this.sleepAfterYawn=true}
  }
  updatePress(){if(this.pressSource!==null&&this.t-this.pressStart>=HOLD_TIME){this.pressSource=null;this.fallAsleep()}}
  updateSnow(dt,shaking){
    let regular=this.falling.filter(f=>!f.thrown).length;
    for(let i=regular;i<SNOWFLAKES_IN_AIR;i++)this.falling.push(this.newFlake());
    let extra=regular-SNOWFLAKES_IN_AIR;
    this.snowDebt+=dt*(this.dozeTime===null?LANDING_PER_SECOND:SLEEP_SNOW_PER_SECOND);
    while(this.snowDebt>=1){this.snowDebt--;const spot=this.freeSpot();
      if(spot&&!shaking)this.landing.push({spot,h:rand(60,150),v:rand(18,30),ph:rand(0,6.3),r:rand(1.6,3),kind:randInt(3),age:0})}
    this.landing=this.landing.filter(f=>{f.age+=dt;f.h-=f.v*dt*SNOW_SPEED*(.35+.65*smooth(0,35,f.h));
      if(f.h<=.4){this.settle(f.spot,f.r,f.kind);return false}return true});
    const kept=[];
    for(const f of this.falling){
      if(f.thrown){f.vy=Math.min(f.vy+70*dt,110);f.vx*=.35**dt}
      f.x+=(f.vx+WIND*f.z+Math.sin(this.t*.8+f.ph)*9*f.z)*dt;f.y+=f.vy*dt*SNOW_SPEED;f.x=((f.x%this.w)+this.w)%this.w;
      if(f.y<=this.h+20)kept.push(f);else if(!f.thrown){if(extra>0)extra--;else kept.push(this.newFlake())}
    }
    this.falling=kept;
  }
  hidden(x,y){const c=Math.trunc(x/CELL_W),r=Math.trunc(y/CELL_H);return c>=0&&c<COLS&&r>=0&&r<ROWS&&!!this.tail.body[r*COLS+c]}
  updateTail(dt){
    const T=this.tail;T.update(this.t,dt,this.calm);
    this.falling=this.falling.filter(f=>{
      if(f.thrown)return true;
      const x=(f.x-this.origin[0])/this.s,y=(f.y-this.origin[1])/this.s;let i=0,d=Infinity;
      for(let j=0;j<T.N;j++){const v=Math.hypot(T.x[j]-x,T.y[j]-y);if(v<d){d=v;i=j}}
      if(d<T.radius[i]*1.15&&!this.hidden(x,y)&&this.tailSnow.length<TAIL_SNOW_LIMIT){
        const across=clamp(((x-T.x[i])*T.nx[i]+(y-T.y[i])*T.ny[i])/T.radius[i],-1,1),up=T.ny[i]>0?-1:1;
        f.depth??=rand(-.2,.9);
        if(Math.abs(T.ny[i])>.3&&across*up<=f.depth){this.tailSnow.push({i,c:across,r:f.r/this.s,kind:f.kind,b:rand(.7,1)});return false}
      }
      return true});
    const full=this.tailSnow.length>=TAIL_SNOW_LIMIT;
    if(this.t>=this.nextTailDrop&&(this.dozeTime===null||full)){
      this.nextTailDrop=this.t+rand(...TAIL_DROP_EVERY);this.dropWave=this.t;
      this.tailSnow.forEach((f,n)=>{if(this.dozeTime===null||n%2==0)f.fallAt=this.t+f.i/T.N*.3+rand(0,.08)});
    }
    for(const f of this.tailSnow){const ny=T.ny[f.i];if(Math.abs(ny)<.25||f.c*ny>.3)f.fallAt??=this.t+rand(0,.3)}
    this.tailSnow=this.tailSnow.filter(f=>{
      if(this.t<(f.fallAt??Infinity))return true;
      const[x,y]=T.point(f.i,f.c);if(this.hidden(x,y))return false;
      const[sx,sy]=this.toScreen(x,y);
      this.falling.push({x:sx,y:sy,z:.8,vy:rand(-25,25),vx:rand(-30,30)*this.s/3,ph:rand(0,6.3),r:f.r*this.s*.6,kind:f.kind,thrown:true});return false});
  }
  updateSteam(dt,c){
    if(c>.46&&c<.84&&this.yawnStart===null){
      this.steamDebt+=dt*STEAM_AMOUNT*(1+.8*this.calm)*Math.sin((c-.46)/.38*Math.PI);
      while(this.steamDebt>=1){this.steamDebt--;for(const side of[-1,1]){
        const[x,y]=this.leopard.place(NOSE_X+side*NOSTRIL_GAP/2,NOSE_Y,this.pose);
        this.puffs.push({x,y,vx:side*STEAM_SPEED*rand(.7,1.3)*(1-.5*this.calm),vy:rand(1,12),age:0,life:rand(1.8,2.8),r:rand(2.5,5)*(1+.6*this.calm)})}}
    }
    this.puffs=this.puffs.filter(p=>{p.age+=dt;if(p.age>p.life)return false;p.vx*=.45**dt;p.vy-=7*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;return true});
  }
  update(dt){
    this.t+=dt;const cycle=this.updateBreath(dt);this.mood.update(dt);this.updatePress();this.updateEyes();this.updateEars();
    if(this.dozeTime===null&&this.mood.wantsToYawn())this.yawn();
    if(this.yawnStart!==null)this.nextShake=Math.max(this.nextShake,this.t+3);
    const shaking=this.updateShake(dt);this.updateYawn(dt);this.updateDoze(dt);this.slideSnow();
    this.updateSnow(dt,shaking);this.updateTail(dt);this.updateSteam(dt,cycle);
    if(Math.random()>.7*this.calm)this.leopard.flicker();
  }
  draw(ctx){
    const s=this.s,P=this.painter,fur=SNOW_SIZE*SNOW_ON_FUR_SIZE;
    ctx.fillStyle='#000';ctx.fillRect(0,0,this.w,this.h);
    this.tail.draw(ctx,this.leopard,this.origin);this.leopard.draw(ctx,this.origin,this.pose);
    const[fx,fy]=this.toScreen(122,140);
    for(const f of this.falling){let b=.25+f.z*.65;
      if(!f.thrown&&f.z<.75)b*=smooth(.85,1.1,Math.hypot((f.x-fx)/(92*s),(f.y-fy)/(108*s)));
      if(b>.06)P.snowflake(ctx,f.x,f.y,f.r*SNOW_SIZE,b,f.kind)}
    for(const f of this.settled)P.snowflake(ctx,...this.placeScreen(f.x,f.y,f.spot.part=='paw'),f.r*s*.7*fur,f.b,f.kind);
    for(const f of this.tailSnow){const[x,y]=this.tail.point(f.i,f.c);if(!this.hidden(x,y))P.snowflake(ctx,...this.toScreen(x,y),f.r*s*.75*fur,f.b,f.kind)}
    for(const f of this.landing){const[x,y]=this.leopard.place(f.spot.x,f.spot.y,this.pose,f.spot.part=='paw');
      P.snowflake(ctx,...this.toScreen(x+Math.sin(f.age*1.7+f.ph)*f.h*.12,y-f.h),f.r*s*.75*fur,smooth(0,1,f.age),f.kind)}
    for(const p of this.puffs){const q=p.age/p.life,b=smooth(0,.12,q)*(1-smooth(p.b?.5:.3,1,q))*(p.b??STEAM_BRIGHTNESS);
      P.steam(ctx,...this.toScreen(p.x,p.y),(p.r+q*19)*s,b)}
  }
}
// ---------- запуск
(async()=>{
  const canvas=document.getElementById('scene'),ctx=canvas.getContext('2d',{alpha:false}),msg=document.getElementById('msg');
  // на телефоне, как в оригинале: короткая сторона не больше 720 точек, дальше растягиваем
  const size=()=>{const w=innerWidth,h=innerHeight,k=matchMedia('(pointer:coarse)').matches?Math.min(devicePixelRatio||1,720/Math.min(w,h)):1;
    canvas.width=Math.round(w*k);canvas.height=Math.round(h*k);return[canvas.width,canvas.height]};
  try{
    if(!window.DecompressionStream)throw new Error('Нужен более новый браузер (iOS 16.4+, Chrome, Firefox, Edge)');
    const sheet=new Image();sheet.src='assets/snowflakes.png';
    const[a,b]=await Promise.all([loadNpz('assets/bars_data.npz'),loadNpz('assets/yawn_data.npz'),sheet.decode()]);
    for(const k in b)a['yawn_'+k]=b[k];
    const scene=window.scene=new Scene(a,sheet,...size());msg.remove();
    let timer;addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(()=>scene.resize(...size()),150)});
    let finger=null;
    canvas.addEventListener('pointerdown',e=>{if(e.button!==0||finger!==null)return;finger=e.pointerId;canvas.setPointerCapture(finger);scene.press('pointer')});
    canvas.addEventListener('pointerup',e=>{if(e.pointerId!==finger)return;finger=null;scene.release('pointer')});
    canvas.addEventListener('pointercancel',()=>{finger=null;scene.pressSource=null});
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    addEventListener('keydown',e=>{
      if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;
      const found=e.key.toLowerCase()===YAWN_KEY||e.code==='Digit'+YAWN_KEY||e.code==='Numpad'+YAWN_KEY;
      console.log(`Нажата клавиша '${e.key}': `+(found?'коротко - зевок, держать - засыпание':`не для зевка (нужна '${YAWN_KEY}')`));
      if(found)scene.press(e.code);else if(scene.dozeTime!==null)scene.wake();else scene.mood.touch()});
    addEventListener('keyup',e=>scene.release(e.code));
    addEventListener('blur',()=>{finger=null;scene.pressSource=null});
    let last=performance.now();
    const frame=now=>{const dt=clamp((now-last)/1000,0,.05);last=now;scene.update(dt);scene.draw(ctx);scene.leopard.warmUp();requestAnimationFrame(frame)};
    requestAnimationFrame(frame);
  }catch(err){msg.textContent='Ошибка: '+err.message;console.error(err)}
})();
