import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, LockKeyhole, Mail } from 'lucide-react';
import AuthShell from '../components/AuthShell';
import { AuthField, AuthNotice, AuthSubmit, type AuthSubmitState } from '../components/auth/AuthForm';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { bootstrap, signIn } from '../lib/api';
import { asAppError } from '../lib/errors';

export default function Login() {
  const { user, loading, isAdmin } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [state, setState] = useState<AuthSubmitState>('idle');
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!loading && user) navigate(isAdmin ? '/admin' : '/app', { replace: true });
  }, [user, loading, isAdmin, navigate]);

  const fail = (message: string) => {
    setError(message);
    setState('idle');
    window.setTimeout(() => errorRef.current?.focus(), 30);
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      fail('Renseignez votre e-mail et votre mot de passe.');
      return;
    }
    setSubmitting(true);
    setState('loading');
    try {
      await signIn(email.trim(), password);
      const account = await bootstrap();
      setState('success');
      toast.success('Bienvenue sur SORAHNEX !');
      const from = (location.state as { from?: string } | null)?.from;
      window.setTimeout(() => {
        navigate(account.is_admin ? '/admin' : from?.startsWith('/app') ? from : '/app', { replace: true });
      }, 420);
    } catch (caught) {
      setSubmitting(false);
      fail(asAppError(caught, 'Connexion impossible.').message);
    }
  };

  if (!loading && user) return <Navigate to={isAdmin ? '/admin' : '/app'} replace />;

  return (
    <AuthShell
      variant="enter"
      eyebrow="Heureux de vous revoir"
      title="Reprenez là où vous vous êtes arrêté."
      subtitle="Connectez-vous, puis choisissez Studio ou Grow depuis un seul écran."
      footer={<>Pas encore de compte ? <Link to="/inscription" className="font-semibold text-[#FF5FA8] transition hover:text-white">Créer un compte</Link></>}
    >
      <div className="vy-auth-card p-5 sm:p-7" data-state={state === 'success' ? 'success' : error ? 'error' : undefined}>
        <form onSubmit={(event) => void onSubmit(event)} className="space-y-4" noValidate>
          <AuthField
            label="Adresse e-mail"
            type="email"
            autoComplete="email"
            required
            autoFocus
            inputMode="email"
            spellCheck={false}
            value={email}
            onChange={(event) => { setEmail(event.target.value); setError(''); }}
            placeholder="vous@exemple.com"
            icon={<Mail size={15} />}
            valid={/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())}
          />
          <AuthField
            label="Mot de passe"
            autoComplete="current-password"
            required
            revealable
            value={password}
            onChange={(event) => { setPassword(event.target.value); setError(''); }}
            placeholder="••••••••"
            icon={<LockKeyhole size={15} />}
          />
          <div className="flex justify-end">
            <Link to="/mot-de-passe-oublie" className="text-[11.5px] font-medium text-[#FF5FA8] transition hover:text-white">Mot de passe oublié ?</Link>
          </div>
          <div ref={errorRef} tabIndex={-1} className="outline-none">{error && <AuthNotice>{error}</AuthNotice>}</div>
          <AuthSubmit state={state} disabled={submitting} loadingLabel="Connexion…" successLabel="Connecté — ouverture de vos espaces" icon={<ArrowRight size={16} />}>Se connecter</AuthSubmit>
        </form>
        <p className="mt-5 border-t border-white/[0.07] pt-4 text-center text-[10.5px] text-slate-500">Vos données sont protégées et accessibles uniquement par vous.</p>
      </div>
    </AuthShell>
  );
}
