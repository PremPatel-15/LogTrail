import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@supabase/supabase-js";

import {
    LayoutDashboard,
    Plus,
    History as HistoryIcon,
    BookOpen,
    Truck,
    Users,
    MapPin,
    Settings as SettingsIcon,
} from "lucide-react";

import "../styles/global.css";
import "../features/auth/styles/auth.css";
import { Field, Pick, Settings, ask, label } from "../shared/components/ui";
import TripHistory from "../features/trips/components/TripHistory";
import Report from "../features/reports/components/Report";
import SignIn from "../features/auth/components/SignIn";
import AuthRecovery from "../features/auth/components/AuthRecovery";
import TripForm from "../features/trips/components/TripForm";
import AccessControl from "../features/access/components/AccessControl";

const env = import.meta.env;

const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

const responseCache = new Map<string, { expiresAt: number; value: any }>();
const pendingReads = new Map<string, Promise<any>>();

function invalidateApiCache(userId?: string) {
    if (!userId) {
        responseCache.clear();
        pendingReads.clear();
        return;
    }
    for (const key of responseCache.keys()) if (key.startsWith(userId + ":")) responseCache.delete(key);
    for (const key of pendingReads.keys()) if (key.startsWith(userId + ":")) pendingReads.delete(key);
}

function cacheDuration(path: string) {
    if (["/api/vehicles", "/api/employees", "/api/seniors", "/api/destinations"].includes(path)) return 5 * 60_000;
    if (["/api/trips/search", "/api/reports/monthly/search"].includes(path)) return 30_000;
    return 0;
}

async function call(path: string, body?: object, method = body ? "POST" : "GET") {
    const { data } = await sb.auth.getSession();
    const userId = data.session?.user.id;
    const verb = method.toUpperCase();
    const readOnlyPost = verb === "POST" && [
        "/api/trips/search",
        "/api/reports/monthly/search",
        "/api/reports/monthly/export",
    ].includes(path);
    const cacheablePost = verb === "POST" && [
        "/api/trips/search",
        "/api/reports/monthly/search",
    ].includes(path);
    const ttl = (verb === "GET" || cacheablePost) ? cacheDuration(path) : 0;
    // Include method and body so different POST searches never share cached results.
    const cacheKey = userId ? `${userId}:${verb}:${path}:${body ? JSON.stringify(body) : ""}` : "";

    if (ttl && cacheKey) {
        const cached = responseCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) return cached.value;
        const pending = pendingReads.get(cacheKey);
        if (pending) return pending;
    }

    const request = (async () => {
        const r = await fetch(env.VITE_API_URL + path, {
            method: verb,
            headers: {
                authorization: `Bearer ${data.session?.access_token}`,
                "content-type": "application/json",
            },
            body: body ? JSON.stringify(body) : undefined,
        });
        if (!r.ok) {
            const requestId = r.headers.get("x-request-id");
            let errorMessage = r.statusText || "Request failed";
            const responseText = await r.text();
            try {
                const errorData = JSON.parse(responseText);
                errorMessage = errorData.error || errorData.message || errorMessage;
            } catch {
                if (responseText.trim()) errorMessage = responseText.replace(/\s+/g, " ").slice(0, 180);
            }
            throw new Error(`API ${r.status}: ${errorMessage}${requestId ? ` (request ID: ${requestId})` : ""}`);
        }

        const value = path.includes("/export") ? await r.blob() : await r.json();
        if (ttl && cacheKey) responseCache.set(cacheKey, { value, expiresAt: Date.now() + ttl });
        else if (verb !== "GET" && !readOnlyPost) invalidateApiCache(userId);
        return value;
    })();

    if (ttl && cacheKey) pendingReads.set(cacheKey, request);
    try {
        return await request;
    } finally {
        if (cacheKey && pendingReads.get(cacheKey) === request) pendingReads.delete(cacheKey);
    }
}
const values = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    return Object.fromEntries(new FormData(e.currentTarget)) as Record<
        string,
        string
    >;
};


const pages: [string, string, any, string][] = [
    ["dashboard", "Dashboard", LayoutDashboard, "This month at a glance"],
    ["add", "Add trip", Plus, "Record one journey"],
    ["history", "Trip history", HistoryIcon, "Find saved trips"],
    [
        "monthly",
        "Monthly logbook",
        BookOpen,
        "Review, print and export a month",
    ],
    ["vehicles", "Vehicles", Truck, "Office vehicles"],
    ["employees", "Employees", Users, "People who drive"],
    ["seniors", "Seniors", Users, "People who accompany drivers"],
    ["destinations", "Destinations", MapPin, "Places offered in the trip form"],
    ["settings", "Settings", SettingsIcon, "Your session"],
    ["access", "Access control", Users, "Manage users, roles and permissions"],
];

function App() {
    const [perms, setPerms] = useState<string[]>();
    const [userId, setUserId] = useState<string>();
    const [authChecking, setAuthChecking] = useState(true);
    const [authError, setAuthError] = useState("");
    const [authRetry, setAuthRetry] = useState(0);
    const [authScreen, setAuthScreen] = useState<"signin" | "forgot" | "recovery">("signin");
    const [page, setPage] = useState("dashboard");
    const [refreshKey, setRefreshKey] = useState(0);
    const [note, setNote] = useState({ text: "", bad: false });

    const [lists, setLists] = useState<any>({
        vehicles: [],
        employees: [],
        seniors: [],
        destinations: [],
    });

    const [menu, setMenu] = useState(false);

    useEffect(() => {
        if (!note.text || note.bad) return;

        const t = setTimeout(() => setNote({ text: "", bad: false }), 4000);

        return () => clearTimeout(t);
    }, [note]);

    const [busy, setBusy] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [km, setKm] = useState<number>();

    const safe = async (f: () => Promise<unknown>) => {
        setNote({ text: "", bad: false });
        setBusy(true);

        try {
            await f();
        } catch (e) {
            setNote({
                text: (e as Error).message,
                bad: true,
            });
        } finally {
            setBusy(false);
        }
    };

    const say = (text: string) => setNote({ text, bad: false });

    const load = async () => {
        const [vehicles, employees, seniors, destinations] = await Promise.all(
            ["vehicles", "employees", "seniors", "destinations"].map((n) =>
                call("/api/" + n),
            ),
        );

        setLists({ vehicles, employees, seniors, destinations });
    };

    useEffect(() => {
        if (perms?.length) safe(load);
    }, [perms]);

    // Realtime sends only a generic invalidation signal, never row contents.
    // All refreshed data still comes from the authenticated API.
    useEffect(() => {
        if (!userId) return;
        const channel = sb
            .channel("logtrail:refresh")
            .on("broadcast", { event: "refresh" }, () => {
                invalidateApiCache();
                setRefreshKey((value) => value + 1);
                if (perms?.length) {
                    void load().catch((error) => setNote({ text: (error as Error).message, bad: true }));
                    void call("/api/me").then(setPerms).catch(() => setPerms([]));
                }
            })
            .subscribe();
        return () => { void sb.removeChannel(channel); };
    }, [userId, perms]);

    // Restore the persisted Supabase session before showing the sign-in page.
    useEffect(() => {
        let live = true;

        const restore = async () => {
            try {
                const { data, error } = await sb.auth.getSession();
                if (error) throw error;

                if (data.session) {
                    const currentPermissions = await call("/api/me");
                    if (live) {
                        setUserId(data.session.user.id);
                        setPerms(currentPermissions);
                        setAuthError("");
                    }
                } else if (live) {
                    setUserId(undefined);
                    setPerms(undefined);
                }
            } catch (error) {
                // A failed API/profile request is not proof that the Supabase
                // session is invalid. Keep the persisted session and let the
                // user retry instead of silently signing them out.
                if (live) {
                    setAuthError((error as Error).message || "Unable to restore account access.");
                }
            } finally {
                if (live) setAuthChecking(false);
            }
        };

        void restore();
        const { data: authListener } = sb.auth.onAuthStateChange((event, session) => {
            if (event === "PASSWORD_RECOVERY") setAuthScreen("recovery");
            invalidateApiCache();
            if (!session) {
                setAuthScreen("signin");
                setUserId(undefined);
                setPerms(undefined);
                setPage("dashboard");
            }
        });

        return () => {
            live = false;
            authListener.subscription.unsubscribe();
        };
    }, [authRetry]);

    useEffect(() => {
        const warn = (e: Event) => {
            if (dirty) e.preventDefault();
        };

        addEventListener("beforeunload", warn);

        return () => removeEventListener("beforeunload", warn);
    }, [dirty]);

    const message = (
        <p role="status" className={note.bad ? "error" : "ok"}>
            {note.text}
        </p>
    );

    if (authChecking) {
        return (
            <main className="auth-main" aria-live="polite">
                <section className="auth-card auth-loading" role="status" aria-label="Restoring secure session">
                    <MapPin className="auth-loading-pin" size={64} strokeWidth={1.8} aria-hidden="true" />
                    <p className="muted">Restoring your secure session…</p>
                </section>
            </main>
        );
    }

    if (authScreen === "recovery") {
        const finishRecovery = async () => {
            await sb.auth.signOut({ scope: "local" });
            setPerms(undefined);
            setUserId(undefined);
            setAuthScreen("signin");
        };
        return <AuthRecovery mode="update" supabase={sb} onBack={finishRecovery} onComplete={finishRecovery} />;
    }

    if (authScreen === "forgot") {
        return <AuthRecovery mode="request" supabase={sb} onBack={() => setAuthScreen("signin")} onComplete={() => setAuthScreen("signin")} />;
    }

    if (authError && !perms) {
        return (
            <main className="auth-main" aria-live="polite">
                <section className="auth-card">
                    <h1>Session is still saved</h1>
                    <p role="alert" className="error">{authError}</p>
                    <p className="muted">LogTrail could not load your account permissions. Your sign-in session has not been cleared.</p>
                    <button type="button" onClick={() => { setAuthChecking(true); setAuthError(""); setAuthRetry((value) => value + 1); }}>Try again</button>
                    <button type="button" className="plain" onClick={async () => { await sb.auth.signOut(); setUserId(undefined); setPerms(undefined); setAuthError(""); }}>Sign out</button>
                </section>
            </main>
        );
    }

    if (!perms) {
        return (
            <SignIn
                busy={busy}
                error={note.bad ? note.text : ""}
                onForgotPassword={() => setAuthScreen("forgot")}
                onSubmit={(e) => {
                    const v = values(e);
                    safe(async () => {
                        const { data, error } = await sb.auth.signInWithPassword({
                            email: v.email,
                            password: v.password,
                        });
                        if (error) throw error;
                        if (!data.session) throw new Error("Unable to establish a secure session.");
                        setUserId(data.session.user.id);
                        setPerms(await call("/api/me"));
                        setAuthError("");
                    });
                }}
            />
        );
    }


    if (perms.length === 0) {
        return (
            <main className="auth-main">
                <section className="auth-card">
                    <h1>Access not configured</h1>
                    <p className="muted">Your account is signed in, but no LogTrail permissions have been assigned. Ask the administrator to assign an appropriate role.</p>
                    <button onClick={async () => {
                        await sb.auth.signOut();
                        setUserId(undefined);
                        setPerms(undefined);
                    }}>Sign out</button>
                </section>
            </main>
        );
    }

    const go = async (p: string) => {
        setMenu(false);

        if (dirty && !(await ask("Discard the unsaved trip?"))) return;

        setDirty(false);
        setKm(undefined);
        say("");
        setPage(p);
    };

    const [, title, , about] = pages.find((p) => p[0] === page)!;

    const active = (n: string) => lists[n].filter((x: any) => x.is_active);

    const master = ["vehicles", "employees", "seniors", "destinations"].includes(page);

    const key =
        page === "vehicles"
            ? "registration_number"
            : page === "employees" || page === "seniors"
              ? "full_name"
              : "name";

    return (
        <div className="shell">
            <nav id="primary-navigation" aria-label="Primary navigation" className={menu ? "open" : ""}>
                <a className="brand-lockup" href="/" aria-label="LogTrail home"><img src="/brand/primary-logo.svg" alt="LogTrail" width="2834" height="970" fetchPriority="high" /></a>

                <button
                    className="menu"
                    type="button"
                    aria-label={menu ? "Close navigation menu" : "Open navigation menu"}
                    aria-controls="primary-navigation"
                    aria-expanded={menu}
                    onClick={() => setMenu(!menu)}
                >
                    Menu
                </button>

                {pages.filter(([id]) => id !== "access" || (perms ?? []).includes("users.manage")).map(([id, text, Icon]) => (
                    <button
                        key={id}
                        aria-current={id === page ? "page" : undefined}
                        onClick={() => go(id)}
                    >
                        <Icon size={18} />
                        {text}
                    </button>
                ))}
            </nav>

            <main>
                <h1>{title}</h1>
                <p className="muted">{about}</p>

                {message}

                {["dashboard", "monthly"].includes(page) && (
                    <Report
                        key={page}
                        call={call}
                        refreshKey={refreshKey}
                        mode={page}
                        lists={lists}
                        safe={safe}
                        canExport={(perms ?? []).includes("reports.export")}
                        onAddTrip={() => go("add")}
                    />
                )}

                {page === "history" && (
                    <TripHistory
                        call={call}
                        lists={lists}
                        perms={perms ?? []}
                        userId={userId}
                        refreshKey={refreshKey}
                        safe={safe}
                        say={say}
                    />
                )}



                {page === "add" && (
                    <TripForm busy={busy} active={active} km={km} setDirty={setDirty} setKm={setKm} safe={safe} say={say} call={call} />
                )}

                {master && (
                    <>
                        {(perms ?? []).includes(page + ".manage") && (
                            <form
                                key={page}
                                className="panel grid"
                                onSubmit={(e) => {
                                    const v = values(e);
                                    const form = e.currentTarget;

                                    safe(async () => {
                                        await call("/api/" + page, v);
                                        form.reset();
                                        await load();
                                        say("Saved");
                                    });
                                }}
                            >
                                <Field
                                    text={key
                                        .replace("_", " ")
                                        .replace(/^./, (c) => c.toUpperCase())}
                                    name={key}
                                />

                                <button disabled={busy}>Add</button>
                            </form>
                        )}

                        <div className="scroll">
                            <table className="cards">
                                <thead>
                                    <tr>
                                        <th>Name</th>
                                        <th>Status</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {lists[page].map((x: any) => (
                                        <tr key={x.id}>
                                            <td data-label="Name">{x[key]}</td>

                                            <td data-label="Status">
                                                <span
                                                    className={
                                                        x.is_active
                                                            ? "badge"
                                                            : "badge off"
                                                    }
                                                >
                                                    {x.is_active
                                                        ? "Active"
                                                        : "Inactive"}
                                                </span>
                                            </td>

                                            <td data-label="Action">
                                                {(perms ?? []).includes(
                                                    page + ".manage",
                                                ) && (
                                                    <button
                                                        className="plain"
                                                        onClick={async () => {
                                                            const ok =
                                                                await ask(
                                                                    `${x.is_active ? "Deactivate" : "Activate"} ${x[key]}?`,
                                                                );

                                                            if (!ok) return;

                                                            await safe(
                                                                async () => {
                                                                    await call(
                                                                        `/api/${page}/${x.id}`,
                                                                        {
                                                                            is_active:
                                                                                !x.is_active,
                                                                        },
                                                                        "PATCH",
                                                                    );

                                                                    await load();
                                                                },
                                                            );
                                                        }}
                                                    >
                                                        {x.is_active
                                                            ? "Deactivate"
                                                            : "Activate"}
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {!lists[page].length && (
                            <p>{busy ? "Loading…" : "Nothing added yet."}</p>
                        )}
                    </>
                )}

                {page === "access" && (perms ?? []).includes("users.manage") && <AccessControl call={call} safe={safe} say={say} busy={busy} />}

                {page === "settings" && (
                    <Settings
                        sb={sb}
                        perms={perms ?? []}
                        safe={safe}
                        say={say}
                        signOut={async () => {
                            await sb.auth.signOut();
                            setPerms(undefined);
                            setUserId(undefined);
                            setPage("dashboard");
                        }}
                    />
                )}
            </main>
        </div>
    );
}

export default App;
