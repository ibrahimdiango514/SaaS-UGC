import { muapiFormFields,validateMuapiInput,enumChoices } from '../universal-catalog/schema.ts';
import { resolveMuapiEndpoint } from '../universal-catalog/endpoint.ts';
import { protocolBinding } from './families.ts';
export type Json = Record<string, any>;
export const record = (x: unknown): Json => x && typeof x === 'object' && !Array.isArray(x) ? x as Json : {};
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function assessment(model: Json, plan?: string) {
  const c = record(model.runtime_config);
  const endpoint = resolveMuapiEndpoint(model.provider_model_id, model.input_schema, model.endpoint_evidence);
  const fields = muapiFormFields(model.input_schema);
  const blockers: string[] = [];
  if (!model.public_catalog_present || model.provider_enabled !== true || model.coming_soon === true) blockers.push('PROVIDER_UNAVAILABLE');
  if (model.account_access !== 'available') blockers.push('ACCESS_UNCONFIRMED');
  if (endpoint.status !== 'declared') blockers.push('ENDPOINT_UNVERIFIED');
  if (!fields) blockers.push('SCHEMA_UNSUPPORTED');
  // Un schéma de sortie présent mais sans contrat exploitable (sortie vide ou
  // ambiguë) ne doit jamais devenir opérationnel : aucun champ de résultat
  // n'est inventé. Un modèle sans schéma de sortie conserve son propre verrou.
  if (model.output_schema && !protocolBinding(model)) blockers.push('RESPONSE_CONTRACT_UNSUPPORTED');
  const unsafe=(schema:Json):boolean=>Object.entries(record(schema.properties)).some(([k,v])=>['webhook','callback_url','api_key','authorization','endpoint'].includes(k.toLowerCase())||unsafe(record(v)))||Boolean(schema.items&&unsafe(record(schema.items)));
  if (unsafe(record(record(model.input_schema).schemas?.input_data))) blockers.push('UNSAFE_PARAMETER');
  // Aucune génération gratuite : seul un modèle payant (`billing = 'metered'`)
  // avec un plafond de coût > 0 est publiable ou opérationnel. Les crédits
  // exacts viennent ensuite du devis serveur.
  const priced=c.billing==='metered' && Number(c.max_cost_usd)>0;
  if (!priced) blockers.push('PRICING_REQUIRED');
  // La famille de quota est tranchée par la BASE (`studio_runtime_model`), à
  // partir des règles `studio_family_rules` : aucun codage en dur par catégorie
  // ici, sinon audio / 3D / LoRA resteraient bloqués à tort.
  if (typeof c.quota_kind!=='string' || !c.quota_kind || model.quota_resolved===false) blockers.push('QUOTA_POLICY_PENDING');
  else if (model.quota_policy_ready===false) blockers.push('QUOTA_POLICY_MISSING');
  if (typeof c.estimate_path !== 'string' || !/^\/api\/v1\/models\/[A-Za-z0-9._~-]{1,160}\/estimate-cost$/.test(c.estimate_path)) blockers.push('ESTIMATE_ENDPOINT_UNVERIFIED');
  if (c.adapter !== 'muapi_prediction_v1') blockers.push('ADAPTER_UNVERIFIED');
  // La base exige un test réel réussi et une empreinte à jour pour émettre un
  // devis, démarrer une tâche et publier un modèle (`studio_runtime_issue_quote`,
  // `studio_runtime_start`, `studio_publication_guard`). Sans ce verrou,
  // `assessment` annoncerait opérationnel un modèle que la base refuserait au
  // devis : les deux règles restent alignées.
  if (!c.verified_at || c.verified_hash !== model.spec_hash) blockers.push('PAID_VALIDATION_PENDING');
  if (c.enabled !== true) blockers.push('ADMIN_DISABLED');
  if (!model.runtime_enabled) blockers.push('RUNTIME_DISABLED');
  // Le droit d'abonnement est distinct de la préparation technique : un modèle
  // peut être prêt sans être inclus dans l'offre du client. On expose les deux
  // pour afficher « non inclus dans votre offre » sans le confondre avec une
  // panne ou une validation manquante.
  // Mode crédits : l'accès ne dépend plus d'un plan. `credits` est le mode
  // renvoyé par `studio_runtime_access` ; la liste de plans reste lue en mode
  // abonnement uniquement.
  const planAllowed = plan === undefined || plan === 'credits'
    || (Array.isArray(c.allowed_plans) && c.allowed_plans.includes(plan));
  const technicalBlockers = [...blockers];
  if (!planAllowed) blockers.push('PLAN_UNAVAILABLE');
  return { operational: blockers.length === 0, blockers, technicalBlockers, planAllowed, endpoint, fields };
}
/** Only supported validation rules cross the customer boundary, never provider
 * descriptions, examples, cost metadata, endpoints or arbitrary extensions. */
export function customerSchema(schema: unknown): unknown {
  const fields = muapiFormFields(schema);
  if (!fields) return null;
  const rules = new Set(['type','enum','minimum','maximum','minValue','maxValue','step','minLength','maxLength','minItems','maxItems','field','format','typing','required','additionalProperties','conditionalMaxItems','limitWhenFieldPresent']);
  const clean = (def: Json): Json => {
    const out: Json = {};
    for (const [k,v] of Object.entries(def)) if (rules.has(k)) out[k]=v;
    if (def.items) out.items=clean(def.items);
    if(Array.isArray(def.enum))out.enum=enumChoices(def)?.map(c=>c.value);
    if(def.properties)out.properties=Object.fromEntries(Object.entries(record(def.properties)).map(([k,v])=>[k,clean(record(v))]));
    if(def.default!==undefined&&def.default!==null&&validateMuapiInput({schemas:{input_data:{type:'object',properties:{value:def}}}},{value:def.default}).ok)out.default=def.default;
    // Descriptions, examples and other supplier annotations remain server-side.
    return out;
  };
  return { schemas: { input_data: {type:'object',required:fields.filter(f=>f.required).map(f=>f.key),properties:Object.fromEntries(fields.map(f=>[f.key,clean(f.definition)])), 'x-order-properties':fields.map(f=>f.key)} } };
}
export function customerModel(model: Json, plan: string) {
  const a=assessment(model,plan), c=record(model.runtime_config), commercial=record(model.commercial);
  const tested=!!c.verified_at&&c.verified_hash===model.spec_hash;
  return {model_id:model.provider_model_id,
    display_name:typeof commercial.display_name==='string'&&commercial.display_name?commercial.display_name:model.display_name,
    description:typeof commercial.description==='string'?commercial.description:model.description??null,
    category:model.category,tier:typeof commercial.tier==='string'?commercial.tier:'standard',
    commercial_category:typeof commercial.category_key==='string'?commercial.category_key:null,
    provider:'MuAPI',schema:customerSchema(model.input_schema),
    // Aucun tarif fixe n'est publié : le devis serveur donne les crédits exacts
    // pour les paramètres choisis. Aucune génération gratuite n'existe.
    credits:null,
    quota_family:typeof c.quota_kind==='string'?c.quota_kind:null,
    billing:'metered',
    operational:a.operational,plan_allowed:a.planAllowed,
    blockers:a.blockers,technical_blockers:a.technicalBlockers,generation_tested:tested,
    stages:{catalogued:true,endpoint_confirmed:a.endpoint.status==='declared',schema_validated:a.fields!==null,form_ready:a.fields!==null,adapter_ready:c.adapter==='muapi_prediction_v1'&&!!c.estimate_path,access_confirmed:model.account_access==='available',pricing_configured:c.billing==='metered'&&Number(c.max_cost_usd)>0,technical_test_performed:tested,enabled:c.enabled===true}};
}
/**
 * Modèles réellement publiables : la règle est celle d'`assessment`, jamais une
 * seconde liste. Un modèle non vérifié, sans accès confirmé, sans plafond de
 * coût ou désactivé n'est pas publié, même s'il reste dans le catalogue MuAPI.
 */
export function publishedModels(models: Json[], plan: string): Array<{ model_id: string; category: string }> {
  return models
    .filter((model) => assessment(model, plan).operational)
    .map((model) => ({ model_id: model.provider_model_id, category: model.category }));
}
export function predictionId(raw: unknown): string | null {
  const id=record(raw).request_id;
  return typeof id==='string' && /^[A-Za-z0-9_-]{1,200}$/.test(id) ? id : null;
}
export function parsePrediction(raw: unknown, outputKind: string): {state:'pending'|'failed'|'succeeded';media:string[];text:string|null} {
  const root=record(raw), status=root.status;
  if (['failed','cancelled','canceled'].includes(status)) return {state:'failed',media:[],text:null};
  if (['queued','pending','processing','starting'].includes(status)) return {state:'pending',media:[],text:null};
  if (!['completed','succeeded'].includes(status)) throw new Error('RESULT_UNRECOGNIZED');
  if (outputKind==='text') {
    const text=typeof root.text==='string'?root.text:typeof record(root.output).text==='string'?root.output.text:null;
    if (!text || text.length>100000) throw new Error('RESULT_UNRECOGNIZED');
    return {state:'succeeded',media:[],text};
  }
  if (!Array.isArray(root.outputs) || root.outputs.length<1 || root.outputs.length>16) throw new Error('RESULT_UNRECOGNIZED');
  const media=root.outputs.map((x: unknown)=>typeof x==='string'?x:record(x).url);
  if (media.some((x: unknown)=>typeof x!=='string' || x.length>8192)) throw new Error('RESULT_UNRECOGNIZED');
  return {state:'succeeded',media,text:null};
}
export function fileType(bytes: Uint8Array): {mime:string;ext:string;kind:string}|null {
  const ascii=(a:number,b:number)=>String.fromCharCode(...bytes.slice(a,b));
  if (bytes[0]===0x89 && ascii(1,4)==='PNG' && bytes[4]===13 && bytes[5]===10 && bytes[6]===26 && bytes[7]===10) return {mime:'image/png',ext:'png',kind:'image'};
  if (bytes[0]===255&&bytes[1]===216&&bytes[2]===255) return {mime:'image/jpeg',ext:'jpg',kind:'image'};
  if (['GIF87a','GIF89a'].includes(ascii(0,6))) return {mime:'image/gif',ext:'gif',kind:'image'};
  if (ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP') return {mime:'image/webp',ext:'webp',kind:'image'};
  if (ascii(4,8)==='ftyp') return {mime:'video/mp4',ext:'mp4',kind:'video'};
  if (bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3) return {mime:'video/webm',ext:'webm',kind:'video'};
  if (ascii(0,4)==='RIFF'&&ascii(8,12)==='WAVE') return {mime:'audio/wav',ext:'wav',kind:'audio'};
  if (ascii(0,3)==='ID3' || bytes[0]===255 && (bytes[1]&0xe0)===0xe0) return {mime:'audio/mpeg',ext:'mp3',kind:'audio'};
  if (ascii(0,4)==='OggS') return {mime:'audio/ogg',ext:'ogg',kind:'audio'};
  if (bytes[0]===0x50&&bytes[1]===0x4b&&bytes[2]===3&&bytes[3]===4) return {mime:'application/zip',ext:'zip',kind:'zip'};
  // Adaptateur LoRA entraîné (.safetensors) : la signature officielle du format
  // est une longueur d'en-tête u64 petit-boutiste suivie d'un objet JSON.
  // Sans cette détection, un entraînement RÉUSSI serait jeté au téléversement
  // du résultat — après paiement du client.
  if (bytes.length>8 && bytes[8]===0x7b) {
    const header=((bytes[0]|bytes[1]<<8|bytes[2]<<16|bytes[3]<<24)>>>0);
    if(header>0&&header<=bytes.length-8) return {mime:'application/octet-stream',ext:'safetensors',kind:'lora'};
  }
  // 3D results (Meshy, Tripo) are binary glTF files named `.glb`. Without this
  // signature a successful 3D generation would be discarded as unsupported at
  // result upload time — after the customer had paid for it.
  if (ascii(0,4)==='glTF') return {mime:'model/gltf-binary',ext:'glb',kind:'model'};
  return null;
}
