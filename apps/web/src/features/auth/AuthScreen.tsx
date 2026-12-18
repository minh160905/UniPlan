import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router";
import type { Profile } from "@uniplan/contracts";
import { api, isRecord } from "../../client";
import { authFormSchema, serverErrors } from "../../lib/forms";
import type { AuthForm } from "../../lib/forms";
import { clearPrivateCache, sessionKey } from "../../lib/query-cache";
import { safeReturnPath } from "../../lib/routes";
import { GoogleSignIn } from './GoogleSignIn';
import { BrandLogo } from '../../icons';
import { TimetablePreview } from "./TimetablePreview";
import { FloatField, SubmitMorph, reducedMotion } from "./FloatingAuth";

export function AuthScreen({ registering }: { registering: boolean }) {
  const navigate = useNavigate(),
    location = useLocation(),
    client = useQueryClient();
  const [done, setDone] = useState(false);
  const [shake, setShake] = useState<{ field: keyof AuthForm; n: number }>({ field: "password", n: 0 });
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
  const order: (keyof AuthForm)[] = ["name", "email", "program", "password"];
  const shakeFirst = (failed: Partial<Record<keyof AuthForm, unknown>>) => {
    const field = order.find((key) => failed[key]) ?? "password";
    setShake((last) => ({ field, n: last.n + 1 }));
  };
  const submit = handleSubmit(
    async (values) => {
      clearErrors("root");
      try {
        const user = await mutation.mutateAsync(values);
        setDone(true);
        await new Promise((resolve) => setTimeout(resolve, reducedMotion() ? 200 : 650));
        await signedIn(user);
      } catch (error) {
        serverErrors(error, setError);
        const fieldErrors = error && typeof error === "object" && "fieldErrors" in error
          ? (error.fieldErrors as Record<string, unknown>) : {};
        shakeFirst(fieldErrors as Partial<Record<keyof AuthForm, unknown>>);
      }
    },
    (failed) => shakeFirst(failed),
  );
  const values = watch();
  const clearRoot = () => errors.root && clearErrors("root");
  const rootMessage = errors.root?.server?.message;
  const fieldProps = (name: "name" | "email" | "program" | "password") => ({
    field: register(name, { onChange: clearRoot }),
    value: values[name] ?? "",
    error: errors[name]?.message,
    shake: shake.field === name ? shake.n : 0,
  });
  return (
    <div className="auth-page backend-app">
      <div className="auth-visual">
        <div className="auth-brand">
          <BrandLogo className="auth-logo" />
          <strong>UniPlan</strong>
        </div>
        <div className="auth-message">
          <h1>Cả tuần học, gói trong một màn hình.</h1>
          <p>
            Lịch học, hạn nộp và tiến độ từng môn hiện cùng lúc, tô màu theo
            môn để bạn nhìn là biết.
          </p>
        </div>
        <TimetablePreview />
      </div>
      <div className="auth-form-wrap">
        <form className="auth-form" onSubmit={submit} noValidate>
          <div className="mobile-auth-brand">
            <BrandLogo className="auth-logo" />
            <strong>UniPlan</strong>
          </div>
          <div className="auth-heading">
            <h2>{registering ? "Đăng ký tài khoản" : "Đăng nhập"}</h2>
            <p>
              {registering
                ? "Tạo tài khoản để bắt đầu sắp xếp học kỳ của bạn."
                : "Tiếp tục với học kỳ đang học của bạn."}
            </p>
          </div>
          <div className="ux u403">
            {registering && (
              <FloatField label="Họ và tên" {...fieldProps("name")} autoComplete="name" required maxLength={100} />
            )}
            <FloatField label="Email" {...fieldProps("email")} type="email" autoComplete="email" required maxLength={254} />
            {registering && (
              <FloatField label="Ngành học" {...fieldProps("program")} maxLength={120} />
            )}
            <FloatField
              label="Mật khẩu"
              {...fieldProps("password")}
              error={errors.password?.message ?? rootMessage}
              shake={shake.field === "password" ? shake.n : 0}
              password
              reserveMessage
              autoComplete={registering ? "new-password" : "current-password"}
              required
              maxLength={128}
            />
          </div>
          {!registering && (
            <div className="auth-options">
              <label className="auth-remember">
                <input type="checkbox" {...register("remember")} /> Ghi nhớ
                đăng nhập
              </label>
              <Link to="/forgot-password">Quên mật khẩu?</Link>
            </div>
          )}
          <div className="ux u403">
            <SubmitMorph state={done ? "ok" : isSubmitting ? "busy" : "idle"} disabled={googleBusy}>
              {registering ? "Tạo tài khoản" : "Đăng nhập"}
            </SubmitMorph>
          </div>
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
