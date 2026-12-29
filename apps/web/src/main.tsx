import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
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

import "./style.css";
import { Field, Pick, Settings, ask, label } from "./ui";
import History from "./History";

const env = import.meta.env;

const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
});

async function call(
    path: string,
    body?: object,
    method = body ? "POST" : "GET",
) {
    const { data } = await sb.auth.getSession();

    const r = await fetch(env.VITE_API_URL + path, {
        method,
        headers: {
            authorization: `Bearer ${data.session?.access_token}`,
            "content-type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
    });

    if (!r.ok) {
        let errorMessage = "Request failed";

        try {
            const errorData = await r.json();
            errorMessage = errorData.error || errorMessage;
        } catch {
            errorMessage = r.statusText || errorMessage;
        }

        throw new Error(errorMessage);
    }

    return path.includes("/export") ? r.blob() : r.json();
}

const values = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    return Object.fromEntries(new FormData(e.currentTarget)) as Record<
        string,
        string
    >;
};

const thisMonth = () => new Date().toLocaleDateString("en-CA").slice(0, 7);

const dmy = (d: string) => d.split("-").reverse().join("-");

function Table({ head, rows }: { head: string[]; rows: any[][] }) {
    if (!rows.length) {
        return (
            <p className="panel">
                No trips found. Change the filters or add a trip.
            </p>
        );
    }

    return (
        <div className="scroll">
            <table className="cards">
                <thead>
                    <tr>
                        {head.map((h) => (
                            <th key={h}>{h}</th>
                        ))}
                    </tr>
                </thead>

                <tbody>
                    {rows.map((r, i) => (
                        <tr key={i}>
                            {r.map((c, j) => (
                                <td
                                    key={j}
                                    data-label={head[j]}
                                    className={j > 4 && j < 8 ? "num" : ""}
                                >
                                    {j === 0 ? dmy(c) : c}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// Dashboard, history and monthly logbook share one server report.
function Report({
    mode,
    lists,
    safe,
    canExport,
}: {
    mode: string;
    lists: any;
    safe: any;
    canExport: boolean;
}) {
    const [f, setF] = useState({
        month: thisMonth(),
        employeeId: "",
        vehicleId: "",
    });

    const [data, setData] = useState<any>();
    const [search, setSearch] = useState("");
    const [newest, setNewest] = useState(true);
    const [page, setPage] = useState(0);

    const query = new URLSearchParams(
        Object.entries(f).filter((x) => x[1]),
    ).toString();

    useEffect(() => {
        let live = true;

        setData(undefined);
        setPage(0);

        safe(async () => {
            try {
                const d = await call("/api/reports/monthly?" + query);

                if (live) setData(d);
            } catch (e) {
                if (live) setData(null);
                throw e;
            }
        });

        return () => {
            live = false;
        };
    }, [query]);

    const set = (k: string) => (e: any) => {
        const value = e.target.value;

        if (value === undefined) return;
        if (k === "month" && !value) return;

        setF((previous) => ({
            ...previous,
            [k]: value,
        }));
    };

    if (data === undefined) return <p>Loading trips…</p>;

    if (data === null) {
        return <button onClick={() => location.reload()}>Reload</button>;
    }

    let rows: any[][] = data.rows;

    if (mode === "history") {
        rows = rows.filter((r) =>
            r.join(" ").toLowerCase().includes(search.toLowerCase()),
        );

        if (newest) rows = [...rows].reverse();
    }

    const download = (x: string) =>
        safe(async () => {
            const blob = await call(
                `/api/reports/monthly/export?${query}&format=${x}`,
            );

            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");

            a.href = url;
            a.download = `Vehicle-Logbook-${f.month}.${x}`;
            a.click();

            URL.revokeObjectURL(url);
        });

    if (mode === "dashboard") {
        return (
            <>
                <div className="panel facts">
                    {[
                        ["Kilometres this month", data.total],
                        ["Trips this month", data.rows.length],
                        [
                            "Active vehicles",
                            lists.vehicles.filter((x: any) => x.is_active)
                                .length,
                        ],
                        [
                            "Active employees",
                            lists.employees.filter((x: any) => x.is_active)
                                .length,
                        ],
                    ].map(([k, v]) => (
                        <div key={String(k)}>
                            {k}
                            <strong>{v}</strong>
                        </div>
                    ))}
                </div>

                <h2>Distance by vehicle</h2>

                <div className="panel facts">
                    {data.rows.length
                        ? Object.entries(
                              data.rows.reduce(
                                  (a: any, r: any) => ({
                                      ...a,
                                      [r[2]]: (a[r[2]] ?? 0) + r[7],
                                  }),
                                  {},
                              ),
                          ).map(([v, k]: any) => (
                              <div key={v}>
                                  {v}
                                  <strong>{Math.round(k * 10) / 10} KM</strong>
                              </div>
                          ))
                        : "No trips this month."}
                </div>

                <h2>Recent trips</h2>

                <Table head={data.head} rows={data.rows.slice(-5).reverse()} />
            </>
        );
    }

    const shown =
        mode === "history" ? rows.slice(page * 20, page * 20 + 20) : rows;

    return (
        <>
            <div className="panel grid noprint">
                <Field
                    text="Month"
                    type="month"
                    value={f.month}
                    onChange={set("month")}
                />

                <Pick
                    text="Vehicle"
                    all="All vehicles"
                    list={lists.vehicles}
                    value={f.vehicleId}
                    onChange={set("vehicleId")}
                />

                <Pick
                    text="Employee"
                    all="All employees"
                    list={lists.employees}
                    value={f.employeeId}
                    onChange={set("employeeId")}
                />

                {mode === "history" && (
                    <Field
                        text="Search"
                        required={false}
                        value={search}
                        onChange={(e: any) => {
                            setSearch(e.target.value);
                            setPage(0);
                        }}
                    />
                )}
            </div>

            {mode === "history" ? (
                <p>
                    <button
                        className="plain"
                        onClick={() => setNewest(!newest)}
                    >
                        {newest ? "Newest first" : "Oldest first"}
                    </button>{" "}
                    <button
                        className="plain"
                        disabled={!page}
                        onClick={() => setPage(page - 1)}
                    >
                        Previous
                    </button>{" "}
                    <button
                        className="plain"
                        disabled={(page + 1) * 20 >= rows.length}
                        onClick={() => setPage(page + 1)}
                    >
                        Next
                    </button>
                </p>
            ) : (
                <>
                    <p>
                        <b>
                            Month {f.month.split("-").reverse().join("-")}:{" "}
                            {data.rows.length} trips, {data.total} KM
                        </b>

                        {[f.vehicleId, f.employeeId]
                            .filter(Boolean)
                            .map((id) => (
                                <span key={id}>
                                    ,{" "}
                                    {label(
                                        [
                                            ...lists.vehicles,
                                            ...lists.employees,
                                        ].find((x: any) => x.id === id),
                                    )}
                                </span>
                            ))}
                    </p>

                    <p className="noprint">
                        <button onClick={() => print()}>Print</button>{" "}
                        {canExport &&
                            ["xlsx", "pdf"].map((x) => (
                                <button
                                    className="plain"
                                    key={x}
                                    onClick={() => download(x)}
                                >
                                    Download {x === "pdf" ? "PDF" : "Excel"}
                                </button>
                            ))}
                    </p>
                </>
            )}

            <Table head={data.head} rows={shown} />
        </>
    );
}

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
    ["employees", "Employees", Users, "People who travel"],
    ["destinations", "Destinations", MapPin, "Places offered in the trip form"],
    ["settings", "Settings", SettingsIcon, "Your session"],
];

function App() {
    const [perms, setPerms] = useState<string[]>();
    const [page, setPage] = useState("dashboard");
    const [note, setNote] = useState({ text: "", bad: false });

    const [lists, setLists] = useState<any>({
        vehicles: [],
        employees: [],
        destinations: [],
    });

    const [menu, setMenu] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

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
        const [vehicles, employees, destinations] = await Promise.all(
            ["vehicles", "employees", "destinations"].map((n) =>
                call("/api/" + n),
            ),
        );

        setLists({ vehicles, employees, destinations });
    };

    useEffect(() => {
        if (perms) safe(load);
    }, [perms]);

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

    if (!perms) {
        return (
            <div className="auth-page">
                <section className="auth-brand" aria-label="LogTrail">
                    <div className="auth-brand-inner">
                        <div className="auth-wordmark">
                            <span className="auth-mark" aria-hidden="true">L</span>
                            <span>LogTrail</span>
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
                        <span className="auth-mark" aria-hidden="true">L</span>
                        <span>LogTrail</span>
                    </div>
                    <div className="auth-card">
                        <div className="auth-heading">
                            <span className="auth-eyebrow">WELCOME BACK</span>
                            <h2>Sign in to LogTrail</h2>
                            <p>Enter your work account details to continue.</p>
                        </div>
                        <form
                            className="auth-form"
                            onSubmit={(e) => {
                                const v = values(e);
                                safe(async () => {
                                    const { error } = await sb.auth.signInWithPassword({
                                        email: v.email,
                                        password: v.password,
                                    });
                                    if (error) throw error;
                                    setPerms(await call("/api/me"));
                                });
                            }}
                        >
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
                            {note.bad && note.text && <p className="auth-error" role="alert">{note.text}</p>}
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

    const master = ["vehicles", "employees", "destinations"].includes(page);

    const key =
        page === "vehicles"
            ? "registration_number"
            : page === "employees"
              ? "full_name"
              : "name";

    return (
        <div className="shell">
            <nav className={menu ? "open" : ""}>
                <b>LogTrail</b>

                <button
                    className="menu"
                    aria-expanded={menu}
                    onClick={() => setMenu(!menu)}
                >
                    Menu
                </button>

                {pages.map(([id, text, Icon]) => (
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
                        mode={page}
                        lists={lists}
                        safe={safe}
                        canExport={perms.includes("reports.export")}
                    />
                )}

                {page === "history" && (
                    <History
                        call={call}
                        lists={lists}
                        perms={perms}
                        safe={safe}
                        say={say}
                    />
                )}

                {page === "dashboard" && (
                    <button onClick={() => go("add")}>Add trip</button>
                )}

                {page === "add" && (
                    <form
                        className="panel grid"
                        onInput={(e) => {
                            const d = new FormData(e.currentTarget);
                            const a = d.get("starting_km");
                            const b = d.get("ending_km");

                            const end = e.currentTarget.elements.namedItem(
                                "ending_km",
                            ) as HTMLInputElement;

                            end.setCustomValidity(
                                a && b && +b < +a
                                    ? "Ending KM is below starting KM"
                                    : "",
                            );

                            setDirty(true);

                            setKm(
                                a && b
                                    ? Math.round((+b - +a) * 10) / 10
                                    : undefined,
                            );
                        }}
                        onSubmit={(e) => {
                            const v = values(e);
                            const form = e.currentTarget;

                            safe(async () => {
                                const t = await call("/api/trips", {
                                    ...v,
                                    starting_km: +v.starting_km,
                                    ending_km: +v.ending_km,
                                });

                                form.reset();
                                setDirty(false);
                                setKm(undefined);
                                say(`Trip saved: ${t.total_km} KM`);
                            });
                        }}
                    >
                        <Field
                            text="Travel date"
                            name="travel_date"
                            type="date"
                        />

                        <Pick
                            text="Vehicle"
                            name="vehicle_id"
                            list={active("vehicles")}
                        />

                        <Pick
                            text="Traveller"
                            name="employee_id"
                            list={active("employees")}
                        />

                        <Field
                            text="Starting location"
                            name="starting_location"
                        />

                        <Pick
                            text="Destination"
                            name="destination_id"
                            list={active("destinations")}
                        />

                        <Field
                            text="Destination details (required for Other)"
                            name="destination_details"
                            required={false}
                        />

                        <Field
                            text="Starting odometer (KM)"
                            name="starting_km"
                            type="number"
                            min="0"
                            step="0.1"
                        />

                        <Field
                            text="Ending odometer (KM)"
                            name="ending_km"
                            type="number"
                            min="0"
                            step="0.1"
                        />

                        <Field
                            text="Total KM (calculated)"
                            readOnly
                            required={false}
                            value={km ?? ""}
                        />

                        <Field text="Journey purpose" name="reason" />

                        <button disabled={busy}>
                            {busy ? "Saving…" : "Save trip"}
                        </button>
                    </form>
                )}

                {master && (
                    <>
                        {perms.includes(page + ".manage") && (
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
                            <table>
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
                                            <td>{x[key]}</td>

                                            <td>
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

                                            <td>
                                                {perms.includes(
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

                {page === "settings" && (
                    <Settings
                        sb={sb}
                        perms={perms}
                        safe={safe}
                        say={say}
                        signOut={async () => {
                            await sb.auth.signOut();
                            setPerms(undefined);
                            setPage("dashboard");
                        }}
                    />
                )}
            </main>
        </div>
    );
}

createRoot(document.getElementById("root")!).render(<App />);
