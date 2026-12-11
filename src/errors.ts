import { GraphQLError } from "graphql";
import { z } from "zod";
import { Prisma } from "./generated/prisma/client.js";

export const ErrorCode = {
  NOT_FOUND: "NOT_FOUND",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  CONFLICT: "CONFLICT",
  INTERNAL: "INTERNAL",
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export class AppError extends GraphQLError {
  constructor(
    code: ErrorCode,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message, { extensions: { code, ...details } });
  }
}

export const notFound = (entity: string, id: string) =>
  new AppError("NOT_FOUND", `${entity} with id '${id}' not found`, {
    entity,
    id,
  });

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  if (error instanceof z.ZodError) {
    return new AppError("VALIDATION_ERROR", "Invalid input", {
      issues: error.issues.map((i) => ({
        path: i.path.map(String).join("."),
        message: i.message,
      })),
    });
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025"
  ) {
    return new AppError("NOT_FOUND", "Record not found");
  }

  console.error(error);
  return new AppError("INTERNAL", "Internal server error");
}

export async function orNotFound<T>(
  entity: string,
  id: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      throw notFound(entity, id);
    }
    throw error;
  }
}

const isGraphQLError = (error: unknown): error is GraphQLError =>
  error instanceof Error && error.name === "GraphQLError";

export function maskError(error: unknown): Error {
  if (isGraphQLError(error)) {
    const original = error.originalError;

    if (!original || isGraphQLError(original)) return error;
    const mapped = toAppError(original);
    return new GraphQLError(mapped.message, {
      nodes: error.nodes,
      path: error.path,
      extensions: mapped.extensions,
    });
  }
  return toAppError(error);
}
