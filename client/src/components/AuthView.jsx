import { useState } from "react";
import { Icons } from "./Icons";

export function AuthView({
    onLogin,
    onRegister,
    loading,
    error,
    showToast,
    initialMode = "login"
}) {
    const [mode, setMode] = useState(initialMode); // "login" | "register"
    const [localError, setLocalError] = useState("");
    const [form, setForm] = useState({
        name: "",
        email: "",
        password: ""
    });

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLocalError("");
        if (mode === "login") {
            await onLogin(form.email, form.password);
        } else {
            if (!form.name.trim()) {
                setLocalError("Please enter your full name");
                return;
            }
            if (form.password.length < 8) {
                setLocalError("Password must be at least 8 characters");
                return;
            }
            await onRegister(form.name, form.email, form.password);
        }
    };

    const fillDemoUser = () => {
        setLocalError("");
        setForm({
            name: "Demo User",
            email: "demo@example.com",
            password: "demoPass123"
        });
        showToast("Loaded example credentials — register this account if it does not exist");
    };

    const displayError = localError || error;

    return (
        <div className="documind-auth-viewport" data-ui="true">
            <div className="auth-split-shell">
                {/* Left Editorial Context Panel */}
                <aside className="auth-editorial-panel">
                    <div className="auth-brand-lockup">
                        <div className="auth-icon-box">
                            <Icons.Logo />
                        </div>
                        <div>
                            <h1 className="auth-brand-title">DocuMind</h1>
                            <p className="auth-brand-subtitle">Internal Knowledge Workspace</p>
                        </div>
                    </div>

                    <div className="auth-editorial-copy">
                        <h2>Answers grounded in your team&apos;s documents.</h2>
                        <p>
                            Index internal PDFs, organize collections, and verify every claim against
                            page-numbered source passages.
                        </p>
                    </div>

                    <ul className="auth-feature-list">
                        <li>
                            <Icons.Lock />
                            <div>
                                <strong>Private &amp; internal visibility</strong>
                                <span>Role-aware document isolation enforced on retrieval.</span>
                            </div>
                        </li>
                        <li>
                            <Icons.Files />
                            <div>
                                <strong>Page-aware PDF indexing</strong>
                                <span>Inspect exact extracted chunks and page references.</span>
                            </div>
                        </li>
                        <li>
                            <Icons.Check />
                            <div>
                                <strong>Verified source citations</strong>
                                <span>Clickable inline citations linked directly to retrieved excerpts.</span>
                            </div>
                        </li>
                    </ul>
                </aside>

                {/* Right Authentication Form Card */}
                <main className="auth-card-shell">
                    <div className="auth-mode-switch" role="tablist" aria-label="Authentication mode">
                        <button
                            type="button"
                            className={`mode-tab ${mode === "login" ? "active" : ""}`}
                            onClick={() => { setMode("login"); setLocalError(""); }}
                            role="tab"
                            aria-selected={mode === "login"}
                        >
                            Sign In
                        </button>
                        <button
                            type="button"
                            className={`mode-tab ${mode === "register" ? "active" : ""}`}
                            onClick={() => { setMode("register"); setLocalError(""); }}
                            role="tab"
                            aria-selected={mode === "register"}
                        >
                            Create Account
                        </button>
                    </div>

                    {displayError && (
                        <div className="auth-error-banner" role="alert">
                            <span>{displayError}</span>
                        </div>
                    )}

                    <div className="auth-form-caption">
                        {mode === "login" ? (
                            <>
                                <h2>Sign in to your workspace</h2>
                                <p>Use your account email and password to continue.</p>
                            </>
                        ) : (
                            <>
                                <h2>Create a workspace account</h2>
                                <p>Set up your profile to upload PDFs and query shared collections.</p>
                            </>
                        )}
                    </div>

                    <form className="auth-form-fields" onSubmit={handleSubmit}>
                        {mode === "register" && (
                            <div className="auth-input-group">
                                <label htmlFor="auth-name">Full name</label>
                                <input
                                    id="auth-name"
                                    type="text"
                                    required
                                    placeholder="e.g. Alex Morgan"
                                    value={form.name}
                                    onChange={e => setForm({ ...form, name: e.target.value })}
                                    autoFocus
                                />
                            </div>
                        )}

                        <div className="auth-input-group">
                            <label htmlFor="auth-email">Work email</label>
                            <input
                                id="auth-email"
                                type="email"
                                required
                                placeholder="name@company.com"
                                value={form.email}
                                onChange={e => setForm({ ...form, email: e.target.value })}
                            />
                        </div>

                        <div className="auth-input-group">
                            <div className="input-label-row">
                                <label htmlFor="auth-password">Password</label>
                                {mode === "register" && (
                                    <span className="input-hint-sub">Min. 8 characters</span>
                                )}
                            </div>
                            <input
                                id="auth-password"
                                type="password"
                                required
                                placeholder="Enter password"
                                value={form.password}
                                onChange={e => setForm({ ...form, password: e.target.value })}
                            />
                        </div>

                        <button
                            type="submit"
                            className="auth-submit-button"
                            disabled={loading}
                        >
                            {loading ? (
                                <span>Signing in...</span>
                            ) : mode === "login" ? (
                                <span>Sign In</span>
                            ) : (
                                <span>Create Account</span>
                            )}
                        </button>
                    </form>

                    {mode === "login" ? (
                        <div className="auth-footer-alternate">
                            <span>New to DocuMind? </span>
                            <button
                                type="button"
                                className="auth-link-btn"
                                onClick={() => { setMode("register"); setLocalError(""); }}
                            >
                                Create an account
                            </button>
                        </div>
                    ) : (
                        <div className="auth-footer-alternate">
                            <span>Already have an account? </span>
                            <button
                                type="button"
                                className="auth-link-btn"
                                onClick={() => { setMode("login"); setLocalError(""); }}
                            >
                                Sign in
                            </button>
                        </div>
                    )}

                    <div className="auth-demo-hint">
                        <button type="button" className="demo-fill-btn" onClick={fillDemoUser}>
                            <span>Fill example credentials</span>
                        </button>
                    </div>
                </main>
            </div>
        </div>
    );
}
