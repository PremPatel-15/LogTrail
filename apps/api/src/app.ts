import express, {
    type Request,
    type Response,
    type NextFunction,
} from "express";
import cors from "cors";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import ExcelJS from "exceljs";
import PDF from "pdfkit";
import { trip, tripFields } from "./schema.js";

const url = process.env.SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!url || !serviceKey) {
    throw new Error("Missing Supabase backend environment variables");
}

const db = createClient(url, serviceKey, {
    auth: { persistSession: false },
});

const jwks = createRemoteJWKSet(
    new URL(`${url}/auth/v1/.well-known/jwks.json`),
);

export const app = express();

app.use(
    cors({ origin: process.env.WEB_ORIGIN }),
    express.json({ limit: "20kb" }),
);

class Fail extends Error {
    constructor(
        public status: number,
        message: string,
    ) {
        super(message);
    }
}

const run = async (q: PromiseLike<{ data: any; error: any }>) => {
    const { data, error } = await q;

    if (!error) return data;

    // Log the actual Supabase error in the backend terminal.
    console.error("Supabase database error:", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
    });

    if (error.code === "23505") {
        throw new Fail(409, "Already exists");
    }

    if (error.code === "PGRST116") {
        throw new Fail(403, "User profile or requested record not found");
    }

    if (error.code?.startsWith("23")) {
        throw new Fail(400, "Invalid or inactive value");
    }

    throw new Fail(500, "Request failed");
};

type H = (
    req: Request,
    res: Response,
    user: {
        id: string;
        perms: Set<string>;
    },
) => Promise<unknown>;

// Authentication, account status and permission verification.
const guard =
    (need: string[], h: H) =>
    async (req: Request, res: Response, next: NextFunction) => {
        try {
            let id: string;

            // Verify Supabase JWT.
            try {
                const token =
                    req.headers.authorization?.replace("Bearer ", "") ?? "";

                const { payload } = await jwtVerify(token, jwks, {
                    issuer: `${url}/auth/v1`,
                    audience: "authenticated",
                });

                id = z.string().uuid().parse(payload.sub);
            } catch {
                throw new Fail(401, "Sign in again");
            }

            // Load the user's profile and assigned permissions.
            const p = await run(
                db
                    .from("profiles")
                    .select(
                        "status,user_roles(roles(role_permissions(permission_key)))",
                    )
                    .eq("id", id)
                    .single(),
            );

            if (!p || p.status !== "active") {
                throw new Fail(403, "Account is inactive or unavailable");
            }

            const userRoles = p.user_roles ?? [];

            const perms = new Set<string>(
                userRoles.flatMap((u: any) =>
                    (u.roles?.role_permissions ?? []).map(
                        (r: any) => r.permission_key,
                    ),
                ),
            );

            if (
                need.length &&
                !need.some((permission) => perms.has(permission))
            ) {
                throw new Fail(403, "Not allowed");
            }

            const start = Date.now();

            res.locals.user = id;

            await h(req, res, { id, perms });

            // Audit logging.
            const { error: logError } = await db
                .from("application_logs")
                .insert({
                    user_id: id,
                    action: `${req.method} ${req.route.path}`,
                    status_code: res.statusCode,
                    duration_ms: Date.now() - start,
                });

            if (logError) {
                console.error("Application audit log failed:", logError);
            }
        } catch (error) {
            next(error);
        }
    };

// Current user's permissions.
app.get(
    "/api/me",
    guard([], async (_req, res, user) => {
        res.json([...user.perms]);
    }),
);

// Master data validation schemas.
const masters = {
    vehicles: z.object({
        registration_number: z.string().trim().toUpperCase().min(4).max(20),
    }),

    employees: z.object({
        full_name: z.string().trim().min(1).max(100),
    }),

    destinations: z.object({
        name: z.string().trim().min(1).max(100),
    }),
};

// Master data endpoints.
for (const [name, schema] of Object.entries(masters)) {
    // Dynamic table name: explicitly use the untyped Supabase table interface.
    // This avoids the union-schema insert type error.
    const table = db.from(name as any) as any;

    app.get(
        `/api/${name}`,
        guard(
            ["trips.read", "reports.read", `${name}.manage`],
            async (_req, res) => {
                res.json(await run(table.select("*")));
            },
        ),
    );

    app.post(
        `/api/${name}`,
        guard([`${name}.manage`], async (req, res) => {
            const payload = schema.parse(req.body);

            res.status(201).json(
                await run(table.insert(payload).select().single()),
            );
        }),
    );

    app.patch(
        `/api/${name}/:id`,
        guard([`${name}.manage`], async (req, res) => {
            const id = z.string().uuid().parse(req.params.id);

            const payload = schema
                .partial()
                .extend({
                    is_active: z.boolean().optional(),
                })
                .parse(req.body);

            res.json(
                await run(table.update(payload).eq("id", id).select().single()),
            );
        }),
    );
}

// Create trip.
app.post(
    "/api/trips",
    guard(["trips.create"], async (req, res, user) => {
        const payload = {
            ...trip.parse(req.body),
            entered_by: user.id,
        };

        res.status(201).json(
            await run(
                db.from("vehicle_trips").insert(payload).select().single(),
            ),
        );
    }),
);

// Update trip.
app.patch(
    "/api/trips/:id",
    guard(["trips.update_any", "trips.update_own"], async (req, res, user) => {
        const id = z.string().uuid().parse(req.params.id);

        const old = await run(
            db
                .from("vehicle_trips")
                .select("*")
                .eq("id", id)
                .is("deleted_at", null)
                .maybeSingle(),
        );

        if (
            !old ||
            (!user.perms.has("trips.update_any") && old.entered_by !== user.id)
        ) {
            throw new Fail(404, "Trip not found");
        }

        const merged = trip.parse({
            ...old,
            starting_km: +old.starting_km,
            ending_km: +old.ending_km,
            ...tripFields.partial().parse(req.body),
        });

        res.json(
            await run(
                db
                    .from("vehicle_trips")
                    .update({
                        ...merged,
                        updated_by: user.id,
                        updated_at: new Date().toISOString(),
                    })
                    .eq("id", id)
                    .select()
                    .single(),
            ),
        );
    }),
);

// Read trips.
app.get(
    "/api/trips",
    guard(["trips.read"], async (req, res) => {
        const filters = z
            .object({
                from: z.string().date(),
                to: z.string().date(),
            })
            .parse(req.query);

        if (filters.from > filters.to) {
            throw new Fail(400, "Invalid date range");
        }

        const all: any[] = [];

        for (let offset = 0; ; offset += 500) {
            const page = await run(
                db
                    .from("vehicle_trips")
                    .select("*")
                    .is("deleted_at", null)
                    .gte("travel_date", filters.from)
                    .lte("travel_date", filters.to)
                    .order("travel_date")
                    .order("id")
                    .range(offset, offset + 499),
            );

            all.push(...page);

            if (page.length < 500) break;
        }

        res.json(all);
    }),
);

// Soft-delete trip. Admins may delete any trip; entry users only their own.
app.delete(
    "/api/trips/:id",
    guard(["trips.delete", "trips.delete_own"], async (req, res, user) => {
        const id = z.string().uuid().parse(req.params.id);
        let query = db
            .from("vehicle_trips")
            .update({
                deleted_at: new Date().toISOString(),
                updated_by: user.id,
            })
            .eq("id", id)
            .is("deleted_at", null);

        if (!user.perms.has("trips.delete")) {
            query = query.eq("entered_by", user.id);
        }

        const deleted = await run(query.select().maybeSingle());
        if (!deleted) throw new Fail(404, "Trip not found");
        res.json(deleted);
    }),
);

// Monthly report filters.
const filters = z.object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),

    employeeId: z.string().uuid().optional(),

    vehicleId: z.string().uuid().optional(),

    format: z.enum(["xlsx", "pdf"]).optional(),
});

const head = [
    "Date",
    "Person",
    "Vehicle",
    "From",
    "Destination",
    "Start KM",
    "End KM",
    "Total KM",
    "Reason",
];

async function report(f: z.infer<typeof filters>) {
    const [year, month] = f.month.split("-").map(Number);

    const next = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);

    const all: any[] = [];

    for (let offset = 0; ; offset += 500) {
        let q = db
            .from("vehicle_trips")
            .select(
                "*,employees(full_name),vehicles(registration_number),destinations(name)",
            )
            .gte("travel_date", `${f.month}-01`)
            .lt("travel_date", next)
            .is("deleted_at", null);

        if (f.employeeId) {
            q = q.eq("employee_id", f.employeeId);
        }

        if (f.vehicleId) {
            q = q.eq("vehicle_id", f.vehicleId);
        }

        const page = await run(
            q
                .order("travel_date")
                .order("starting_km")
                .order("id")
                .range(offset, offset + 499),
        );

        all.push(...page);

        if (page.length < 500) break;
    }

    const rows = all.map((t) => [
        t.travel_date,
        t.employees?.full_name ?? "",
        t.vehicles?.registration_number ?? "",
        t.starting_location,
        [t.destinations?.name, t.destination_details]
            .filter(Boolean)
            .join(": "),
        +t.starting_km,
        +t.ending_km,
        +t.total_km,
        t.reason,
    ]);

    return {
        head,
        rows,
        total:
            rows.reduce(
                (sum, row) => sum + Math.round((row[7] as number) * 10),
                0,
            ) / 10,
    };
}

// Monthly report.
app.get(
    "/api/reports/monthly",
    guard(["reports.read"], async (req, res) => {
        res.json(await report(filters.parse(req.query)));
    }),
);

// Monthly report export.
app.get(
    "/api/reports/monthly/export",
    guard(["reports.export"], async (req, res) => {
        const f = filters.parse(req.query);
        const r = await report(f);

        const names = [
            f.employeeId && r.rows[0]?.[1],
            f.vehicleId && r.rows[0]?.[2],
        ]
            .filter(Boolean)
            .join(", ");

        const title = `Vehicle logbook ${f.month} ${names}`;

        res.attachment(`Vehicle-Logbook-${f.month}.${f.format ?? "xlsx"}`);

        if (f.format === "pdf") {
            const doc = new PDF({
                size: "A4",
                layout: "landscape",
                margin: 30,
            });

            doc.pipe(res);

            doc.fontSize(14).text(title).fontSize(8).moveDown();

            const widths = [60, 90, 80, 80, 110, 55, 55, 50, 200];

            const drawLine = (row: any[]) => {
                const height =
                    Math.max(
                        ...row.map((cell, index) =>
                            doc.heightOfString(String(cell), {
                                width: widths[index] - 6,
                            }),
                        ),
                    ) + 6;

                if (doc.y + height > 560) {
                    doc.addPage();

                    if (row !== head) {
                        drawLine(head);
                    }
                }

                const y = doc.y;
                let x = 30;

                row.forEach((cell, index) => {
                    doc.rect(x, y, widths[index], height).stroke("#cccccc");

                    doc.fillColor("black").text(String(cell), x + 3, y + 3, {
                        width: widths[index] - 6,
                    });

                    x += widths[index];
                });

                doc.x = 30;
                doc.y = y + height;
            };

            [head, ...r.rows].forEach(drawLine);

            doc.moveDown();
            doc.fontSize(11).text(`Monthly total: ${r.total} KM`);

            doc.end();
            return;
        }

        const book = new ExcelJS.Workbook();
        const sheet = book.addWorksheet(f.month);

        sheet.addRows([
            [title],
            head,
            ...r.rows,
            ["Monthly total", "", "", "", "", "", "", r.total],
        ]);

        sheet.columns.forEach((column) => {
            column.width = 18;
        });

        await book.xlsx.write(res);
        res.end();
    }),
);

// Central error handler.
app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof z.ZodError) {
        return res.status(400).json({
            error: error.issues
                .map((issue) => `${issue.path}: ${issue.message}`)
                .join("; "),
        });
    }

    if (error instanceof Fail) {
        return res.status(error.status).json({
            error: error.message,
        });
    }

    console.error("Unhandled API error:", error);

    return res.status(500).json({
        error: "Internal server error",
    });
});
