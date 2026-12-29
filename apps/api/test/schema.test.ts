import { expect, test } from "vitest";
import { trip } from "../src/schema.js";

const id = "00000000-0000-4000-8000-000000000000";
const valid = {
    travel_date: "2026-12-28",
    vehicle_id: id,
    employee_id: id,
    destination_id: id,
    starting_location: "Office",
    reason: "Visit",
    starting_km: 12450,
    ending_km: 12485,
};

test("accepts a valid trip", () => {
    expect(trip.parse(valid)).toMatchObject(valid);
});

test("strips client-controlled total and creator fields", () => {
    const parsed = trip.parse({ ...valid, total_km: 999, entered_by: id });
    expect(parsed).not.toHaveProperty("total_km");
    expect(parsed).not.toHaveProperty("entered_by");
});

test("rejects an ending odometer below the starting odometer", () => {
    expect(trip.safeParse({ ...valid, ending_km: 1 }).success).toBe(false);
});

test("rejects negative odometer values", () => {
    expect(trip.safeParse({ ...valid, starting_km: -1 }).success).toBe(false);
});

test("rejects invalid dates and identifiers", () => {
    expect(trip.safeParse({ ...valid, travel_date: "28-12-2026" }).success).toBe(false);
    expect(trip.safeParse({ ...valid, vehicle_id: "not-a-uuid" }).success).toBe(false);
});

test("rejects a missing purpose and empty starting location", () => {
    expect(trip.safeParse({ ...valid, reason: " " }).success).toBe(false);
    expect(trip.safeParse({ ...valid, starting_location: "" }).success).toBe(false);
});

test("rejects odometer precision beyond one decimal place", () => {
    expect(trip.safeParse({ ...valid, ending_km: 12485.25 }).success).toBe(false);
});
