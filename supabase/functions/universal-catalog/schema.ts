/** Conservative validation of a supported subset of MuAPI schemas.
 * Shared by forms and the generation runtime. Unknown constraints fail closed. */
import type { JsonObject } from './catalog.ts';
const object = (v: unknown): v is JsonObject => !!v && typeof v === 'object' && !Array.isArray(v);
const number = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const annotations = ['title', 'description', 'default', 'examples', 'example', 'deprecated', 'readOnly', 'writeOnly', 'name', 'placeholder', 'isEdit', 'enum_labels'];
const only = (s: JsonObject, keys: string[]) => Object.keys(s).every(k => keys.includes(k) || annotations.includes(k));
const types = ['string', 'text', 'number', 'float', 'integer', 'int', 'boolean'];
const numeric = (t: unknown) => ['number','float','integer','int'].includes(String(t));
const textual = (t: unknown) => ['string','text'].includes(String(t));
const mediaFields = ['image','video','audio','zip','images_list','videos_list','audios_list'];
/**
 * Un lien public accepté par SORAHNEX doit être un HTTPS vers un hôte PUBLIC.
 *
 * Ce contrôle protège contre le SSRF et le contournement d'import :
 *  - schéma HTTPS uniquement, sans identifiants ni port explicite ;
 *  - aucun littéral IPv4/IPv6 (y compris les formes déguisées `127.1`,
 *    `0x7f000001`, `2130706433`) : le dernier label ne peut pas être numérique ;
 *  - plages privées, loopback, lien-local, CGNAT et métadonnées cloud refusées ;
 *  - domaines internes/réservés (`.local`, `.internal`, `.localhost`, `.lan`,
 *    `.corp`, `.home.arpa`, `.test`, `.invalid`, `.example`) refusés.
 *
 * Un lien accepté n'est JAMAIS téléchargé : il est transmis au fournisseur.
 */
const BLOCKED_V4 = [
  /^0\./, /^10\./, /^127\./, /^169\.254\./, /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^198\.(18|19)\./, /^192\.0\.(0|2)\./, /^198\.51\.100\./, /^203\.0\.113\./,
];
const BLOCKED_HOST = /(^|\.)(localhost|local|internal|intranet|lan|corp|home\.arpa|test|invalid|example|onion)$/;
function isPublicHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host.length > 253) return false;
  // Littéral IPv6 (`[::1]`) : jamais un hôte public attendu par une API.
  if (host.startsWith('[') || host.includes(':')) return false;
  const labels = host.split('.');
  if (labels.length < 2) return false;
  // Un TLD numérique est une IPv4 déguisée (`127.1`, `1.2.3.4`).
  if (/^\d+$/.test(labels[labels.length - 1])) return false;
  if (labels.some(label => !label.length || label.length > 63 || !/^[a-z0-9-]+$/.test(label)
    || label.startsWith('-') || label.endsWith('-'))) return false;
  if (BLOCKED_V4.some(pattern => pattern.test(host))) return false;
  if (BLOCKED_HOST.test(host)) return false;
  return true;
}
export function isHttpsInput(value: string): boolean {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
    isPublicHostname(u.hostname); } catch { return false; }
}
const natural = (v: unknown) => number(v) && Number.isInteger(v) && v >= 0;

/**
 * Le fournisseur déclare-t-il EXPLICITEMENT ce champ comme un lien public ?
 * Seule une mention « public URL » dans la fiche compte : un simple exemple
 * HTTPS sur un champ `field: image` reste un import privé, et un nom de champ
 * n'est jamais une preuve. Utilisé par les formulaires, la préparation et le
 * runtime pour ne pas exiger un téléversement là où l'API attend un lien.
 */
export function declaredExternalLink(d: unknown): boolean {
  if (!object(d) || !textual(d.type) || d.field === undefined) return false;
  const text = `${typeof d.title === 'string' ? d.title : ''} ${typeof d.description === 'string' ? d.description : ''}`;
  if (/\bpublic\s+URLs?\b/i.test(text)) return true;
  // Une archive d'entraînement est décrite comme « URL to ZIP archive » :
  // le fournisseur attend un lien, et un ZIP ne peut pas être vérifié comme un
  // média privé. La règle est limitée au champ `zip` : aucun autre import ne
  // change de nature.
  return String(d.field) === 'zip' && /\bURLs?\b/i.test(text);
}

export type SchemaValidation = { ok: true; value: JsonObject } | { ok: false; code: 'SCHEMA_UNSUPPORTED' | 'PARAMETER_INVALID' | 'PARAMETER_REQUIRED'; field: string | null };
const fail = (code: 'SCHEMA_UNSUPPORTED' | 'PARAMETER_INVALID' | 'PARAMETER_REQUIRED', field: string | null): SchemaValidation => ({ ok: false, code, field });

/** Check definitions independently of input, including omitted fields and empty arrays. */
const safeKey=(k:string)=>/^[A-Za-z_][A-Za-z0-9_]{0,99}$/.test(k)&&!['__proto__','constructor','prototype'].includes(k);
/** Labelled MuAPI choices carry their wire value separately from the UI label. */
export function enumChoices(s: JsonObject): {value:unknown;label:string}[] | null {
 if(!Array.isArray(s.enum))return null;
 return s.enum.map(x=>object(x)?{value:x.value,label:String(x.label)}:{value:x,label:String(x)});
}
const conditionalDefinitions=(properties:JsonObject)=>Object.values(properties).every(raw=>{const d=raw as JsonObject;return d.limitWhenFieldPresent===undefined||typeof d.limitWhenFieldPresent==='string'&&Object.hasOwn(properties,d.limitWhenFieldPresent);});
const conditionalValues=(properties:JsonObject,values:JsonObject)=>Object.entries(properties).every(([key,raw])=>{const d=raw as JsonObject;return typeof d.limitWhenFieldPresent!=='string'||!Object.hasOwn(values,d.limitWhenFieldPresent)||!Array.isArray(values[key])||(values[key] as unknown[]).length<=Number(d.conditionalMaxItems);});
function supported(s: JsonObject, depth=0): boolean {
  if(depth>5)return false;
  if(s.type==='object') {
    if(!only(s,['type','properties','required','additionalProperties','x-order-properties'])||!object(s.properties)||Object.keys(s.properties).length>100)return false;
    if(s.additionalProperties!==undefined&&typeof s.additionalProperties!=='boolean')return false;
    const req=s.required??[];
    return Array.isArray(req)&&new Set(req).size===req.length&&req.every(k=>typeof k==='string'&&Object.hasOwn(s.properties as object,k))&&
      conditionalDefinitions(s.properties)&&Object.entries(s.properties).every(([k,v])=>safeKey(k)&&object(v)&&supported(v,depth+1));
  }
  // Un champ `field` hors des emplacements média est accepté uniquement quand
  // la fiche le déclare explicitement comme lien public (ex. `field: image_url`
  // avec « Public URL ») : le runtime le transmet comme URL, sans téléversement.
  if ('field' in s && !mediaFields.includes(String(s.field)) && !declaredExternalLink(s)) return false;
  if ('format' in s && !['uri','url','text'].includes(String(s.format))) return false;
  if ('pattern' in s) {
    if (typeof s.pattern !== 'string' || s.pattern.length > 200) return false;
    try { new RegExp(s.pattern); } catch { return false; }
  }
  if ('field' in s && !(s.type === 'string' || s.type === 'array')) return false;
  if ('format' in s && !textual(s.type)) return false;
  if (s.type === 'array') {
    if(('conditionalMaxItems' in s||'limitWhenFieldPresent' in s)&&(!natural(s.conditionalMaxItems)||typeof s.limitWhenFieldPresent!=='string'||!safeKey(s.limitWhenFieldPresent)))return false;
    return only(s, ['type', 'items', 'minItems', 'maxItems', 'field','conditionalMaxItems','limitWhenFieldPresent']) && object(s.items) &&
      supported(s.items,depth+1) && (!s.field || s.items.type === 'string') &&
      (s.minItems === undefined || natural(s.minItems)) && (s.maxItems === undefined || natural(s.maxItems)) &&
      !(number(s.minItems) && number(s.maxItems) && s.minItems > s.maxItems);
  }
  if (!types.includes(String(s.type))) return false;
  const constraints = textual(s.type) ? ['minLength','maxLength','format','field','pattern'] :
    // Un identifiant de compte connecté est un entier : ces annotations ne sont
    // admises que sur un champ numérique, jamais sur un champ texte (où elles
    // masqueraient un choix dynamique non résolu).
    numeric(s.type) ? ['minimum','maximum','minValue','maxValue','step','options_source','options_platform'] : [];
  if (!only(s, ['type', 'enum', 'typing', ...constraints])) return false;
  if ('options_source' in s || 'options_platform' in s) {
    if (s.options_source !== 'social_accounts') return false;
    // « x » (Twitter) est une plateforme déclarée à UN caractère : la borne
    // basse ne peut pas être 2.
    if (typeof s.options_platform !== 'string' || !/^[a-z_]{1,40}$/.test(s.options_platform)) return false;
  }
  if('typing' in s && (typeof s.typing!=='boolean'||!textual(s.type)||!Array.isArray(s.enum)))return false;
  if(Array.isArray(s.enum)&&s.enum.some(x=>object(x)&&(!only(x,['label','value'])||Object.keys(x).some(k=>!['label','value'].includes(k))||typeof x.label!=='string'||!Object.hasOwn(x,'value'))))return false;
  if ('enum' in s && (!Array.isArray(s.enum) || s.enum.length === 0 || enumChoices(s)!.some(({value:x}) =>
    textual(s.type) ? typeof x !== 'string' : s.type === 'boolean' ? typeof x !== 'boolean' :
      !number(x) || (['integer','int'].includes(String(s.type)) && !Number.isInteger(x))))) return false;
  if (textual(s.type)) {
    if ((s.minLength !== undefined && !natural(s.minLength)) || (s.maxLength !== undefined && !natural(s.maxLength))) return false;
    if (number(s.minLength) && number(s.maxLength) && s.minLength > s.maxLength) return false;
  }
  if (numeric(s.type)) {
    // Seules les bornes/pas sont numériques ; `options_*` sont des annotations.
    for (const k of ['minimum', 'maximum', 'minValue', 'maxValue', 'step']) if (s[k] !== undefined && !number(s[k])) return false;
    if (s.step !== undefined && (!number(s.step) || s.step <= 0)) return false;
    // Deux bornes déclarées peuvent différer (ex. `maximum: 32768` et
    // `maxValue: 16384`). On garde la plus stricte : jamais au-delà du fournisseur.
    const mins = [s.minimum, s.minValue].filter(number), maxs = [s.maximum, s.maxValue].filter(number);
    const min = mins.length ? Math.max(...mins) : undefined, max = maxs.length ? Math.min(...maxs) : undefined;
    if (number(min) && number(max) && min > max) return false;
  }
  return true;
}
function valid(s: JsonObject, v: unknown): boolean {
  if(s.type==='object') {
    if(!object(v)||Object.keys(v).length>100)return false;
    const props=s.properties as JsonObject;
    return conditionalValues(props,v)&&(s.required as string[]??[]).every(k=>Object.hasOwn(v,k))&&Object.entries(v).every(([k,x])=>Object.hasOwn(props,k)&&valid(props[k] as JsonObject,x));
  }
  if (s.type === 'array') {
    if (!Array.isArray(v)||v.length>256) return false;
    if ((number(s.minItems) && v.length < s.minItems) || (number(s.maxItems) && v.length > s.maxItems)) return false;
    return v.every(item => valid(s.items as JsonObject, item) && (!s.field || (typeof item === 'string' && isHttpsInput(item))));
  }
  if (textual(s.type) && typeof v !== 'string') return false;
  if (s.type === 'boolean' && typeof v !== 'boolean') return false;
  if (numeric(s.type) && (!number(v) || (['integer','int'].includes(String(s.type)) && !Number.isInteger(v)))) return false;
  if (Array.isArray(s.enum) && s.typing!==true && !enumChoices(s)!.some(x => x.value === v)) return false;
  if (number(v)) {
    const mins = [s.minimum, s.minValue].filter(number), maxs = [s.maximum, s.maxValue].filter(number);
    const min = mins.length ? Math.max(...mins) : undefined, max = maxs.length ? Math.min(...maxs) : undefined;
    if ((number(min) && v < min) || (number(max) && v > max)) return false;
    if (number(s.step)) { const steps = (v - (number(min) ? min : 0)) / s.step; if (Math.abs(steps - Math.round(steps)) > 1e-8) return false; }
  }
  if (typeof v === 'string') {
    if ((s.format === 'uri' || s.format === 'url' || s.field) && !isHttpsInput(v)) return false;
    if (typeof s.pattern === 'string') { try { if (!new RegExp(s.pattern).test(v)) return false; } catch { return false; } }
    const length = Array.from(v).length;
    if ((number(s.minLength) && length < s.minLength) || (number(s.maxLength) && length > s.maxLength)) return false;
  }
  return true;
}
export function validateMuapiInput(inputSchema: unknown, params: unknown): SchemaValidation {
  if (!object(inputSchema) || !object(inputSchema.schemas) || !object(inputSchema.schemas.input_data)) return fail('SCHEMA_UNSUPPORTED',null);
  const root = inputSchema.schemas.input_data;
  if (root.type !== 'object' || !object(root.properties) || !only(root, ['type','properties','required','additionalProperties','endpoint_url','x-order-properties','title']) ||
      (root.additionalProperties !== undefined && typeof root.additionalProperties !== 'boolean')) return fail('SCHEMA_UNSUPPORTED',null);
  const required = root.required ?? [];
  if (Object.keys(root.properties).length > 100 || Object.keys(root.properties).some(k => !safeKey(k))) return fail('SCHEMA_UNSUPPORTED',null);
  if (!Array.isArray(required) || required.some(x => typeof x !== 'string' || !Object.prototype.hasOwnProperty.call(root.properties, x)) || new Set(required).size !== required.length) return fail('SCHEMA_UNSUPPORTED',null);
  for (const [field, def] of Object.entries(root.properties)) if (!object(def) || !supported(def)) return fail('SCHEMA_UNSUPPORTED',field);
  if(!conditionalDefinitions(root.properties))return fail('SCHEMA_UNSUPPORTED',null);
  if (!object(params) || Object.keys(params).length > 100) return fail('PARAMETER_INVALID',null);
  for (const key of Object.keys(params)) if (!Object.prototype.hasOwnProperty.call(root.properties,key)) return fail('PARAMETER_INVALID',key);
  for (const field of required as string[]) if (!Object.prototype.hasOwnProperty.call(params,field)) return fail('PARAMETER_REQUIRED',field);
  if(!conditionalValues(root.properties,params))return fail('PARAMETER_INVALID',null);
  const value: JsonObject = {};
  for (const [key,v] of Object.entries(params)) {
    if (!valid(root.properties[key] as JsonObject,v)) return fail('PARAMETER_INVALID',key);
    Object.defineProperty(value, key, { value: v, enumerable: true, writable: true, configurable: true });
  }
  return { ok:true, value };
}

export interface MuapiField { key: string; definition: JsonObject; required: boolean }
export function muapiFormFields(inputSchema: unknown): MuapiField[] | null {
  // Missing required parameters are allowed here; unsupported schema is not.
  const check = validateMuapiInput(inputSchema, {});
  if (!check.ok && check.code === 'SCHEMA_UNSUPPORTED') return null;
  const root = (inputSchema as { schemas: { input_data: JsonObject } }).schemas.input_data;
  const required = new Set((root.required ?? []) as string[]);
  const properties = root.properties as JsonObject;
  const declared = root['x-order-properties'];
  const keys = Object.keys(properties);
  const ordered = Array.isArray(declared) ? [...new Set([...declared.filter((k): k is string => typeof k === 'string' && keys.includes(k)), ...keys])] : keys;
  return ordered.map(key => ({ key, definition: properties[key] as JsonObject, required: required.has(key) }));
}

/** Apply only schema-valid declared defaults, never invented values or null placeholders.
 * Used before estimation so the persisted quote and eventual submission are identical. */
export function muapiDefaults(schema:unknown,params:unknown):unknown {
 if(!muapiFormFields(schema))return params;
 const root=(schema as {schemas:{input_data:JsonObject}}).schemas.input_data;
 const apply=(d:JsonObject,v:unknown):unknown=>{
  if(v===undefined&&d.default!==undefined&&d.default!==null&&valid(d,d.default))v=structuredClone(d.default);
  if(d.type==='array'&&Array.isArray(v))return v.map(x=>apply(d.items as JsonObject,x));
  if(d.type==='object'&&object(v)) {
   const pairs=Object.entries(v).map(([k,x])=>[k,Object.hasOwn(d.properties as object,k)?apply((d.properties as JsonObject)[k] as JsonObject,x):x]);
   for(const [k,def] of Object.entries(d.properties as JsonObject))if(!Object.hasOwn(v,k)) {const value=apply(def as JsonObject,undefined);if(value!==undefined)pairs.push([k,value]);}
   return Object.fromEntries(pairs);
  }return v;
 };
 return apply(root,params);
}
