import {parseCSV,sum} from './ecology';
import {rng,quantile} from './vertex-lab';
export const treatments=['Complete assemblage','Focal species removed','Focal species restored','Alternative species added','Other species biomass removed'];
export function experiment(text:string,margin:number,seed:number){
 const table=parseCSV(text,'environment');if(table.columns.join(',')!=='treatment,response')throw Error('Use columns core,treatment,response. One independent core per row. Treatment codes 0–4.');
 if(!Number.isFinite(margin)||margin<=0)throw Error('Set a positive equivalence margin in response units before interpreting replacement.');
 const samples=treatments.map(()=>[] as number[]);table.values.forEach(([code,v])=>{if(!Number.isInteger(code)||code<0||code>4)throw Error('Treatment must be an integer from 0 to 4.');samples[code].push(v)});
 if(samples[0].length<3||samples[1].length<3)throw Error('At least three independent cores each in treatments 0 and 1 are required. Use pilot variance to plan adequate replication.');
 if(samples.some(a=>a.length>0&&a.length<3))throw Error('Each included treatment needs at least three independent cores.');
 const mean=(a:number[])=>sum(a)/a.length,random=rng(seed),resample=(a:number[])=>mean(a.map(()=>a[Math.floor(random()*a.length)]));
 const summaries=samples.map((a,i)=>({treatment:treatments[i],n:a.length,mean:a.length?mean(a):null,sd:a.length>1?Math.sqrt(sum(a.map(x=>(x-mean(a))**2))/(a.length-1)):null}));
 const contrasts=[];for(const [a,b] of [[1,0],[2,0],[3,0],[4,0],[2,1],[3,1],[1,4]]){if(!samples[a].length||!samples[b].length)continue;const boot=Array.from({length:2000},()=>resample(samples[a])-resample(samples[b]));const lo=quantile(boot,.05),hi=quantile(boot,.95);contrasts.push({contrast:treatments[a]+' minus '+treatments[b],difference:mean(samples[a])-mean(samples[b]),lower95:quantile(boot,.025),upper95:quantile(boot,.975),lower90:lo,upper90:hi,equivalenceMargin:margin,withinMargin90:lo> -margin&&hi<margin})}
 return {summaries,contrasts,settings:{seed,bootstrapRuns:2000,margin,method:'Independent-core percentile bootstrap; exploratory, unadjusted contrasts. 90% interval within prespecified ±margin is a replacement screen, not a formal universal equivalence claim.'},raw:text};
}
