import pino from "pino";

export const logger = pino({
    level: process.env.LOG_LEVEL ?? "info",
    redact: {
        paths: [
            "req.headers.authorization",
            "req.headers.cookie",
            "req.body.password",
            "req.body.access_token",
            "req.body.refresh_token",
            "req.body.service_role_key",
            "SUPABASE_SERVICE_ROLE_KEY",
        ],
        censor: "[REDACTED]",
    },
});
