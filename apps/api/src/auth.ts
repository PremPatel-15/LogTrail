import { jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";

export async function verifyAccessToken(
    token: string,
    jwks: JWTVerifyGetKey,
    supabaseUrl: string,
): Promise<string> {
    if (!token) throw new Error("Missing bearer token");

    const { payload } = await jwtVerify(token, jwks, {
        issuer: `${supabaseUrl}/auth/v1`,
        audience: "authenticated",
        requiredClaims: ["exp", "sub"],
    });

    return z.string().uuid().parse(payload.sub);
}
