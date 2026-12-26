import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '@/app/AuthProvider';
import { getFieldError, getRootError, isApiError } from '@/common/api/errors';
import { Button, Input, Label, useToast } from '@/common/components';
import { detectBrowserTimeZone, getSuggestedTimeZones } from '@/common/lib/format';
import { registerRequest } from './api';
import { registerSchema } from './schemas';
import type { RegisterFormValues } from './schemas';

export function RegisterPage() {
  const { signIn } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);

  const timeZoneOptions = useMemo(() => getSuggestedTimeZones(), []);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      email: '',
      password: '',
      timeZoneId: detectBrowserTimeZone(),
    },
  });

  const mutation = useMutation({
    mutationFn: registerRequest,
    onSuccess: (response) => {
      signIn(response);
      notify('Cuenta creada.', 'ok');
      navigate('/today', { replace: true });
    },
    onError: (error) => {
      if (!isApiError(error)) {
        setFormError('No se pudo crear la cuenta. Reintentá en unos instantes.');
        return;
      }

      if (error.status === 409) {
        setError('email', { message: error.title });
        return;
      }

      if (error.status === 400) {
        const emailError = getFieldError(error.errors, 'email');
        const passwordError = getFieldError(error.errors, 'password');
        const timeZoneError = getFieldError(error.errors, 'timeZoneId');
        if (emailError) setError('email', { message: emailError });
        if (passwordError) setError('password', { message: passwordError });
        if (timeZoneError) setError('timeZoneId', { message: timeZoneError });
        const rootError = getRootError(error.errors);
        if (rootError || (!emailError && !passwordError && !timeZoneError)) {
          setFormError(rootError ?? error.title);
        }
        return;
      }

      setFormError(error.detail ?? error.title);
    },
  });

  function onSubmit(values: RegisterFormValues) {
    setFormError(null);
    const trimmedTz = values.timeZoneId.trim();
    mutation.mutate({
      email: values.email.trim(),
      password: values.password,
      timeZoneId: trimmedTz.length > 0 ? trimmedTz : null,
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
            Crear cuenta en CheAnota
          </h1>
        </div>

        <div className="rounded-lg border border-border-subtle bg-surface p-6">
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
              <Label htmlFor="register-email">Email</Label>
              <Input
                id="register-email"
                type="email"
                autoComplete="email"
                hasError={Boolean(errors.email)}
                aria-describedby={errors.email ? 'register-email-error' : undefined}
                disabled={mutation.isPending}
                {...register('email')}
              />
              {errors.email && (
                <p id="register-email-error" className="text-xs text-danger-text">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="register-password">Contraseña</Label>
              <Input
                id="register-password"
                type="password"
                autoComplete="new-password"
                hasError={Boolean(errors.password)}
                aria-describedby={
                  errors.password ? 'register-password-error' : 'register-password-hint'
                }
                disabled={mutation.isPending}
                {...register('password')}
              />
              {errors.password ? (
                <p id="register-password-error" className="text-xs text-danger-text">
                  {errors.password.message}
                </p>
              ) : (
                <p id="register-password-hint" className="text-xs text-text-muted">
                  Mínimo 8 caracteres.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="register-timezone">Zona horaria</Label>
              <Input
                id="register-timezone"
                type="text"
                list="timezone-options"
                hasError={Boolean(errors.timeZoneId)}
                aria-describedby={
                  errors.timeZoneId ? 'register-timezone-error' : 'register-timezone-hint'
                }
                disabled={mutation.isPending}
                className="font-mono text-xs"
                {...register('timeZoneId')}
              />
              <datalist id="timezone-options">
                {timeZoneOptions.map((tz) => (
                  <option key={tz} value={tz} />
                ))}
              </datalist>
              {errors.timeZoneId ? (
                <p id="register-timezone-error" className="text-xs text-danger-text">
                  {errors.timeZoneId.message}
                </p>
              ) : (
                <p id="register-timezone-hint" className="text-xs text-text-muted">
                  Se usa para calcular vencimientos y recordatorios diarios.
                </p>
              )}
            </div>

            <Button
              type="submit"
              variant="primary"
              loading={mutation.isPending}
              className="w-full"
            >
              {mutation.isPending ? 'Creando cuenta...' : 'Crear cuenta'}
            </Button>
          </form>
        </div>

        <p className="text-center text-sm text-text-secondary">
          ¿Ya tenés cuenta?{' '}
          <Link
            to="/login"
            className="font-medium text-accent-text hover:underline"
          >
            Iniciar sesión
          </Link>
        </p>
      </section>
    </main>
  );
}