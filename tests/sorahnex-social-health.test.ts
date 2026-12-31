/**
 * Surveillance persistante du fournisseur social — classification pure et
 * contrat de la migration préparée (non appliquée : gel production).
 *
 * La règle verrouillée ici : un quota (429) ou une erreur transitoire
 * (5xx/réseau) ne sont JAMAIS une indisponibilité confirmée. Aucun verdict
 * ne désactive automatiquement une plateforme — la disponibilité reste
 * décidée par le code et le refus serveur, l'administrateur lit l'historique.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { classerSanteSociale } from '../supabase/functions/sorahnex-connect/logic';

describe('classification de santé sociale', () => {
  it('200 = ok', () => {
    const r = classerSanteSociale({ configured: true, httpStatus: 200, latencyMs: 120 });
    expect(r.verdict).toBe('ok');
    expect(r.erreur).toBeNull();
  });

  it('clé absente = non_configure (avant tout appel)', () => {
    const r = classerSanteSociale({ configured: false, httpStatus: null, latencyMs: 0 });
    expect(r.verdict).toBe('non_configure');
    expect(r.erreur).toBe('not_configured');
  });

  it('429 = quota temporaire, jamais une indisponibilité', () => {
    const r = classerSanteSociale({ configured: true, httpStatus: 429, latencyMs: 80 });
    expect(r.verdict).toBe('quota');
    expect(r.detail).toContain('pas une indisponibilité');
  });

  it('401/403 = refus d’authentification', () => {
    expect(classerSanteSociale({ configured: true, httpStatus: 401, latencyMs: 50 }).verdict).toBe('auth');
    expect(classerSanteSociale({ configured: true, httpStatus: 403, latencyMs: 50 }).erreur).toBe('auth_failed');
  });

  it('5xx et absence de réponse = transitoire présumé', () => {
    expect(classerSanteSociale({ configured: true, httpStatus: 503, latencyMs: 900 }).verdict).toBe('temporaire');
    const reseau = classerSanteSociale({ configured: true, httpStatus: null, latencyMs: 15000, message: 'timeout' });
    expect(reseau.verdict).toBe('temporaire');
    expect(reseau.erreur).toBe('network');
    expect(reseau.detail).toContain('timeout');
  });

  it('autre statut = erreur rejetée explicite', () => {
    expect(classerSanteSociale({ configured: true, httpStatus: 404, latencyMs: 60 }).verdict).toBe('erreur');
  });
});

describe('migration de surveillance préparée (contrat statique)', () => {
  const sql = readFileSync('supabase/migrations/20261231190000_sorahnex_connect_sante_sociale.sql', 'utf8');

  it('crée la table d’historique avec verdicts fermés', () => {
    expect(sql).toContain('social_provider_health_checks');
    for (const verdict of ['ok', 'non_configure', 'quota', 'auth', 'temporaire', 'erreur']) {
      expect(sql).toContain(`'${verdict}'`);
    }
  });

  it('lecture réservée aux administrateurs (RLS + contrôle interne)', () => {
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('public.is_platform_admin()');
    expect(sql).toContain("errcode = '42501'");
  });

  it('écriture réservée au rôle système (service_role / bg_edge), jamais aux utilisateurs', () => {
    expect(sql).toContain('bg_record_social_health');
    expect(sql).toContain('to bg_edge, service_role');
    expect(sql).toContain('grant execute on function public.bg_record_social_health');
    // Le wrapper public d'enregistrement n'est JAMAIS accordé aux utilisateurs connectés.
    const grantPublic = /grant execute on function public\.bg_record_social_health\([^)]*\) to ([^;]+);/.exec(sql)?.[1] ?? '';
    expect(grantPublic).not.toContain('authenticated');
    expect(grantPublic).toContain('service_role');
  });

  it('cron authentifié par le jeton système du coffre, jamais par une session', () => {
    expect(sql).toContain("'sorahnex-social-health'");
    expect(sql).toContain('system.social-health');
    expect(sql).toContain('x-sorahnex-system-token');
    expect(sql).toContain('sorahnex_connect_system_token');
  });

  it('rétention bornée et aucune désactivation automatique de plateforme', () => {
    expect(sql).toContain("interval '180 days'");
    // La migration ne touche à aucune table de plateformes ni à leurs flags.
    expect(sql.toLowerCase()).not.toContain('update saas_business.bgc_');
    expect(sql).not.toContain('connectable := false');
  });
});

describe('action système Edge branchée sur le jeton dédié', () => {
  const src = readFileSync('supabase/functions/sorahnex-connect/index.ts', 'utf8');

  it('system.social-health exige le jeton système (jamais un JWT utilisateur)', () => {
    expect(src).toContain("act === 'system.social-health'");
    expect(src).toContain('sonderSanteSociale');
    expect(src).toContain("rpc('bg_record_social_health'");
  });

  it('la sonde ne lit que le catalogue (aucune écriture fournisseur)', () => {
    expect(src).toContain("zernioFetch('/profiles?limit=1')");
  });
});
