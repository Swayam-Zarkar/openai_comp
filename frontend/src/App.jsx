import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { ArrowLeft, LogOut } from 'lucide-react';
import { useAuth } from './AuthContext.jsx';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import Login from './pages/Login.jsx';
import MatchLive from './pages/MatchLive.jsx';
import Matches from './pages/Matches.jsx';
import Signup from './pages/Signup.jsx';

function CricketBallLogo() {
  return (
    <svg className="h-7 w-7 shrink-0" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle cx="18" cy="18" r="16" fill="#10B981" />
      <path
        d="M10.5 7.5c5.5 5.5 5.5 15.5 0 21M25.5 7.5c-5.5 5.5-5.5 15.5 0 21"
        stroke="#002113"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M12.5 12.2l1.6 1.1M13.5 18h1.8M12.5 23.8l1.6-1.1M23.5 12.2l-1.6 1.1M22.5 18h-1.8M23.5 23.8l-1.6-1.1"
        stroke="#002113"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Header() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const isMatchPage = location.pathname.startsWith('/matches/');

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-pitch-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link to="/" className="group flex shrink-0 items-center gap-2.5">
            <CricketBallLogo />
            <span className="text-base font-bold tracking-tight text-foreground transition group-hover:text-emerald-300">
              Krikbuzz <span className="text-primary">Live</span>
            </span>
          </Link>
          {isMatchPage ? (
            <Link
              to="/"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'xs' }),
                'hidden sm:inline-flex gap-1.5 text-muted-foreground hover:text-foreground'
              )}
            >
              <ArrowLeft className="h-3 w-3" />
              <span>All Matches</span>
            </Link>
          ) : null}
        </div>

        <nav className="flex items-center gap-2 text-sm" aria-label="Main">
          {!isMatchPage ? (
            <Link
              className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
              to="/"
            >
              Matches
            </Link>
          ) : (
            <Link
              to="/"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'xs' }),
                'inline-flex sm:hidden gap-1'
              )}
            >
              <ArrowLeft className="h-3 w-3" />
              <span>Matches</span>
            </Link>
          )}

          {user ? (
            <div className="flex items-center gap-2">
              <Badge
                variant="secondary"
                className="h-8 gap-2 border-border bg-card py-1 pl-1.5 pr-3 text-xs font-medium text-foreground"
              >
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/20 text-[11px] font-bold uppercase text-emerald-300"
                  aria-hidden="true"
                >
                  {(user.name || 'U').charAt(0)}
                </span>
                <span className="max-w-[130px] truncate">
                  {user.name} <span className="text-muted-foreground">· {user.role}</span>
                </span>
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={logout}
                title="Log out"
                aria-label="Log out"
                className="gap-1.5 text-muted-foreground hover:border-live/50 hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Log out</span>
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
                to="/login"
              >
                Log in
              </Link>
              <Link
                className={cn(buttonVariants({ variant: 'default', size: 'sm' }), 'font-semibold')}
                to="/signup"
              >
                Sign up
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}

export default function App() {
  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <Header />
      <main id="main" className="mx-auto max-w-6xl px-4 py-5 pb-24 lg:pb-16">
        <Routes>
          <Route path="/" element={<Matches />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/matches/:id" element={<MatchLive />} />
          <Route path="*" element={<p className="text-muted-foreground">Page not found.</p>} />
        </Routes>
      </main>
    </div>
  );
}
