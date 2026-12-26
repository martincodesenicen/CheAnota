import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '@/app/AuthProvider';
import { getFieldError, getRootError, isApiError } from '@/common/api/errors';
import { Button, Input, Label } from '@/common/components';
import { loginRequest } from './api';
import { loginSchema } from './schemas';
import type { LoginFormValues } from './schemas';

function getSafeRedirectPath(state: unknown): string {
  if (state && typeof state === 'object' && 'from' in state) {
    const from = (state as { from?: unknown }).from;
    if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//')) {
      return from;
    }
  }
  return '/today';
}

export function LoginPage() {
  const { signIn, authNotice, clearAuthNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const [displayNotice, setDisplayNotice] = useState<string | null>(authNotice);

  useEffect(() => {
    if (authNotice) {
      setDisplayNotice(authNotice);
      clearAuthNotice();
    }
  }, [authNotice, clearAuthNotice]);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const mutation = useMutation({
    mutationFn: loginRequest,
    onSuccess: (response) => {
      signIn(response);
      navigate(getSafeRedirectPath(location.state), { replace: true });
    },
    onError: (error) => {
      if (!isApiError(error)) {
        setFormError('No se pudo iniciar sesión. Reintentá en unos instantes.');
        return;
      }

      if (error.status === 400) {
        const emailError = getFieldError(error.errors, 'email');
        const passwordError = getFieldError(error.errors, 'password');
        if (emailError) setError('email', { message: emailError });
        if (passwordError) setError('password', { message: passwordError });
        const rootError = getRootError(error.errors);
        if (rootError || (!emailError && !passwordError)) {
          setFormError(rootError ?? error.title);
        }
        return;
      }

      setFormError(error.detail ?? error.title);
    },
  });

  function onSubmit(values: LoginFormValues) {
    setFormError(null);
    setDisplayNotice(null);
    mutation.mutate({
      email: values.email.trim(),
      password: values.password,
    });
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <section className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <img
            src="/logo.png"
            alt="Logo de CheAnota"
            className="h-11 w-11 rounded-md object-contain"
          />
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            Iniciar sesión en CheAnota
          </h1>
        </div>

        <div className="rounded-lg border border-border-subtle bg-surface p-6">
          {displayNotice && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-md border border-warn-border bg-warn-bg px-3 py-2.5 text-sm text-warn-text"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{displayNotice}</p>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-md border border-danger-border bg-danger-bg px-3 py-2.5 text-sm text-danger-text"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{formError}</p>
            </div>
          )}

          <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-email">Email</Label>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                hasError={Boolean(errors.email)}
                aria-describedby={errors.email ? 'login-email-error' : undefined}
                disabled={mutation.isPending}
                {...register('email')}
              />
              {errors.email && (
                <p id="login-email-error" className="text-xs text-danger-text">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password">Contraseña</Label>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                hasError={Boolean(errors.password)}
                aria-describedby={errors.password ? 'login-password-error' : undefined}
                disabled={mutation.isPending}
                {...register('password')}
              />
              {errors.password && (
                <p id="login-password-error" className="text-xs text-danger-text">
                  {errors.password.message}
                </p>
              )}
            </div>

            <Button
              type="submit"
              variant="primary"
              loading={mutation.isPending}
              className="w-full"
            >
              {mutation.isPending ? 'Ingresando...' : 'Iniciar sesión'}
            </Button>
          </form>
        </div>

        <p className="text-center text-sm text-text-secondary">
          ¿Todavía no tenés cuenta?{' '}
          <Link
            to="/register"
            className="font-medium text-accent-text hover:underline"
          >
            Crear cuenta
          </Link>
        </p>
      </section>
    </main>
  );
}