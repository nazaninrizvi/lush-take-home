import { notFound } from "../errors.js";
import type { Prisma } from "../generated/prisma/client.js";

type Tx = Prisma.TransactionClient;

export async function lockTaskList(tx: Tx, taskListId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM task_lists WHERE id = ${taskListId} FOR UPDATE`;
  if (rows.length === 0) throw notFound("TaskList", taskListId);
}

export async function closeGap(tx: Tx, taskListId: string, position: number) {
  await tx.$executeRaw`
    UPDATE tasks SET position = -position
    WHERE task_list_id = ${taskListId} AND position > ${position}`;
  await tx.$executeRaw`
    UPDATE tasks SET position = -position - 1
    WHERE task_list_id = ${taskListId} AND position < 0`;
}
