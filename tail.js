const SPOTS=[[14,.3633,7.877],[29.604,-.2754,8.84],[44.066,.2703,8.769],[57.216,-.4018,7.675],[70.579,.3986,9.567],[84.075,-.3281,9.069],[100.865,.452,8.492],[117.77,-.2663,9.646],[131.929,.3005,7.794],[146.163,-.5356,7.952],[161.489,.4736,8.431],[176.68,-.272,7.649],[190.504,.4881,8.569],[204.761,-.4549,8.633],[218.96,.528,9.247],[232.936,-.451,8.813],[249.437,.5053,8.22],[266.357,-.2913,8.545],[282.386,.3032,8.722],[295.543,-.4839,9.411]];
class Tail{
  constructor(mask){
    this.N=56;this.PATTERN=260;
    this.inner=new Uint8Array(ROWS*COLS);this.body=new Uint8Array(ROWS*COLS);
    for(let r=0;r<ROWS;r++){
      const solid=Array.from({length:COLS},(_,c)=>mask[r*COLS+c]>20),left=solid.slice(),right=solid.slice();
      for(let c=1;c<COLS;c++)left[c]=left[c]||left[c-1];
      for(let c=COLS-2;c>=0;c--)right[c]=right[c]||right[c+1];
      for(let c=0;c<COLS;c++){let v=left[c]&&right[c];
        for(let i=1;i<9;i++)if(c>=i&&c<COLS-i)v=v&&left[c-i]&&right[c+i];
        this.inner[r*COLS+c]=v;this.body[r*COLS+c]=solid[c]||v}
    }
    this.t=0;this.flickStart=-99;this.clock=0;this.calm=0;this.restSide=-1;this.xSide=-1;
    this.keys=[[-3,-1,0,0],[0,-1,0,0]];
    for(const k of['x','y','nx','ny','along','radius'])this[k]=new Float64Array(this.N);
    this.update(0);
  }
  newPose(){
    const[time,side]=this.keys[this.keys.length-1],old=side>0?1:-1;
    const cross=Math.random()<.65,next=cross?-old*rand(.85,1.05):old*rand(.72,1.05),lasts=cross?rand(2.6,4.2):rand(1.6,2.8);
    this.keys.push([time+lasts,next,rand(-1,1),rand(-1,1)]);
  }
  poses(times){
    const max=Math.max(...times),min=Math.min(...times),K=this.keys;
    while(K[K.length-1][0]<max)this.newPose();
    while(K[1][0]<min)K.shift();
    return times.map(t=>{let i=0;while(i<K.length-2&&K[i+1][0]<t)i++;
      let f=clamp((t-K[i][0])/(K[i+1][0]-K[i][0]));f=f*f*(3-2*f);
      return[1,2,3].map(j=>K[i][j]+(K[i+1][j]-K[i][j])*f)});
  }
  update(t,dt=0,calm=0){
    this.t=t;if(this.calm<.02)this.restSide=this.xSide>=0?1:-1;
    this.calm=calm;this.clock+=dt*TAIL_SPEED*(1-(1-SLEEP_TAIL_SPEED)*calm);
    const N=this.N,w=this.clock,P=Array.from({length:N},(_,i)=>i/(N-1)),poses=this.poses(P.map(p=>w-.75*p));
    const bx=[],by=[],e=t-this.flickStart;
    P.forEach((p,i)=>{
      let[side,lift,curl]=poses[i];side=Math.tanh(1.7*side)/Math.tanh(1.7);
      if(i==N-1)this.xSide=side;
      side=side*(1-calm)+this.restSide*(.9+.07*Math.sin(t*.9-p*2.5))*calm;
      lift=lift*(1-calm)-.4*calm;curl=curl*(1-calm)+.35*Math.sin(t*.6)*calm;
      const q=1-p,bez=(a,b,c,d)=>q**3*a+3*q*q*p*b+3*q*p*p*c+p**3*d;
      bx[i]=122+side*bez(30,180+6*lift,188+6*curl,142-18*curl);
      by[i]=bez(228,250,150-18*lift,96-24*lift+12*curl)+(1-Math.abs(side))*14*p;
    });
    for(let i=0;i<N;i++){
      const p=P[i],a=Math.max(i-1,0),b=Math.min(i+1,N-1),tx=(bx[b]-bx[a])/(b-a),ty=(by[b]-by[a])/(b-a),len=Math.max(Math.hypot(tx,ty),1e-6);
      let wave=Math.sin(w*1.7-p*3.4)*4.5*p**1.4*(1-.4*calm);
      if(e>=0&&e<SHAKE_LASTS)wave+=Math.sin(e*21-p*7)*Math.sin(e/SHAKE_LASTS*Math.PI)**1.5*7*p;
      this.nx[i]=-ty/len;this.ny[i]=tx/len;
      this.x[i]=bx[i]+this.nx[i]*wave;this.y[i]=by[i]+this.ny[i]*wave;
      this.along[i]=i?this.along[i-1]+Math.hypot(this.x[i]-this.x[i-1],this.y[i]-this.y[i-1]):0;
      this.radius[i]=TAIL_WIDTH*(.95+.15*Math.sin(p*Math.PI))*Math.sqrt(clamp((1.12-p)/.16,.08,1));
    }
  }
  point(i,across){return[this.x[i]+this.nx[i]*across*this.radius[i],this.y[i]+this.ny[i]*across*this.radius[i]]}
  draw(ctx,leopard,origin){
    const r=Math.max(...this.radius)+3,c0=Math.floor((Math.min(...this.x)-r)/CELL_W),c1=Math.floor((Math.max(...this.x)+r)/CELL_W)+1;
    const r0=Math.floor((Math.min(...this.y)-r)/CELL_H),r1=Math.min(ROWS,Math.floor((Math.max(...this.y)+r)/CELL_H)+1);
    const total=this.along[this.N-1];
    for(let row=r0;row<r1;row++){const py=(row+.5)*CELL_H;if(py>=232)continue;
      for(let col=c0;col<c1;col++){
        if(row>=0&&col>=0&&col<COLS&&this.inner[row*COLS+col])continue;
        const px=(col+.5)*CELL_W;let n=0,best=Infinity;
        for(let i=0;i<this.N;i++){const dx=px-this.x[i],dy=py-this.y[i],d=dx*dx+dy*dy;if(d<best){best=d;n=i}}
        if(best>(r+2)*(r+2))continue;
        const dx=px-this.x[n],dy=py-this.y[n],dist=Math.sqrt(best),R=this.radius[n];
        const across=(dx*this.nx[n]+dy*this.ny[n])/R,along=(this.along[n]+dx*this.ny[n]-dy*this.nx[n])*(this.PATTERN/total);
        const seed=((Math.floor(along/2.2)*131+Math.floor(across*6)*37)%997+997)%997,noise=(seed%17)/16;
        if(dist>=R+noise*3-1)continue;
        const shade=1-.38*across*across+(noise-.5)*.3;
        let color=[150,164,182].map(v=>clamp(shade*v,0,255));
        for(const[a,c,size]of SPOTS){const d=Math.hypot(along-a,(across-c)*TAIL_WIDTH*1.1)/size+(noise-.5)*.25;
          if(d>.48&&d<1.05)color=[16,19,25];else if(d<=.48)color=color.map(v=>v*.72)}
        const tip=clamp((along/this.PATTERN-.74)/.2),dark=1-.5*tip*tip*(3-2*tip);
        color=color.map(v=>Math.floor((v*dark|0)/8)*8);
        const alpha=Math.floor(Math.floor(255*clamp((R+noise*3-dist)/4,.35,1)*clamp((232-py)/18))/15)*15;
        ctx.drawImage(leopard.cached(color,alpha,seed),origin[0]+Math.floor(col*CELL_W*leopard.s),origin[1]+Math.floor(row*CELL_H*leopard.s));
      }
    }
  }
}
