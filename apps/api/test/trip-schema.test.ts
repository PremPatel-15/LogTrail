import { expect, test } from "vitest";
import { trip } from "../src/schema.js";

const validTrip = {
    travel_date: "2027-01-01",
    vehicle_id: "00000000-0000-4000-8000-000000000001",
    employee_id: "00000000-0000-4000-8000-000000000002",
    starting_location: "Office",
    destination_id: "00000000-0000-4000-8000-000000000003",
    reason: "Office work",
    starting_km: 100,
    ending_km: 110,
};

test("accepts a trip without an accompanying senior", () => {
    expect(trip.parse(validTrip).senior_id).toBeUndefined();
});

test("accepts an optional accompanying senior", () => {
    const accompanying = "00000000-0000-4000-8000-000000000004";
    expect(trip.parse({ ...validTrip, senior_id: accompanying }).senior_id)
        .toBe(accompanying);
});

test("accepts an explicitly empty accompanying senior", () => {
    expect(trip.parse({ ...validTrip, senior_id: null }).senior_id).toBeNull();
});

test("normalizes an empty senior selection to null", () => {
    expect(trip.parse({ ...validTrip, senior_id: "" }).senior_id).toBeNull();
});
