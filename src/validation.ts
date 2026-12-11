import { z } from "zod";

export const idSchema = z.uuid();
export const titleSchema = z
  .string()
  .trim()
  .min(1, "Title can't be empty")
  .max(200);
