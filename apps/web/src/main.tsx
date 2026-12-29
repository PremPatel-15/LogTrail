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
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

async function call(
    path: string,
    body?: object,
    method = body ? "POST" : "GET",
) {
    const { data } = await sb.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Your session has expired. Please sign in again.");
    if (!env.VITE_API_URL) throw new Error("API URL is not configured. Please contact the administrator.");

    const r = await fetch(env.VITE_API_URL + path, {
        method,
        headers: {
            authorization: `Bearer ${token}`,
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
        return <section className="panel empty-state" role="alert"><h2>We could not load this report</h2><p>Please check your connection and try again. Your saved trips have not been changed.</p><button onClick={() => location.reload()}>Try again</button></section>;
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
        const hasTrips = data.rows.length > 0;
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

                {!hasTrips && <section className="panel empty-state"><h2>Your logbook is ready</h2><p>No journeys have been recorded for {f.month} yet. Add the first trip to start building this month’s logbook.</p><p className="muted">Use the Add trip page to record the first journey.</p></section>}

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
    const [signedIn, setSignedIn] = useState(false);
    const [authChecking, setAuthChecking] = useState(true);
    const [page, setPage] = useState("dashboard");
    const [note, setNote] = useState({ text: "", bad: false });

    const [listsStatus, setListsStatus] = useState<"loading" | "ready" | "error">("loading");
    const [lists, setLists] = useState<any>({
        vehicles: [],
        employees: [],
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
        setListsStatus("loading");
        try {
            const [vehicles, employees, destinations] = await Promise.all(
                ["vehicles", "employees", "destinations"].map((n) => call("/api/" + n)),
            );
            setLists({ vehicles, employees, destinations });
            setListsStatus("ready");
        } catch (error) {
            setListsStatus("error");
            throw error;
        }
    };

    useEffect(() => {
        let live = true;
        const restore = async () => {
            try {
                const { data } = await sb.auth.getSession();
                if (!data.session) { if (live) { setPerms(undefined); setSignedIn(false); } return; }
                const current = await call("/api/me");
                if (live) { setPerms(current); setSignedIn(true); }
            } catch (error) {
                await sb.auth.signOut();
                if (live) { setPerms(undefined); setSignedIn(false); setNote({ text: (error as Error).message || "Please sign in again.", bad: true }); }
            } finally { if (live) setAuthChecking(false); }
        };
        restore();
        const { data: listener } = sb.auth.onAuthStateChange((_event, session) => {
            if (!session) { setPerms(undefined); setSignedIn(false); }
        });
        return () => { live = false; listener.subscription.unsubscribe(); };
    }, []);

    useEffect(() => {
        if (perms?.length) safe(load);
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

    if (authChecking) return <main className="login" aria-live="polite"><h1>LogTrail</h1><p className="muted">Restoring your secure session…</p><div className="skeleton" /></main>;

    if (!signedIn) {
        return (
            <form
                className="login"
                onSubmit={(e) => {
                    const v = values(e);

                    safe(async () => {
                        const { error } = await sb.auth.signInWithPassword({
                            email: v.email,
                            password: v.password,
                        });

                        if (error) throw error;

                        setPerms(await call("/api/me"));
                        setSignedIn(true);
                    });
                }}
            >
                <h1>LogTrail</h1>
                <p className="muted">Office vehicle logbook</p>

                <div className="grid">
                    <Field text="Email" name="email" type="email" />
                    <Field text="Password" name="password" type="password" />

                    <button disabled={busy}>
                        {busy ? "Signing in…" : "Sign in"}
                    </button>
                </div>

                {message}
            </form>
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

    if (signedIn && perms && perms.length === 0) {
        return <main className="login"><h1>Access not configured</h1><p className="muted">Your account is signed in, but no LogTrail permissions have been assigned. Ask the administrator to assign an appropriate role.</p><button onClick={async () => { await sb.auth.signOut(); setSignedIn(false); setPerms(undefined); }}>Sign out</button></main>;
    }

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
                        canExport={(perms ?? []).includes("reports.export")}
                    />
                )}

                {page === "history" && (
                    <History
                        call={call}
                        lists={lists}
                        perms={perms ?? []}
                        safe={safe}
                        say={say}
                    />
                )}

                {page === "dashboard" && (
                    <button onClick={() => go("add")}>Add trip</button>
                )}

                {page === "add" && listsStatus === "ready" && (!active("vehicles").length || !active("employees").length || !active("destinations").length) && <section className="panel empty-state"><h2>Complete the setup first</h2><p>Before recording a journey, add at least one active vehicle, employee and destination.</p><p>{!active("vehicles").length && <button onClick={() => go("vehicles")}>Set up vehicles</button>} {!active("employees").length && <button onClick={() => go("employees")}>Set up employees</button>} {!active("destinations").length && <button onClick={() => go("destinations")}>Set up destinations</button>}</p></section>}

                {page === "add" && listsStatus === "error" && <section className="panel empty-state" role="alert"><h2>Setup data could not be loaded</h2><p>Retry loading vehicles, employees and destinations before recording a trip.</p><button onClick={() => safe(load)}>Try again</button></section>}
                {page === "add" && listsStatus === "ready" && active("vehicles").length > 0 && active("employees").length > 0 && active("destinations").length > 0 && (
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
                            defaultValue={new Date().toLocaleDateString("en-CA")}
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

                {master && listsStatus === "loading" && <section className="panel" aria-live="polite"><p>Loading {page}…</p><div className="skeleton" /></section>}
                {master && listsStatus === "error" && <section className="panel empty-state" role="alert"><h2>Could not load {page}</h2><p>Please check your connection and retry. No saved records have been changed.</p><button onClick={() => safe(load)}>Try again</button></section>}
                {master && listsStatus === "ready" && (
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

                        {lists[page].length > 0 ? <div className="scroll">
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
                        </div> : <section className="panel empty-state"><h2>No {page} added yet</h2><p>{(perms ?? []).includes(page + ".manage") ? "Add the first item using the form above." : "Ask an administrator to add this information before recording trips."}</p></section>}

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
                            setSignedIn(false);
                        }}
                    />
                )}
            </main>
        </div>
    );
}

createRoot(document.getElementById("root")!).render(<App />);
