import { expect } from "vitest";
import { z } from "zod";
import { yoga } from "../src/app.js";
import { prisma } from "../src/db.js";

const gqlErrorSchema = z.object({
  message: z.string(),
  extensions: z.object({ code: z.string() }),
});

type GqlResult<T> = {
  data?: T;
  errors?: z.infer<typeof gqlErrorSchema>[];
};

const envelopeSchema = z.object({
  data: z.unknown(),
  errors: z.array(gqlErrorSchema).optional(),
});

export async function gql<T>(
  query: string,
  dataSchema: z.ZodType<T>,
  variables: Record<string, unknown> = {},
): Promise<GqlResult<T>> {
  const res = await yoga.fetch("http://test/graphql", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const body: unknown = await res.json();
  const { data, errors } = envelopeSchema.parse(body);
  if (errors) return { errors };
  return { data: dataSchema.parse(data) };
}

export async function resetDb() {
  await prisma.$executeRaw`TRUNCATE task_lists, tasks CASCADE`;
}

export async function createList(title: string, taskTitles: string[]) {
  const list = await prisma.taskList.create({
    data: {
      title,
      tasks: {
        create: taskTitles.map((t, position) => ({ title: t, position })),
      },
    },
    include: { tasks: true },
  });
  const ids = Object.fromEntries(list.tasks.map((t) => [t.title, t.id]));
  return { id: list.id, ids };
}

export async function titlesIn(taskListId: string) {
  const tasks = await prisma.task.findMany({
    where: { taskListId },
    orderBy: { position: "asc" },
  });
  expect(tasks.map((t) => t.position)).toEqual(tasks.map((_, i) => i));
  return tasks.map((t) => t.title);
}

const MOVE = `
  mutation Move($input: MoveTaskInput!) {
    moveTask(input: $input) {
      id
      position
    }
  }
`;

const moveResultSchema = z.object({
  moveTask: z.object({ id: z.string(), position: z.number() }),
});

export const move = (id: string, toPosition: number, toTaskListId?: string) =>
  gql(MOVE, moveResultSchema, { input: { id, toPosition, toTaskListId } });

export const errorCode = (result: GqlResult<unknown>) =>
  result.errors?.[0]?.extensions.code;

export const MISSING_ID = "00000000-0000-4000-8000-000000000000";
