import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Moon,
  ScanLine,
  Sun,
  TrendingUp,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/useAuth';
import { useShowroom } from '@/contexts/useShowroom';
import { useTheme } from '@/contexts/ThemeContext';
import appIcon from '@/assets/scooter-icon.svg';
import { checkServer, type ServerState } from '@/data/cloudSync';
import { cn } from '@/lib/utils';

const LOCAL_MODE = !import.meta.env.VITE_SUPABASE_URL;
const PROJECT_REF = String(import.meta.env.VITE_SUPABASE_URL || '')
  .replace('https://', '')
  .replace('http://', '')
  .split('.')[0];

/** Shows, before signing in, whether the app reaches its Supabase project and the database is set up. */
function ConnectionStatus() {
  const [state, setState] = useState<ServerState | 'checking'>('checking');
  useEffect(() => {
    if (LOCAL_MODE) return;
    let alive = true;
    const run = () =>
      checkServer()
        .then((s) => alive && setState(s))
        .catch(() => alive && setState('unreachable'));
    void run();
    const t = window.setInterval(run, 15000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);
  if (LOCAL_MODE) {
    return (
      <p className="mt-6 flex items-center justify-center gap-2 text-[12.5px] text-muted-foreground">
        <span className="h-2 w-2 rounded-full bg-slate-400" /> Local mode: data stays on this device (no Supabase in .env)
      </p>
    );
  }
  const view = {
    checking: { dot: 'bg-slate-400 animate-pulse', text: 'Checking the connection to Supabase...', tone: 'text-muted-foreground' },
    ready: { dot: 'bg-emerald-500', text: 'Connected to Supabase · database ready', tone: 'text-success' },
    'needs-setup': { dot: 'bg-amber-500', text: 'Supabase reached, but the database is not set up: run SHOWROOM_SETUP.sql', tone: 'text-warning' },
    unreachable: { dot: 'bg-red-500', text: 'Cannot reach Supabase: check the internet and the URL in .env', tone: 'text-destructive' },
  }[state];
  return (
    <div className="mt-6 rounded-lg border bg-card px-3 py-2.5 text-center shadow-card">
      <p className={cn('flex items-center justify-center gap-2 text-[12.5px] font-medium', view.tone)}>
        <span className={cn('h-2 w-2 rounded-full', view.dot)} /> {view.text}
      </p>
      <p className="mt-0.5 font-mono text-xs text-muted-foreground">Project: {PROJECT_REF}</p>
    </div>
  );
}

const FEATURES = [
  { icon: ScanLine, title: 'Every scooter by its numbers', text: 'Motor, chassis and battery serials from stock-in to sale.' },
  { icon: CalendarClock, title: 'Installments and recovery', text: 'Down payments, schedules, late fees and reminders.' },
  { icon: TrendingUp, title: 'Ledgers, cash book and profit', text: 'Customer and supplier dues, profit per scooter, P&L.' },
  { icon: WifiOff, title: 'Works offline', text: 'Keeps selling without internet and syncs when it is back.' },
];

const DEMO_USERS = [
  { email: 'admin@pos.com', role: 'Admin' },
  { email: 'manager@pos.com', role: 'Manager' },
  { email: 'sales@pos.com', role: 'Salesperson' },
];

export default function Login() {
  const { settings } = useShowroom();
  const { login, resetPassword } = useAuth();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const storeName = settings.storeName?.trim() || 'E-Scooter Showroom';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (forgot) {
      if (!email) {
        setError('Enter your email address.');
        return;
      }
      setBusy(true);
      const ok = await resetPassword(email);
      setBusy(false);
      if (ok) setForgot(false);
      return;
    }
    setBusy(true);
    const ok = await login(email, password);
    setBusy(false);
    if (ok) {
      toast.success('Welcome back');
      navigate('/dashboard');
    } else {
      setError('Email or password is not correct.');
    }
  };

  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-sidebar text-white lg:flex lg:flex-col">
        <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top_left,black_30%,transparent_75%)]" />
        <div className="absolute -left-32 -top-32 h-[420px] w-[420px] rounded-full bg-blue-600/25 blur-[110px]" />
        <div className="absolute -bottom-40 right-[-80px] h-[420px] w-[420px] rounded-full bg-emerald-500/20 blur-[120px]" />

        <div className="relative flex items-center gap-3 px-12 pt-10">
          <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-white/10 ring-1 ring-white/15">
            <img src={settings.logo || appIcon} alt="" className="h-full w-full object-contain" />
          </div>
          <div>
            <p className="text-[15px] font-semibold">{storeName}</p>
            <p className="text-[12.5px] text-white/55">Showroom POS</p>
          </div>
        </div>

        <div className="relative flex flex-1 flex-col justify-center px-12 py-10">
          <p className="mb-4 inline-flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[12px] font-medium text-white/75">
            <BadgeCheck className="h-3.5 w-3.5 text-emerald-400" /> Built for electric scooter showrooms
          </p>
          <h1 className="text-balance max-w-xl text-[40px] font-semibold leading-[1.1] tracking-tight">
            Run the whole showroom from <span className="bg-gradient-to-r from-sky-300 to-emerald-300 bg-clip-text text-transparent">one screen</span>.
          </h1>
          <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-white/60">
            Stock-in, sales, bookings, installments, trade-ins and registrations, with ledgers and reports that always add up.
          </p>

          <div className="mt-10 grid max-w-xl gap-4 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 backdrop-blur-sm">
                <f.icon className="h-5 w-5 text-sky-300" strokeWidth={1.8} />
                <p className="mt-3 text-[14px] font-semibold">{f.title}</p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-white/55">{f.text}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative px-12 pb-8 text-[12px] text-white/35">
          © {new Date().getFullYear()} {storeName}
        </p>
      </aside>

      {/* Form */}
      <main className="relative flex flex-col">
        <div className="flex items-center justify-between p-5 lg:justify-end">
          <div className="flex items-center gap-2.5 lg:hidden">
            <img src={settings.logo || appIcon} alt="" className="h-9 w-9 rounded-lg" />
            <span className="text-[15px] font-semibold">{storeName}</span>
          </div>
          <Button variant="ghost" size="icon" onClick={toggle} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
            {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
          </Button>
        </div>

        <div className="flex flex-1 items-center justify-center px-5 pb-16">
          <div className="w-full max-w-[400px]">
            <div className="mb-8">
              {forgot && (
                <button
                  type="button"
                  onClick={() => {
                    setForgot(false);
                    setError('');
                  }}
                  className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="h-4 w-4" /> Back to sign in
                </button>
              )}
              <h2 className="text-[26px] font-semibold tracking-tight">{forgot ? 'Reset your password' : 'Sign in'}</h2>
              <p className="mt-1.5 text-[14px] text-muted-foreground">
                {forgot ? 'Enter your email and we will send you a reset link.' : 'Use the account your showroom admin gave you.'}
              </p>
            </div>

            <form onSubmit={submit} className="space-y-4">
              {error && (
                <div className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-[13px] font-medium text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" /> {error}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-[13px]">
                  Email
                </Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    autoFocus
                    required
                    placeholder="you@showroom.pk"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-11 pl-9"
                  />
                </div>
              </div>
              {!forgot && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password" className="text-[13px]">
                      Password
                    </Label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgot(true);
                        setError('');
                      }}
                      className="text-[12.5px] font-medium text-primary hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      placeholder="Your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-11 pl-9 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}
              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {forgot ? 'Send reset link' : 'Sign in'}
                {!busy && <ArrowRight className="h-4 w-4" />}
              </Button>
            </form>

            {!forgot && <ConnectionStatus />}

            {LOCAL_MODE && !forgot && (
              <div className="mt-8 rounded-xl border bg-card p-4 shadow-card">
                <p className="text-[12.5px] font-semibold">Demo accounts (this device only)</p>
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  Password for all: <span className="font-mono font-medium text-foreground">password</span>
                </p>
                <div className="mt-3 grid gap-1.5">
                  {DEMO_USERS.map((u) => (
                    <button
                      key={u.email}
                      type="button"
                      onClick={() => {
                        setEmail(u.email);
                        setPassword('password');
                        setError('');
                      }}
                      className="flex items-center justify-between rounded-lg border border-transparent px-3 py-2 text-left text-[13px] transition-colors hover:border-border hover:bg-muted/60"
                    >
                      <span className="font-medium">{u.email}</span>
                      <span className="text-[12px] text-muted-foreground">{u.role}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
