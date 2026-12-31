import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type AuthRecoveryProps = {
    mode: "request" | "update";
    supabase: SupabaseClient;
    onBack: () => void;
    onComplete: () => void;
};

export default function AuthRecovery({
    mode,
    supabase,
    onBack,
    onComplete,
}: AuthRecoveryProps) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmation, setConfirmation] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [sent, setSent] = useState(false);
    const [updated, setUpdated] = useState(false);

    const requestReset = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setBusy(true);
        setError("");

        try {
            const { error: resetError } = await supabase.auth.resetPasswordForEmail(
                email.trim(),
                { redirectTo: window.location.origin },
            );
            if (resetError) throw resetError;
            // Keep this response generic so the form cannot be used to enumerate accounts.
            setSent(true);
        } catch (err) {
            setError((err as Error).message || "Unable to send the reset email. Please try again.");
        } finally {
            setBusy(false);
        }
    };

    const updatePassword = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError("");

        if (password.length < 8) {
            setError("Your password must contain at least 8 characters.");
            return;
        }
        if (password !== confirmation) {
            setError("The passwords do not match.");
            return;
        }

        setBusy(true);
        try {
            const { error: updateError } = await supabase.auth.updateUser({ password });
            if (updateError) throw updateError;

            setUpdated(true);
        } catch (err) {
            setError((err as Error).message || "Unable to update your password. Request a new reset link.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <main className="auth-main">
            <section className="auth-recovery-shell">
                <div className="auth-recovery-card">
                    <div className="auth-heading">
                        <span className="auth-eyebrow">LOGTRAIL ACCOUNT</span>
                        <h2>{mode === "request" ? "Forgot your password?" : "Create a new password"}</h2>
                        <p>{mode === "request"
                            ? "Enter your work email and we’ll send you a secure password reset link."
                            : "Choose a new password for your LogTrail account."}</p>
                    </div>

                    {mode === "request" && !sent && (
                        <form className="auth-form" onSubmit={requestReset}>
                            <label className="auth-field">
                                <span>Work email</span>
                                <input
                                    type="email"
                                    autoComplete="email"
                                    value={email}
                                    onChange={(event) => setEmail(event.target.value)}
                                    placeholder="you@company.com"
                                    required
                                />
                            </label>
                            {error && <p className="auth-error" role="alert">{error}</p>}
                            <button className="auth-submit" type="submit" disabled={busy}>
                                {busy ? "Sending…" : "Send reset link"}
                            </button>
                        </form>
                    )}

                    {mode === "request" && sent && (
                        <p className="auth-success" role="status">
                            If an account exists for that email, a password reset link has been sent. Please check your inbox and spam folder.
                        </p>
                    )}

                    {mode === "update" && !updated && (
                        <form className="auth-form" onSubmit={updatePassword}>
                            <label className="auth-field">
                                <span>New password</span>
                                <input
                                    type="password"
                                    autoComplete="new-password"
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                    minLength={8}
                                    required
                                />
                            </label>
                            <label className="auth-field">
                                <span>Confirm new password</span>
                                <input
                                    type="password"
                                    autoComplete="new-password"
                                    value={confirmation}
                                    onChange={(event) => setConfirmation(event.target.value)}
                                    minLength={8}
                                    required
                                />
                            </label>
                            {error && <p className="auth-error" role="alert">{error}</p>}
                            <button className="auth-submit" type="submit" disabled={busy}>
                                {busy ? "Updating…" : "Update password"}
                            </button>
                        </form>
                    )}

                    {updated && (
                        <>
                            <p className="auth-success" role="status">
                                Your password has been updated. Continue to sign in using your new password.
                            </p>
                            <button className="auth-submit" type="button" onClick={onComplete}>Continue to sign in</button>
                        </>
                    )}

                    <div className="auth-recovery-actions">
                        <button type="button" className="plain" onClick={mode === "update" ? onComplete : onBack}>Back to sign in</button>
                    </div>
                </div>
            </section>
        </main>
    );
}
