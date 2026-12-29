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
export default function Report({
    mode,
    lists,
    safe,
    canExport,
    call,
    onAddTrip,
}: {
    mode: string;
    lists: any;
    safe: any;
    canExport: boolean;
    call: (path: string, body?: object, method?: string) => Promise<any>;
    onAddTrip: () => void;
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
    }, [query, retry]);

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
            <div className="dashboard-actions" aria-label="Dashboard actions">
                <button type="button" onClick={() => setRetry((value) => value + 1)}>
                    Retry loading trips
                </button>
                <button type="button" onClick={onAddTrip}>
                    Add trip
                </button>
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

                <div className="dashboard-actions" aria-label="Dashboard actions">
                    <button type="button" onClick={onAddTrip}>Add trip</button>
                </div>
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

