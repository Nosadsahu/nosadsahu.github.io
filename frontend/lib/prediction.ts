// A Gaussian additive model with natural cubic splines and a case-bootstrap regression forest.
export type Matrix = number[][];
export type Training = {X: Matrix; y: number[]; ids: string[]; block: string[]};
export type Split = 'prefix' | 'row';
const mean = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length;
export const trees = 100;
const seed = 2026;

function randomGenerator(initialSeed: number) {
  let state = initialSeed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

type Node = {value: number} | {column: number; threshold: number; left: Node; right: Node};
function forest(X: Matrix, y: number[], initialSeed: number): Node[] {
  const random = randomGenerator(initialSeed);
  const p = X[0].length;
  const mtry = Math.max(1, Math.floor(Math.sqrt(p)));
  function grow(rows: number[], depth: number): Node {
    const average = mean(rows.map(i => y[i]));
    if (rows.length < 6 || depth >= 10) return {value: average};
    const features = Array.from({length: p}, (_, j) => j);
    let bestGain = 0, column = -1, threshold = 0;
    // Skip unsplittable candidates until at least one valid split is found.
    for (let k = 0; k < p && (k < mtry || column < 0); k++) {
      const pick = k + Math.floor(random() * (p - k));
      [features[k], features[pick]] = [features[pick], features[k]];
      const j = features[k];
      const sorted = rows.slice().sort((a, b) => X[a][j] - X[b][j]);
      let leftSum = 0;
      for (let n = 1; n <= sorted.length - 3; n++) {
        leftSum += y[sorted[n-1]] - average;
        const low = X[sorted[n-1]][j], high = X[sorted[n]][j];
        if (n < 3 || low === high) continue;
        const gain = leftSum * leftSum * (1 / n + 1 / (sorted.length - n));
        if (gain > bestGain) {
          bestGain = gain;
          column = j;
          const midpoint = low/2 + high/2;
          threshold = midpoint < high ? midpoint : low;
        }
      }
    }
    if (column < 0) return {value: average};
    const left = rows.filter(i => X[i][column] <= threshold);
    const right = rows.filter(i => X[i][column] > threshold);
    return {column, threshold, left: grow(left, depth + 1), right: grow(right, depth + 1)};
  }
  return Array.from({length: trees}, () => grow(X.map(() => Math.floor(random() * X.length)), 0));
}

function forestPrediction(nodes: Node[], row: number[]) {
  return mean(nodes.map(root => {
    let node = root;
    while ('column' in node) node = row[node.column] <= node.threshold ? node.left : node.right;
    return node.value;
  }));
}

const knots = [0, 1/3, 2/3, 1];
function spline(x: number) {
  // The difference of the two divided differences has zero curvature beyond both boundaries.
  const t = Math.min(1, x);
  const d = (k: number) => Math.max(0, t-k) ** 3 / (1-k);
  const tail = Math.max(0, x-1);
  return [x, d(0)-d(2/3) + tail*2, d(1/3)-d(2/3) + tail];
}
function curvature(x: number, knot: number) {
  return 6*(Math.max(0,x-knot)/(1-knot) - Math.max(0,x-2/3)/(1-2/3));
}

type Range = {min: number; max: number};
function design(row: number[], ranges: Range[]) {
  const terms = [1];
  ranges.forEach(({min,max}, j) => {
    if (max > min) terms.push(...spline((row[j]-min)/(max-min)));
  });
  return terms;
}
function solve(a: Matrix, b: number[]) {
  // Cholesky factorisation of the penalised normal equations.
  const n = b.length, L = a.map(row => row.map(() => 0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let v = a[i][j];
    for (let k = 0; k < j; k++) v -= L[i][k]*L[j][k];
    L[i][j] = i === j ? Math.sqrt(v) : v/L[j][j];
  }
  const x = b.slice();
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) x[i] -= L[i][j]*x[j];
    x[i] /= L[i][i];
  }
  for (let i = n-1; i >= 0; i--) {
    for (let j = i+1; j < n; j++) x[i] -= L[j][i]*x[j];
    x[i] /= L[i][i];
  }
  if (x.some(v => !Number.isFinite(v))) throw Error('The additive fit is numerically unstable. Review predictor values and units.');
  return x;
}
function gam(X: Matrix, y: number[]) {
  const ranges = X[0].map((_, j) => ({min: Math.min(...X.map(r=>r[j])), max: Math.max(...X.map(r=>r[j]))}));
  const basis = X.map(row => design(row, ranges));
  const n = basis[0].length;
  const a = Array.from({length:n}, () => Array(n).fill(0) as number[]);
  const b = Array(n).fill(0) as number[];
  basis.forEach((row, i) => row.forEach((v, j) => {
    b[j] += v*y[i];
    for (let k=0; k<=j; k++) a[j][k] += v*row[k];
  }));
  for (let j=1; j<n; j++) a[j][j] += 1e-6;
  // Integrate products of piecewise-linear second derivatives exactly on each knot span.
  for (let start=1; start<n; start+=3) for (let j=0; j<2; j++) for (let k=0; k<=j; k++) {
    const product=(t:number)=>curvature(t,knots[j])*curvature(t,knots[k]);
    for (let h=1; h<knots.length; h++) {
      const lo=knots[h-1], hi=knots[h];
      a[start+1+j][start+1+k] += .05*(hi-lo)/6*(product(lo)+4*product((lo+hi)/2)+product(hi));
    }
  }
  return {ranges, coefficients:solve(a,b)};
}
type Models = {forest: Node[]; gam: ReturnType<typeof gam>};
export function estimates(models: Models, row: number[]) {
  const basis=design(row,models.gam.ranges);
  return {forest:forestPrediction(models.forest,row), gam:basis.reduce((s,x,j)=>s+x*models.gam.coefficients[j],0)};
}
export const modelNames = {mean:'Training-fold mean',forest:'Bootstrap random forest',gam:'Gaussian GAM'};
export const methods = 'Random forest: 100 case-bootstrap trees, sqrt(p) candidate features per split (rounded down), three observations per leaf, maximum depth 10. Gaussian GAM: additive natural cubic regression splines, two interior knots at one-third and two-thirds of each training range, integrated squared curvature penalty 0.05 and numerical ridge 1e-6. Settings fixed in advance. Seed 2026. Models refit separately within each fold and then on all matched stations for scenarios. RMSE ranges use 500 percentile bootstrap resamples of held-out errors with fitted predictions fixed, resampling whole prefix groups or independent rows. These ranges describe validation error, not individual prediction intervals.';
export function evaluate(data: Training, split: Split, update: (message:string)=>void) {
  const {X,y,ids,block} = data;
  const units = new Map<string,number[]>();
  block.forEach((g,i)=>{if(!units.has(g)) units.set(g,[]); units.get(g)!.push(i);});
  const k = Math.min(5,units.size), sizes = Array(k).fill(0) as number[];
  const fold: number[] = Array(y.length);
  for (const rows of [...units.values()].sort((a,b)=>b.length-a.length)) {
    const j=sizes.indexOf(Math.min(...sizes)); sizes[j]+=rows.length; rows.forEach(i=>{fold[i]=j;});
  }
  const held = ids.map((station,i)=>({station,group:block[i],fold:fold[i]+1,observed:y[i],mean:0,forest:0,gam:0}));
  for(let j=0; j<k; j++) {
    update('Validating fold '+(j+1)+' of '+k);
    const train=X.map((_,i)=>i).filter(i=>fold[i]!==j);
    if(train.length<6) throw Error('A fold has fewer than six training stations. Review the sampling groups.');
    const xx=train.map(i=>X[i]), yy=train.map(i=>y[i]);
    const fit={forest:forest(xx,yy,seed+j+1),gam:gam(xx,yy)}, avg=mean(yy);
    held.forEach((r,i)=>{if(fold[i]===j) Object.assign(r,{mean:avg},estimates(fit,X[i]));});
  }
  const average=mean(y), sst=y.reduce((s,v)=>s+(v-average)**2,0);
  const batches=split==='prefix'?[...units.values()]:ids.map((_,i)=>[i]);
  const metrics=(Object.keys(modelNames) as (keyof typeof modelNames)[]).map(key=>{
    const residuals=held.map((r,i)=>r[key]-y[i]);
    const mse=mean(residuals.map(v=>v*v)), random=randomGenerator(seed);
    const losses=batches.map(rows=>({n:rows.length,sse:rows.reduce((s,i)=>s+residuals[i]**2,0)}));
    const bootstrap=Array.from({length:500},()=>{
      let n=0,sse=0;
      for(let i=0;i<losses.length;i++){const unit=losses[Math.floor(random()*losses.length)];n+=unit.n;sse+=unit.sse;}
      return Math.sqrt(sse/n);
    }).sort((a,b)=>a-b);
    return {model:modelNames[key],rmse:Math.sqrt(mse),mae:mean(residuals.map(Math.abs)),r2:1-mse*y.length/sst,rmseP025:bootstrap[12]+.475*(bootstrap[13]-bootstrap[12]),rmseP975:bootstrap[486]+.525*(bootstrap[487]-bootstrap[486])};
  });
  update('Fitting final models');
  return {models:{forest:forest(X,y,seed),gam:gam(X,y)},metrics,held,folds:k,units:batches.length};
}
