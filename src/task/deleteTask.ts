import { AppError, notFound } from "../errors.js";
import { closeGap, lockTaskList, type Tx } from "./positions.js";

export async function deleteTask(tx: Tx, id: string) {
  const task = await tx.task.findUnique({
    where: { id },
    select: { taskListId: true },
  });
  if (!task) throw notFound("Task", id);

  await lockTaskList(tx, task.taskListId);
  const deleted = await tx.task.delete({
    where: { id },
    select: { position: true, taskListId: true },
  });
  if (deleted.taskListId !== task.taskListId) {
    throw new AppError(
      "CONFLICT",
      "Task was moved by another request; please retry",
    );
  }
  await closeGap(tx, task.taskListId, deleted.position);
}
