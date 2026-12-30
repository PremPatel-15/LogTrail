import { expect, test } from "vitest";
import { canDeleteTrip, canUpdateTrip, getEffectivePermissions, hasAnyPermission } from "../src/authorization.js";

const admin = new Set(["trips.update_any", "trips.delete"]);
const entry = new Set(["trips.update_own", "trips.delete_own"]);
const owner = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";

test("requires at least one listed permission", () => {
    expect(hasAnyPermission(entry, ["trips.read", "trips.update_own"])).toBe(true);
    expect(hasAnyPermission(entry, ["vehicles.manage", "trips.delete"])).toBe(false);
    expect(hasAnyPermission(entry, [])).toBe(true);
});

test("admins can update any trip", () => {
    expect(canUpdateTrip(admin, other, owner)).toBe(true);
});

test("entry users can update only trips they entered", () => {
    expect(canUpdateTrip(entry, owner, owner)).toBe(true);
    expect(canUpdateTrip(entry, other, owner)).toBe(false);
});

test("admins can delete any trip", () => {
    expect(canDeleteTrip(admin, other, owner)).toBe(true);
});

test("entry users can delete only trips they entered", () => {
    expect(canDeleteTrip(entry, owner, owner)).toBe(true);
    expect(canDeleteTrip(entry, other, owner)).toBe(false);
});


test("effective permissions are the union of every assigned role", () => {
    const effective = getEffectivePermissions([
        ["trips.read", "trips.create"],
        ["reports.read", "trips.read"],
        undefined,
        [],
    ]);

    expect([...effective].sort()).toEqual([
        "reports.read",
        "trips.create",
        "trips.read",
    ]);
});

test("missing or empty role permission data fails closed", () => {
    const effective = getEffectivePermissions([undefined, null, []]);
    expect(effective.size).toBe(0);
    expect(hasAnyPermission(effective, ["users.manage"])).toBe(false);
});
