
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Eye,
  EyeOff,
  ArrowRight,
  LockKeyhole,
  LifeBuoy,
} from "lucide-react";

import { Button, Input, Field } from "@/components/ui";
import { DetailDrawer } from "@/components/ui/overlays";

export function LoginForm({ next }: { next?: string }) {
  const router = useRouter();

  const [visible, setVisible] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setError("");
    setPending(true);

    try {
      const response = await fetch("/api/backend/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        setError(
          result.message || "Login gagal. Silakan coba lagi."
        );
        return;
      }

      const destination =
        next &&
        next.startsWith("/") &&
        !next.startsWith("//") &&
        !next.includes("\\")
          ? next
          : "/dashboard";

      router.replace(destination);
      router.refresh();
    } catch (error) {
      console.error("Login Error:", error);
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <form
        onSubmit={handleSubmit}
        className="login-form"
        aria-busy={pending}
      >
        {error && (
          <div role="alert" className="auth-error">
            {error}
          </div>
        )}

        <Field label="Username or work email" id="identifier">
          <Input
            id="identifier"
            name="identifier"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            type="text"
            placeholder="Username or name@ultrajaya.co.id"
            autoComplete="username"
            required
            maxLength={254}
            spellCheck={false}
          />
        </Field>

        <Field label="Password" id="password">
          <div className="password-field">
            <Input
              id="password"
              name="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type={visible ? "text" : "password"}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
              maxLength={256}
            />

            <button
              type="button"
              className="password-toggle icon-button"
              aria-label={visible ? "Hide password" : "Show password"}
              aria-pressed={visible}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={21} /> : <Eye size={21} />}
            </button>
          </div>
        </Field>

        <div className="login-options">
          <DetailDrawer
            trigger={
              <button type="button" className="text-button">
                Forgot password?
              </button>
            }
            title="Password recovery"
            description="Password reset email is not configured for this workspace."
          >
            <Support />
            <p>
              Your workspace administrator can arrange account recovery.
              Never share your password or send it by email.
            </p>
          </DetailDrawer>
        </div>

        <Button
          className="sign-in"
          type="submit"
          disabled={pending}
        >
          {pending ? (
            "Signing in..."
          ) : (
            <>
              Sign in <ArrowRight size={22} aria-hidden />
            </>
          )}
        </Button>
      </form>

      <div className="login-help">
        <span>
          Need help? Contact{" "}
          <DetailDrawer
            trigger={
              <button className="text-button underlined">
                IT support
              </button>
            }
            title="Workspace support"
            description="Contact your internal Ultrajaya IT help desk for access assistance."
          >
            <Support />
          </DetailDrawer>
        </span>
      </div>

      <p className="login-security">
        <LockKeyhole size={18} aria-hidden />
        Authorized Ultrajaya employees only
      </p>
    </>
  );
}

function Support() {
  const email = process.env.NEXT_PUBLIC_SUPPORT_EMAIL;

  return (
    <div className="support-state">
      <LifeBuoy size={28} aria-hidden />
      <h3>Ask your workspace administrator</h3>
      <p>
        {email ? (
          <>
            Contact <a href={`mailto:${email}`}>{email}</a>.
          </>
        ) : (
          "No support email has been configured. Use your organization’s internal IT help desk."
        )}
      </p>
    </div>
  );
}