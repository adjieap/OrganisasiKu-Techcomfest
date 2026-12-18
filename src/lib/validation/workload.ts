import { z } from "zod";

const optionalFilterIdSchema = z
  .string()
  .trim()
  .max(120, "Parameter filter terlalu panjang.")
  .regex(/^[a-zA-Z0-9_-]+$/, "Format parameter filter tidak valid.")
  .optional();

export const workloadQuerySchema = z
  .object({
    activityId: optionalFilterIdSchema,
    divisionId: optionalFilterIdSchema,
  })
  .strict();

export const myTasksQuerySchema = z
  .object({
    activityId: optionalFilterIdSchema,
  })
  .strict();

export type WorkloadQueryPayload = z.infer<typeof workloadQuerySchema>;
export type MyTasksQueryPayload = z.infer<typeof myTasksQuerySchema>;
