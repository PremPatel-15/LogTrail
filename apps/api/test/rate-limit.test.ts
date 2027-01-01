import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeApiRequest } from "../src/rate-limit.js";

const userId = "00000000-0000-4000-8000-000000000001";
const ip = "203.0.113.10";

const hashKey = (scope: string, subject: string) =>
    createHash("sha256").update(`${scope}:${subject}`).digest("hex");

test("checks both rate limits and reads current permissions in one RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({
        data: {
            ipAllowed: true,
            userAllowed: true,
            status: "active",
            permissions: ["trips.read", "reports.read"],
        },
        error: null,
    });
    const db = { rpc } as unknown as SupabaseClient;

    await expect(authorizeApiRequest(db, ip, userId, 120, 90, 60)).resolves.toEqual({
        ipAllowed: true,
        userAllowed: true,
        status: "active",
        permissions: ["trips.read", "reports.read"],
    });

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("authorize_api_request", {
        p_ip_key: hashKey("ip", ip),
        p_user_key: hashKey("user", userId),
        p_user_id: userId,
        p_ip_limit: 120,
        p_user_limit: 90,
        p_window_seconds: 60,
    });
});

test("preserves a denied rate-limit result without granting permissions", async () => {
    const rpc = vi.fn().mockResolvedValue({
        data: {
            ipAllowed: true,
            userAllowed: false,
            status: "active",
            permissions: ["trips.read"],
        },
        error: null,
    });
    const db = { rpc } as unknown as SupabaseClient;

    const result = await authorizeApiRequest(db, ip, userId, 120, 90, 60);
    expect(result.userAllowed).toBe(false);
    expect(result.permissions).toEqual(["trips.read"]);
});

test("fails closed when the authorization RPC is unavailable", async () => {
    const rpc = vi.fn().mockResolvedValue({
        data: null,
        error: { code: "PGRST202" },
    });
    const db = { rpc } as unknown as SupabaseClient;

    await expect(authorizeApiRequest(db, ip, userId, 120, 90, 60))
        .rejects.toMatchObject({ code: "PGRST202" });
});

test("fails closed when the authorization RPC returns malformed data", async () => {
    const rpc = vi.fn().mockResolvedValue({
        data: { ipAllowed: true, userAllowed: true, status: "active", permissions: null },
        error: null,
    });
    const db = { rpc } as unknown as SupabaseClient;

    await expect(authorizeApiRequest(db, ip, userId, 120, 90, 60))
        .rejects.toMatchObject({ code: "INVALID_AUTHORIZATION_RESULT" });
});
