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

import "./styles/global.css";
import "./features/auth/styles/auth.css";
import { Field, Pick, Settings, ask, label } from "./shared/components/ui";
import TripHistory from "./features/trips/components/TripHistory";
import Report from "./features/reports/components/Report";
import SignIn from "./features/auth/components/SignIn";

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
            <SignIn
                busy={busy}
                error={note.bad ? note.text : ""}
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
            />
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
                        call={call}
                        mode={page}
                        lists={lists}
                        safe={safe}
                        canExport={perms.includes("reports.export")}
                    />
                )}

                {page === "history" && (
                    <TripHistory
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
