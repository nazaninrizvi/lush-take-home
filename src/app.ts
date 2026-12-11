import { createYoga } from "graphql-yoga";
import { maskError } from "./errors.js";
import { schema } from "./schema.js";

export const yoga = createYoga({
  schema,
  maskedErrors: { maskError },
  logging: process.env.NODE_ENV !== "test",
});
