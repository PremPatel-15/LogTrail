import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

function rateLimitKey(scope: string, subject: string): string {
    return createHash("sha256")
        .update(`${scope}:${subject}`)
        .digest("hex");
}

function databaseError(message: string, code?: string): Error & { code?: string } {
    const failure = new Error(message) as Error & { code?: string };
    failure.code = code;
    return failure;
}

export async function consumeSharedRateLimit(
    db: SupabaseClient,
    scope: string,
    subject: string,
    limit: number,
    windowSeconds: number,
): Promise<boolean> {
    const { data, error } = await db.rpc("consume_api_rate_limit", {
        p_key: rateLimitKey(scope, subject),
        p_limit: limit,
        p_window_seconds: windowSeconds,
    });

    if (error) {
        throw databaseError("Shared rate-limit store is unavailable", error.code);
    }

    return data === true;
}

export type ApiAuthorizationSnapshot = {
    ipAllowed: boolean;
    userAllowed: boolean;
    status: string | null;
    permissions: string[];
};

/**
 * Consume both limits and read the user's current account permissions in one
 * database round trip. The caller must pass a user ID from a verified JWT.
 */
export async function authorizeApiRequest(
    db: SupabaseClient,
    ip: string,
    userId: string,
    ipLimit: number,
    userLimit: number,
    windowSeconds: number,
): Promise<ApiAuthorizationSnapshot> {
    const { data, error } = await db.rpc("authorize_api_request", {
        p_ip_key: rateLimitKey("ip", ip),
        p_user_key: rateLimitKey("user", userId),
        p_user_id: userId,
        p_ip_limit: ipLimit,
        p_user_limit: userLimit,
        p_window_seconds: windowSeconds,
    });

    if (error) {
        throw databaseError("Authorization database operation failed", error.code);
    }

    if (
        !data ||
        typeof data !== "object" ||
        typeof data.ipAllowed !== "boolean" ||
        typeof data.userAllowed !== "boolean" ||
        !(typeof data.status === "string" || data.status === null) ||
        !Array.isArray(data.permissions) ||
        !data.permissions.every((permission: unknown) => typeof permission === "string")
    ) {
        throw databaseError("Authorization database returned an invalid result", "INVALID_AUTHORIZATION_RESULT");
    }

    return {
        ipAllowed: data.ipAllowed,
        userAllowed: data.userAllowed,
        status: data.status,
        permissions: data.permissions,
    };
}
