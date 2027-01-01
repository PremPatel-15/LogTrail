import express, {
    type Request,
    type Response,
    type NextFunction,
    type RequestHandler,
} from "express";
import cors from "cors";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { createRemoteJWKSet } from "jose";
import { verifyAccessToken } from "./auth.js";
import { hasAnyPermission, canUpdateTrip, canDeleteTrip, getEffectivePermissions } from "./authorization.js";
import { consumeSharedRateLimit } from "./rate-limit.js";
import { logger } from "./logger.js";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import ExcelJS from "exceljs";
import PDF from "pdfkit";
import { trip, tripFields } from "./schema.js";

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const webOrigins = (process.env.WEB_ORIGIN ?? "").split(",").map((x) => x.trim()).filter(Boolean);

if (!url || !serviceKey || webOrigins.length === 0) {
    throw new Error("Missing Supabase backend environment variables");
}

const db = createClient(url, serviceKey, {
    auth: { persistSession: false },
});

const jwks = createRemoteJWKSet(
    new URL(`${url}/auth/v1/.well-known/jwks.json`),
);

export const app = express();

const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? "0");
if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 3) {
    throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 3");
}
app.set("trust proxy", proxyHops);
app.disable("x-powered-by");
app.use((req, res, next) => {
    const requestId = randomUUID();
    res.setHeader("x-request-id", requestId);
    res.locals.requestId = requestId;
    next();
});
// Keep Helmet's ESM runtime import while avoiding a conditional-types mismatch
// in Vercel's TypeScript build. The runtime export is the callable factory.
const helmetMiddleware = helmet as unknown as () => RequestHandler;
app.use(helmetMiddleware());
app.use(cors({
    origin(origin, callback) {
        if (!origin || webOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("Origin not allowed"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"],
    exposedHeaders: ["x-request-id"],
    maxAge: 600,
}));
app.use(express.json({ limit: "20kb", strict: true }));
app.use((req, res, next) => {
    logger.info({ requestId: res.locals.requestId, method: req.method, path: req.path }, "request");
    res.on("finish", () => logger.info({
        requestId: res.locals.requestId, method: req.method, path: req.path, statusCode: res.statusCode,
    }, "response"));
    next();
});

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

    logger.error({ code: error.code }, "Supabase database operation failed");

    if (error.code === "23505") {
        throw new Fail(409, "Already exists");
    }

    if (error.code === "P0002") {
        throw new Fail(404, "User or role not found");
    }

    if (error.code === "PGRST116") {
        throw new Fail(403, "User profile or requested record not found");
    }

    if (error.code === "42501") {
        throw new Fail(503, "The API database role is missing table or sequence privileges. Apply Supabase migration 004_api_service_role_grants.sql.");
    }

    if (error.code === "42883" || error.code === "PGRST202") {
        throw new Fail(503, "A required database function is missing. Verify that Supabase migration 003_security_hardening.sql has been applied.");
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
            const checkLimit = async (scope: string, subject: string, limit: number) => {
                try {
                    return await consumeSharedRateLimit(db, scope, subject, limit, 60);
                } catch (error) {
                    const code = (error as { code?: string })?.code;
                    logger.error({ requestId: res.locals.requestId, code }, "Shared rate-limit check failed");
                    if (code === "42883" || code === "PGRST202") {
                        throw new Fail(503, "The rate-limit database function is missing. Apply Supabase migration 003_security_hardening.sql.");
                    }
                    throw new Fail(503, "Rate-limit storage is temporarily unavailable. Check the API log using the request ID.");
                }
            };
            // IP throttling and JWT verification are independent, so run them
            // together instead of making every request wait for two network hops.
            const [ipAllowed, id] = await Promise.all([
                checkLimit("ip", req.ip || "unknown", 120),
                (async () => {
                    try {
                        const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? "");
                        if (!match) throw new Error("Missing bearer token");
                        return await verifyAccessToken(match[1], jwks, url);
                    } catch {
                        throw new Fail(401, "Sign in again");
                    }
                })(),
            ]);
            if (!ipAllowed) throw new Fail(429, "Too many requests. Please try again shortly.");

            // User throttling and the permission lookup are also independent
            // once the JWT subject is verified. Both checks remain fail-closed.
            const [userAllowed, p] = await Promise.all([
                checkLimit("user", id, 90),
                run(
                    db
                        .from("profiles")
                        .select(
                            "status,user_roles(roles(role_permissions(permission_key)))",
                        )
                        .eq("id", id)
                        .single(),
                ),
            ]);
            if (!userAllowed) throw new Fail(429, "Too many requests. Please try again shortly.");

            // Load the user's profile and assigned permissions.
            if (!p || p.status !== "active") {
                throw new Fail(403, "Account is inactive or unavailable");
            }

            const userRoles = p.user_roles ?? [];
            const perms = getEffectivePermissions(
                userRoles.map((userRole: any) =>
                    (userRole.roles?.role_permissions ?? []).map(
                        (rolePermission: any) => rolePermission.permission_key,
                    ),
                ),
            );

            if (
                !hasAnyPermission(perms, need)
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
                logger.error({ code: logError.code, requestId: res.locals.requestId }, "Application audit log failed");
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

// Administrator RBAC endpoints. Each request is authenticated and requires users.manage.
app.get("/api/admin/users", guard(["users.manage"], async (_req, res) => {
    const users = await run(
        db.from("profiles")
            .select("id,email,display_name,status,user_roles(role_id)")
            .order("created_at"),
    );
    res.json(users.map((u: any) => ({
        id: u.id,
        email: u.email,
        display_name: u.display_name,
        status: u.status,
        roles: (u.user_roles ?? []).map((r: any) => r.role_id),
    })));
}));

app.get("/api/admin/roles", guard(["users.manage"], async (_req, res) => {
    const [roles, permissions] = await Promise.all([
        run(db.from("roles").select("id,role_permissions(permission_key)").order("id")),
        run(db.from("permissions").select("key").order("key")),
    ]);
    res.json({
        roles: roles.map((r: any) => ({
            id: r.id,
            permissions: (r.role_permissions ?? []).map((p: any) => p.permission_key),
        })),
        permissions: permissions.map((p: any) => p.key),
    });
}));

app.post("/api/admin/invitations", guard(["users.manage"], async (req, res, actor) => {
    const input = z.object({
        email: z.string().trim().email().max(254),
        roleIds: z.array(z.string().regex(/^[a-z][a-z0-9_-]{1,39}$/)).min(1).max(20),
    }).parse(req.body);

    const { data, error } = await db.auth.admin.inviteUserByEmail(input.email);
    if (error || !data.user) {
        logger.warn({ code: error?.code }, "Account invitation failed");
        throw new Fail(400, "Could not invite this email. Check whether the account already exists and invitation email is configured.");
    }

    await run(db.rpc("admin_set_user_roles", {
        p_actor: actor.id,
        p_target: data.user.id,
        p_role_ids: input.roleIds,
    }));

    res.status(201).json({ id: data.user.id, email: data.user.email, invited: true });
}));

app.patch("/api/admin/users/:id/status", guard(["users.manage"], async (req, res, actor) => {
    const target = z.string().uuid().parse(req.params.id);
    const input = z.object({ status: z.enum(["active", "inactive"]) }).parse(req.body);
    await run(db.rpc("admin_set_user_status", {
        p_actor: actor.id,
        p_target: target,
        p_status: input.status,
    }));
    res.json({ updated: true });
}));

app.put("/api/admin/users/:id/roles", guard(["users.manage"], async (req, res, actor) => {
    const target = z.string().uuid().parse(req.params.id);
    const input = z.object({
        roleIds: z.array(z.string().regex(/^[a-z][a-z0-9_-]{1,39}$/)).max(20),
    }).parse(req.body);
    await run(db.rpc("admin_set_user_roles", {
        p_actor: actor.id,
        p_target: target,
        p_role_ids: input.roleIds,
    }));
    res.json({ updated: true });
}));

app.put("/api/admin/roles/:id/permissions", guard(["users.manage"], async (req, res, actor) => {
    const roleId = z.string().regex(/^[a-z][a-z0-9_-]{1,39}$/).parse(req.params.id);
    const input = z.object({
        permissionKeys: z.array(z.string().min(1).max(100)).max(100),
    }).parse(req.body);
    await run(db.rpc("admin_set_role_permissions", {
        p_actor: actor.id,
        p_role_id: roleId,
        p_permission_keys: input.permissionKeys,
    }));
    res.json({ updated: true });
}));

app.post("/api/admin/roles", guard(["users.manage"], async (req, res, actor) => {
    const input = z.object({
        id: z.string().regex(/^[a-z][a-z0-9_-]{1,39}$/),
        permissionKeys: z.array(z.string().min(1).max(100)).max(100).default([]),
    }).parse(req.body);
    await run(db.rpc("admin_create_role", {
        p_actor: actor.id,
        p_role_id: input.id,
        p_permission_keys: input.permissionKeys,
    }));
    res.status(201).json({ created: true });
}));

// Master data validation schemas.
const masters = {
    vehicles: z.object({
        registration_number: z.string().trim().toUpperCase().min(4).max(20),
    }),

    employees: z.object({
        full_name: z.string().trim().min(1).max(100),
    }),

    seniors: z.object({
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
            !canUpdateTrip(user.perms, user.id, old.entered_by)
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

        if (filters.from > filters.to) throw new Fail(400, "Invalid date range");
        const span = (Date.parse(filters.to) - Date.parse(filters.from)) / 86400000;
        if (span > 366) throw new Fail(400, "Date range cannot exceed 366 days");

        const firstPage = await run(
            db
                .from("vehicle_trips")
                .select("*")
                .is("deleted_at", null)
                .gte("travel_date", filters.from)
                .lte("travel_date", filters.to)
                .order("travel_date")
                .order("id")
                .range(0, 499),
        );

        // Most date ranges fit in one page, so avoid an unnecessary COUNT query.
        // When more pages exist, count once and fetch the remaining pages together.
        if (firstPage.length < 500) {
            res.json(firstPage);
            return;
        }

        const countResult = await db
            .from("vehicle_trips")
            .select("id", { count: "exact", head: true })
            .is("deleted_at", null)
            .gte("travel_date", filters.from)
            .lte("travel_date", filters.to);
        if (countResult.error) {
            await run(Promise.resolve({ data: null, error: countResult.error }));
        }

        const pageCount = Math.ceil((countResult.count ?? firstPage.length) / 500);
        const remainingPages = await Promise.all(
            Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) =>
                run(
                    db
                        .from("vehicle_trips")
                        .select("*")
                        .is("deleted_at", null)
                        .gte("travel_date", filters.from)
                        .lte("travel_date", filters.to)
                        .order("travel_date")
                        .order("id")
                        .range((index + 1) * 500, (index + 1) * 500 + 499),
                ),
            ),
        );

        res.json([firstPage, ...remainingPages].flat());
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
    "Employee",
    "Accompanying senior",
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

    const buildReportQuery = () => {
        let q = db
            .from("vehicle_trips")
            .select(
                "*,employee:employees!vehicle_trips_employee_id_fkey(full_name),senior:seniors!vehicle_trips_senior_id_fkey(full_name),vehicles(registration_number),destinations(name)",
            )
            .gte("travel_date", `${f.month}-01`)
            .lt("travel_date", next)
            .is("deleted_at", null);

        if (f.employeeId) q = q.eq("employee_id", f.employeeId);
        if (f.vehicleId) q = q.eq("vehicle_id", f.vehicleId);
        return q;
    };

    const firstPage = await run(
        buildReportQuery()
            .order("travel_date")
            .order("starting_km")
            .order("id")
            .range(0, 499),
    );

    // Keep the common single-page report to one database round trip.
    let all: any[] = firstPage;
    if (firstPage.length === 500) {
        let countQuery = db
            .from("vehicle_trips")
            .select("id", { count: "exact", head: true })
            .gte("travel_date", `${f.month}-01`)
            .lt("travel_date", next)
            .is("deleted_at", null);

        if (f.employeeId) countQuery = countQuery.eq("employee_id", f.employeeId);
        if (f.vehicleId) countQuery = countQuery.eq("vehicle_id", f.vehicleId);

        const countResult = await countQuery;
        if (countResult.error) {
            await run(Promise.resolve({ data: null, error: countResult.error }));
        }
        const totalRows = countResult.count ?? firstPage.length;
        if (totalRows > 10000) {
            throw new Fail(413, "Too many trips. Narrow the date range or filters.");
        }

        const pageCount = Math.ceil(totalRows / 500);
        const remainingPages = await Promise.all(
            Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) =>
                run(
                    buildReportQuery()
                        .order("travel_date")
                        .order("starting_km")
                        .order("id")
                        .range((index + 1) * 500, (index + 1) * 500 + 499),
                ),
            ),
        );
        all = [firstPage, ...remainingPages].flat();
    }

    const rows: any[][] = all.map((t: any) => [
        t.travel_date,
        t.employee?.full_name ?? "",
        t.senior?.full_name ?? "",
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
                (sum: number, row: any[]) => sum + Math.round((row[8] as number) * 10),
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
            f.vehicleId && r.rows[0]?.[3],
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

            const widths = [55, 85, 90, 75, 75, 100, 50, 50, 50, 170];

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
            ["Monthly total", "", "", "", "", "", "", "", r.total],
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

    logger.error({ requestId: res.locals.requestId, errorName: error?.name, errorCode: error?.code }, "Unhandled API error");

    return res.status(500).json({
        error: "Internal server error",
    });
});
