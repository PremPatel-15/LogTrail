import { z } from "zod";

export const tripSearchRequest = z.object({
    from: z.string().date(),
    to: z.string().date(),
});

export const monthlyReportSearchRequest = z.object({
    month: z.string().regex(/^\\d{4}-(0[1-9]|1[0-2])$/),
    employeeId: z.string().uuid().optional(),
    vehicleId: z.string().uuid().optional(),
});

export const monthlyReportExportRequest = monthlyReportSearchRequest.extend({
    format: z.enum(["xlsx", "pdf"]).optional(),
});
