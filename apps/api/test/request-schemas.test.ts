import { expect, test } from "vitest";
import {
    monthlyReportExportRequest,
    monthlyReportSearchRequest,
    tripSearchRequest,
} from "../src/request-schemas.js";

const id = "00000000-0000-4000-8000-000000000001";

test("accepts a valid trip-history search body", () => {
    expect(tripSearchRequest.parse({
        from: "2027-01-01",
        to: "2027-01-31",
    })).toEqual({
        from: "2027-01-01",
        to: "2027-01-31",
    });
});

test("rejects invalid trip-history dates", () => {
    expect(tripSearchRequest.safeParse({
        from: "2027-02-30",
        to: "2027-01-31",
    }).success).toBe(false);
});

test("accepts monthly report filters in a request body", () => {
    expect(monthlyReportSearchRequest.parse({
        month: "2027-01",
        employeeId: id,
        vehicleId: id,
    })).toEqual({
        month: "2027-01",
        employeeId: id,
        vehicleId: id,
    });
});

test("allows optional monthly report filters", () => {
    expect(monthlyReportSearchRequest.parse({
        month: "2027-01",
    })).toEqual({ month: "2027-01" });
});

test("rejects malformed month and resource identifiers", () => {
    expect(monthlyReportSearchRequest.safeParse({
        month: "2027-13",
        employeeId: "not-a-uuid",
    }).success).toBe(false);
});

test("accepts only supported export formats", () => {
    expect(monthlyReportExportRequest.safeParse({
        month: "2027-01",
        format: "xlsx",
    }).success).toBe(true);
    expect(monthlyReportExportRequest.safeParse({
        month: "2027-01",
        format: "csv",
    }).success).toBe(false);
});
