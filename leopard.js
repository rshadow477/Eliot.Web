const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,v)=>{v=clamp((v-a)/(b-a));return v*v*(3-2*v)};
const rand=(a,b)=>a+Math.random()*(b-a), randInt=n=>Math.floor(Math.random()*n), choice=a=>a[randInt(a.length)];
function rotatePoint(x,y,c,deg){const a=deg*Math.PI/180,dx=x-c[0],dy=y-c[1];
  return[c[0]+Math.cos(a)*dx-Math.sin(a)*dy,c[1]+Math.sin(a)*dx+Math.cos(a)*dy]}
function track(k,t){for(let i=1;i<k.length;i++)if(t<=k[i][0])return k[i-1][1]+(k[i][1]-k[i-1][1])*smooth(k[i-1][0],k[i][0],t);return k[k.length-1][1]}
function glide(k,t){
  const slope=i=>{if(i==0||i==k.length-1)return 0;const a=(k[i][1]-k[i-1][1])/(k[i][0]-k[i-1][0]),b=(k[i+1][1]-k[i][1])/(k[i+1][0]-k[i][0]);return a*b>0?2*a*b/(a+b):0};
  for(let i=0;i<k.length-1;i++){const[t0,v0]=k[i],[t1,v1]=k[i+1];if(t<=t1){const h=t1-t0,u=clamp((t-t0)/h),u2=u*u,u3=u2*u;
    return v0*(2*u3-3*u2+1)+slope(i)*h*(u3-2*u2+u)+v1*(3*u2-2*u3)+slope(i+1)*h*(u3-u2)}}
  return k[k.length-1][1]}
function newCanvas(w,h,cpu){const c=document.createElement('canvas');c.width=w;c.height=h;if(cpu)c.getContext('2d',{willReadFrequently:true});return c}

// ---------- чтение оригинальных .npz (zip с .npy)
async function loadNpz(url){
  const res=await fetch(url);if(!res.ok)throw new Error('Не найден файл '+url);
  const buf=await res.arrayBuffer(),dv=new DataView(buf),out={},u32=o=>dv.getUint32(o,true),u16=o=>dv.getUint16(o,true);
  let e=buf.byteLength-22;while(u32(e)!==0x06054b50)e--;
  let p=u32(e+16);
  for(let n=u16(e+10);n>0;n--){
    const method=u16(p+10),size=u32(p+20),len=u16(p+28),local=u32(p+42);
    const name=new TextDecoder().decode(new Uint8Array(buf,p+46,len)).replace('.npy','');
    const start=local+30+u16(local+26)+u16(local+28);
    let raw=buf.slice(start,start+size);
    if(method===8)raw=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    const b=new Uint8Array(raw),v=b[6],hl=v>1?new DataView(raw).getUint32(8,true):b[8]|b[9]<<8,off=(v>1?12:10)+hl;
    const head=new TextDecoder().decode(b.subarray(v>1?12:10,off));
    const shape=head.match(/'shape':\s*\(([^)]*)\)/)[1].split(',').filter(s=>s.trim()).map(Number);
    let data=b.slice(off);if(head.includes('<i8'))data=Array.from(new BigInt64Array(data.buffer),Number);
    out[name]={shape,data};
    p+=46+len+u16(p+30)+u16(p+32);
  }
  return out;
}
// ---------- поток между кадрами зевка
function boxBlur(a,w,h,r){
  const tmp=new Float64Array(w*h),out=new Float64Array(w*h),n=2*r+1;
  for(let x=0;x<w;x++){let s=0;for(let k=-r;k<=r;k++)s+=a[clamp(k,0,h-1)*w+x];
    for(let y=0;y<h;y++){tmp[y*w+x]=s/n;s+=a[Math.min(y+r+1,h-1)*w+x]-a[Math.max(y-r,0)*w+x]}}
  for(let y=0;y<h;y++){const o=y*w;let s=0;for(let k=-r;k<=r;k++)s+=tmp[o+clamp(k,0,w-1)];
    for(let x=0;x<w;x++){out[o+x]=s/n;s+=tmp[o+Math.min(x+r+1,w-1)]-tmp[o+Math.max(x-r,0)]}}
  return out;
}
function findMotion(a,b,w,h){
  const lum=m=>Float64Array.from({length:w*h},(_,i)=>m[i*3]*.3+m[i*3+1]*.6+m[i*3+2]*.1);
  const la=lum(a),lb=lum(b),best=new Float64Array(w*h).fill(Infinity),fy=new Float64Array(w*h),fx=new Float64Array(w*h),diff=new Float64Array(w*h);
  for(let dy=-6;dy<=6;dy++)for(let dx=-3;dx<=3;dx++){
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)diff[y*w+x]=Math.abs(la[y*w+x]-lb[clamp(y+dy,0,h-1)*w+clamp(x+dx,0,w-1)]);
    const c=boxBlur(diff,w,h,3),pen=1.5*(Math.abs(dy)+Math.abs(dx));
    for(let i=0;i<w*h;i++)if(c[i]+pen<best[i]){best[i]=c[i]+pen;fy[i]=dy;fx[i]=dx}
  }
  return[boxBlur(boxBlur(fy,w,h,3),w,h,3),boxBlur(boxBlur(fx,w,h,3),w,h,3)];
}
function shifted(img,ch,w,h,flow,amount){
  const out=new Float64Array(w*h*ch);
  for(let r=0;r<h;r++)for(let c=0;c<w;c++){const i=r*w+c,y=clamp(r+flow[0][i]*amount,0,h-1),x=clamp(c+flow[1][i]*amount,0,w-1),
    y0=y|0,x0=x|0,y1=Math.min(y0+1,h-1),x1=Math.min(x0+1,w-1),fy=y-y0,fx=x-x0;
    for(let k=0;k<ch;k++)out[i*ch+k]=(img[(y0*w+x0)*ch+k]*(1-fx)+img[(y0*w+x1)*ch+k]*fx)*(1-fy)+(img[(y1*w+x0)*ch+k]*(1-fx)+img[(y1*w+x1)*ch+k]*fx)*fy}
  return out;
}
// кадры зевка: считаются один раз, не зависят от размера окна
function buildMouthData(d){
  const[h,w]=d.yawn_rest.shape,row0=d.yawn_origin.data[0]+Math.round(YAWN_SHIFT_Y/CELL_H),col0=d.yawn_origin.data[1]+Math.round(YAWN_SHIFT_X/CELL_W);
  const n=w*h,mask=new Uint8Array(n),fur=new Float64Array(n*3),sf=[0,0,0],sr=[0,0,0];let solid=0;
  for(let r=0;r<h;r++)for(let c=0;c<w;c++){const i=r*w+c,j=(r+row0)*COLS+c+col0;mask[i]=d.mask.data[j];
    for(let k=0;k<3;k++)fur[i*3+k]=d.open.data[j*3+k];
    if(mask[i]>200){solid++;for(let k=0;k<3;k++){sf[k]+=fur[i*3+k];sr[k]+=d.yawn_rest.data[i*3+k]}}}
  const gain=sf.map((v,k)=>clamp(v/solid/Math.max(sr[k]/solid,1),.6,1.7));
  const frame=i=>Float64Array.from({length:n*3},(_,j)=>clamp(d.yawn_frames.data[i*n*3+j]*gain[j%3],0,255));
  const alpha=i=>Float64Array.from(d.yawn_alpha.data.subarray(i*n,(i+1)*n));
  const pairs=[];
  for(let k=0;k<YAWN_FRAMES.length-1;k++){const p=YAWN_FRAMES[k],q=YAWN_FRAMES[k+1],a=p===null?fur:frame(p),b=q===null?fur:frame(q);
    pairs.push({a,b,aa:alpha(p===null?q:p),ab:alpha(q===null?p:q),flow:findMotion(a,b,w,h),first:p===null,last:q===null})}
  return{w,h,row0,col0,mask,pairs};
}
// ---------- барс
class Leopard{
  constructor(data,mouth,scale){
    this.data=data;this.m=mouth;this.s=scale;
    this.size=[Math.floor(WORLD_W*scale)+2,Math.floor(WORLD_H*scale)+2];
    this.cw=Math.max(2,Math.ceil(CELL_W*scale));this.ch=Math.max(3,Math.ceil(CELL_H*scale));
    this.glyphs=new Map();this.cells=new Map();this.mouths=new Map();
    this.mouthCount=mouth.pairs.length*YAWN_STEPS+1;
    this.mouthSpot=[Math.floor(mouth.col0*CELL_W*scale),Math.floor(mouth.row0*CELL_H*scale)];
    this.mouthCenter=[122+YAWN_SHIFT_X,148+YAWN_SHIFT_Y];
    this.buildLayers();this.prepareWarp();
    this.work=newCanvas(...this.size);this.wctx=this.work.getContext('2d',{willReadFrequently:true});
    this.out=newCanvas(...this.size);this.octx=this.out.getContext('2d');
    this.image=this.octx.createImageData(...this.size);
  }
  pickChar(c,seed){const b=c[0]*.3+c[1]*.6+c[2]*.1,set=CHARSETS[b<55?0:b<135?1:2];return set[seed%set.length]}
  glyph(ch){
    let g=this.glyphs.get(ch);if(g)return g;
    const px=Math.floor(this.ch*1.25),font=`bold ${px}px Consolas,Menlo,"DejaVu Sans Mono","Courier New",monospace`;
    const t=newCanvas(1,1).getContext('2d');t.font=font;
    const big=newCanvas(Math.max(1,Math.ceil(t.measureText(ch).width)),Math.ceil(px*1.17)),x=big.getContext('2d');
    x.font=font;x.fillStyle='#fff';x.textBaseline='alphabetic';x.fillText(ch,0,px*.9);
    g=newCanvas(this.cw,this.ch,true);g.getContext('2d').drawImage(big,0,0,this.cw,this.ch);
    this.glyphs.set(ch,g);return g;
  }
  paint(ch,color){ // ячейка во временном canvas (переиспользуется)
    const w=this.cw,h=this.ch;this.tint??=newCanvas(w,h,true);this.scratch??=newCanvas(w,h,true);
    const rgb=f=>`rgb(${color.map(f).join(',')})`,t=this.tint.getContext('2d'),f=this.scratch.getContext('2d');
    t.globalCompositeOperation='copy';t.drawImage(this.glyph(ch),0,0);t.globalCompositeOperation='source-in';
    t.fillStyle=rgb(c=>clamp(c*1.55*FUR_BRIGHTNESS+6,0,255)|0);t.fillRect(0,0,w,h);
    f.fillStyle=rgb(c=>clamp(c*.72*FUR_BRIGHTNESS,0,255)|0);f.fillRect(0,0,w,h);f.drawImage(this.tint,0,0);return this.scratch;
  }
  makeCell(ch,color,alpha){
    const cell=newCanvas(this.cw,this.ch,true),x=cell.getContext('2d');
    x.globalAlpha=alpha/255;x.drawImage(this.paint(ch,color),0,0);return cell;
  }
  cached(color,alpha,seed){
    const ch=this.pickChar(color,seed),key=ch+color.join()+','+alpha;
    let c=this.cells.get(key);if(!c){c=this.makeCell(ch,color,alpha);this.cells.set(key,c);
      // ImageBitmap рисуется заметно быстрее, чем маленький canvas
      if(window.createImageBitmap)createImageBitmap(c).then(b=>this.cells.set(key,b)).catch(()=>{})}
    return c;
  }
  drawCell(ctx,row,col,color,alpha,seed){
    ctx.globalAlpha=alpha/255;ctx.drawImage(this.paint(this.pickChar(color,seed),color),Math.floor(col*CELL_W*this.s),Math.floor(row*CELL_H*this.s));ctx.globalAlpha=1;
  }
  buildLayers(){
    const d=this.data,layer=()=>newCanvas(...this.size,true);
    this.fur=layer();this.paw=layer();this.lids=Array.from({length:BLINK_LEVELS+1},layer);this.flickerCells=[];
    const fur=this.fur.getContext('2d'),paw=this.paw.getContext('2d'),lids=this.lids.map(l=>l.getContext('2d'));
    const px=(k,i)=>Array.from(d[k].data.subarray(i*3,i*3+3));
    for(let row=0;row<ROWS;row++)for(let col=0;col<COLS;col++){
      const i=row*COLS+col,x=(col+.5)*CELL_W,y=(row+.5)*CELL_H,seed=(row*7919+col*104729)%9973,fade=1-smooth(214,232,y);
      const behind=d.paw.data[i]>20;
      if(behind)this.drawCell(paw,row,col,px('open',i),Math.floor(d.paw.data[i]*fade),seed);
      if(d.mask.data[i]<=20&&!behind)continue;
      const color=px(behind?'under':'open',i),alpha=Math.floor(d.mask.data[i]*fade);
      this.drawCell(fur,row,col,color,alpha,seed);
      const eye=Math.min(Math.hypot((x-80)/31,(y-86)/25),Math.hypot((x-166)/31,(y-86)/25));
      if(eye<1.15){
        const power=1-smooth(.7,1.15,eye),o=px('open',i),h=px('half',i),s=px('shut',i);
        for(let l=1;l<=BLINK_LEVELS;l++){const b=l/BLINK_LEVELS;
          const mixed=o.map((v,k)=>{const lid=b<.5?v*(1-b*2)+h[k]*b*2:h[k]*(2-b*2)+s[k]*(b*2-1);return v*(1-power)+lid*power});
          this.drawCell(lids[l],row,col,mixed,alpha,seed)}
      }else if(!behind&&y<170&&alpha>200)this.flickerCells.push([row,col,color,alpha]);
    }
  }
  warmUp(){this.warm??=1;if(this.warm<this.mouthCount-1)this.mouth(this.warm++)} // кадры зевка заранее, по одному
  mouth(index){
    let layer=this.mouths.get(index);if(layer)return layer;
    const{w,h,row0,col0,mask,pairs}=this.m,p=pairs[Math.floor((index-1)/YAWN_STEPS)],f=((index-1)%YAWN_STEPS+1)/YAWN_STEPS,mix=smooth(.15,.85,f);
    const c1=shifted(p.a,3,w,h,p.flow,-f),c2=shifted(p.b,3,w,h,p.flow,1-f),a1=shifted(p.aa,1,w,h,p.flow,-f),a2=shifted(p.ab,1,w,h,p.flow,1-f);
    let k=1;if(p.first)k*=smooth(0,.35,f);if(p.last)k*=smooth(0,.35,1-f);
    layer=newCanvas(Math.floor(w*CELL_W*this.s)+this.cw+1,Math.floor(h*CELL_H*this.s)+this.ch+1,true);
    const x=layer.getContext('2d');
    for(let r=0;r<h;r++)for(let c=0;c<w;c++){const i=r*w+c;
      const a=Math.floor(clamp((a1[i]*(1-mix)+a2[i]*mix)*k,0,255)/15)*15;
      if(a<=8||mask[i]<=20)continue;
      const rgb=[0,1,2].map(j=>Math.floor(clamp(c1[i*3+j]*(1-mix)+c2[i*3+j]*mix,0,255)/6)*6);
      const row=r+row0,col=c+col0;
      x.drawImage(this.cached(rgb,a,(row*7919+col*104729)%9973),Math.floor(col*CELL_W*this.s)-this.mouthSpot[0],Math.floor(row*CELL_H*this.s)-this.mouthSpot[1]);
    }
    this.mouths.set(index,layer);return layer;
  }
  prepareWarp(){
    const[w,h]=this.size,n=w*h,s=this.s;
    const field=(weightAt,pivot)=>{const dx=new Float32Array(n),dy=new Float32Array(n),wt=new Float32Array(n);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,v=weightAt(x/s,y/s);wt[i]=v;dx[i]=v*(x-pivot[0]*s);dy[i]=v*(y-pivot[1]*s)}
      return{dx,dy,wt}};
    this.head=field((x,y)=>1-smooth(135,205,y),HEAD_PIVOT);
    this.ear={};for(const k in EARS){const[c,p]=EARS[k];this.ear[k]=field((x,y)=>1-smooth(16,38,Math.hypot(x-c[0],y-c[1])),p)}
  }
  // деформация + чёрный силуэт под котом (чтобы хвост не просвечивал)
  compose(pose){
    const[w,h]=this.size,x=this.wctx;
    // пересчитываем только когда изменилась поза (дыхание — это просто масштаб)
    const q=v=>Math.round(v*400),still=Math.max(Math.abs(pose.angle),Math.abs(pose.ear_left),Math.abs(pose.ear_right))<.115&&Math.abs(pose.shift*this.s)<.5&&Math.abs(pose.lift*this.s)<.5;
    const key=[pose.face,Math.round(pose.blink*BLINK_LEVELS),...(still?[]:[q(pose.angle),q(pose.shift),q(pose.lift),q(pose.ear_left),q(pose.ear_right)])].join();
    if(key===this.key)return this.out;
    this.key=key;this.plain=key==='0,0';
    x.clearRect(0,0,w,h);x.drawImage(this.fur,0,0);
    if(pose.face)x.drawImage(this.mouth(pose.face),...this.mouthSpot);
    const level=Math.round(pose.blink*BLINK_LEVELS);if(level)x.drawImage(this.lids[Math.min(level,BLINK_LEVELS)],0,0);
    const src=new Uint32Array(x.getImageData(0,0,w,h).data.buffer),dst=new Uint32Array(this.image.data.buffer);
    const rad=Math.PI/180,head=pose.angle*rad,left=pose.ear_left*rad,right=pose.ear_right*rad,shift=pose.shift*this.s,lift=pose.lift*this.s;
    const moving=Math.abs(head)>=.002||Math.abs(shift)>=.5||Math.abs(lift)>=.5;
    let rows=0;if(moving||Math.max(Math.abs(left),Math.abs(right))>=.002)rows=Math.min(h,Math.floor((moving?208:80)*this.s));
    const H=this.head,L=this.ear.left,R=this.ear.right;
    for(let y=0,i=0;y<h;y++)for(let X=0;X<w;X++,i++){
      let p;
      if(y<rows){
        const sx=X-shift*H.wt[i]+head*H.dy[i]+left*L.dy[i]+right*R.dy[i];
        const sy=y+lift*H.wt[i]-head*H.dx[i]-left*L.dx[i]-right*R.dx[i];
        p=src[clamp(Math.round(sy),0,h-1)*w+clamp(Math.round(sx),0,w-1)];
      }else p=src[i];
      const a=p>>>24;
      if(a<=8)p=0;else if(a<255){const k=a/255;p=(0xff000000|((p>>>16&255)*k)<<16|((p>>>8&255)*k)<<8|(p&255)*k)>>>0}
      dst[i]=p;
    }
    this.octx.putImageData(this.image,0,0);return this.out;
  }
  flicker(){
    const list=this.flickerCells,ctx=this.fur.getContext('2d');
    for(let n=Math.min(FLICKER_SYMBOLS,list.length),i=0;i<n;i++){
      const j=i+randInt(list.length-i);[list[i],list[j]]=[list[j],list[i]];
      const[r,c,color,a]=list[i],seed=randInt(9973);this.drawCell(ctx,r,c,color,a,seed);
      if(this.plain)this.drawCell(this.octx,r,c,color,a,seed);
    }
  }
  place(x,y,pose,onPaw){
    if(onPaw)return[x,y-1.4*pose.breath];
    for(const k in EARS){const[c,p]=EARS[k],power=1-smooth(16,38,Math.hypot(x-c[0],y-c[1]));[x,y]=rotatePoint(x,y,p,pose['ear_'+k]*power)}
    const w=1-smooth(135,205,y);[x,y]=rotatePoint(x,y,HEAD_PIVOT,pose.angle*w);
    x+=pose.shift*w;y-=pose.lift*w;return[x,y-(232-y)*BREATH_DEPTH*pose.breath];
  }
  draw(ctx,origin,pose){
    const whole=this.compose(pose),height=Math.floor(this.size[1]*(1+BREATH_DEPTH*pose.breath));
    ctx.drawImage(whole,origin[0],origin[1]-(height-this.size[1]),this.size[0],height);
    ctx.drawImage(this.paw,origin[0],origin[1]-Math.trunc(1.4*pose.breath*this.s));
  }
}
