import {useEffect,useState} from 'react';
import {AutoTextarea, Button} from '../../components/ui';
import {universalRuntime} from '../../lib/api';
import {asAppError} from '../../lib/errors';
interface Config {credits:number|null;max_cost_usd:number|null;quota_kind:string;output_kind:string;allowed_plans:string[];enabled:boolean;verified_at:string|null;verification_reference:string|null}
interface State {config:Config|null;spec_hash:string;plans:string[];families?:{family:string;display_name:string;generator:boolean}[];limits:{enabled:boolean;daily_usd:number};assessment:{operational:boolean;blockers:string[]}|null}
export function UniversalRuntimeConfig({modelId}:{modelId:string}) {
 const [state,setState]=useState<State|null>(null),[credits,setCredits]=useState(''),[cost,setCost]=useState(''),[quota,setQuota]=useState('video'),[kind,setKind]=useState('media'),[plans,setPlans]=useState<string[]>([]),[enabled,setEnabled]=useState(false),[daily,setDaily]=useState('0'),[global,setGlobal]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[report,setReport]=useState<unknown>(null);
 const apply=(data:State)=>{setState(data);setCredits(String(data.config?.credits??''));setCost(String(data.config?.max_cost_usd??''));setQuota(data.config?.quota_kind??'video');setKind(data.config?.output_kind??'media');setPlans(data.config?.allowed_plans??[]);setEnabled(data.config?.enabled??false);setGlobal(data.limits.enabled);setDaily(String(data.limits.daily_usd));};
 useEffect(()=>{let live=true;universalRuntime<State>('admin_config',{model_id:modelId}).then(d=>{if(live)apply(d);}).catch(e=>{if(live)setMessage(asAppError(e).message);});return()=>{live=false;};},[modelId]);
 return <section className="space-y-3 rounded-xl border border-white/10 p-4"><h4 className="font-semibold text-white">Exécution universelle — contrôle administrateur</h4><p className="text-xs text-amber-200">Aucune validation payante n’est lancée ici. L’attestation réelle est un acte serveur séparé, après autorisation financière. Modifier le coût plafond ou le type de sortie invalide l’attestation.</p>
  {state&&<><p className="text-sm">État : {state.assessment?.operational?'opérationnel':'en attente / bloqué'} · {state.assessment?.blockers.join(' · ')}</p><p className="text-xs break-all">Attestation : {state.config?.verified_at??'absente'} · {state.config?.verification_reference??'aucune preuve de génération'}</p>
  <form className="space-y-2" onSubmit={async e=>{e.preventDefault();setBusy(true);setMessage('');try{apply(await universalRuntime<State>('admin_config',{model_id:modelId,config:{credits:Number(credits),max_cost_usd:Number(cost),quota_kind:quota,output_kind:kind,allowed_plans:plans,enabled}}));setMessage('Configuration enregistrée sans génération.');}catch(e){setMessage(asAppError(e).message);}finally{setBusy(false);}}}>
  <label className="block">Prix client en crédits SORAHNEX<input className="studio-input ml-2" type="number" min="1" max="1000000" required value={credits} onChange={e=>setCredits(e.target.value)}/></label>
  <label className="block">Coût fournisseur maximum USD — privé admin<input className="studio-input ml-2" type="number" step="0.000001" min="0.000001" max="1000" required value={cost} onChange={e=>setCost(e.target.value)}/></label>
  <label className="block">Famille de quota<select className="studio-input ml-2" value={quota} onChange={e=>setQuota(e.target.value)}>{(state.families??[{family:'video',display_name:'Vidéo',generator:true},{family:'image',display_name:'Image',generator:true},{family:'script',display_name:'Script / texte',generator:true}]).map(x=><option key={x.family} value={x.family}>{x.display_name} ({x.family}){x.generator?'':' — outil'}</option>)}</select></label><p className="text-xs text-amber-200">La famille doit avoir un quota approuvé pour l’offre concernée dans la matrice des plans. Sinon la génération est refusée avec un motif explicite ; aucun quota existant n’est détourné.</p>
  <label className="block">Sortie<select className="studio-input ml-2" value={kind} onChange={e=>setKind(e.target.value)}><option value="media">Fichiers privés</option><option value="text">Texte</option></select></label>
  <fieldset><legend>Abonnements autorisés</legend>{state.plans.map(p=><label className="mr-3 inline-flex gap-1" key={p}><input type="checkbox" checked={plans.includes(p)} onChange={e=>setPlans(v=>e.target.checked?[...v,p]:v.filter(x=>x!==p))}/>{p}</label>)}</fieldset>
  <label className="flex gap-2"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Activer ce modèle (serveur : preuve, prix et coût obligatoires)</label><Button size="sm" disabled={busy} type="submit">Enregistrer la configuration</Button></form>
  <form className="space-y-2 border-t border-white/10 pt-3" onSubmit={async e=>{e.preventDefault();setBusy(true);try{await universalRuntime('admin_limits',{enabled:global,daily_usd:Number(daily)});setMessage('Limites globales enregistrées.');}catch(e){setMessage(asAppError(e).message);}finally{setBusy(false);}}}><h5>Limites globales universelles</h5><p className="text-xs text-white/60">Aucun budget quotidien n’est imposé par Studio : le solde du compte fournisseur se gère hors application.</p><label className="flex gap-2"><input type="checkbox" checked={global} onChange={e=>setGlobal(e.target.checked)}/>Ouvrir l’exécution universelle</label><Button size="sm" variant="outline" disabled={busy} type="submit">Enregistrer les limites</Button></form></>}
  <Button size="sm" variant="outline" onClick={async()=>{try{setReport(await universalRuntime('admin_report'));}catch(e){setMessage(asAppError(e).message);}}}>Voir les synchronisations et tâches en erreur</Button>
  {report!==null&&<pre className="max-h-80 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(report,null,2)}</pre>}
  {message&&<p role="status">{message}</p>}
  <AdminValidation modelId={modelId}/>
 </section>;
}

interface ValidationEstimate {quote_id:string;credits:number;cost_usd:number;display_name:string;expires_at:string;balance:number;cost_xof?:number}
interface ValidationResult {status:string;credits:number;error_code?:string|null;actual_usd?:number|null;verified?:{provider_model_id:string;enabled:boolean;outputs:number}|null}

/**
 * Validation payante d'un modèle depuis l'administration.
 *
 * Deux étapes gratuites (estimation et affichage du prix), puis une étape
 * payante qui exige une case cochée. Le modèle n'est activé qu'après une
 * génération réellement réussie, côté base.
 */
function AdminValidation({modelId}:{modelId:string}) {
 const [params,setParams]=useState('{}');
 const [estimate,setEstimate]=useState<ValidationEstimate|null>(null);
 const [confirm,setConfirm]=useState(false);
 const [jobId,setJobId]=useState<string|null>(null);
 const [result,setResult]=useState<ValidationResult|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const parsed=()=>{try{const v=JSON.parse(params);if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('objet');return v as Record<string,unknown>;}catch{throw new Error('Les paramètres doivent être un objet JSON, par exemple {}. ');}};
 const run=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');try{await fn();}catch(e){setError(asAppError(e).message);}finally{setBusy(false);}};
 return <div className="space-y-2 border-t border-amber-400/30 pt-3">
  <h5>Validation payante du modèle</h5>
  <p className="text-xs text-white/60">Une validation réelle appelle MuAPI. Le coût est estimé avant. Aucun modèle n’est activé si la génération échoue.</p>
  <label className="block">Paramètres réels (JSON)<AutoTextarea className="studio-input ml-2 w-full" minRows={5} maxRows={12} value={params} onChange={e=>{setParams(e.target.value);setEstimate(null);setConfirm(false);setJobId(null);setResult(null);}}/></label>
  <Button size="sm" variant="outline" disabled={busy} onClick={()=>run(async()=>{
   const data=await universalRuntime<ValidationEstimate>('admin_validation_estimate',{model_id:modelId,params:parsed()});
   setEstimate({...data,cost_xof:Math.round(Number(data.credits)*100)});
  })}>Estimer le coût (gratuit)</Button>
  {estimate&&<div className="rounded border border-white/10 p-2 text-sm">
   <p>{estimate.display_name} — <strong>{estimate.credits} crédits</strong> ({estimate.cost_xof} FCFA)</p>
   <p className="text-xs text-white/60">Coût fournisseur estimé : {Number(estimate.cost_usd).toFixed(4)} USD · solde : {estimate.balance} crédits · devis valable jusqu’à {new Date(estimate.expires_at).toLocaleTimeString()}</p>
  </div>}
  {estimate&&<label className="flex gap-2 text-sm"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>Je confirme cette génération payante sur mon compte MuAPI</label>}
  {estimate&&<Button size="sm" disabled={busy||!confirm} onClick={()=>run(async()=>{
   const request_key=crypto.randomUUID();
   const started=await universalRuntime<{job_id:string}>('admin_validation_start',{quote_id:estimate.quote_id,request_key,confirm:true});
   setJobId(started.job_id);setConfirm(false);
  })}>Lancer la validation payante</Button>}
  {jobId&&<div className="space-y-2"><p className="text-xs">Tâche : {jobId}</p>
   <Button size="sm" variant="outline" disabled={busy} onClick={()=>run(async()=>{
    setResult(await universalRuntime<ValidationResult>('admin_validation_result',{job_id:jobId}));
   })}>Actualiser le résultat</Button></div>}
  {result&&<p className="text-sm">État : {result.status}{result.error_code?` — ${result.error_code}`:''}{result.verified?` · modèle ${result.verified.provider_model_id} activé (${result.verified.outputs} sortie(s))`:''}</p>}
  {error&&<p role="alert" className="text-sm text-amber-300">{error}</p>}
 </div>;
}
