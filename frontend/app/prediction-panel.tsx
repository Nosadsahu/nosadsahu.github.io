import {useEffect, useMemo, useRef, useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {NativeSelect, NativeSelectOption} from '@/components/ui/native-select';
import type {DataTable, Results} from '@/lib/ecology';
import {trainingData} from '@/lib/research';
import {estimates, evaluate, methods, modelNames, type Split} from '@/lib/prediction';
import {objectsCSV, saveFile, zipFiles} from '@/lib/outputs';

type Run = ReturnType<typeof evaluate>;
type Props = {result:Results; outcome:DataTable|null; split:Split; target:string; onFiles:(files:Record<string,string>)=>void};
const fmt=(n:number)=>Number(n.toPrecision(4)).toString();

function ResponseCurve({points,label,target}:{points:{value:number;forest:number;gam:number}[];label:string;target:string}) {
  const minX=points[0].value, maxX=points[points.length-1].value;
  const predictions=points.flatMap(p=>[p.forest,p.gam]);
  const low=Math.min(...predictions), high=Math.max(...predictions);
  const x=(v:number)=>75+530*(v-minX)/(maxX-minX||1);
  const y=(v:number)=>high===low?111:191-160*(v-low)/(high-low);
  return <figure className="my-4"><figcaption className="font-semibold">{target} across the observed range of {label}</figcaption>
    <svg viewBox="0 0 650 238" className="w-full" role="img" aria-label={'Predictions across '+label}>
      <path d="M75 30 V192 H605" fill="none" stroke="#769397"/>
      {[low,...(high===low?[]:[high])].map(v=><text key={v} x="68" y={y(v)+4} textAnchor="end" fill="#c3dada" fontSize="12">{fmt(v)}</text>)}
      {[minX,...(maxX===minX?[]:[maxX])].map(v=><text key={v} x={x(v)} y="214" textAnchor="middle" fill="#c3dada" fontSize="12">{fmt(v)}</text>)}
      {(['forest','gam'] as const).map(key=><polyline key={key} points={points.map(p=>x(p.value)+','+y(p[key])).join(' ')} fill="none" stroke={key==='forest'?'#6de2bd':'#ffbd77'} strokeWidth="3" strokeDasharray={key==='gam'?'7 4':undefined}/>)}
    </svg><p className="text-sm text-[#a2c6c7]">Solid green · random forest. Dashed orange · GAM. Other predictors stay at the selected station’s recorded values.</p></figure>;
}

export default function PredictionPanel({result:r,outcome,split,target,onFiles}:Props) {
  const names=r.d.env.columns;
  const [columns,setColumns]=useState(()=>names.map((_,i)=>i).slice(0,12));
  const [run,setRun]=useState<Run|null>(null), [status,setStatus]=useState(''), [error,setError]=useState('');
  const [station,setStation]=useState(r.d.a.ids[0]);
  const [edits,setEdits]=useState<Record<number,string>>({});
  const [axis,setAxis]=useState(0);
  const worker=useRef<Worker|null>(null);
  useEffect(()=>()=>{worker.current?.terminate();},[]);
  function clearFit() {
    worker.current?.terminate(); worker.current=null;
    setRun(null); setStatus(''); setError(''); setEdits({});
  }
  function toggle(column:number) {
    clearFit();
    setColumns(prev=>prev.includes(column)?prev.filter(i=>i!==column):[...prev,column].sort((a,b)=>a-b));
    setAxis(0);
  }
  function fit() {
    clearFit();
    try {
      const {ids,X,y,block}=trainingData(r,outcome,split);
      if(!columns.length) throw Error('Select at least one environmental predictor.');
      const w=new Worker(new URL('../lib/prediction-worker.ts',import.meta.url),{type:'module'});
      worker.current=w;
      const finish=()=>{w.terminate();worker.current=null;setStatus('');};
      w.onmessage=({data})=>{
        if(worker.current!==w) return;
        if(data.progress){setStatus(data.progress);return;}
        finish();
        if(data.error)setError(data.error);else setRun(data.result);
      };
      w.onerror=(e)=>{if(worker.current===w){finish();setError(e.message||'Model training failed.');}};
      setStatus('Preparing cross-validation');
      w.postMessage({data:{ids,X:X.map(row=>columns.map(j=>row[j])),y,block},split});
    } catch(e){setError((e as Error).message);}
  }
  const stationRow=r.d.R[r.d.a.ids.indexOf(station)];
  const signature=columns.map(j=>edits[j]??String(stationRow[j]));
  const values=signature.map(s=>s.trim()===''?NaN:Number(s));
  const ready=values.every(Number.isFinite);
  const baseline=columns.map(j=>stationRow[j]);
  const scenario=run && ready ? (()=>{
    const a=estimates(run.models,baseline),b=estimates(run.models,values);
    return (['forest','gam'] as const).map(key=>({station,target,model:modelNames[key],baseline:a[key],scenario:b[key],change:b[key]-a[key]}));
  })():[];
  const bounds=run?.models.gam.ranges;
  const outside=!!bounds && values.some((v,i)=>v<bounds[i].min||v>bounds[i].max);
  const curve=useMemo(()=>{
    if(!run) return [];
    const {min,max}=run.models.gam.ranges[axis];
    const base=columns.map(j=>stationRow[j]);
    return Array.from({length:max===min?1:61},(_,i)=>{
      const value=min+(max-min)*i/60, row=base.slice(); row[axis]=value;
      return {value,...estimates(run.models,row)};
    });
  },[run,axis,columns,stationRow]);
  const scenarioCSV=objectsCSV(scenario);
  const files=useMemo<Record<string,string>>(()=>{
    if(!run)return {} as Record<string,string>;
    const out:Record<string,string>={
      'ml/validation-metrics.csv':objectsCSV(run.metrics),
      'ml/held-out-stations.csv':objectsCSV(run.held),
      'ml/response-curve.csv':objectsCSV(curve.map(p=>({station,predictor:names[columns[axis]],...p}))),
      'ml/methods.txt':[methods,'Target: '+target,'Predictors: '+columns.map(j=>names[j]).join(', '),'Validation: '+split+'; folds: '+run.folds+'; bootstrap units: '+run.units].join('\n')
    };
    if(scenarioCSV){out['ml/scenario-predictions.csv']=scenarioCSV;out['ml/scenario-inputs.csv']=objectsCSV(columns.map((j,i)=>({station,variable:names[j],baseline:stationRow[j],scenario:Number(edits[j]??stationRow[j]),min:run.models.gam.ranges[i].min,max:run.models.gam.ranges[i].max}))); }
    return out;
  },[run,curve,columns,axis,names,station,stationRow,edits,scenarioCSV,target,split]);
  useEffect(()=>{onFiles(files);},[files,onFiles]);
  return <div className="upload-box my-5">
    <h3 className="text-xl font-semibold">Random forest and generalized additive model</h3>
    <p className="text-sm text-[#a2c6c7] my-3">Predict {target} from the selected environmental measurements. Each model is tested on the same held-out stations. Training runs in your browser.</p>
    <fieldset><legend className="font-semibold mb-2">Environmental predictors</legend><div className="flex flex-wrap gap-4">
      {names.map((name,j)=><label key={name} className="flex gap-2 items-center"><input type="checkbox" checked={columns.includes(j)} disabled={!columns.includes(j)&&columns.length>=12} onChange={()=>toggle(j)}/>{name}</label>)}
    </div>{names.length>12&&<small>Select up to 12 predictors for this browser fit.</small>}</fieldset>
    <div className="flex flex-wrap items-center gap-3 my-4"><Button disabled={!!status||!columns.length} onClick={fit}>Train forest and GAM</Button>{status&&<><span role="status">{status}</span><Button variant="outline" onClick={clearFit}>Cancel</Button></>}</div>
    {error&&<p role="alert" className="text-[#ffb6a2]">{error}</p>}
    {run&&<>
      <h4 className="font-semibold">Held-out performance</h4><p className="my-2 text-sm">{run.held.length} matched stations · {run.folds} folds · {split==='prefix'?'Station prefixes stay together':'Independent-row validation'}</p>
      <div className="overflow-auto"><table className="text-left text-sm w-full"><thead><tr>{['Model','RMSE','MAE','R²','95% bootstrap RMSE range'].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{run.metrics.map(m=><tr className="border-t border-white/10" key={m.model}><td className="p-2">{m.model}</td>{[m.rmse,m.mae,m.r2].map((v,i)=><td key={i} className="p-2">{fmt(v)}</td>)}<td className="p-2">{fmt(m.rmseP025)} – {fmt(m.rmseP975)}</td></tr>)}</tbody></table></div>
      <p className="my-3 text-sm text-[#a2c6c7]">Lower RMSE and MAE indicate smaller errors. The range resamples {run.units} {split==='prefix'?'station groups':'rows'} with held-out predictions fixed.{run.units<10?' With so few independent units, interpret its endpoints cautiously.':''}</p>
      <h4 className="font-semibold mt-5">Predicted change by station</h4><label className="block my-3">Scenario station<NativeSelect value={station} onChange={e=>{setStation(e.target.value);setEdits({});}}>{r.d.a.ids.map(id=><NativeSelectOption key={id}>{id}</NativeSelectOption>)}</NativeSelect></label>
      <div className="grid md:grid-cols-3 gap-4">{columns.map((j,i)=><label key={j}>{names[j]}<Input aria-label={'ML scenario '+names[j]} type="number" step="any" value={signature[i]} onChange={e=>setEdits({...edits,[j]:e.target.value})}/><small>Recorded {fmt(stationRow[j])} · training range {fmt(bounds![i].min)}–{fmt(bounds![i].max)}</small></label>)}</div>
      <Button variant="outline" className="my-3" onClick={()=>setEdits({})}>Reset environmental changes</Button>
      {ready?<><div className="overflow-auto"><table className="w-full text-left text-sm"><thead><tr>{['Model','Baseline prediction','Scenario prediction','Predicted change'].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{scenario.map(row=><tr className="border-t border-white/10" key={row.model}><td className="p-2">{row.model}</td>{[row.baseline,row.scenario,row.change].map((v,i)=><td className="p-2" key={i}>{fmt(v)}</td>)}</tr>)}</tbody></table></div>
      <p className="text-sm my-2 text-[#a2c6c7]">Change is scenario minus baseline, in response units. These are conditional estimates for the specified environment.</p>
      {outside&&<p className="text-[#eeb882]" role="status">At least one scenario value falls outside the measured training range. Treat this comparison as extrapolation.</p>}</>:<p role="status">Enter a finite value for each predictor to calculate the change.</p>}
      <label className="block mt-5">Response curve predictor<NativeSelect value={String(axis)} onChange={e=>setAxis(Number(e.target.value))}>{columns.map((j,i)=><NativeSelectOption key={j} value={String(i)}>{names[j]}</NativeSelectOption>)}</NativeSelect></label>
      {curve.length>1?<ResponseCurve points={curve} label={names[columns[axis]]} target={target}/>:<p className="my-3">This predictor was constant across the training stations. Select another predictor to see a response curve.</p>}
      <details className="my-4"><summary>Model and bootstrap settings</summary><p className="mt-2 text-sm">{methods}</p></details>
      <Button onClick={()=>saveFile('coastal-model-predictions.zip',zipFiles(files),'application/zip')}>Download model results</Button>
    </>}
  </div>;
}
