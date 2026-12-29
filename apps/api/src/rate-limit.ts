import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function consumeSharedRateLimit(
    db: SupabaseClient,
    scope: string,
    subject: string,
    limit: number,
    windowSeconds: number,
): Promise<boolean> {
    const key = createHash("sha256")
        .update(`${scope}:${subject}`)
        .digest("hex");

    const { data, error } = await db.rpc("consume_api_rate_limit", {
        p_key: key,
        p_limit: limit,
        p_window_seconds: windowSeconds,
    });

    if (error) {
        const failure = new Error("Shared rate-limit store is unavailable") as Error & { code?: string };
        failure.code = error.code;
        throw failure;
    }

    return data === true;
}
