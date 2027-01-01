import { useState, type FormEvent } from "react";

type SignInProps = {
    busy: boolean;
    error?: string;
    onSubmit: (event: FormEvent<HTMLFormElement>) => void;
    onForgotPassword: () => void;
};

export default function SignIn({ busy, error, onSubmit, onForgotPassword }: SignInProps) {
    const [showPassword, setShowPassword] = useState(false);

    return (
        <div className="auth-page">
            <section className="auth-brand" aria-label="LogTrail">
                <div className="auth-brand-inner">
                    <div className="auth-wordmark">
                        <img className="auth-logo" src="/brand/primary-logo.svg" alt="LogTrail" width="2834" height="970" fetchPriority="high" decoding="async" />
                    </div>
                    <div className="auth-brand-copy">
                        <span className="auth-eyebrow">OFFICE VEHICLE LOGBOOK</span>
                        <h1>Every journey.<br />Clearly recorded.</h1>
                        <p>A simpler way to keep every office journey organised, accurate and easy to review.</p>
                    </div>
                    <div className="auth-brand-foot">
                        <span className="auth-foot-line" />
                        <span>YOUR JOURNEYS, IN ONE PLACE</span>
                    </div>
                </div>
                <div className="auth-brand-orbit auth-orbit-one" />
                <div className="auth-brand-orbit auth-orbit-two" />
            </section>

            <main className="auth-main">
                <div className="auth-mobile-brand">
                    <img className="auth-logo auth-logo-mobile" src="/brand/primary-logo.svg" alt="LogTrail" width="2834" height="970" fetchPriority="high" decoding="async" />
                </div>
                <div className="auth-card">
                    <div className="auth-heading">
                        <span className="auth-eyebrow">WELCOME BACK</span>
                        <h2>Sign in to LogTrail</h2>
                        <p>Enter your work account details to continue.</p>
                    </div>
                    <form className="auth-form" onSubmit={onSubmit}>
                        <label className="auth-field">
                            <span>Work email</span>
                            <input name="email" type="email" autoComplete="username" placeholder="you@company.com" required />
                        </label>
                        <label className="auth-field">
                            <span>Password</span>
                            <span className="auth-password-wrap">
                                <input name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" required />
                                <button type="button" className="auth-password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Hide password" : "Show password"}>
                                    {showPassword ? "Hide" : "Show"}
                                </button>
                            </span>
                        </label>
                        <button type="button" className="auth-text-link" onClick={onForgotPassword}>Forgot password?</button>
                        {error && <p className="auth-error" role="alert">{error}</p>}
                        <button className="auth-submit" type="submit" disabled={busy}>
                            {busy ? "Signing in…" : "Sign in"}
                            {!busy && <span aria-hidden="true">→</span>}
                        </button>
                    </form>
                    <div className="auth-managed">
                        <span className="auth-lock" aria-hidden="true">▣</span>
                        <p>Your account is managed by your administrator.<br />Contact them if you need access.</p>
                    </div>
                </div>
                <p className="auth-copyright">© {new Date().getFullYear()} LogTrail. All rights reserved.</p>
            </main>
        </div>
    );
}
