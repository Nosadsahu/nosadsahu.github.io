import {parseCSV,sum,modalities,standardize,eigen,type Results,type Matrix,type DataTable} from './ecology';

export function condition(r:Results,assignment?:DataTable,mambi?:DataTable){
 if(assignment){for(const c of ['AMBI','BENTIX']){const j=assignment.columns.indexOf(c);if(j<0)throw Error('Assignment CSV requires AMBI and BENTIX columns.');if(assignment.values.some(row=>!Number.isInteger(row[j])||row[j]<0||row[j]>(c==='AMBI'?5:2)))throw Error(c+': use integers '+(c==='AMBI'?'0–5':'0–2')+'; 0 = unassigned.');}if(assignment.ids.some(s=>!r.d.a.columns.includes(s)))throw Error('Assignment contains an unknown species ID.');}
 if(mambi&&(mambi.columns.length!==1||mambi.columns[0]!=='MAMBI'||mambi.values.some(x=>x[0]<0||x[0]>1)||mambi.ids.some(s=>!r.d.a.ids.includes(s))))throw Error('M-AMBI import requires station,MAMBI, unique known stations and scores from 0 to 1.');
 const eg=modalities.slice(-5).map(c=>r.d.trait.columns.indexOf(c));
 return r.d.a.ids.map((station,i)=>{
  const full=r.d.a.values[i],total=sum(full);let fuzzy=0,fg=0,ambi=0,ag=0,bentix=0,bg=0;
  full.forEach((v,j)=>{const id=r.d.a.columns[j],tr=r.d.trait.values[r.d.trait.ids.indexOf(id)],scores=eg.map(k=>tr[k]),s=sum(scores);if(s>0){fuzzy+=v*sum(scores.map((x,k)=>x/s*[0,1.5,3,4.5,6][k]));fg+=v;}
   const k=assignment?.ids.indexOf(id)??-1;if(k>=0&&assignment){const a=assignment.values[k][assignment.columns.indexOf('AMBI')],b=assignment.values[k][assignment.columns.indexOf('BENTIX')];if(a>0){ambi+=v*[0,1.5,3,4.5,6][a-1];ag+=v;}if(b>0){bentix+=v*(b===1?6:2);bg+=v;}}
  });
  const mi=mambi?.ids.indexOf(station)??-1;
  return {station,fuzzyEG:fg?fuzzy/fg:null,fuzzyCoverage:fg/total,AMBI:ag?ambi/ag:null,AMBIcoverage:ag/total,BENTIX:bg?bentix/bg:null,BENTIXcoverage:bg/total,MAMBI:mi>=0?mambi!.values[mi][0]:null,assignmentStatus:assignment?'User-supplied discrete assignments':'Discrete assignments missing',AMBIcaution:ag/total<.8?'Over 20% abundance unassigned':full.filter(x=>x>0).length<3?'Fewer than 3 taxa':'Review habitat applicability'};
 });
}
export type ConditionRow=ReturnType<typeof condition>[number];
export function fitRidge(X:Matrix,y:number[]){
 const s=standardize(X),mean=sum(y)/y.length,p=X[0].length,A=Array.from({length:p},(_,j)=>Array.from({length:p},(_,k)=>sum(s.z.map(row=>row[j]*row[k]))+(j===k?1:0))),b=Array.from({length:p},(_,j)=>sum(s.z.map((row,i)=>row[j]*(y[i]-mean)))),e=eigen(A);
 const beta=Array.from({length:p},(_,j)=>sum(e.values.map((v,k)=>e.vectors[j][k]*sum(b.map((x,l)=>e.vectors[l][k]*x))/v)));
 return {means:s.means,sd:s.sd,beta,intercept:mean};
}
export type Fit=ReturnType<typeof fitRidge>;
export const predict=(m:Fit,x:number[])=>m.intercept+sum(x.map((v,j)=>m.sd[j]>1e-12?(v-m.means[j])/m.sd[j]*m.beta[j]:0));
export function trainingData(r:Results,outcomes:DataTable|null,split:'prefix'|'row'){
 if(outcomes&&(outcomes.columns.length!==1||outcomes.columns[0]!=='response'||outcomes.ids.some(s=>!r.d.a.ids.includes(s))))throw Error('Outcome CSV: station,response; one numeric response column, known unique station IDs.');
 const indices=r.d.a.ids.map((id,i)=>!outcomes||outcomes.ids.includes(id)?i:-1).filter(i=>i>=0),ids=indices.map(i=>r.d.a.ids[i]),X=indices.map(i=>r.d.R[i]),y=indices.map(i=>outcomes?outcomes.values[outcomes.ids.indexOf(r.d.a.ids[i])][0]:r.metrics[i].raoQ);
 if(indices.length<12)throw Error('At least 12 matched observations required for this prototype training workflow.');
 if(Math.max(...y)-Math.min(...y)<1e-10)throw Error('The response is constant; predictive performance cannot be estimated.');
 if(split==='prefix'&&ids.some(id=>/^[0-9]/.test(id)))throw Error('Station-prefix validation requires group labels before the first digit in each ID. Choose row folds only for independent stations.');
 const block=ids.map((s,i)=>split==='prefix'?(s.replace(/[0-9].*/,'')||s):String(i%5)),unique=[...new Set(block)];if(unique.length<3)throw Error('At least three station-prefix groups are required; choose row folds only if rows are independent.');
 return {ids,X,y,block,unique};
}
export function train(r:Results,outcomes:DataTable|null,split:'prefix'|'row',label:string){
 const {ids,X,y,block,unique}=trainingData(r,outcomes,split);
 const cv=Array(y.length).fill(0),baseline=Array(y.length).fill(0);
 unique.forEach(g=>{const ti=X.map((_,i)=>block[i]!==g?i:-1).filter(i=>i>=0);if(ti.length<6)throw Error('Too few training rows in a validation fold.');const fit=fitRidge(ti.map(i=>X[i]),ti.map(i=>y[i]));X.forEach((row,i)=>{if(block[i]===g){cv[i]=predict(fit,row);baseline[i]=fit.intercept}})});
 const mse=sum(y.map((v,i)=>(v-cv[i])**2))/y.length,baseMSE=sum(y.map((v,i)=>(v-baseline[i])**2))/y.length,mean=sum(y)/y.length,sst=sum(y.map(v=>(v-mean)**2));
 return {schema:'coastal-ridge-v1',fit:fitRidge(X,y),variables:r.d.env.columns,target:outcomes?label.trim()||'Uploaded response':'RaoQ (observed functional diversity)',targetKind:outcomes?'uploaded outcome':'ecological proxy',split,folds:unique.length,n:y.length,rmse:Math.sqrt(mse),baselineRMSE:Math.sqrt(baseMSE),r2:1-mse*y.length/sst,rows:ids.map((station,i)=>({station,observed:y[i],heldOutPrediction:cv[i],baselinePrediction:baseline[i],fold:block[i]})),range:r.d.env.columns.map((_,j)=>({min:Math.min(...X.map(row=>row[j])),max:Math.max(...X.map(row=>row[j]))})),validation:'Internal cross-validation only. No independent climate-resilience validation. Fixed ridge penalty 1; training-fold scaling. No causal intervention inference.'};
}
export type Model=ReturnType<typeof train>;
export function decisions(r:Results,cutoff:number){return r.metrics.map(m=>({station:m.station,decision:m.coverage<.9?'Resolve trait coverage first':m.weightedEG>=cutoff?'Prioritise field verification':'Continue monitoring',evidence:m.coverage<.9?'Less than 90% abundance retained':m.weightedEG>=cutoff?'Fuzzy EG score reaches selected screening cutoff':'Selected screening cutoff not reached',fuzzyEG:m.weightedEG,coverage:m.coverage,cutoff,action:m.coverage<.9?'Complete missing trait scores and rerun':m.weightedEG>=cutoff?'Repeat benthic sampling and assess local pressures':'Maintain repeat surveys; track functional composition',climatePrediction:'Unavailable: independent resilience validation missing'}));}
export function readSupplement(text:string){return parseCSV(text,'environment')}
