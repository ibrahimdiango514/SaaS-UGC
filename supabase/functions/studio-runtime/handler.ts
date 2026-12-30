import { integrationProgress,protocolBinding,submissionId,familyResult,type Protocol } from './families.ts';
import { assessment,customerModel,customerSchema,fileType,parsePrediction,predictionId,publishedModels,record,UUID,type Json } from './core.ts';
import { validateMuapiInput,muapiDefaults,declaredExternalLink } from '../universal-catalog/schema.ts';
import { extractProviderCostUsd,extractProviderCurrency } from '../_shared/video-quote.ts';
import { isHttpsInput } from '../universal-catalog/schema.ts';
import { fetchMuapiCatalog } from '../universal-catalog/catalog.ts';
import { attestAccountAccess,buildAccessAttestation } from './access.ts';
import { fetchMuapiDetail } from '../universal-catalog/details.ts';
import { MAX_BYTES } from './media.ts';
import { pricingFor,creditsForCost,DEFAULT_SETTINGS,type PricingSettings } from './pricing.ts';
import { quoteParamsFingerprint,QUOTE_CACHE_TTL_SECONDS } from './quote-cache.ts';
import { checkParamRules } from './constraints.ts';
import { sampleModelParams,durationChoices,resolutionChoices,applyDurationResolution,isVideoAuditCategory,declaredCapabilities } from './audit.ts';
export interface Dependencies {env:(name:string)=>string; fetcher:typeof fetch; download:(url:string)=>Promise<Uint8Array>}
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info, x-reelora-worker-token','Access-Control-Allow-Methods':'POST, OPTIONS'};
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
class RuntimeError extends Error {constructor(readonly code:string,readonly status=400,readonly detail?:string){super(code);}}

/**
 * Messages destinés à la personne devant l'écran. Un refus d'accès n'est pas une
 * panne : dire « réessayez une génération » à quelqu'un qui n'a pas d'abonnement,
 * ou qui consulte simplement ses quotas, l'envoie réessayer indéfiniment.
 * Le message générique reste réservé aux vraies pannes techniques.
 */
const MESSAGES: Record<string,string> = {
  SUBSCRIPTION_REQUIRED: 'Studio est réservé aux abonnés actifs. Consultez votre offre pour continuer.',
  INSUFFICIENT_CREDITS: 'Votre solde de crédits ne couvre pas cette génération. Rechargez votre portefeuille pour continuer.',
  ACCESS_OR_STATE_REJECTED: 'Cette action n’est pas disponible pour votre compte dans son état actuel.',
  UNAUTHENTICATED: 'Session SORAHNEX invalide ou expirée. Reconnectez-vous.',
  SERVER_NOT_CONFIGURED: 'Le service Studio n’est pas configuré sur ce serveur.',
  MODEL_NOT_OPERATIONAL: 'Ce modèle n’est pas disponible pour le moment.',
  QUOTA_EXCEEDED: 'Votre quota est épuisé pour cette famille de modèles.',
  RATE_LIMITED: 'Trop de demandes rapprochées. Patientez un instant avant de réessayer.',
  NOT_AUTHENTICATED: 'Session SORAHNEX invalide ou expirée. Reconnectez-vous.',
  ACCOUNT_NOT_ACTIVE: 'Votre compte n’est pas actif. Consultez votre offre.',
  VERIFICATION_REQUIRED: 'Une vérification est nécessaire avant de continuer.',
  INVALID_BODY: 'La demande est mal formée.',
  INVALID_REQUEST: 'La demande est incomplète.',
  FILE_FORBIDDEN: 'Ce fichier n’est pas accessible depuis votre espace.',
  FILE_NOT_FOUND: 'Ce fichier n’existe plus dans votre bibliothèque.',
  SOURCE_NOT_VIDEO: 'L’extension demande une vidéo comme source.',
  EXTENSION_NOT_SUPPORTED: 'Ce modèle ne permet pas de prolonger une vidéo.',
  REQUEST_ID_UNAVAILABLE: 'Ce modèle prolonge une vidéo Seedance 2.0 générée ici. Choisissez une vidéo issue d’une génération Seedance 2.0.',
  FILE_DELETE_FAILED: 'Le fichier a été retiré de la liste, mais son contenu n’a pas pu être effacé du stockage.',
  SOURCE_HAS_EXTENSIONS: 'Cette vidéo source possède des prolongements. Elle ne peut pas être supprimée définitivement : archivez-la pour conserver ses prolongements.',
  SOURCE_EXTENSION_IN_PROGRESS: 'Un prolongement de cette vidéo est en cours. Attendez sa fin avant de la supprimer.',
  ALREADY_ARCHIVED: 'Cette vidéo est déjà archivée.',
  INPUT_STORAGE_FAILED: 'La copie du fichier vers l’espace de travail a échoué.',
  FILE_TYPE_INVALID: 'Le contenu du fichier ne correspond pas à son type annoncé.',
  FILE_SIZE_INVALID: 'Le fichier est vide ou dépasse la taille autorisée (50 Mo).',
  CONFIRMATION_REQUIRED: 'Cette opération est payante. Cochez la confirmation avant de lancer la validation.',
  VALIDATION_NOT_READY: 'Ce modèle n’a pas encore de fiche, de prix ou d’intégration prête pour une validation.',
  VALIDATION_NOT_SUCCEEDED: 'La validation n’a pas réussi. Le modèle reste désactivé.',
  VALIDATION_NO_OUTPUT: 'La validation n’a produit aucun fichier. Le modèle reste désactivé.',
  NOT_A_VALIDATION_JOB: 'Cette tâche n’est pas une validation administrateur.',
  COST_EXCEEDED: 'Le coût réel dépasse le plafond du modèle. Le modèle reste désactivé.',
  ADMIN_REQUIRED: 'Cette action est réservée aux administrateurs.',
  MODEL_NOT_CONFIGURED: 'Ce modèle n’a pas encore d’intégration technique complète (endpoint, schéma, protocole).',
  MODEL_NOT_PRICED: 'Ce modèle n’a pas de coût fournisseur ni de devis estimate-cost exploitables.',
  QUOTE_UNAVAILABLE: 'Le devis fournisseur est indisponible pour ces paramètres. Aucun crédit n’est réservé.',
  QUOTE_EXPIRED: 'Le devis a expiré. Demandez un nouveau devis avant de lancer la génération.',
  SOURCE_TOO_LARGE: 'La vidéo source dépasse la taille maximale acceptée par ce modèle de prolongement.',
  SOURCE_TOO_LONG: 'La vidéo source dépasse la durée maximale acceptée par ce modèle de prolongement.',
  SOURCE_DURATION_UNKNOWN: 'La durée de la vidéo source est inconnue. Choisissez une vidéo dont la durée est enregistrée.',
  SOURCE_FORMAT_UNSUPPORTED: 'Ce format de vidéo n’est pas accepté par le prolongement.',
  INVALID_EXTENSION_SECONDS: 'La durée ajoutée demandée n’est pas prise en charge par ce modèle.',
  INVALID_EXTENSION_KIND: 'Ce type de prolongement n’est pas disponible.',
  VIDEO_FIELDS_REQUIRED: 'Ce modèle de prolongement exige une vidéo source.',
  PROVIDER_NOT_CONFIGURED: 'Le fournisseur de génération n’est pas configuré sur ce serveur.',
  PROVIDER_TIMEOUT: 'Le fournisseur n’a pas répondu à temps. Aucun crédit n’est débité sans résultat.',
  PROVIDER_REQUEST_FAILED: 'Le fournisseur a refusé la demande. Aucun crédit n’est débité sans résultat.',
  PROVIDER_RESPONSE_INVALID: 'La réponse du fournisseur est illisible. La tâche reste vérifiable.',
  SUBMISSION_UNCERTAIN: 'L’envoi au fournisseur est incertain. La tâche est vérifiée avant tout nouveau débit.',
  PARAMETER_INVALID: 'Un paramètre fourni n’est pas accepté par ce modèle.',
  PRIVATE_UPLOAD_REQUIRED: 'Ce modèle demande un fichier téléversé dans votre espace Studio.',
  FILE_UNAVAILABLE: 'Le fichier demandé n’est pas disponible pour le moment.',
  PROMPT_REQUIRED: 'Ce modèle demande une instruction pour prolonger la vidéo.',
  MODEL_NOT_FOUND: 'Ce modèle est absent du catalogue fournisseur.',
  INVALID_CATEGORY: 'Catégorie commerciale inconnue.',
  INVALID_TIER: 'Niveau commercial invalide.',
  INVALID_VISIBILITY: 'Visibilité invalide.',
  INVALID_MODEL: 'Identifiant de modèle invalide.',
  FORBIDDEN: 'Cette action n’est pas autorisée pour ce compte.',
  INVALID_LIMIT: 'Limite demandée invalide.',
};
const MESSAGE_PAR_DEFAUT = 'La demande n’a pas pu être traitée. Consultez le statut avant de réessayer une génération.';
const error=(code:string,status=400):never=>{throw new RuntimeError(code,status);};
export function createHandler(deps:Dependencies) {
 const {env,fetcher}=deps;
 const base=()=>env('SUPABASE_URL'),service=()=>env('SUPABASE_SERVICE_ROLE_KEY'),anon=()=>env('SUPABASE_ANON_KEY')||env('SUPABASE_PUBLISHABLE_KEY');
 const headers=(jwt?:string)=>({apikey:jwt?anon():service(),Authorization:jwt||`Bearer ${service()}`,'Content-Type':'application/json'});
 async function rpc(name:string,args:Json={},jwt?:string):Promise<any> {
  const res=await fetcher(`${base()}/rest/v1/rpc/${name}`,{method:'POST',headers:headers(jwt),body:JSON.stringify(args),signal:AbortSignal.timeout(20000)});
  if (!res.ok) {
   const raw=record(await res.json().catch(()=>({})));
       const allowed=['insufficient_credits','subscription_required','not_authenticated','admin_not_customer','not_vyora_customer','account_not_active','verification_required','quote_expired','model_unavailable','concurrency_limit','runtime_disabled','quote_unavailable','invalid_plan','quota_policy_missing','quota_exceeded','invalid_quota_kind','invalid_family','invalid_policy','approved_quota_incomplete','no_derivation_rule','approval_note_required','file_not_found','file_forbidden','source_has_extensions','source_extension_in_progress','already_archived','source_not_video','extension_not_supported','request_id_unavailable','invalid_extension_seconds','invalid_extension_kind','video_fields_required','source_too_large','source_too_long','source_duration_unknown','source_format_unsupported','job_not_ready','job_not_found','object_missing','object_size_mismatch','object_size_invalid','invalid_path','invalid_index','invalid_extension','confirmation_required','validation_not_ready','validation_not_succeeded','validation_no_output','not_a_validation_job','cost_exceeded','access_unconfirmed','model_not_configured','model_not_priced','model_not_found','invalid_category','invalid_tier','invalid_visibility','invalid_model','forbidden','invalid_limit'];
   const message=String(raw.message??'');
   // Les refus de quota portent la famille et les compteurs (`quota_exceeded:audio:5:5`).
   const reason=allowed.find(code=>message===code||message.startsWith(code+':'));
   error(reason?reason.toUpperCase():'ACCESS_OR_STATE_REJECTED',res.status===401?401:409);
  }
  return res.json();
 }
 async function provider(path:string,body?:Json) {
  const key=env('MUAPI_API_KEY'); if(!key) error('PROVIDER_NOT_CONFIGURED',503);
  let res:Response;
  try {
   res=await fetcher(`https://api.muapi.ai${path}`,{method:body?'POST':'GET',headers:{'x-api-key':key,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(30000)});
  } catch(e) {
   // Aucun message fournisseur n'est journalisé : un délai réseau et une panne
   // restent deux codes distincts, sans URL ni corps de requête.
   const name=e&&typeof e==='object'&&'name' in e?String((e as {name?:unknown}).name):'';
   throw new RuntimeError(name==='TimeoutError'||name==='AbortError'?'PROVIDER_TIMEOUT':'PROVIDER_REQUEST_FAILED',503);
  }
  if(!res.ok) error('PROVIDER_REQUEST_FAILED',503);
  const text=await res.text();
  if(!text.trim()||text.length>1048576) error('PROVIDER_RESPONSE_INVALID',503);
  let parsed:unknown;
  try { parsed=JSON.parse(text); } catch { parsed=undefined; }
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)) error('PROVIDER_RESPONSE_INVALID',503);
  // Une réponse vide, non JSON ou d'un autre type n'est jamais assimilée à un
  // succès : le job reste réessayable, la soumission n'est pas rejouée.
  return record(parsed);
 }
 // Coût fournisseur réellement mesuré pour CETTE configuration, avec cache.
 // Le cache est une clé (modèle, fiche, révision, paramètres normalisés) et une
 // durée de vie bornée ; il ne fixe aucun prix et ne remplace pas le devis.
 async function costFromProvider(model:Json,params:Json):Promise<number> {
  const estimated=await provider(model.runtime_config.estimate_path,params);
  const cost=extractProviderCostUsd(estimated);
  if(model.runtime_config.billing!=='metered'||extractProviderCurrency(estimated,'')!=='USD'||cost===null||cost<=0||cost>Number(model.runtime_config.max_cost_usd))error('QUOTE_UNAVAILABLE',409);
  return cost as number;
 }
 async function measuredCost(model:Json,params:Json,refresh:boolean):Promise<{cost:number;fingerprint:string;hit:boolean}> {
  const config=record(model.runtime_config);
  const fingerprint=await quoteParamsFingerprint(params);
  if(!refresh) {
   const cached=record(await rpc('studio_quote_cache_get',{p_model_id:model.id,p_params_hash:fingerprint,p_hash:model.spec_hash,p_revision:config.revision}));
   const value=Number(cached.cost_usd);
   if(config.billing==='metered'&&Number.isFinite(value)&&value>0&&value<=Number(config.max_cost_usd))return {cost:value,fingerprint,hit:true};
  }
  const cost=await costFromProvider(model,params);
  await rpc('studio_quote_cache_put',{p_model_id:model.id,p_params_hash:fingerprint,p_hash:model.spec_hash,p_revision:config.revision,p_cost:cost,p_ttl_seconds:QUOTE_CACHE_TTL_SECONDS});
  return {cost,fingerprint,hit:false};
 }
 // Identifiants du catalogue commercial, résolus une seule fois par requête.
 // Le navigateur ne décide jamais de la visibilité d'un modèle.
 let commercialCache:Set<string>|null=null;
 async function commercialIds(jwt:string):Promise<Set<string>> {
  if(commercialCache)return commercialCache;
  const ids=await rpc('studio_shop_published_ids',{},jwt);
  commercialCache=new Set(Array.isArray(ids)?ids.map((id:unknown)=>String(id)):[]);
  return commercialCache;
 }
 // Paramètres de marge administrables : la réponse au client montre le prix
 // calculé avec les mêmes valeurs que la base, jamais une constante figée.
 let pricingCache:PricingSettings|null=null;
 async function pricingSettings():Promise<PricingSettings> {
  if(pricingCache)return pricingCache;
  try { pricingCache=await rpc('studio_pricing_snapshot',{}); }
  catch { pricingCache={...DEFAULT_SETTINGS}; }
  return pricingCache!;
 }
 async function sign(path:string) {
  const encoded=path.split('/').map(encodeURIComponent).join('/');
  const res=await fetcher(`${base()}/storage/v1/object/sign/ugc-assets/${encoded}`,{method:'POST',headers:headers(),body:JSON.stringify({expiresIn:7200}),signal:AbortSignal.timeout(15000)});
  if(!res.ok) error('FILE_UNAVAILABLE',409);
  const data=record(await res.json());
  const signed=new URL(data.signedURL,base()+'/storage/v1/');
  // Storage returns /object/sign/... relative to /storage/v1, not the origin.
  const url=String(data.signedURL).startsWith('/object/')?base()+'/storage/v1'+data.signedURL:signed.toString();
  if(new URL(url).origin!==new URL(base()).origin) error('FILE_UNAVAILABLE',409);
  return url;
 }
 // Miniature d'image : le Storage redimensionne à la volée. Aucun fichier
 // supplémentaire n'est stocké, et un échec renvoie `null` : l'écran retombe
 // alors sur l'image d'origine au lieu d'afficher une vignette cassée.
 async function signImage(path:string):Promise<string|null> {
  const encoded=path.split('/').map(encodeURIComponent).join('/');
  const res=await fetcher(`${base()}/storage/v1/object/sign/ugc-assets/${encoded}`,{method:'POST',headers:headers(),body:JSON.stringify({expiresIn:7200,transform:{width:480,height:270,resize:'cover',quality:70}}),signal:AbortSignal.timeout(15000)});
  if(!res.ok) return null;
  const data=record(await res.json().catch(()=>({})));
  const raw=String(data.signedURL??'');
  if(!raw) return null;
  const url=raw.startsWith('/object/')?base()+'/storage/v1'+raw:new URL(raw,base()+'/storage/v1/').toString();
  if(new URL(url).origin!==new URL(base()).origin) return null;
  return url;
 }
 // Suppression d'objets Storage : l'API accepte une liste de chemins. Aucun
 // chemin relatif n'est transmis, et un refus est signalé (jamais ignoré).
 async function removeObjects(paths:string[]) {
  const clean=paths.filter(p=>typeof p==='string'&&p.length>0&&!p.includes('..'));
  if(!clean.length) return;
  const res=await fetcher(`${base()}/storage/v1/object/ugc-assets`,{method:'DELETE',headers:headers(),body:JSON.stringify({prefixes:clean}),signal:AbortSignal.timeout(20000)});
  if(!res.ok) error('FILE_DELETE_FAILED',409);
 }
 // Copie un fichier de la bibliothèque dans l'espace d'entrées du Studio.
 // Une entrée de génération doit vivre sous `<workspace>/studio-inputs/` : on
 // ne desserre pas cette règle pour réutiliser un résultat, on copie l'objet.
 // Le type est relu sur les octets, jamais sur le type annoncé.
 async function copyToInputs(ctx:Json,sourcePath:string,mime:string):Promise<string> {
  if(typeof sourcePath!=='string'||!sourcePath.startsWith(ctx.workspace_id+'/')||sourcePath.includes('..')) error('FILE_FORBIDDEN',403);
  const url=await sign(sourcePath);
  const bytes=await deps.download(url);
  if(!bytes.length||bytes.length>MAX_BYTES) error('FILE_SIZE_INVALID');
  const detected=fileType(bytes);
  if(!detected||detected.mime!==mime) error('FILE_TYPE_INVALID');
  const type=detected as {mime:string;ext:string;kind:string};
  const path=`${ctx.workspace_id}/studio-inputs/${crypto.randomUUID()}.${type.ext}`;
  const res=await fetcher(`${base()}/storage/v1/object/ugc-assets/${path}`,{method:'POST',headers:{...headers(),'Content-Type':type.mime,'x-upsert':'false'},body:bytes as unknown as BodyInit,signal:AbortSignal.timeout(60000)});
  if(!res.ok) error('INPUT_STORAGE_FAILED',503);
  return path;
 }
   async function inputParams(model:Json,params:unknown,jwt:string,ctx:Json) {
   params=muapiDefaults(model.input_schema,params);
   const a=assessment(model),raw=record(params),out:Json={...raw};
   if(!a.fields) error('SCHEMA_UNSUPPORTED',409);
   if(!params||typeof params!=='object'||Array.isArray(params))error('PARAMETER_INVALID');
   // Validate the entire shape before Storage lookups/signing. Markers are only
   // substituted in this non-network preflight; real media still require ownership.
   const preflight=(v:unknown):unknown=>typeof v==='string'&&v.startsWith('storage://')?'https://storage.example.com/private-input':Array.isArray(v)?v.map(preflight):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,preflight(x)])):v;
   const check=validateMuapiInput(model.input_schema,preflight(params));if(!check.ok)error(check.code);
   if(!checkParamRules(String(model.provider_model_id??''),preflight(params) as Json).ok)error('PARAMETER_INVALID');

  async function resolve(d:Json,value:unknown):Promise<unknown> {
   if(value===undefined)return undefined;
   if(d.type==='object'&&value&&typeof value==='object'&&!Array.isArray(value)) {
    const resolved:Json={};for(const [k,v] of Object.entries(value)) {
     if(!Object.hasOwn(record(d.properties),k))error('PARAMETER_INVALID');
     Object.defineProperty(resolved,k,{value:await resolve(d.properties[k],v),enumerable:true});
    }return resolved;
   }
   if(d.type==='array'&&!d.field) {
    if(!Array.isArray(value)||value.length>256)error('PARAMETER_INVALID');
    return Promise.all((value as unknown[]).map(v=>resolve(record(d.items),v)));
   }
   if(!d.field&&d.format!=='uri'&&d.format!=='url')return value;
   // Une fiche qui déclare « public URL » attend un lien HTTPS fourni par le
   // client, pas un fichier privé : rien n'est signé, téléversé NI TÉLÉCHARGÉ.
   // Le lien est seulement validé (HTTPS, hôte public, sans SSRF) puis transmis
   // au fournisseur — jamais ouvert par SORAHNEX.
   if(declaredExternalLink(d)){
    const links:unknown[]=d.type==='array'?(Array.isArray(value)?value:[]):[value];
    if(links.length===0||links.length>256||links.some(x=>typeof x!=='string'||!isHttpsInput(x)))error('PARAMETER_INVALID');
    return d.type==='array'?links:links[0];
   }
   const values=d.type==='array'?value:[value];
   if(!Array.isArray(values)||values.length>256)error('PARAMETER_INVALID');
   const signed:string[]=[];
   for(const value of values as unknown[]) {
    if(value===undefined) continue;
    if(typeof value!=='string'||!value.startsWith('storage://')) error('PRIVATE_UPLOAD_REQUIRED');
    const path=(value as string).slice(10);
    if(!path.startsWith(ctx.workspace_id+'/studio-inputs/')) error('FILE_FORBIDDEN',403);
    const info=await rpc('studio_runtime_input',{p_path:path},jwt);
    const size=Number(info?.metadata?.size);
    if(!info||!Number.isFinite(size)||size<=0||size>MAX_BYTES) error('FILE_SIZE_INVALID');
    const url=await sign(path);
    // Only the fixed, authenticated Storage origin is fetched, never a client URL.
    const response=await fetcher(url,{headers:{Range:'bytes=0-511'},redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!response.ok||!response.body) error('FILE_UNAVAILABLE');
    const reader=response.body!.getReader(); const chunks:Uint8Array[]=[];let total=0;
    try {while(total<512){const next=await reader.read();if(next.done)break;chunks.push(next.value.slice(0,512-total));total+=chunks[chunks.length-1].length;}} finally{await reader.cancel();}
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const type=fileType(bytes),kind=String(d.field??'').replace(/s_list$/,'');
    if(!type || kind && kind!==type.kind) error('FILE_TYPE_INVALID');
    signed.push(url);
   }
   return d.type==='array'?signed:signed[0];
  }
  for(const field of a.fields!)if(Object.hasOwn(raw,field.key))out[field.key]=await resolve(field.definition,raw[field.key]);
  const validated=validateMuapiInput(model.input_schema,out);
  if(!validated.ok) error(validated.code);
  return validated.ok?validated.value:{};
 }
 async function uploadResult(job:Json,index:number,url:string) {
  const bytes=await deps.download(url);if(!bytes.length||bytes.length>MAX_BYTES) error('RESULT_FILE_INVALID');
  const type=fileType(bytes);if(!type) error('RESULT_FILE_UNSUPPORTED');
  const path=`${job.workspace_id}/studio-results/${job.id}/${index}.${type!.ext}`;
  const res=await fetcher(`${base()}/storage/v1/object/ugc-assets/${path}`,{method:'POST',headers:{...headers(),'Content-Type':type!.mime,'x-upsert':'true'},body:bytes as unknown as BodyInit,signal:AbortSignal.timeout(60000)});
  if(!res.ok) error('RESULT_STORAGE_FAILED',503);
  return {kind:'file',path,mime:type!.mime,size:bytes.length};
 }
 async function reconcile(job:Json) {
  if(!job.provider_id) return;
  const raw=await provider(`/api/v1/predictions/${encodeURIComponent(job.provider_id)}/result`);
  const data=record(raw.data??raw);
  if(data.id && data.id!==job.provider_id || data.request_id && data.request_id!==job.provider_id) error('RESULT_ID_MISMATCH',503);
  const parsed=job.protocol_key?familyResult(job.protocol_key as Protocol,data,job.provider_id,job.result_field):parsePrediction(data,job.output_kind);
  if(parsed.state==='pending') return;
  const outputs:Json[]=[];
  if(parsed.text) outputs.push({kind:'text',text:parsed.text});
  for(let i=0;i<parsed.media.length;i++) outputs.push(await uploadResult(job,i,parsed.media[i]));
  // Une génération n'est terminée que si chaque fichier est réellement stocké
  // ET enregistré dans la bibliothèque. Si l'enregistrement échoue, on lève :
  // la tâche reste en cours, le prochain passage réessaie, et la soumission
  // fournisseur n'est jamais rejouée.
  if(parsed.state==='succeeded') for(let i=0;i<outputs.length;i++) {
   const output=outputs[i];
   if(output.kind!=='file') continue;
   await rpc('studio_library_register_result',{p_job_id:job.id,p_index:i,p_path:output.path,p_mime:output.mime,p_size:output.size});
  }
  const actual=extractProviderCurrency(data,'')==='USD'?extractProviderCostUsd(data):null;
  await rpc('studio_runtime_finish',{p_job_id:job.id,p_status:parsed.state,p_outputs:outputs,p_actual_usd:actual});
 }
 async function history(jwt:string,before?:string) {
  const rows=await rpc('studio_runtime_history',{...(before?{p_before:before}:{}),p_limit:30},jwt);
  for(const row of rows) for(const output of row.outputs) if(output.kind==='file') {
   if(typeof output.path!=='string'||!UUID.test(output.path.split('/')[0])||!output.path.includes(`/studio-results/${row.id}/`)) error('RESULT_FILE_INVALID',503);
   output.url=await sign(output.path);
  }
  return rows;
 }
 async function openapiDocument():Promise<Json> {
  const documentation=await fetcher('https://api.muapi.ai/openapi.json',{method:'GET',redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!documentation.ok)error('OFFICIAL_CONTRACT_UNAVAILABLE',503);
  const documentationText=await documentation.text();
  if(documentationText.length>20000000)error('OFFICIAL_CONTRACT_TOO_LARGE',503);
  const openapi=record(JSON.parse(documentationText));
  openapi.__document_sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(documentationText)))).map(b=>b.toString(16).padStart(2,'0')).join('');
  if(!record(openapi.paths)['/api/v1/predictions/{id}/result']?.get)error('OFFICIAL_CONTRACT_UNAVAILABLE',503);
  return openapi;
 }
 async function accountModelIds():Promise<Set<string>|null> {
  if(!env('MUAPI_API_KEY')) return null;
  try {const account=await fetchMuapiCatalog(fetcher,env('MUAPI_API_KEY'));return new Set(account.models.map(m=>m.provider_model_id));}
  catch {return null;}
 }
 // Analyse les fiches sur une plage bornée : utilisé par le worker et par
 // l'actualisation administrateur. Aucun appel payant.
 async function integrationRange(openapi:Json,accountIds:Set<string>|null,after:string,limit:number) {
  let cursor=after,assessed=0,prepared=0,failed=0,scanned=0,done=false;
  while(scanned<limit) {
   const want=Math.min(100,limit-scanned);
   const batch=await rpc('studio_runtime_models',{p_after:cursor,p_limit:want});
   for(const model of batch.items) {
    scanned++;
    try {
     const progress=integrationProgress(model,openapi);
     const report={...progress,stages:{...progress.stages,authenticated_catalog_visible:accountIds?.has(model.provider_model_id)??false}};
     if(await rpc('studio_save_integration',{p_model_id:model.id,p_hash:model.spec_hash,p_report:report})){assessed++;if(report.status==='integration_prepared')prepared++;}
    } catch { failed++; }
   }
   if(batch.items.length<want){done=true;break;}
   cursor=batch.items[batch.items.length-1].provider_model_id;
  }
  return {assessed,prepared,failed,scanned,done,next_after:cursor};
 }
 async function refreshDetails(limit:number) {
  const candidates=await rpc('studio_muapi_detail_candidates',{p_limit:limit});
  if(!candidates.length) return {attempted:0,saved:0,failed:0,recalibrated:0,not_recalibrated:0,runtime:{}};
  const fetched:Array<{detail:any}> = []; let fetchFailed=0;
  for(const candidate of candidates) {
   try {
    const detail=await fetchMuapiDetail(fetcher,candidate.provider_model_id);
    fetched.push({detail});
    if(detail.status!=='ok') fetchFailed++;
   } catch { fetchFailed++; }
  }
  const okDetails=fetched.filter(x=>x.detail.status==='ok');
  // Ne jamais enregistrer un nouveau schéma sans pouvoir recalculer aussitôt
  // l'intégration correspondante : sinon l'empreinte reste périmée et le lot
  // prepare_runtime suivant désactiverait le modèle à tort. En cas d'OpenAPI
  // indisponible, aucune fiche n'est écrite ; le prochain passage réessaie.
  let openapi:Json|null=null, accountIds:Set<string>|null=null;
  if(okDetails.length){
   try { openapi=await openapiDocument(); accountIds=await accountModelIds(); }
   catch { return {attempted:candidates.length,saved:0,failed:fetchFailed,deferred:okDetails.length,recalibrated:0,not_recalibrated:0,error:'openapi_unavailable',runtime:{}}; }
  }
  let saved=0, failed=fetchFailed, recalibrated=0, notRecalibrated=0;
  const savedOkIds:string[]=[];
  for(const {detail} of fetched) {
   try {
    const acknowledged=await rpc('studio_save_muapi_detail',{p_model_id:detail.model_id,p_status:detail.status,p_http_status:detail.http_status,
      p_input_schema:detail.input_schema?{...detail.input_schema,vyora_endpoint_evidence:detail.endpoint_evidence}:null,p_output_schema:detail.output_schema,
      p_provider_pricing:detail.provider_pricing??null});
    if(!acknowledged){failed++;continue;}
    saved++;
    if(detail.status==='ok') savedOkIds.push(detail.model_id);
   } catch { failed++; }
  }
  // Une fiche détaillée modifie le schéma et donc l'empreinte d'intégration.
  // On recalcule tout de suite les fiches concernées puis on prépare les
  // modèles prêts, sans attendre le worker d'intégrations horaire.
  let runtime:Json={};
  if(openapi && savedOkIds.length){
   for(const id of savedOkIds){
    let done=false;
    for(let attempt=0;attempt<2&&!done;attempt++){
     try {
      const model=await rpc('studio_runtime_model',{p_model_id:id});
      if(!model) break;
      const progress=integrationProgress(model,openapi);
      const report={...progress,stages:{...progress.stages,authenticated_catalog_visible:accountIds?.has(model.provider_model_id)??false}};
      if(await rpc('studio_save_integration',{p_model_id:model.id,p_hash:model.spec_hash,p_report:report})){done=true;recalibrated++;}
     } catch { /* nouvelle tentative ci-dessous */ }
    }
    if(!done) notRecalibrated++;
   }
   try { runtime=await rpc('studio_prepare_runtime_batch',{p_limit:5000}); }
   catch { runtime={error:'prepare_runtime_failed'}; }
  }
  return {attempted:candidates.length,saved,failed,recalibrated,not_recalibrated:notRecalibrated,runtime};
 }
 async function worker(body:Json,token:string) {
  const expected=await rpc('reelora_worker_token');
  if(typeof expected!=='string'||!expected||!token||expected.length!==token.length) error('FORBIDDEN',403);
  let diff=0;for(let i=0;i<token.length;i++)diff|=token.charCodeAt(i)^expected.charCodeAt(i);if(diff)error('FORBIDDEN',403);
  // Estimation fournisseur en lecture seule, pour le diagnostic administrateur.
  // Aucune génération, aucun crédit, aucun cache : uniquement le coût mesuré.
  if(body.task==='provider_estimate') {
   const model=await rpc('studio_runtime_model',{p_model_id:String(body.model_id??'')});
   if(!model)error('MODEL_NOT_FOUND',404);
   const config=record(model.runtime_config);
   if(typeof config.estimate_path!=='string')error('ESTIMATE_ENDPOINT_UNVERIFIED',409);
   const estimated=await provider(config.estimate_path,record(body.params));
   return {model_id:model.provider_model_id,estimate_path:config.estimate_path,cost_usd:extractProviderCostUsd(estimated),currency:extractProviderCurrency(estimated,''),max_cost_usd:config.max_cost_usd,keys:Object.keys(estimated)};
  }
  // Attestation d'accès : le catalogue AUTHENTIFIÉ est la seule preuve acceptée.
  // Aucun modèle n'est activé ici, aucune configuration n'est touchée.
  if(body.task==='access') {
   const key=env('MUAPI_API_KEY');
   if(!key) error('PROVIDER_NOT_CONFIGURED',503);
   const snapshot=await fetchMuapiCatalog(fetcher,key);
   const attestation=await buildAccessAttestation(snapshot);
   const result=await attestAccountAccess((fn,args)=>rpc(fn,args),attestation);
   return {...result,pages:snapshot.pages};
  }
  if(body.task==='integrations') {
   const openapi=await openapiDocument();
   const accountIds=await accountModelIds();
   let after='',assessed=0,prepared=0,failed=0;
   for(let page=0;page<1000;page++) {
    const chunk=await integrationRange(openapi,accountIds,after,100);
    assessed+=chunk.assessed;prepared+=chunk.prepared;failed+=chunk.failed;
    if(chunk.done){
     // Un rapport d'intégration modifié désactive la configuration par sécurité.
     // On réactive immédiatement les modèles publiés prêts, sans génération payante.
     let runtime:Json={};
     try { runtime=await rpc('studio_prepare_runtime_batch',{p_limit:5000}); }
     catch { runtime={error:'prepare_runtime_failed'}; }
     return {assessed,prepared,failed,authenticated_catalog_visible:accountIds?.size??0,paid_requests:0,runtime};
    }
    after=chunk.next_after;
   }
   error('CATALOG_TOO_LARGE',503);
  }
  if(body.task==='catalog') {
   const snapshot=await fetchMuapiCatalog(fetcher);
   return await rpc('studio_sync_muapi_catalog',{p_models:snapshot.models,p_scope:'public'});
  }
  if(body.task==='details') return await refreshDetails(Math.min(Math.max(Number(body.limit)||10,1),30));
  if(body.task==='prepare_runtime') {
   return await rpc('studio_prepare_runtime_batch',{p_limit:Number(body.limit)||500});
  }
  // Audit interne des devis : uniquement `estimate-cost`, jamais une génération.
  // Il sert à détecter les plafonds trop bas et les schémas sans paramètres
  // représentatifs avant de publier un modèle.
  if(body.task==='audit_quotes') {
   const only=typeof body.model==='string'?body.model:'';
   const limit=Math.min(Math.max(Number(body.limit)||10,1),25);
   const matrix=body.matrix===true;
   const variants=body.variants===true;
   const settings=await pricingSettings();
   const items:Json[]=[]; let next_after='';
   if(only){
    const page=await rpc('studio_runtime_models',{p_query:only,p_limit:100});
    const found=page.items.find((m:Json)=>m.provider_model_id===only||m.id===only);
    if(found)items.push(found);
   } else {
    let cursor=typeof body.after==='string'?body.after:'';
    for(let page=0;page<50&&items.length<limit;page++){
     const batch=await rpc('studio_runtime_models',{p_after:cursor,p_limit:100});
     for(const m of batch.items){
      cursor=m.provider_model_id;
      if(m.commercial?.visibility==='published'&&m.runtime_config?.enabled===true)items.push(m);
      if(items.length>=limit)break;
     }
     if(batch.items.length<100){cursor='';break;}
    }
    next_after=cursor;
   }
   const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
   const estimate=async(model:Json,params:Json):Promise<Json>=>{
    const key=env('MUAPI_API_KEY'); if(!key)return {ok:false,error:'PROVIDER_NOT_CONFIGURED'};
    for(let attempt=0;attempt<3;attempt++){
     try {
      const res=await fetcher(`https://api.muapi.ai${model.runtime_config.estimate_path}`,{method:'POST',
        headers:{'x-api-key':key,'Content-Type':'application/json'},body:JSON.stringify(params),redirect:'error',signal:AbortSignal.timeout(30000)});
      if(res.status===429||res.status>=500){
       if(attempt<2){await sleep(700*(attempt+1));continue;}
       return {ok:false,error:`PROVIDER_HTTP_${res.status}`};
      }
      if(!res.ok)return {ok:false,error:`PROVIDER_HTTP_${res.status}`};
      const text=await res.text();
      if(!text.trim()||text.length>1048576)return {ok:false,error:'PROVIDER_RESPONSE_INVALID'};
      let parsed:unknown; try { parsed=JSON.parse(text); } catch { return {ok:false,error:'PROVIDER_RESPONSE_INVALID'}; }
      if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return {ok:false,error:'PROVIDER_RESPONSE_INVALID'};
      const raw=record(parsed);
      const cost=extractProviderCostUsd(raw); const currency=extractProviderCurrency(raw,'');
      if(currency!=='USD')return {ok:false,error:'CURRENCY_INVALID',currency,cost_usd:cost};
      if(cost===null)return {ok:false,error:'COST_INVALID',currency,cost_usd:null};
      // `metered` exige un coût mesuré > 0 ; `free` (coût fournisseur nul déclaré
      // et prouvé en base) exige un coût mesuré exactement nul. Tout écart est refusé.
      if(!((model.runtime_config.billing==='free'&&cost===0)||(model.runtime_config.billing==='metered'&&cost>0)))return {ok:false,error:'COST_INVALID',currency,cost_usd:cost};
      const cap=Number(model.runtime_config.max_cost_usd);
      if(Number.isFinite(cap)&&cost>cap)return {ok:false,error:'COST_ABOVE_CAP',currency,cost_usd:cost,cap};
      const credits=creditsForCost(cost,settings);
      return {ok:true,currency,cost_usd:cost,cap,credits,price_xof:credits*settings.credit_value_xof};
     } catch(e) {
      const name=e&&typeof e==='object'&&'name' in e?String((e as {name?:unknown}).name):'';
      if(attempt<2){await sleep(700*(attempt+1));continue;}
      return {ok:false,error:name==='TimeoutError'||name==='AbortError'?'PROVIDER_TIMEOUT':'PROVIDER_REQUEST_FAILED'};
     }
    }
    return {ok:false,error:'ESTIMATE_FAILED'};
   };
   const results:Json[]=[];
   for(const model of items){
    const base:Json={model_id:model.id,provider_model_id:model.provider_model_id,category:model.category,
      category_key:model.commercial?.category_key??null,billing:model.runtime_config?.billing??null,
      cap:Number(model.runtime_config?.max_cost_usd),advertised_credits:model.runtime_config?.credits??null};
    const sample=sampleModelParams(model);
    if(!sample.ok){results.push({...base,ok:false,stage:'params',error:sample.code,field:sample.field});continue;}
    Object.assign(sample.params,record(body.params));
    if(matrix&&isVideoAuditCategory(model.category)){
     const durations=durationChoices(model); const resolutions=resolutionChoices(model);
     const dlist=durations.length?durations:[null]; const rlist=resolutions.length?resolutions:['default'];
     const tasks:{duration:number|null;resolution:string}[]=[];
     for(const duration of dlist) for(const resolution of rlist) tasks.push({duration,resolution});
     const rows:Json[]=[];
     for(let start=0;start<tasks.length;start+=3){
      const slice=tasks.slice(start,start+3);
      const measured=await Promise.all(slice.map(async(task)=>{
       const params=applyDurationResolution(sample.params,task.duration,task.resolution);
       const check=validateMuapiInput(model.input_schema,params);
       if(!check.ok)return {duration:task.duration,resolution:task.resolution==='default'?null:task.resolution,ok:false,error:check.code,field:check.field};
       const result=await estimate(model,params);
       return {duration:task.duration,resolution:task.resolution==='default'?null:task.resolution,...result};
      }));
      rows.push(...measured);
      if(start+3<tasks.length) await sleep(250);
     }
     results.push({...base,ok:rows.every(r=>r.ok),stage:'matrix',rows});
    } else if(variants){
     // Sensibilité aux options qui peuvent changer le coût : une option à la
     // fois depuis les paramètres par défaut, puis combinaison des options
     // réellement plus chères. Aucun appel de génération, uniquement estimate.
     const baseMeasured=await estimate(model,sample.params);
     const rows:Json[]=[{option:'base',...baseMeasured}];
     const props=record(model.input_schema?.schemas?.input_data?.properties);
     const keys=Object.keys(props).filter(k=>/(resolution|quality|num_images|frame_count|frame_duration_ms|duration|max_tokens|steps|training_steps|width|height|size|count|quantity|mode|model|generate_audio|thinking|expansion|switch|fps|seconds|length|dynamic_range|^draft|^audio$)/i.test(k)
       && !(matrix&&(k==='duration'||k==='resolution')));
     const best=new Map<string,{value:unknown;cost:number}>();
     for(const key of keys){
      const def=record(props[key]); const current=sample.params[key];
      const values:unknown[]=[];
      if(Array.isArray(def.enum))for(const raw of def.enum)values.push(raw&&typeof raw==='object'&&'value' in raw?(raw as Json).value:raw);
      else if(['integer','int','number','float'].includes(String(def.type))){
       const mins=[def.minimum,def.minValue].filter((v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v));
       const maxs=[def.maximum,def.maxValue].filter((v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v));
       if(mins.length)values.push(Math.max(...mins));
       if(maxs.length)values.push(Math.min(...maxs));
      } else if(def.type==='boolean')values.push(true,false);
      else continue;
      const seen=new Set<string>();
      for(const value of values){
       const tag=JSON.stringify(value);
       if(tag===JSON.stringify(current)||seen.has(tag))continue; seen.add(tag);
       const candidate={...sample.params,[key]:value};
       const check=validateMuapiInput(model.input_schema,candidate);
       if(!check.ok){rows.push({option:key,value,ok:false,error:check.code,field:check.field});continue;}
       const measured=await estimate(model,candidate);
       rows.push({option:key,value,...measured});
       if(typeof measured.cost_usd==='number'){
        const previous=best.get(key);
        if(!previous||measured.cost_usd>previous.cost)best.set(key,{value,cost:measured.cost_usd});
       }
       await sleep(80);
      }
     }
     const baseCost=typeof baseMeasured.cost_usd==='number'?baseMeasured.cost_usd:0;
     const combined:Json={...sample.params}; let changed=false;
     for(const [key,info] of best)if(info.cost>baseCost){combined[key]=info.value;changed=true;}
     let combinedResult:Json|null=null;
     if(changed){
      const check=validateMuapiInput(model.input_schema,combined);
      combinedResult=check.ok?await estimate(model,combined):{ok:false,error:check.code,field:check.field};
     }
     results.push({...base,...baseMeasured,ok:baseMeasured.ok,stage:'variants',variants:rows,combined:combinedResult,sensitive:[...best.keys()]});
    } else {
     const measured=await estimate(model,sample.params);
     results.push({...base,...measured,stage:'estimate'});
    }
   }
   return {tested:results.length,matrix,next_after,results};
  }
  if(body.task!=='poll')error('INVALID_ACTION');
  const jobs=await rpc('studio_runtime_due');let reconciled=0;
  for(const job of jobs) {try{await reconcile(job);reconciled++;}catch{/* Retry GET/storage only on a later tick. Never resubmit. */}}
  return {checked:jobs.length,reconciled};
 }
 return async function handler(req:Request):Promise<Response> {
  if(req.method==='OPTIONS') return new Response(null,{headers:cors});
  if(req.method!=='POST')return reply({error:{code:'METHOD_NOT_ALLOWED'}},405);
  try {
   if(!base()||!service()||!anon())error('SERVER_NOT_CONFIGURED',503);
   const text=await req.text();if(text.length>131072)error('BODY_TOO_LARGE',413);
   let body:Json;try{body=record(JSON.parse(text));}catch{error('INVALID_BODY');}
   const action=body!.action;
   if(action==='worker')return reply(await worker(body!,req.headers.get('x-reelora-worker-token')??''));
   const jwt=req.headers.get('Authorization')??'';if(!jwt.startsWith('Bearer '))error('UNAUTHENTICATED',401);
   const auth=await fetcher(`${base()}/auth/v1/user`,{headers:headers(jwt),signal:AbortSignal.timeout(15000)});
   if(!auth.ok)error('UNAUTHENTICATED',401);
   const user=record(await auth.json());if(!UUID.test(user.id))error('UNAUTHENTICATED',401);
   if(action==='admin_progress')return reply(await rpc('studio_integration_progress',{p_after:body!.after??'',p_family:body!.family??'',p_status:body!.status??'',p_query:body!.query??''},jwt));
   if(action==='admin_report')return reply(await rpc('studio_runtime_sync_report',{},jwt));
   if(action==='admin_summary')return reply(await rpc('studio_catalog_admin_summary',{},jwt));
   if(action==='admin_plan_matrix')return reply({plans:await rpc('studio_runtime_plan_matrix',{},jwt)});
   if(action==='admin_plan_family')return reply({saved:await rpc('studio_set_plan_family',{p_plan_key:body!.plan_key,p_family:body!.family,p_allowed:body!.allowed,p_approved:body!.approved},jwt)});
   if(action==='admin_plan_quota')return reply({saved:await rpc('studio_set_plan_quota',{p_plan_key:body!.plan_key,p_family:body!.family,p_limit:body!.limit??null,p_enabled:body!.enabled,p_approved:body!.approved},jwt)});
   if(action==='admin_plan_proposals')return reply(await rpc('studio_family_policy_proposals',{},jwt));
   if(action==='admin_plan_propose')return reply(await rpc('studio_propose_family_policy',{p_family:typeof body!.family==='string'&&body!.family?body!.family:null},jwt));
   if(action==='admin_plan_approve')return reply({saved:await rpc('studio_approve_family_policy',{p_family:body!.family,p_approve_entitlements:body!.approve_entitlements===true,p_note:typeof body!.note==='string'?body!.note:null},jwt)});
   if(action==='admin_reconcile')return reply({saved:await rpc('studio_runtime_admin_reconcile',{p_job_id:body!.job_id,p_provider_id:body!.provider_id,p_reference:body!.reference},jwt)});
   if(action==='admin_limits')return reply({saved:await rpc('studio_runtime_admin_limits',{p_enabled:body!.enabled,p_daily_usd:body!.daily_usd},jwt)});
   if(action==='admin_access')return reply(await rpc('studio_access_readiness',{},jwt));
   if(action==='admin_access_list')return reply({models:await rpc('studio_access_list',{
    p_access:typeof body!.access==='string'?body!.access:'available',
    p_limit:Number(body!.limit)||100, p_after:typeof body!.after==='string'?body!.after:''},jwt)});
   if(action==='admin_finance')return reply({
    spend:await rpc('studio_runtime_spend_snapshot',{},jwt),
    anomalies:await rpc('studio_runtime_financial_anomalies',{},jwt)});
   // Actions externes : le Edge ne fait que relayer les RPC de demande,
   // confirmation et annulation. Aucun appel fournisseur, aucun crédit, aucune
   // exécution — même après confirmation.
   if(action==='external_actions')return reply({actions:await rpc('studio_external_action_list',{p_limit:Number(body!.limit)||50},jwt)});
   if(action==='external_request') {
    if(!UUID.test(body!.model_id??''))error('INVALID_REQUEST');
    return reply(await rpc('studio_external_action_request',{p_model_id:body!.model_id,p_params:body!.params??{}},jwt));
   }
   if(action==='external_confirm') {
    if(!UUID.test(body!.action_id??''))error('INVALID_REQUEST');
    return reply(await rpc('studio_external_action_confirm',{p_action_id:body!.action_id,p_confirm:body!.confirm===true,p_note:typeof body!.note==='string'?body!.note:null},jwt));
   }
   if(action==='external_cancel') {
    if(!UUID.test(body!.action_id??''))error('INVALID_REQUEST');
    return reply(await rpc('studio_external_action_cancel',{p_action_id:body!.action_id},jwt));
   }
   if(action==='admin_config') {
    const config=await rpc('studio_runtime_admin_config',{p_model_id:body!.model_id,p_config:body!.config??null},jwt);
    const model=await rpc('studio_runtime_model',{p_model_id:body!.model_id});
    return reply({...config,assessment:model?{...assessment(model),fields:undefined}:null});
   }
   const ctx=await rpc('studio_runtime_access',{},jwt);
   // --- Catalogue commercial SORAHNEX ---------------------------------------
   // L'inventaire fournisseur reste privé : seul le catalogue sélectionné par
   // l'administration est renvoyé à un client.
   if(action==='shop_categories')return reply({categories:await rpc('studio_shop_categories',{},jwt)});
   if(action==='shop_models') {
    const page=await rpc('studio_shop_models',{
      p_category:typeof body!.category==='string'?body!.category:'',
      p_tier:typeof body!.tier==='string'?body!.tier:'',
      p_query:typeof body!.query==='string'?body!.query:'',
      p_limit:Math.min(Math.max(Number(body!.limit)||24,1),60),
      p_offset:Math.max(Number(body!.offset)||0,0),
    },jwt);
    return reply({...page,credits:ctx.credits,plan:ctx.plan});
   }
   if(action==='admin_catalog_list') {
    const result=await rpc('studio_admin_catalog_list',{
      p_query:typeof body!.query==='string'?body!.query:'',
      p_category:typeof body!.category==='string'?body!.category:'',
      p_tier:typeof body!.tier==='string'?body!.tier:'',
      p_visibility:typeof body!.visibility==='string'?body!.visibility:'',
      p_after:typeof body!.after==='string'?body!.after:'',
      p_limit:Math.min(Math.max(Number(body!.limit)||50,1),100),
    },jwt) as Json;
    // Aperçu administratif des capacités déclarées : lecture seule de la fiche
    // officielle de chaque modèle listé (emplacements déclarés, durées et
    // résolutions déclarées). Aucun formulaire client, aucune génération.
    const items=Array.isArray(result.items)?result.items as Json[]:[];
    for(let start=0;start<items.length;start+=10){
     await Promise.all(items.slice(start,start+10).map(async(item)=>{
      try{
       const model=await rpc('studio_runtime_model',{p_model_id:String(item.provider_model_id)});
       item.capabilities=model?declaredCapabilities(model as Json):null;
      }catch{item.capabilities=null;}
     }));
    }
    return reply(result);
   }
   if(action==='admin_catalog_save') {
    return reply(await rpc('studio_admin_catalog_save',{
      p_provider_model_id:body!.provider_model_id,
      p_category_key:body!.category_key,
      p_tier:body!.tier,
      p_visibility:body!.visibility,
      p_commercial_name:body!.commercial_name??null,
      p_description:body!.description??null,
      p_sort_order:Number(body!.sort_order)||100,
    },jwt));
   }
   if(action==='admin_catalog_bulk') {
    if(!Array.isArray(body!.provider_model_ids)||body!.provider_model_ids.length===0)error('INVALID_REQUEST');
    return reply(await rpc('studio_admin_catalog_bulk',{
      p_provider_model_ids:body!.provider_model_ids,
      p_visibility:body!.visibility,
    },jwt));
   }
   if(action==='admin_catalog_history') {
    return reply({history:await rpc('studio_admin_catalog_history',{
      p_provider_model_id:body!.provider_model_id,p_limit:Number(body!.limit)||30},jwt)});
   }
   if(action==='admin_pricing')return reply(await rpc('studio_admin_pricing',{},jwt));
   if(action==='admin_price_simulation') {
    return reply(await rpc('studio_admin_price_simulation',{p_cost_usd:Number(body!.cost_usd)},jwt));
   }
   if(action==='admin_pricing_set') {
    return reply(await rpc('studio_admin_pricing_set',{
      p_margin_target:Number(body!.margin_target),
      p_usd_to_xof:Number(body!.usd_to_xof),
      p_credit_value_xof:Number(body!.credit_value_xof),
      p_processing_cost_usd:Number(body!.processing_cost_usd??0),
    },jwt));
   }
   // --- Actualisation des catalogues et des tarifs depuis l'administration ---
   // Chaque action vérifie d'abord le rôle administrateur EN BASE. Aucun appel
   // payant : liste MuAPI, fiches, OpenAPI, devis d'estimation uniquement.
   if(action==='admin_refresh_catalog') {
    await rpc('studio_admin_gate',{},jwt);
    const snapshot=await fetchMuapiCatalog(fetcher);
    const result=await rpc('studio_sync_muapi_catalog',{p_models:snapshot.models,p_scope:'public'});
    return reply({...result,pages:snapshot.pages,fetched:snapshot.models.length});
   }
   if(action==='admin_refresh_details') {
    await rpc('studio_admin_gate',{},jwt);
    return reply(await refreshDetails(Math.min(Math.max(Number(body!.limit)||20,1),30)));
   }
   if(action==='admin_refresh_integrations') {
    await rpc('studio_admin_gate',{},jwt);
    const openapi=await openapiDocument();
    const accountIds=await accountModelIds();
    const chunk=await integrationRange(openapi,accountIds,typeof body!.after==='string'?body!.after:'',
      Math.min(Math.max(Number(body!.limit)||200,1),500));
    return reply({...chunk,authenticated_catalog_visible:accountIds?.size??0,paid_requests:0});
   }
   if(action==='admin_refresh_runtime') {
    await rpc('studio_admin_gate',{},jwt);
    const prepared=await rpc('studio_prepare_runtime_batch',{p_limit:Math.min(Math.max(Number(body!.limit)||500,1),5000)});
    const capabilities=await rpc('studio_sync_extension_capabilities',{});
    return reply({...prepared,capabilities});
   }
   if(action==='admin_catalog_autoselect') {
    await rpc('studio_admin_gate',{},jwt);
    return reply(await rpc('studio_admin_catalog_autoselect',{
      p_per_category:Math.min(Math.max(Number(body!.per_category)||16,1),40),
      p_publish:body!.publish!==false,
    },jwt));
   }
   // --- Validation payante administrateur -----------------------------------
   // Trois étapes distinctes : estimation (gratuite), démarrage (confirmé et
   // payant), résultat (vérifie le modèle seulement après un vrai succès).
   if(action==='admin_validation_candidates') {
    return reply({models:await rpc('studio_admin_validation_candidates',{p_limit:Number(body!.limit)||200},jwt)});
   }
   if(action==='admin_validation_estimate') {
    if(!UUID.test(body!.model_id??''))error('INVALID_REQUEST');
    const model=await rpc('studio_runtime_model',{p_model_id:body!.model_id});
    if(!model)error('MODEL_NOT_OPERATIONAL',409);
    const params=await inputParams(model,body!.params??{},jwt,ctx);
    const measured=await measuredCost(model,params,body!.refresh===true);
    const quote=await rpc('studio_admin_validation_quote',{p_model_id:model.id,p_params:params,p_cost:measured.cost},jwt);
    return reply({...quote,cache:{hit:measured.hit,fingerprint:measured.fingerprint},pricing:pricingFor(measured.cost,Number(quote.credits),null,await pricingSettings())});
   }
   if(action==='admin_validation_start') {
    if(!UUID.test(body!.quote_id??'')||!UUID.test(body!.request_key??''))error('INVALID_REQUEST');
    if(body!.confirm!==true)error('CONFIRMATION_REQUIRED',400);
    if(!env('MUAPI_API_KEY'))error('PROVIDER_NOT_CONFIGURED',503);
    const started=await rpc('studio_admin_validation_start',{p_quote_id:body!.quote_id,p_request_key:body!.request_key,p_confirm:true},jwt);
    await submit(started,true);
    return reply({job_id:started.id,status:'accepted',credits:started.credits,cost_usd:started.cost_usd});
   }
   if(action==='admin_validation_result') {
    if(!UUID.test(body!.job_id??''))error('INVALID_REQUEST');
    const job=await rpc('studio_runtime_job',{p_job_id:body!.job_id,p_user_id:user.id},jwt);
    if(!job)error('JOB_NOT_FOUND',404);
    const due=await rpc('studio_runtime_due',{p_job_id:job.id});
    for(const j of due)try{await reconcile(j);}catch{/* La tâche reste interrogeable. */}
    const updated=await rpc('studio_runtime_job',{p_job_id:job.id,p_user_id:user.id},jwt);
    // Le modèle n'est activé que si la tâche est réellement terminée avec sortie.
    const verified=updated.status==='succeeded'
      ? await rpc('studio_admin_validation_verify',{p_job_id:job.id},jwt)
      : null;
    return reply({job_id:updated.id,status:updated.status,credits:updated.credits,
      error_code:updated.error_code,actual_usd:updated.actual_usd,verified});
   }
   if(action==='models') {
    const page=await rpc('studio_runtime_models',{p_after:typeof body!.after==='string'?body!.after:'',p_query:typeof body!.query==='string'?body!.query:'',p_category:typeof body!.category==='string'?body!.category:'',p_limit:100});
    // Filtre commercial : un modèle absent du catalogue SORAHNEX n'est jamais
    // renvoyé au client, même s'il existe chez le fournisseur.
    const allowed=await commercialIds(jwt);
    const visible=page.items.filter((m:Json)=>allowed.has(String(m.provider_model_id))).slice(0,50);
    const categories:Record<string,number>={};
    for(const m of visible)categories[m.category]=(categories[m.category]??0)+1;
    return reply({total:allowed.size,categories,items:visible.map((m:Json)=>customerModel(m,ctx.plan)),next_cursor:visible.length===50?visible[49].provider_model_id:null,credits:ctx.credits,workspace_id:ctx.workspace_id,plan:ctx.plan});
   }
   // Liste de publication du sélecteur : les identifiants renvoyés ont passé la
   // règle d'`assessment` (accès, schéma, devis, validation, activation). Une
   // seule règle pour le serveur et pour l'écran, aucune liste codée en dur.
   if(action==='catalog_published') {
    const published:Array<{model_id:string;category:string}> = [];
    let after=''; let scanned=0;
    const allowed=await commercialIds(jwt);
    for(let page=0;page<20;page++) {
     const batch=await rpc('studio_runtime_models',{p_after:after,p_limit:100});
     scanned+=batch.items.length;
     published.push(...publishedModels(batch.items.filter((m:Json)=>allowed.has(String(m.provider_model_id))),ctx.plan));
     if(batch.items.length<100) break;
     after=batch.items[batch.items.length-1].provider_model_id;
    }
    return reply({models:published,scanned,plan:ctx.plan});
   }
   if(action==='quotas')return reply(await rpc('studio_runtime_quotas',{},jwt));
   if(action==='history')return reply({jobs:await history(jwt,body!.before)});
   if(action==='quote') {
    if(!await rpc('studio_runtime_rate',{p_user_id:user.id,p_action:'quote'}))error('RATE_LIMITED',429);
    if(!(await commercialIds(jwt)).has(String(body!.model_id)))error('MODEL_NOT_OPERATIONAL',409);
    const model=await rpc('studio_runtime_model',{p_model_id:body!.model_id});
    if(!model||!assessment(model,ctx.plan).operational)error('MODEL_NOT_OPERATIONAL',409);
    const params=await inputParams(model,body!.params,jwt,ctx);
    // Coût mesuré pour la configuration exacte (durée, résolution, médias).
    // `refresh: true` force une nouvelle mesure, sinon le cache borné s'applique.
    const measured=await measuredCost(model,params,body!.refresh===true);
    const quote=await rpc('studio_runtime_issue_quote',{p_user_id:user.id,p_model_id:model.id,p_params:params,p_cost:measured.cost,p_hash:model.spec_hash,p_revision:model.runtime_config.revision});
    // Les crédits sont calculés en base depuis ce coût, avec la formule unique.
    // Le taux de frais de paiement n'est pas confirmé : marge nette `null`.
    return reply({...quote,balance:ctx.credits,cache:{hit:measured.hit,fingerprint:measured.fingerprint},pricing:pricingFor(measured.cost,Number(quote.credits),null,await pricingSettings())});
   }
   // Devis par modèle pour la liste du sélecteur : même chemin que `quote`
   // (modèle commercial, opérationnel, paramètres validés, coût mesuré, formule
   // unique en base). Un modèle non opérationnel, sans prix fiable ou avec des
   // paramètres non pris en charge est refusé explicitement, jamais inventé.
   if(action==='catalog_quotes') {
    if(!Array.isArray(body!.items)||body!.items.length===0||body!.items.length>20)error('INVALID_REQUEST');
    if(!await rpc('studio_runtime_rate',{p_user_id:user.id,p_action:'quote'}))error('RATE_LIMITED',429);
    const allowed=await commercialIds(jwt);
    const settings=await pricingSettings();
    const quotes:Json[]=[];
    for(const raw of body!.items){
     const item=record(raw);
     const modelId=typeof item.model_id==='string'?item.model_id:'';
     if(!modelId)continue;
     try {
      if(!allowed.has(modelId))throw new RuntimeError('MODEL_NOT_OPERATIONAL',409);
      const model=await rpc('studio_runtime_model',{p_model_id:modelId});
      if(!model||!assessment(model,ctx.plan).operational)throw new RuntimeError('MODEL_NOT_OPERATIONAL',409);
      const params=await inputParams(model,item.params??{},jwt,ctx);
      const measured=await measuredCost(model,params,false);
      const quote=await rpc('studio_runtime_issue_quote',{p_user_id:user.id,p_model_id:model.id,p_params:params,p_cost:measured.cost,p_hash:model.spec_hash,p_revision:model.runtime_config.revision});
      quotes.push({model_id:model.provider_model_id,available:true,quote_id:quote.quote_id,credits:quote.credits,expires_at:quote.expires_at,balance:ctx.credits,pricing:pricingFor(measured.cost,Number(quote.credits),null,settings)});
     } catch(e) {
      const code=e instanceof RuntimeError?e.code:'QUOTE_UNAVAILABLE';
      quotes.push({model_id:modelId,available:false,reason:code});
     }
    }
    return reply({quotes});
   }
   // Soumission fournisseur : une seule implémentation pour une génération et
   // pour une extension. Un échec marque la tâche `uncertain` ; elle n'est
   // jamais resoumise automatiquement.
   async function submit(started:Json,adminValidation=false) {
    if(!started?.new) return;
    try {
     const job=await rpc('studio_runtime_job',{p_job_id:started.id,p_user_id:user.id});
     const model=await rpc('studio_runtime_model',{p_model_id:job.provider_model_id});
     const a=assessment(model,ctx.plan);
     // Validation administrateur : le modèle n'est pas encore activé ni vérifié.
     // On exige quand même un accès fournisseur confirmé et un endpoint résolu.
     if(adminValidation?(!a.endpoint.path||model.account_access!=='available'):(!a.operational||!a.endpoint.path))error('MODEL_NOT_OPERATIONAL',409);
     const submitted=await provider(`/api/v1/${a.endpoint.path}`,job.params);
     const id=protocolBinding(model)?submissionId(submitted):predictionId(submitted);if(!id)error('SUBMISSION_UNCERTAIN',409);
     if(!await rpc('studio_runtime_submitted',{p_job_id:job.id,p_provider_id:id}))error('SUBMISSION_UNCERTAIN',409);
    } catch { await rpc('studio_runtime_uncertain',{p_job_id:started.id}); }
   }
   if(action==='start') {
    if(!UUID.test(body!.quote_id)||!UUID.test(body!.request_key))error('INVALID_REQUEST');
    if(!env('MUAPI_API_KEY'))error('PROVIDER_NOT_CONFIGURED',503);
    const started=await rpc('studio_runtime_start',{p_quote_id:body!.quote_id,p_request_key:body!.request_key},jwt);
    await submit(started);
    return reply({job_id:started.id,status:'accepted'});
   }
   // --- Bibliothèque médias -------------------------------------------------
   if(action==='library_list') {
    const limit=Number(body!.limit)||30;
    const rows=await rpc('studio_library_list',{p_kind:typeof body!.kind==='string'?body!.kind:null,p_origin:typeof body!.origin==='string'?body!.origin:null,p_project_id:body!.project_id??null,p_before:body!.before??null,p_limit:limit},jwt);
    for(const row of rows) {
     if(typeof row.storage_path!=='string'||!row.storage_path.startsWith(ctx.workspace_id+'/'))error('RESULT_FILE_INVALID',503);
     row.url=await sign(row.storage_path);
     if(typeof row.thumbnail_path==='string'&&row.thumbnail_path.startsWith(ctx.workspace_id+'/'))row.thumbnail_url=await sign(row.thumbnail_path);
     else if(row.kind==='image')row.thumbnail_url=await signImage(row.storage_path);
    }
    return reply({items:rows,next_cursor:rows.length===limit?rows[rows.length-1].created_at:null});
   }
   if(action==='library_reuse') {
    if(!UUID.test(body!.file_id??''))error('INVALID_REQUEST');
    const file=await rpc('studio_library_reuse',{p_file_id:body!.file_id},jwt);
    if(!file)error('FILE_FORBIDDEN',403);
    const path=await copyToInputs(ctx,file.storage_path,file.mime_type);
    return reply({storage_ref:`storage://${path}`,kind:file.kind,mime_type:file.mime_type,size_bytes:file.size_bytes,original_name:file.original_name});
   }
   if(action==='library_delete') {
    if(!UUID.test(body!.file_id??''))error('INVALID_REQUEST');
    const removed=await rpc('studio_library_delete',{p_file_id:body!.file_id},jwt);
    const paths=[removed.storage_path,removed.thumbnail_path].filter((p:unknown):p is string=>typeof p==='string');
    await removeObjects(paths);
    return reply({deleted:true,paths});
   }
   if(action==='library_archive') {
    if(!UUID.test(body!.file_id??''))error('INVALID_REQUEST');
    const archived=await rpc('studio_library_archive',{p_file_id:body!.file_id},jwt);
    return reply({archived:true,file_id:archived.file_id,archived_at:archived.archived_at,extension_count:archived.extension_count});
   }
   // --- Extension vidéo -----------------------------------------------------
       if(action==='extension_candidates') {
     const listed=await rpc('studio_extension_candidates',{p_source_file_id:UUID.test(body!.source_file_id??'')?body!.source_file_id:null},jwt);
     const entries=Array.isArray(listed)?listed:[];
     // Un modèle n’est proposé que s’il passe la même règle que le devis
     // (`assessment` : test réel, empreinte, schéma, activation). Sinon le
     // panneau afficherait un modèle que `extension_quote` refuse ensuite.
     const models:Json[]=[];
     for(const entry of entries){
      try{
       const full=await rpc('studio_runtime_model',{p_model_id:entry.model_id});
       if(!full||!assessment(full,ctx.plan).operational)continue;
       models.push({...entry,...(full.input_schema?{schema:customerSchema(full.input_schema)}:{})});
      }catch{/* fiche indisponible : modèle non proposé */}
     }
     return reply({models});
    }
   if(action==='extension_quote') {
    if(!UUID.test(body!.source_file_id??'')||!UUID.test(body!.model_id??''))error('INVALID_REQUEST');
    if(!await rpc('studio_runtime_rate',{p_user_id:user.id,p_action:'quote'}))error('RATE_LIMITED',429);
    const prep=await rpc('studio_extension_prepare',{p_source_file_id:body!.source_file_id,p_model_id:body!.model_id},jwt);
    const model=await rpc('studio_runtime_model',{p_model_id:body!.model_id});
    if(!model||!assessment(model,ctx.plan).operational)error('MODEL_NOT_OPERATIONAL',409);
    const params:Json={...record(body!.params)};
    // Seedance 2.0 prolonge la génération d'origine par son `request_id` : la
    // vidéo n'est pas renvoyée, le fournisseur la référence déjà. Les autres
    // modèles reçoivent bien la vidéo source copiée dans `studio-inputs/`.
    const requestField=typeof prep.request_field==='string'?prep.request_field:'';
    if(requestField){
     if(typeof prep.request_id!=='string'||!prep.request_id)error('REQUEST_ID_UNAVAILABLE',409);
     params[requestField]=prep.request_id;
    } else {
     // La vidéo source est copiée dans l'espace d'entrées : le moteur n'accepte
     // que `studio-inputs/`, et un résultat de bibliothèque n'y est pas.
     const inputPath=await copyToInputs(ctx,prep.storage_path,prep.mime_type);
     for(const field of prep.video_fields as string[]) params[field]=`storage://${inputPath}`;
    }
         if(prep.prompt_field&&typeof params[prep.prompt_field]!=='string')error('PROMPT_REQUIRED');
     const minSeconds=Number(prep.min_extension_seconds)||1;
     const maxSeconds=Number(prep.max_extension_seconds)||360;
     if(prep.duration_field&&body!.extension_seconds!==undefined&&body!.extension_seconds!==null){
      const seconds=Number(body!.extension_seconds);
      if(!Number.isFinite(seconds)||!Number.isInteger(seconds)||seconds<minSeconds||seconds>maxSeconds)error('INVALID_EXTENSION_SECONDS');
      params[prep.duration_field]=seconds;
     }
     if(!prep.duration_field&&body!.extension_seconds!==undefined&&body!.extension_seconds!==null)error('INVALID_EXTENSION_SECONDS');
    const resolved=await inputParams(model,params,jwt,ctx);
    const measured=await measuredCost(model,resolved,body!.refresh===true);
    const quote=await rpc('studio_runtime_issue_quote',{p_user_id:user.id,p_model_id:model.id,p_params:resolved,p_cost:measured.cost,p_hash:model.spec_hash,p_revision:model.runtime_config.revision});
    return reply({...quote,balance:ctx.credits,cache:{hit:measured.hit,fingerprint:measured.fingerprint},extension:{source_file_id:prep.file_id,extension_kind:prep.extension_kind,extension_seconds:body!.extension_seconds??null,max_extension_seconds:prep.max_extension_seconds},pricing:pricingFor(measured.cost,Number(quote.credits),null,await pricingSettings())});
   }
   if(action==='extension_start') {
    if(!UUID.test(body!.quote_id)||!UUID.test(body!.request_key)||!UUID.test(body!.source_file_id))error('INVALID_REQUEST');
    if(!env('MUAPI_API_KEY'))error('PROVIDER_NOT_CONFIGURED',503);
    const started=await rpc('studio_extension_start',{p_quote_id:body!.quote_id,p_request_key:body!.request_key,p_source_file_id:body!.source_file_id,p_extension_seconds:body!.extension_seconds??null},jwt);
    await submit(started);
    return reply({job_id:started.id,status:'accepted'});
   }
   if(action==='status') {
    if(!UUID.test(body!.job_id))error('INVALID_REQUEST');
    const job=await rpc('studio_runtime_job',{p_job_id:body!.job_id,p_user_id:user.id});if(!job)error('JOB_NOT_FOUND',404);
    const due=await rpc('studio_runtime_due',{p_job_id:job.id});for(const j of due)try{await reconcile(j);}catch{/* Poll remains retryable, submission does not. */}
    const updated=await rpc('studio_runtime_job',{p_job_id:job.id,p_user_id:user.id});
    return reply({job_id:updated.id,status:updated.status,credits:updated.credits,error_code:updated.error_code});
   }
   return error('INVALID_ACTION');
  } catch(e) {
    const code=e instanceof RuntimeError?e.code:'RUNTIME_UNAVAILABLE';
    const message=e instanceof RuntimeError
      ? (MESSAGES[code] ?? MESSAGE_PAR_DEFAUT)
      : 'Studio est momentanément indisponible. Réessayez dans quelques instants.';
    return reply({error:{code,message}},e instanceof RuntimeError?e.status:503);
  }
 };
}
