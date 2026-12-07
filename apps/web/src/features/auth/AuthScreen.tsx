import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router";
import type { Profile } from "@uniplan/contracts";
import { Icon } from "../../icons";
import { Field } from "../../Editors";
import { api, isRecord } from "../../client";
import { authFormSchema, serverErrors } from "../../lib/forms";
import type { AuthForm } from "../../lib/forms";
import { clearPrivateCache, sessionKey } from "../../lib/query-cache";
import { safeReturnPath } from "../../lib/routes";
import { GoogleSignIn } from './GoogleSignIn';

export function AuthScreen({ registering }: { registering: boolean }) {
  const navigate = useNavigate(),
    location = useLocation(),
    client = useQueryClient();
  const [visible, setVisible] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<AuthForm>({
    resolver: zodResolver(authFormSchema(registering)),
    defaultValues: {
      name: "",
      program: "",
      email: "",
      password: "",
      remember: false,
    },
  });
  const mutation = useMutation({
    mutationFn: (values: AuthForm) =>
      api<Profile>(registering ? "/auth/register" : "/auth/login", {
        method: "POST",
        data: values,
      }),
  });
  const signedIn = async (user: Profile) => {
    await clearPrivateCache(client);
    client.setQueryData(sessionKey, user);
    navigate(safeReturnPath(isRecord(location.state) ? location.state.from : null), { replace: true });
  };
  const submit = handleSubmit(async (values) => {
    clearErrors("root");
    try {
      const user = await mutation.mutateAsync(values);
      await signedIn(user);
    } catch (error) {
      serverErrors(error, setError);
    }
  });
  return (
    <div className="auth-page backend-app">
      <div className="auth-visual">
        <div className="auth-brand">
          <div className="brand-mark">
            <Icon name="calendar" />
          </div>
          <strong>UniPlan</strong>
        </div>
        <div className="auth-message">
          <h1>
            Quản lý học kỳ <br />
            <em>của bạn.</em>
          </h1>
          <p>
            Lịch học, deadline và tiến độ của từng môn trong cùng một không
            gian.
          </p>
        </div>
        <div className="auth-orbit" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>
      <div className="auth-form-wrap">
        <form className="auth-form" onSubmit={submit} noValidate>
          <div className="mobile-auth-brand">
            <div className="brand-mark">
              <Icon name="calendar" />
            </div>
            <strong>UniPlan</strong>
          </div>
          <h2>{registering ? "Đăng ký tài khoản" : "Đăng nhập UniPlan"}</h2>
          {registering && (
            <Field label="Họ và tên" error={errors.name?.message}>
              <input
                {...register("name")}
                autoComplete="name"
                required
                maxLength={100}
                aria-invalid={Boolean(errors.name)}
              />
            </Field>
          )}
          <Field label="Email" error={errors.email?.message}>
            <input
              {...register("email")}
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              aria-invalid={Boolean(errors.email)}
            />
          </Field>
          {registering && (
            <Field label="Ngành học" error={errors.program?.message}>
              <input {...register("program")} maxLength={120} />
            </Field>
          )}
          <Field label="Mật khẩu" error={errors.password?.message}>
            <div className="password-field">
              <input
                {...register("password")}
                type={visible ? "text" : "password"}
                autoComplete={registering ? "new-password" : "current-password"}
                required
                maxLength={128}
                aria-invalid={Boolean(errors.password)}
              />
              <button type="button" onClick={() => setVisible(!visible)}>
                {visible ? "Ẩn" : "Hiện"}
              </button>
            </div>
          </Field>
          {!registering && (
            <label className="auth-remember">
              <input type="checkbox" {...register("remember")} /> Ghi nhớ đăng
              nhập
            </label>
          )}
          {!registering && <Link to="/forgot-password">Quên mật khẩu?</Link>}
          {errors.root?.server?.message && (
            <p className="form-error" role="alert">
              {errors.root.server.message}
            </p>
          )}
          <button className="primary-btn auth-submit" disabled={isSubmitting || googleBusy}>
            {isSubmitting
              ? "Đang xử lý…"
              : registering
                ? "Tạo tài khoản"
                : "Đăng nhập"}
          </button>
          <div className="auth-divider"><span>hoặc</span></div>
          <GoogleSignIn onSuccess={signedIn} remember={watch('remember')} disabled={isSubmitting} onBusy={setGoogleBusy} />
          <div className="auth-switch">
            {registering ? "Đã có tài khoản?" : "Chưa có tài khoản?"}{" "}
            <button
              type="button"
              disabled={isSubmitting || googleBusy}
              onClick={() =>
                navigate(registering ? "/login" : "/register", {
                  state: location.state,
                })
              }
            >
              {registering ? "Đăng nhập" : "Đăng ký"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
