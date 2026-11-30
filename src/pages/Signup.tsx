import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, LockKeyhole, Mail, UserPlus, UserRound } from 'lucide-react';
import AuthShell from '../components/AuthShell';
import { AuthField, AuthNotice, AuthSubmit, PasswordMeter, type AuthSubmitState } from '../components/auth/AuthForm';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { signUp } from '../lib/api';
import { asAppError } from '../lib/errors';

export default function Signup() {
  const { user, isAdmin, loading } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [accept, setAccept] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [state, setState] = useState<AuthSubmitState>('idle');
  const [error, setError] = useState('');
  const [needConfirmation, setNeedConfirmation] = useState(false);

  useEffect(() => {
    if (user && !loading) navigate(isAdmin ? '/admin' : '/app', { replace: true });
  }, [user, loading, isAdmin, navigate]);

  const emailValid = useMemo(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()), [email]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!fullName.trim()) { setError('Indiquez votre nom.'); return; }
    if (!emailValid) { setError('Adresse e-mail invalide.'); return; }
    if (password.length < 8) { setError('Le mot de passe doit contenir au moins 8 caractères.'); return; }
    if (password !== confirm) { setError('Les deux mots de passe ne correspondent pas.'); return; }
    if (!accept) { setError('Vous devez accepter les conditions d’utilisation.'); return; }
    setSubmitting(true);
    setState('loading');
    try {
      const data = await signUp(email.trim(), password, fullName.trim());
      if (data.session) {
        setState('success');
        toast.success('Votre espace SORAHNEX est prêt !');
        window.setTimeout(() => navigate('/app', { replace: true }), 380);
      } else {
        setState('idle');
        setSubmitting(false);
        setNeedConfirmation(true);
      }
    } catch (caught) {
      setState('idle');
      setSubmitting(false);
      setError(asAppError(caught, 'Inscription impossible.').message);
    }
  };

  if (needConfirmation) {
    return (
      <AuthShell variant="create" eyebrow="Confirmation" title="Vérifiez votre e-mail" subtitle="Votre compte sera activé dès que vous aurez confirmé votre adresse.">
        <div className="vy-auth-card p-6 text-center sm:p-8">
          <span className="vy-in-scale mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.09] text-emerald-300"><CheckCircle2 size={30} /></span>
          <p className="mt-5 text-sm leading-relaxed text-slate-400">Un lien de confirmation a été envoyé à <strong className="text-white">{email}</strong>.</p>
          <Link to="/connexion" className="vy-btn vy-btn-accent mt-6 min-h-12 w-full px-5 text-[14px]">Aller à la connexion <ArrowRight size={16} /></Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      variant="create"
      eyebrow="Créer votre accès"
      title="Un seul compte. Deux espaces distincts."
      subtitle="Renseignez vos informations sur un seul écran, sans étape supplémentaire."
      footer={<>Déjà inscrit ? <Link to="/connexion" className="font-semibold text-[#FF5FA8] transition hover:text-white">Se connecter</Link></>}
    >
      <div className="vy-auth-card p-5 sm:p-7" data-state={state === 'success' ? 'success' : error ? 'error' : undefined}>
        <form onSubmit={(event) => void onSubmit(event)} className="space-y-4" noValidate>
          <AuthField label="Nom complet" autoComplete="name" required autoFocus value={fullName} onChange={(event) => { setFullName(event.target.value); setError(''); }} placeholder="Prénom Nom" icon={<UserRound size={15} />} valid={fullName.trim().length > 1} />
          <AuthField label="Adresse e-mail" type="email" autoComplete="email" required inputMode="email" spellCheck={false} value={email} onChange={(event) => { setEmail(event.target.value); setError(''); }} placeholder="vous@exemple.com" icon={<Mail size={15} />} valid={emailValid} />
          <div><AuthField label="Mot de passe" autoComplete="new-password" required revealable value={password} onChange={(event) => { setPassword(event.target.value); setError(''); }} placeholder="8 caractères minimum" icon={<LockKeyhole size={15} />} /><PasswordMeter value={password} /></div>
          <AuthField label="Confirmer le mot de passe" autoComplete="new-password" required revealable value={confirm} onChange={(event) => { setConfirm(event.target.value); setError(''); }} placeholder="••••••••" icon={<LockKeyhole size={15} />} valid={confirm.length > 0 && password === confirm} error={confirm.length > 0 && password !== confirm ? 'Les deux mots de passe ne correspondent pas.' : undefined} />
          <label className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11.5px] leading-relaxed text-slate-400">
            <input type="checkbox" checked={accept} onChange={(event) => { setAccept(event.target.checked); setError(''); }} className="mt-0.5 h-4 w-4 shrink-0 accent-[#E0248F]" />
            <span>J’accepte les <Link to="/conditions" className="font-medium text-[#FF5FA8] hover:text-white">conditions d’utilisation</Link> et la <Link to="/confidentialite" className="font-medium text-[#FF5FA8] hover:text-white">politique de confidentialité</Link>.</span>
          </label>
          {error && <AuthNotice>{error}</AuthNotice>}
          <AuthSubmit state={state} disabled={submitting} loadingLabel="Création du compte…" successLabel="Compte créé — bienvenue !" icon={<UserPlus size={16} />}>Créer mon compte</AuthSubmit>
        </form>
        <p className="mt-5 border-t border-white/[0.07] pt-4 text-center text-[10.5px] text-slate-500">Vos données sont protégées et accessibles uniquement par vous.</p>
      </div>
    </AuthShell>
  );
}
