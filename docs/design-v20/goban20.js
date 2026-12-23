// v20 material study: wood, stones and shadows computed per pixel, once per size.
function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6d2b79f5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}
const sm=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)};
function noise1(seed,n){const r=rng(seed),v=Array.from({length:n+2},()=>r()*2-1);return x=>{x=((x%n)+n)%n;const i=x|0,f=x-i,u=f*f*(3-2*f);return v[i]*(1-u)+v[(i+1)%n]*u}}
function noise2(seed,n){const r=rng(seed),v=new Float32Array(n*n);for(let i=0;i<v.length;i++)v[i]=r()*2-1;return(x,y)=>{const xi=Math.floor(x),yi=Math.floor(y),fx=x-xi,fy=y-yi,u=fx*fx*(3-2*fx),w=fy*fy*(3-2*fy);const g=(a,b)=>v[((b%n+n)%n)*n+((a%n+n)%n)];return(g(xi,yi)*(1-u)+g(xi+1,yi)*u)*(1-w)+(g(xi,yi+1)*(1-u)+g(xi+1,yi+1)*u)*w}}
/** Straight-grain kaya: ring density varies slowly across the board, each ring darkens slowly and ends sharply. */
function wood(ctx,x0,y0,w,h,face,P,px){
  const img=ctx.createImageData(w,h),d=img.data;
  const wide=noise1(11,64),warp=noise2(12,64),fib=noise2(13,256),cloud=noise2(14,32),str=noise1(15,512);
  // ring phase by column: spacing 5-11 css px
  const M=Math.ceil(w*1.1)+200,phase=new Float32Array(M);let p=0;for(let i=0;i<M;i++){const s=(5.6+1.5*wide(i/(px*70)))*px;p+=1/s;phase[i]=p}
  for(let y=0;y<h;y++){const Y=(y+face)/px;for(let x=0;x<w;x++){const X=x/px;
    const wx=x+100+px*(5*warp(X/420,Y/520)+1.1*warp(X/90+9,Y/260));
    const i=wx|0,ph=phase[i]+(phase[i+1]-phase[i])*(wx-i),k=Math.floor(ph),f=ph-k;
    const ring=(sm(0,.86,f)*(1-sm(.88,1,f)))*(.72+.28*str(k*1.7));
    const fine=fib(x/px*1.9,Y/46)*.6+fib(x/px*.8+40,Y/110)*.4;
    let v=.31+.145*ring+.055*fine+.10*cloud(X/230,Y/420);
    // light: broad, from the upper left
    const lx=X/(w/px),ly=Y/(w/px);let L=1.03-.05*Math.hypot(lx*.9,ly);
    const c=[0,1,2].map(j=>P.lo[j]+(P.hi[j]-P.lo[j])*v);
    const o=(y*w+x)*4;d[o]=c[0]*L*P.dim;d[o+1]=c[1]*L*P.dim;d[o+2]=c[2]*L*P.dim;d[o+3]=255}}
  const t=document.createElement("canvas");t.width=w;t.height=h;t.getContext("2d").putImageData(img,0,0);ctx.drawImage(t,x0,y0)}
/** A biconvex stone lit by one large soft light, upper left. */
function stone(black,R,seed){
  const pad=2,n=Math.ceil(R*2+pad*2),c=document.createElement("canvas");c.width=c.height=n;const g=c.getContext("2d"),img=g.createImageData(n,n),d=img.data,r=rng(seed);
  const ang=r()*6.28,ca=Math.cos(ang),sa=Math.sin(ang),bend=(r()-.5)*.5,sp=.085+r()*.05,off=r(),amp=.35+r()*.65,ng=noise2(seed+5,64);
  const L=[-.42,-.56,.714],H=[-.227,-.303,.926],q=.40;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const u=(x+.5-n/2)/R,v=(y+.5-n/2)/R,rr=Math.hypot(u,v),a=Math.min(1,Math.max(0,(1-rr)*R+.5));if(a<=0)continue;
    const z=q*Math.sqrt(Math.max(0,1-Math.min(rr,.999)**2));let N=[u,v,z/(q*q)];const l=Math.hypot(...N);N=N.map(t=>t/l);
    const dif=Math.max(0,(N[0]*L[0]+N[1]*L[1]+N[2]*L[2]+.35)/1.35),h=Math.max(0,N[0]*H[0]+N[1]*H[1]+N[2]*H[2]);
    const bounce=sm(.72,1,rr)*Math.max(0,(u+v)*.707)*.9;let C;
    if(black){const s=.115*h**9+.10*h**60,e=.012*ng(u*22+40,v*22+40);const b=.070+.05*dif+s+e*(.5+dif);C=[b*255+bounce*16,b*254+bounce*11,b*250+bounce*5]}
    else{const t=u*ca+v*sa+bend*(u*-sa+v*ca)**2,gr=Math.sin((t/sp+off)*6.283),line=.011*amp*sm(.2,1,gr)*(1-sm(.7,1,rr));
      const b=.735+.265*dif+.055*h**40-line-.10*sm(.86,1,rr);C=[b*252+bounce*9,b*249+bounce*4,b*240-bounce*6]}
    const o=(y*n+x)*4;d[o]=C[0];d[o+1]=C[1];d[o+2]=C[2];d[o+3]=a*255}
  g.putImageData(img,0,0);return c}
window.PAL={day:{hi:[201,148,80],lo:[243,214,160],dim:1,line:"rgba(44,28,10,.86)",text:"rgba(70,46,18,.74)",sh:"52,30,8"},night:{hi:[166,118,62],lo:[208,170,112],dim:.9,line:"rgba(28,17,5,.9)",text:"rgba(40,25,8,.8)",sh:"18,9,0"}};
/** o:{size,px,W css width,stones:[[x,y,c]],last,view:{x0,y0,x1,y1},pal,coords,marks,ghost,seed} */
window.goban20=function(o){const t0=performance.now();const px=o.px||2,P=PAL[o.pal||"day"],S=o.size,V=o.view||{x0:0,y0:0,x1:S-1,y1:S-1};
  const W=Math.round(o.W*px),m=(o.coords?1.22:.86),cell=W/((V.x1-V.x0)+2*m),HF=Math.round(cell*((V.y1-V.y0)+2*m)),T=o.flat?0:Math.round(W*.017);
  const c=document.createElement("canvas");c.width=W;c.height=HF+T;const g=c.getContext("2d");
  wood(g,0,0,W,HF,0,P,px);
  if(T){wood(g,0,HF,W,T,HF,{...P,dim:P.dim*.80},px);const e=g.createLinearGradient(0,HF,0,HF+T);e.addColorStop(0,"rgba(30,14,0,.05)");e.addColorStop(1,"rgba(58,28,2,.38)");g.fillStyle=e;g.fillRect(0,HF,W,T);
    g.fillStyle="rgba(255,240,206,.55)";g.fillRect(0,HF-px*.75,W,px*.75);g.fillStyle="rgba(255,248,226,.42)";g.fillRect(0,0,W,px*.5)}
  const X=x=>Math.round((x-V.x0+m)*cell),Y=y=>Math.round((y-V.y0+m)*cell);
  const lw=Math.max(1,Math.round(px*Math.min(1.35,Math.max(.9,cell/px*.021))));g.fillStyle=P.line;
  const a0=V.x0>0?0:X(0),a1=V.x1<S-1?W:X(S-1),b0=V.y0>0?0:Y(0),b1=V.y1<S-1?HF:Y(S-1);
  for(let y=V.y0;y<=V.y1;y++){const e=(y==0||y==S-1)?Math.round(lw*.5):0;g.fillRect(a0-(lw>>1)-e*0,Y(y)-(lw>>1),a1-a0+lw,lw+e)}
  for(let x=V.x0;x<=V.x1;x++){const e=(x==0||x==S-1)?Math.round(lw*.5):0;g.fillRect(X(x)-(lw>>1),b0-(lw>>1),lw+e,b1-b0+lw)}
  const st=S==19?[3,9,15]:S==13?[3,6,9]:[2,4,6];for(const x of st)for(const y of st)if(x>=V.x0&&x<=V.x1&&y>=V.y0&&y<=V.y1&&!(S==9&&(x==4)!=(y==4))){g.beginPath();g.arc(X(x)+.5,Y(y)+.5,Math.max(2*px,cell*.07),0,7);g.fill()}
  if(o.coords){g.fillStyle=P.text;g.font=`500 ${Math.round(Math.min(12*px,cell*.29))}px "Noto Sans SC",sans-serif`;g.textAlign="center";g.textBaseline="middle";const A="ABCDEFGHJKLMNOPQRST";for(let i=V.x0;i<=V.x1;i++)g.fillText(A[i],X(i),HF-cell*.44);for(let i=V.y0;i<=V.y1;i++)g.fillText(S-i,cell*.46,Y(i)+px*.5)}
  const R=cell*.482,r=rng(o.seed||77),bk=[0,1,2].map(i=>stone(true,R,100+i)),wt=[0,1,2,3,4,5,6].map(i=>stone(false,R,200+i));
  const L=o.stones.map(([x,y,c])=>({x:X(x)+(r()-.5)*cell*.022,y:Y(y)+(r()-.5)*cell*.022,c,k:r()*7|0,gx:x,gy:y}));
  const shadow=(dx,dy,bl,al,k)=>{const t=document.createElement("canvas");t.width=W;t.height=HF;const q=t.getContext("2d");q.fillStyle=`rgb(${P.sh})`;for(const s of L){q.beginPath();q.arc(s.x+dx*R,s.y+dy*R,R*k,0,7);q.fill()}g.save();g.globalAlpha=al;g.filter=`blur(${bl*R}px)`;g.drawImage(t,0,0);g.restore()};
  shadow(.17,.25,.20,.30,.98);shadow(.05,.08,.07,.42,.985);
  for(const s of L){const i=s.c>0?bk[s.k%3]:wt[s.k];g.drawImage(i,s.x-i.width/2,s.y-i.height/2)}
  const find=(x,y)=>L.find(s=>s.gx==x&&s.gy==y);
  if(o.last){const s=find(...o.last);g.fillStyle=s.c>0?"rgba(246,243,234,.95)":"rgba(28,30,29,.9)";g.beginPath();g.arc(s.x,s.y,R*.17,0,7);g.fill()}
  for(const k of o.marks||[]){const s=find(k.x,k.y);g.strokeStyle=s&&s.c>0?"rgba(246,243,234,.95)":"rgba(28,30,29,.9)";g.lineWidth=Math.max(px*1.2,R*.09);g.lineJoin="round";g.beginPath();for(let i=0;i<3;i++){const a=-Math.PI/2+i*2.0944;g[i?"lineTo":"moveTo"](s.x+Math.cos(a)*R*.46,s.y+R*.06+Math.sin(a)*R*.46)}g.closePath();g.stroke()}
  if(o.hint){const [x,y]=o.hint;g.strokeStyle="#1f4f93";g.lineWidth=px*2;g.beginPath();g.arc(X(x),Y(y),R*.8,0,7);g.stroke()}
  c.ms=performance.now()-t0;return c};
window.stone20=stone;
