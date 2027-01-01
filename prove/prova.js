// Prove del motore con foto finte di misure note:  node prove/prova.js
const M=require('../motore.js'),THREE=require('../lib/three.min.js');
const V=p=>p.map(a=>new THREE.Vector2(a[0],a[1]));M.setTriangulate((o,h)=>THREE.ShapeUtils.triangulateShape(V(o),h.map(V)));
// staffa a L asimmetrica 80x60 braccio 22, foro 8 mm fuori centro e foro 5; coordinate locali, y in basso
const poly=[[0,0],[80,0],[80,22],[22,22],[22,60],[0,60]],HO=[[66,11,4],[11,48,2.5]];
function place(cx,cy,deg){const t=deg*Math.PI/180,c=Math.cos(t),s=Math.sin(t);return{f:(x,y)=>{const a=x-cx,b=y-cy;return[a*c+b*s+40,-a*s+b*c+30]},g:(x,y)=>{const a=x-40,b=y-30;return[a*c-b*s+cx,a*s+b*c+cy]}};}
// fotocamera simulata: inclinazione e giro in gradi, distanza in mm, obiettivo f = 0.8 x lato lungo (telefono)
function cam(W,H,[A,B],tilt,pan,roll,D){const r=Math.PI/180,f=.8*Math.max(W,H),[ct,st,cp,sp,cr,sr]=[tilt,pan,roll].flatMap(a=>[Math.cos(a*r),Math.sin(a*r)]);
 return[[0,0],[A,0],[A,B],[0,B]].map(([x,y])=>{x-=A/2;y-=B/2;[x,y]=[x*cr-y*sr,x*sr+y*cr];let z=0;[y,z]=[y*ct,-y*st];[x,z]=[x*cp,z+x*sp];const k=f/(D+z);return[W/2+x*k,H/2+y*k]});}
const SC=[
 {n:'A4 verticale, quasi dall\'alto',W:3000,H:4000,size:[210,297],c:[4,3,2,330],at:[100,140,12]},
 {n:'A4 orizzontale, inclinata 35 gradi',W:4000,H:3000,size:[297,210],c:[35,8,-4,400],at:[150,100,-25]},
 {n:'A4 verticale, inclinata 50 gradi',W:3000,H:4000,size:[210,297],c:[50,-5,3,420],at:[110,150,70]},
 {n:'foto piccola (1600x1200) con rumore',W:1600,H:1200,size:[297,210],c:[12,6,5,360],at:[140,105,5],noise:30}].map(s=>({...s,quad:cam(s.W,s.H,s.size,...s.c)}));
const arg=process.argv[2];
if(arg===undefined){const{spawn}=require('child_process');let left=SC.length,fail=0;SC.forEach((_,i)=>{const c=spawn(process.execPath,[__filename,i]);let o='';c.stdout.on('data',d=>o+=d);c.stderr.on('data',d=>o+=d);c.on('close',r=>{process.stdout.write(o);fail|=r;if(!--left){console.log(fail?'CI SONO ERRORI':'TUTTE LE PROVE OK');process.exitCode=fail?1:0}})});return}
const scenes=[SC[+arg]];
let bad=0;const ok=(c,t)=>{if(!c){bad++;console.log('   ERRORE',t)}};
for(const s of scenes){const P=place(...s.at),t0=Date.now();
 const shape=(x,y)=>{const[a,b]=P.f(x,y);return M.inside(poly,a,b)&&!HO.some(h=>Math.hypot(a-h[0],b-h[1])<h[2])};
 const img=M.fakePhoto({...s,ss:2,shape,noise:s.noise??14,light:(u,v)=>.62+.33*u+.12*v*v,shadow:[1.2,1.5,.22]});
 const t1=Date.now(),q=M.findSheet(img);ok(q,'foglio non trovato');if(!q)continue;
 const ce=Math.max(...q.map((p,i)=>M.dist(p,s.quad[i]))),size=M.sheetSize(q,s.W,s.H,'A4');ok(size[0]===s.size[0],'verso del foglio '+size);
 const R=M.rectify(img,q,s.size),D=M.darkness(R),thr=M.autoThreshold(D),o=M.outline(R,D,{thr,smooth:0});ok(o,'nessun oggetto');if(!o)continue;
 const T=poly.map(p=>P.g(...p)),e=[];for(let i=0;i<o.outer.length;i++){const a=o.outer[i],b=o.outer[(i+1)%o.outer.length];for(let k=0;k<4;k++)e.push(M.loopDist(T,a[0]+(b[0]-a[0])*k/4,a[1]+(b[1]-a[1])*k/4))}
 const dia=o.holes.map(h=>2*Math.sqrt(Math.abs(M.area(h))/Math.PI).toFixed(3)).sort((a,b)=>b-a);
 const ar=M.area(o.outer),mean=e.reduce((a,b)=>a+b)/e.length,mx=Math.max(...e);
 console.log(`${s.n}\n   angoli ${ce.toFixed(2)} px | soglia ${thr.toFixed(2)} | contorno: medio ${mean.toFixed(3)} max ${mx.toFixed(3)} mm | area ${ar.toFixed(1)} (vera ${Math.abs(M.area(poly))}) | fori ${dia} (veri 8, 5) | punti ${o.outer.length} | ${Date.now()-t1} ms`);
 ok(mx<.5&&mean<.15,'contorno impreciso');ok(dia.length===2,'fori');ok(!o.touches,'tocca il bordo');
 // non specchiato: la forma del modello va confrontata con la stessa staffa vista dall'alto
 const S=M.toModel(o,{rot:s.at[2]}),b=S.size,hx=S.holes.map(h=>{const q=M.bbox([h]);return[(q[0]+q[2])/2,(q[1]+q[3])/2]}).sort((a,b)=>b[0]-a[0]);
 ok(Math.abs(b[0]-80)<.4&&Math.abs(b[1]-60)<.4,'misure '+b);ok(M.dist(hx[0],[26,19])<.3&&M.dist(hx[1],[-29,-18])<.3,'specchiato o spostato '+JSON.stringify(hx));
 console.log(`   modello ${b.map(v=>v.toFixed(2))} (vero 80, 60)`);
 s.S=S;s.o=o;}
const sets=[['copia',S=>M.copy(S,{thick:4,grow:0})],['copia +0.2',S=>M.copy(S,{thick:4,grow:.2})],['copia -0.2',S=>M.copy(S,{thick:4,grow:-.2})],['vassoio',S=>M.tray(S,{gap:.5,wall:6,floor:2,depth:8,notch:22})],['vassoio senza incavi',S=>M.tray(S,{gap:.5,wall:6,floor:2,depth:8,notch:0})],['muro',S=>M.hanger(S,{gap:.6,wall:6,floor:3,depth:6,lip:18,front:2.4,screw:4.5})]];
for(const s of scenes)if(s.S)for(const rot of [0,180,37])for(const[n,f]of sets){const S=M.toModel(s.o,{rot:s.at[2]+rot,rounds:[{p:place(...s.at).g(40,11),d:6}]});ok(!S.bad.length&&S.rounds.length===1,'foro aggiunto');
 try{const c=M.check(f(S).pos);ok(c.open===0,n+' rot '+rot+' spigoli aperti '+c.open);ok(c.volume>0,n+' volume');if(+arg===0&&!rot)console.log(`   ${n} rot ${rot}: ${c.size.map(v=>v.toFixed(2)).join(' x ')} mm, ${(c.volume/1000).toFixed(2)} cm3, spigoli aperti ${c.open}`)}catch(e){ok(0,n+' rot '+rot+': '+e.message)}}
// pinza: due manici in basso -> quattro attraversamenti del labbro
{const pl=[[-20,-60],[-10,-60],[-3,0],[3,0],[10,-60],[20,-60],[9,10],[6,50],[-6,50],[-9,10]],S={outer:pl,holes:[],rounds:[]};for(const[n,f]of sets.slice(3)){const c=M.check(f(S).pos);ok(c.open===0&&c.volume>0,'pinza '+n+' '+c.open);if(+arg===0)console.log('   pinza',n,c.size.map(v=>v.toFixed(1)).join(' x '),'aperti',c.open)}}
// calibro
{const a=M.caliper([{a:[0,0],b:[80,0],mm:82}]),b=M.caliper([{a:[0,0],b:[80,0],mm:82},{a:[0,0],b:[0,50],mm:49}]);ok(Math.abs(a[1]-1.025)<1e-6,'scala');ok(Math.abs(b[0]-1.025)<1e-6&&Math.abs(b[1]-.98)<1e-6,'scala xy '+b)}
console.log(bad?bad+' ERRORI':'TUTTO OK');process.exit(bad?1:0);
