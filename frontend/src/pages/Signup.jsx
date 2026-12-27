import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';

export default function Signup() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await api('/api/auth/signup', {
        method: 'POST',
        body: { name, email, password },
      });
      login(data.token, data.user);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-md">
      <h1 className="text-2xl font-semibold">Sign up</h1>
      <p className="mt-1 text-sm text-stone-400">New accounts are always fans. Admin is seeded on the server.</p>
      <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
        {error ? (
          <p role="alert" className="rounded-lg bg-red-950/70 px-3 py-2 text-sm text-red-200">
            {error}
          </p>
        ) : null}
        <div>
          <label htmlFor="name" className="block text-sm text-stone-300">
            Name
          </label>
          <input
            id="name"
            name="name"
            autoComplete="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-emerald-900 bg-pitch-800 px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="email" className="block text-sm text-stone-300">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-emerald-900 bg-pitch-800 px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="password" className="block text-sm text-stone-300">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-lg border border-emerald-900 bg-pitch-800 px-3 py-2"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-gold py-2 font-medium text-pitch-900 disabled:opacity-60"
        >
          {busy ? 'Creating account…' : 'Create fan account'}
        </button>
      </form>
      <p className="mt-4 text-sm text-stone-400">
        Already registered?{' '}
        <Link className="text-gold underline" to="/login">
          Log in
        </Link>
      </p>
    </section>
  );
}
