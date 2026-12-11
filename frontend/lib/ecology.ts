export type Matrix = number[][];
export type DataTable = { ids: string[]; columns: string[]; values: Matrix };
export const groups = [
  {name:'Feeding guild',codes:['CP','Ssdf','DF','Sdf','OM','Hb','SF'],labels:['Carnivores / predators','Subsurface deposit feeders','Deposit feeders','Surface deposit feeders','Omnivores','Herbivores','Surface feeders']},
  {name:'Mobility',codes:['NO','LM','MM','HM'],labels:['No mobility','Low mobility','Medium mobility','High mobility']},
  {name:'Habitat',codes:['BW','TB','IF','CR','FS'],labels:['Burrowers','Tube dwellers','Infaunal','Crawlers','Free swimmers']},
  {name:'Size',codes:['SZ1','SZ2','SZ3','SZ4'],labels:['<2 cm','2–4 cm','4–6 cm','>6 cm']},
  {name:'Bioturbation',codes:['EF','SD','BD','UC','DC'],labels:['Epifaunal','Surface depositor','Biodiffuser','Upward conveyor','Downward conveyor']},
  {name:'Ecological groups',codes:['EGI','EGII','EGIII','EGIV','EGV'],labels:['Group I','Group II','Group III','Group IV','Group V']},
];
export const modalities=groups.flatMap(g=>g.codes);
const aliases:Record<string,string>={'C/P':'CP','OM':'OM','EG I':'EGI','EG II':'EGII','EG III':'EGIII','EG IV':'EGIV','EG V':'EGV','<2 cm':'SZ1','2-4 cm':'SZ2','4-6 cm':'SZ3','>6 cm':'SZ4'};
export const sum=(a:number[])=>a.reduce((s,x)=>s+x,0);
const zeros=(n:number,m:number):Matrix=>Array.from({length:n},()=>Array(m).fill(0));
export const transpose=(a:Matrix)=>a[0].map((_,j)=>a.map(r=>r[j]));
export function multiply(a:Matrix,b:Matrix):Matrix { const out=zeros(a.length,b[0].length);for(let i=0;i<a.length;i++)for(let k=0;k<b.length;k++){const v=a[i][k];if(v)for(let j=0;j<b[0].length;j++)out[i][j]+=v*b[k][j]}return out; }
export function parseCSV(text:string,kind:string):DataTable {
  const rows:string[][]=[];let row:string[]=[],cell='',quoted=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}else if(c===','&&!quoted){row.push(cell.trim());cell=''}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell=''}else cell+=c}
  if(quoted)throw Error('Unclosed CSV quotation.');row.push(cell.trim());if(row.some(Boolean))rows.push(row);
  if(rows.length<2||rows[0].length<2)throw Error(kind+': expected a comma-separated table with identifiers in the first column.');
  const columns=rows[0].slice(1).map(x=>x.replace(/^\uFEFF/,'').trim());
  if(new Set(columns).size!==columns.length||columns.some(x=>!x))throw Error(kind+': blank or duplicate column names.');
  const ids=rows.slice(1).map(r=>r[0].replace(/^\uFEFF/,'').trim());
  if(ids.some(x=>!x)||new Set(ids).size!==ids.length)throw Error(kind+': blank or duplicate identifiers.');
  const values=rows.slice(1).map((r,i)=>{if(r.length!==columns.length+1)throw Error(kind+': inconsistent width at '+ids[i]);return r.slice(1).map((x,j)=>{if(x===''||!Number.isFinite(Number(x)))throw Error(kind+': missing / nonnumeric value at '+ids[i]+' / '+columns[j]);const n=Number(x);if(kind!=='environment'&&n<0)throw Error(kind+': negative value at '+ids[i]);return n})});
  if(ids.length>400||columns.length>400)throw Error('Browser PoC limit: 400 rows and 400 columns per file.');
  return {ids,columns,values};
}
export function eigen(a:Matrix){
  const n=a.length,b=a.map(r=>r.slice()),v=zeros(n,n);for(let i=0;i<n;i++)v[i][i]=1;
  for(let sweep=0;sweep<80;sweep++){let off=0;for(let p=0;p<n-1;p++)for(let q=p+1;q<n;q++){off=Math.max(off,Math.abs(b[p][q]));if(Math.abs(b[p][q])<1e-12)continue;const tau=(b[q][q]-b[p][p])/(2*b[p][q]);const t=(tau>=0?1:-1)/(Math.abs(tau)+Math.sqrt(1+tau*tau)),c=1/Math.sqrt(1+t*t),s=t*c;
    const pp=b[p][p],qq=b[q][q],pq=b[p][q];b[p][p]=pp-t*pq;b[q][q]=qq+t*pq;b[p][q]=b[q][p]=0;
    for(let k=0;k<n;k++){if(k!==p&&k!==q){const kp=b[k][p],kq=b[k][q];b[k][p]=b[p][k]=c*kp-s*kq;b[k][q]=b[q][k]=s*kp+c*kq}const vp=v[k][p],vq=v[k][q];v[k][p]=c*vp-s*vq;v[k][q]=s*vp+c*vq}
  }if(off<1e-10)break;}
  const order=Array.from({length:n},(_,i)=>i).sort((i,j)=>b[j][j]-b[i][i]);return {values:order.map(i=>b[i][i]),vectors:v.map(r=>order.map(i=>r[i]))};
}
export function standardize(x:Matrix,w?:number[]){const weights=w??x.map(()=>1/x.length),means=x[0].map((_,j)=>sum(x.map((r,i)=>r[j]*weights[i]))),sd=means.map((m,j)=>Math.sqrt(sum(x.map((r,i)=>(r[j]-m)**2*weights[i]))));return {z:x.map(r=>r.map((v,j)=>sd[j]>1e-12?(v-means[j])/sd[j]:0)),means,sd};}
export function pca(x:Matrix){const s=standardize(x),cross=multiply(transpose(s.z),s.z).map(r=>r.map(v=>v/x.length)),e=eigen(cross);return {coords:multiply(s.z,e.vectors.map(r=>r.slice(0,2))),values:e.values,loadings:e.vectors.map(r=>r.slice(0,2)),constant:s.sd.map((v,i)=>v<1e-12?i:-1).filter(i=>i>=0)};}
export function pcoa(dist:Matrix){const n=dist.length,ds=dist.map(r=>r.map(v=>v*v)),m=ds.map(r=>sum(r)/n),grand=sum(m)/n,b=ds.map((r,i)=>r.map((v,j)=>-.5*(v-m[i]-m[j]+grand))),e=eigen(b),coords=e.vectors.map(r=>[0,1].map(k=>r[k]*Math.sqrt(Math.max(0,e.values[k]??0))));return {coords,values:e.values,negative:sum(e.values.filter(x=>x< -1e-9).map(Math.abs))/Math.max(1e-12,sum(e.values.map(Math.abs)))};}
export function hull(points:Matrix):number[]{const ids=points.map((_,i)=>i).sort((a,b)=>points[a][0]-points[b][0]||points[a][1]-points[b][1]).filter((v,i,ids)=>!i||Math.hypot(points[v][0]-points[ids[i-1]][0],points[v][1]-points[ids[i-1]][1])>1e-9);if(ids.length<3)return ids;const cross=(a:number,b:number,c:number)=>(points[b][0]-points[a][0])*(points[c][1]-points[a][1])-(points[b][1]-points[a][1])*(points[c][0]-points[a][0]);const lo:number[]=[],hi:number[]=[];for(const i of ids){while(lo.length>1&&cross(lo[lo.length-2],lo[lo.length-1],i)<=1e-12)lo.pop();lo.push(i)}for(const i of [...ids].reverse()){while(hi.length>1&&cross(hi[hi.length-2],hi[hi.length-1],i)<=1e-12)hi.pop();hi.push(i)}return lo.slice(0,-1).concat(hi.slice(0,-1));}
const area=(p:Matrix,ids:number[])=>ids.length<3?0:Math.abs(sum(ids.map((a,i)=>{const b=ids[(i+1)%ids.length];return p[a][0]*p[b][1]-p[b][0]*p[a][1]})))/2;
export type Prepared = ReturnType<typeof prepare>;
export function prepare(raw:{abundance:string;environment:string;traits:string},exclude:boolean){
  const a=parseCSV(raw.abundance,'abundance'),env=parseCSV(raw.environment,'environment'),trait=parseCSV(raw.traits,'traits');
  trait.columns=trait.columns.map(c=>aliases[c]??modalities.find(m=>m.toLowerCase()===c.toLowerCase())??c);
  if(new Set(trait.columns).size!==trait.columns.length)throw Error('Duplicate trait aliases map to the same modality.');
  const unknown=trait.columns.filter(c=>!modalities.includes(c));if(unknown.length)throw Error('Unrecognised modalities: '+unknown.join(', '));
  const missing=modalities.filter(c=>!trait.columns.includes(c));if(missing.length)throw Error('Missing modality columns: '+missing.join(', '));
  const stationMismatch=a.ids.filter(s=>!env.ids.includes(s));const speciesMismatch=a.columns.filter(s=>!trait.ids.includes(s));
  if(stationMismatch.length||speciesMismatch.length)throw Error('Unmatched station IDs: '+(stationMismatch.join(', ')||'none')+'. Unmatched species IDs: '+(speciesMismatch.join(', ')||'none')+'. Match identifiers, not row positions.');
  const rawQ=a.columns.map(s=>modalities.map(c=>trait.values[trait.ids.indexOf(s)][trait.columns.indexOf(c)]));
  const blocks=groups.map(g=>g.codes.map(c=>modalities.indexOf(c))),exclusions:{species:string;reason:string}[]=[];
  const keep=rawQ.map((row,j)=>{const empty=blocks.map((js,k)=>sum(js.map(c=>row[c]))===0?groups[k].name:'').filter(Boolean);const absent=sum(a.values.map(r=>r[j]))===0;if(empty.length||absent){exclusions.push({species:a.columns[j],reason:absent?'Zero abundance across all stations':'Unscored: '+empty.join(', ')});return -1}return j}).filter(j=>j>=0);
  if(exclusions.some(e=>e.reason.startsWith('Unscored'))&&!exclude)throw Error('Unscored trait blocks: '+exclusions.filter(e=>e.reason.startsWith('Unscored')).map(e=>e.species+' ('+e.reason+')').join('; ')+'. Correct the file or explicitly select complete-case exclusion.');
  const L=a.values.map(r=>keep.map(j=>r[j]));if(L.some(r=>sum(r)<=0))throw Error('A station has zero abundance after filtering; cannot ordinate or compute a trait profile.');
  if(keep.length<4||a.ids.length<4)throw Error('At least four stations and four fully scored, present species are required.');
  const Q=keep.map(j=>{const row=rawQ[j].slice();for(const js of blocks){const total=sum(js.map(c=>row[c]));for(const c of js)row[c]/=total}return row});
  if(env.columns.length<2)throw Error('This two-axis dashboard requires at least two numeric environmental variables.');
  const R=a.ids.map(id=>env.values[env.ids.indexOf(id)]),n=a.ids.length,ns=keep.length,total=sum(L.map(sum)),P=L.map(r=>r.map(v=>v/total)),rw=P.map(sum),cw=transpose(P).map(sum);
  const warning=env.ids.filter(s=>!a.ids.includes(s)).length+' unused environment rows; '+trait.ids.filter(s=>!a.columns.includes(s)).length+' unused trait rows.';
  return {a,env,trait,L,Q,R,P,rw,cw,n,ns,species:keep.map(j=>a.columns[j]),exclusions,warning,coverage:L.map((r,i)=>sum(r)/sum(a.values[i]))};
}
function ca(Q:Matrix,w:number[]){const K=groups.length,means=Q[0].map((_,j)=>sum(Q.map((r,i)=>r[j]*w[i]))),columns=means.map(v=>v/K),Y=Q.map(r=>r.map((v,j)=>means[j]>1e-12?v/means[j]-1:0)),A=Y.map((r,i)=>r.map((v,j)=>v*Math.sqrt(w[i]*columns[j]))),eig=eigen(multiply(transpose(A),A)),load=eig.vectors.map(r=>r.slice(0,2));return {coords:multiply(Y.map(r=>r.map((v,j)=>v*Math.sqrt(columns[j]))),load),values:eig.values,Y,columns,loadings:load.map((r,j)=>r.map((v,k)=>columns[j]>1e-12?v*Math.sqrt(Math.max(0,eig.values[k]))/Math.sqrt(columns[j]):0))};}
export function analyse(d:Prepared){
 const {L,Q,R,P,rw,cw,n,ns}=d,envPCA=pca(R),relative=L.map(r=>r.map(v=>v/sum(r))),cwm=multiply(relative,Q),fca=ca(Q,Q.map(()=>1/ns));
 const bray=L.map(a=>L.map(b=>sum(a.map((v,j)=>Math.abs(v-b[j])))/(sum(a)+sum(b)))),community=pcoa(bray);
 // Equal-weight fuzzy blocks: mean total-variation distance across six trait groups.
 const dist=Q.map(a=>Q.map(b=>sum(a.map((v,j)=>Math.abs(v-b[j])))/(2*groups.length))),space=pcoa(dist),qLink=ca(Q,cw),zR=standardize(R,rw).z;
 const cross=multiply(multiply(transpose(zR),P),qLink.Y).map(r=>r.map((v,j)=>v*Math.sqrt(qLink.columns[j]))),eig=eigen(multiply(cross,transpose(cross))),u=eig.vectors.map(r=>r.slice(0,2)),v=multiply(transpose(cross),u).map(r=>r.map((x,k)=>eig.values[k]>1e-12?x/Math.sqrt(eig.values[k]):0));
 const rlq={coords:multiply(zR,u),species:multiply(qLink.Y.map(r=>r.map((x,j)=>x*Math.sqrt(qLink.columns[j]))),v),values:eig.values,environment:u,modalities:v};
 const vertices:{station:string;species:string;x:number;y:number;abundance:number;areaLossPercent:number}[]=[],metrics=L.map((row,i)=>{
  const present=row.map((v,j)=>v>0?j:-1).filter(j=>j>=0),pts=present.map(j=>space.coords[j]),h=hull(pts),ar=area(pts,h);
  // All species coincident with a hull vertex are retained, not just one arbitrary representative.
  const vertexIds=present.filter((j,k)=>h.some(hh=>Math.hypot(pts[k][0]-pts[hh][0],pts[k][1]-pts[hh][1])<1e-8));
  for(const j of vertexIds){const rest=present.filter(k=>k!==j).map(k=>space.coords[k]);vertices.push({station:d.a.ids[i],species:d.species[j],x:space.coords[j][0],y:space.coords[j][1],abundance:row[j],areaLossPercent:ar>1e-12?100*Math.max(0,ar-area(rest,hull(rest)))/ar:0})}
  const p=relative[i],rao=sum(p.map((v,j)=>v*sum(p.map((u,k)=>u*dist[j][k])))),full=d.a.values[i],pp=full.map(x=>x/sum(full)),rich=full.filter(x=>x>0).length,shannon=-sum(pp.filter(x=>x>0).map(x=>x*Math.log(x))),simpson=1-sum(p.map(x=>x*x)),entity=new Set(present.map(j=>Q[j].map(v=>v.toFixed(8)).join(','))).size;
  const eg=groups[5].codes.map(c=>cwm[i][modalities.indexOf(c)]),weightedEG=sum(eg.map((x,j)=>x*[0,1.5,3,4.5,6][j]));
  return {station:d.a.ids[i],abundance:sum(full),richness:rich,shannon,coverage:d.coverage[i],raoQ:rao,FRic2D:ar,redundancy:present.length>1?1-entity/present.length:0,weightedEG,vertices:vertexIds.length,simpson};
 });
 return {d,cwm,envPCA,community,fca,space,rlq,metrics,vertices};
}
export type Results=ReturnType<typeof analyse>;
export type FourthCell={environment:string;modality:string;r:number|null;pSite:number|null;pSpecies:number|null;p:number|null;q:number|null};
export async function fourthCorner(d:Prepared,B:number,seed:number,progress:(p:number)=>void){
 const {P,R,Q,n,ns}=d;let state=seed>>>0;const random=()=>{state=(1664525*state+1013904223)>>>0;return state/4294967296};
 const perm=(size:number)=>{const p=Array.from({length:size},(_,i)=>i);for(let i=size-1;i>0;i--){const j=Math.floor(random()*(i+1));[p[i],p[j]]=[p[j],p[i]]}return p};
 const stats=(r:Matrix,q:Matrix)=>{const sr=standardize(r,d.rw),sq=standardize(q,d.cw);return multiply(multiply(transpose(sr.z),P),sq.z).flat().map((v,k)=>sr.sd[Math.floor(k/Q[0].length)]<1e-12||sq.sd[k%Q[0].length]<1e-12?null:Math.max(-1,Math.min(1,v)))};
 const obs=stats(R,Q),a=obs.map(()=>1),b=obs.map(()=>1);
 for(let t=0;t<B;t++){const x=stats(perm(n).map(i=>R[i]),Q),y=stats(R,perm(ns).map(i=>Q[i]));obs.forEach((v,k)=>{if(v!==null){if(Math.abs(x[k]??0)>=Math.abs(v)-1e-12)a[k]++;if(Math.abs(y[k]??0)>=Math.abs(v)-1e-12)b[k]++}});if(t%10===0){progress(t/B);await new Promise(resolve=>setTimeout(resolve,0))}}
 const cells:FourthCell[]=obs.map((v,k)=>({environment:d.env.columns[Math.floor(k/modalities.length)],modality:modalities[k%modalities.length],r:v,pSite:v===null?null:a[k]/(B+1),pSpecies:v===null?null:b[k]/(B+1),p:v===null?null:Math.max(a[k],b[k])/(B+1),q:null}));
 const order=cells.map((v,i)=>v.p===null?-1:i).filter(i=>i>=0).sort((i,j)=>cells[i].p!-cells[j].p!);let last=1;for(let k=order.length-1;k>=0;k--){const i=order[k];last=Math.min(last,cells[i].p!*order.length/(k+1));cells[i].q=last}progress(1);return cells;
}
export const methods=`Coastal Resilience Explorer — numerical PoC, version 2
Input: comma-separated UTF-8 matrices; first column unique station/species ID; remaining cells finite numbers. ID joins are case-sensitive; outer whitespace is trimmed. No missing value imputation. Nonnegative abundance and fuzzy scores. Browser limit: 400 rows/columns.
Six trait blocks are known. Scores are normalised to sum 1 within each species/trait block. SF, Sdf and Ssdf remain distinct. Complete-case exclusion, when explicitly chosen, removes species with any all-zero block from ALL linked analyses. Unused rows and excluded species are recorded. Unused/constant modalities have zero inertia and no fourth-corner test. Station coverage is retained abundance / original abundance. Community richness, abundance and Shannon use the full input abundance; other statistics use the retained species subset.
PCA: centred, unit-population-SD environmental columns, eigenanalysis of correlation matrix. Constant variables contribute zero. PCoA: raw-abundance Bray–Curtis, classical double centring; positive axes shown; negative-inertia fraction reported, no correction. FCA: correspondence analysis of within-block normalised fuzzy scores, equal species weights and equal total weight per trait block. RLQ: weighted standardised environment R; normalised abundance link P=L/sum(L); fuzzy correspondence metric Q with species weights equal to L column masses. SVD of R' P Q times sqrt(Q modality weights); station/species projections use corresponding singular vectors. All axes, not just the first two, enter cross-table construction. RLQ is descriptive here, without a global permutation test.
Fourth corner: weighted Pearson correlations of numeric environmental columns and fuzzy modality scores over species–station abundance pairs. Two-sided unrestricted independent station and species permutations, restandardising against abundance marginals each time; p=(1+exceedances)/(B+1); combined p=max(pStation,pSpecies); global Benjamini–Hochberg FDR over all nonconstant modality–environment tests. Seed and permutation count accompany export. Assumes exchangeable sampling units; repeated measures, nested or spatially dependent samples require restricted permutations outside this PoC. 199 is a preview; 999 improves resolution but is not a publication validation guarantee. No causal claims.
Functional distance: equal-weight mean total variation (half L1) of fuzzy probability vectors across six blocks. Functional space: uncorrected classical PCoA of that distance, first TWO positive axes only. FRic2D is polygon area, NOT validated multidimensional mFD FRic. Vertex species are corners of each station's 2D hull. All coincident species are listed; deleting one identical point may have zero loss. Per-species loss is recomputed 2D hull-area loss, holding the global space fixed. It is not a keystone or extinction-vulnerability designation. Space quality includes negative inertia and mean absolute pair-distance error. RaoQ uses full fuzzy distance. Redundancy proxy=1-(number of distinct fuzzy profiles / retained species richness); not an mFD functional redundancy index. Ecological-group score=sum(CWM_EGi * [0,1.5,3,4.5,6]); fuzzy proxy, NOT official AMBI. Habitat calibration and independent EG assignments are needed.
Site screening: rank by selected observed metric (default high fuzzy EG score); user-defined cutoff. Flags are exploratory, not calibrated climate-resilience predictions. No invented confidence, real site map, temporal trend, or trained AI output is derived from these cross-sectional tables. Original synthetic simulator is separate at /demo.
References:
https://cmlmagneville.github.io/mFD/reference/vertices.html
https://adeverse.github.io/ade4/reference/rlq.html
https://adeverse.github.io/ade4/reference/fourthcorner.html
`;
