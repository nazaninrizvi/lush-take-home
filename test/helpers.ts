import { expect } from "vitest";
import { yoga } from "../src/app.js";
import { prisma } from "../src/db.js";

type GqlResult<T> = {
  data?: T;
  errors?: { message: string; extensions: { code: string } }[];
};

export async function gql<T = Record<string, unknown>>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<GqlResult<T>> {
  const res = await yoga.fetch("http://test/graphql", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return (await res.json()) as GqlResult<T>;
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
  mutation Move($id: ID!, $toPosition: Int!, $toTaskListId: ID) {
    moveTask(id: $id, toPosition: $toPosition, toTaskListId: $toTaskListId) {
      id
      position
    }
  }
`;

export const move = (id: string, toPosition: number, toTaskListId?: string) =>
  gql<{ moveTask: { id: string; position: number } }>(MOVE, {
    id,
    toPosition,
    toTaskListId,
  });

export const errorCode = (result: GqlResult<unknown>) =>
  result.errors?.[0]?.extensions.code;
