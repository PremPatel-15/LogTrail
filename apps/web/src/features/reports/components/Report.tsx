import { useEffect, useState } from "react";
import { Field, Pick, label } from "../../../shared/components/ui";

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
                                    className={j > 5 && j < 9 ? "num" : ""}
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

function TrendChart({ rows }: { rows: any[][] }) {
    const totals = new Map<string, number>();
    rows.forEach((row) => totals.set(String(row[0]), (totals.get(String(row[0])) ?? 0) + Number(row[8] ?? 0)));
    const entries = [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
    if (!entries.length) return <section className="panel trend-panel"><div className="trend-heading"><h2>Distance trend</h2><span>Daily kilometres</span></div><p className="muted">Your distance trend will appear after the first trip is recorded.</p></section>;
    const values = entries.map(([, value]) => value);
    const max = Math.max(...values, 1);
    const points = values.map((value, index) => ({ x: 8 + (index / Math.max(values.length - 1, 1)) * 584, y: 132 - (value / max) * 112 }));
    const path = points.map((point, index) => (index ? "L" : "M") + point.x + " " + point.y).join(" ");
    return <section className="panel trend-panel">
        <div className="trend-heading"><h2>Distance trend</h2><span>Daily kilometres · {entries.length} travel days</span></div>
        <svg className="trend-chart" viewBox="0 0 600 150" role="img" aria-label="Line chart showing daily kilometres travelled">
            <defs><linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#171717" stopOpacity=".13"/><stop offset="100%" stopColor="#171717" stopOpacity="0"/></linearGradient></defs>
            {[20,60,100,140].map((y) => <line key={y} className="trend-grid" x1="8" x2="592" y1={y} y2={y}/>)}
            <path className="trend-area" d={path + " L 592 142 L 8 142 Z"}/>
            <path className="trend-line" d={path}/>
            {points.map((point,index)=><circle key={index} className="trend-dot" cx={point.x} cy={point.y} r="3.5"><title>{entries[index][0]}: {values[index]} KM</title></circle>)}
        </svg>
        <div className="trend-labels"><span>{entries[0][0]}</span><span>{entries[entries.length-1][0]}</span></div>
    </section>;
}

// Dashboard, history and monthly logbook share one server report.
export default function Report({
    mode,
    lists,
    safe,
    canExport,
    call,
    refreshKey,
    onAddTrip,
}: {
    mode: string;
    onAddTrip: () => void;
    lists: any;
    safe: any;
    canExport: boolean;
    call: (path: string, body?: object, method?: string) => Promise<any>;
    refreshKey: number;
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
    const [retry, setRetry] = useState(0);

    const query = JSON.stringify(
        Object.fromEntries(Object.entries(f).filter((x) => x[1])),
    );

    useEffect(() => {
        let live = true;

        setPage(0);

        safe(async () => {
            try {
                const d = await call("/api/reports/monthly/search", JSON.parse(query));

                if (live) setData(d);
            } catch (e) {
                if (live) setData(null);
                throw e;
            }
        });

        return () => {
            live = false;
        };
    }, [query, retry, refreshKey]);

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
        return (
            <div className="dashboard-actions">
                <button type="button" onClick={() => setRetry((value) => value + 1)}>Retry loading trips</button>
                {mode === "dashboard" && <button type="button" onClick={onAddTrip}>Add trip</button>}
            </div>
        );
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
                "/api/reports/monthly/export",
                { ...JSON.parse(query), format: x },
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
                <div className="dashboard-actions">
                    <button type="button" onClick={onAddTrip}>Add trip</button>
                </div>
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

                <TrendChart rows={data.rows} />

                <h2>Distance by vehicle</h2>

                <div className="panel facts">
                    {data.rows.length
                        ? Object.entries(
                              data.rows.reduce(
                                  (a: any, r: any) => ({
                                      ...a,
                                      [r[3]]: (a[r[3]] ?? 0) + r[8],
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

