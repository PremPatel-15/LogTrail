import { expect, test } from "vitest";
import {
    createLocalJWKSet,
    exportJWK,
    generateKeyPair,
    SignJWT,
} from "jose";
import { verifyAccessToken } from "../src/auth.js";

const issuer = "https://logtrail-test.supabase.co";
const subject = "00000000-0000-4000-8000-000000000001";

async function setup() {
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    jwk.kid = "logtrail-test-key";
    jwk.alg = "RS256";
    jwk.use = "sig";

    return {
        privateKey,
        jwks: createLocalJWKSet({ keys: [jwk] }),
    };
}

async function token(
    privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"],
    overrides: { issuer?: string; audience?: string; subject?: string; expiry?: string } = {},
) {
    return new SignJWT({ role: "authenticated" })
        .setProtectedHeader({ alg: "RS256", kid: "logtrail-test-key" })
        .setIssuer(overrides.issuer ?? `${issuer}/auth/v1`)
        .setAudience(overrides.audience ?? "authenticated")
        .setSubject(overrides.subject ?? subject)
        .setIssuedAt()
        .setExpirationTime(overrides.expiry ?? "5m")
        .sign(privateKey);
}

test("accepts a valid signed Supabase access token", async () => {
    const { privateKey, jwks } = await setup();
    const signed = await token(privateKey);
    await expect(verifyAccessToken(signed, jwks, issuer)).resolves.toBe(subject);
});

test("rejects an invalid signature", async () => {
    const first = await setup();
    const second = await setup();
    const signed = await token(first.privateKey);
    await expect(verifyAccessToken(signed, second.jwks, issuer)).rejects.toThrow();
});

test("rejects the wrong issuer and audience", async () => {
    const { privateKey, jwks } = await setup();
    await expect(verifyAccessToken(
        await token(privateKey, { issuer: "https://wrong.example/auth/v1" }), jwks, issuer,
    )).rejects.toThrow();
    await expect(verifyAccessToken(
        await token(privateKey, { audience: "anon" }), jwks, issuer,
    )).rejects.toThrow();
});

test("rejects expired tokens and invalid user identifiers", async () => {
    const { privateKey, jwks } = await setup();
    await expect(verifyAccessToken(
        await token(privateKey, { expiry: "-1s" }), jwks, issuer,
    )).rejects.toThrow();
    await expect(verifyAccessToken(
        await token(privateKey, { subject: "not-a-uuid" }), jwks, issuer,
    )).rejects.toThrow();
});
