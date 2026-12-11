import { AppError, notFound } from "../errors.js";
import { closeGap, lockTaskLists, openGap, type Tx } from "./positions.js";

export type MoveTaskArgs = {
  id: string;
  toPosition: number;
  toTaskListId?: string;
};

export async function moveTask(
  tx: Tx,
  { id, toPosition, toTaskListId }: MoveTaskArgs,
) {
  const before = await tx.task.findUnique({
    where: { id },
    select: { taskListId: true },
  });
  if (!before) throw notFound("Task", id);

  const sourceId = before.taskListId;
  const destId = toTaskListId ?? sourceId;
  await lockTaskLists(tx, [sourceId, destId]);

  const task = await tx.task.findUnique({
    where: { id },
    select: { taskListId: true, position: true },
  });
  if (!task) throw notFound("Task", id);
  if (task.taskListId !== sourceId) {
    throw new AppError(
      "CONFLICT",
      "Task was moved by another request; please retry",
    );
  }

  const sameList = sourceId === destId;
  const destCount = await tx.task.count({ where: { taskListId: destId } });
  const maxPosition = sameList ? destCount - 1 : destCount;
  if (toPosition > maxPosition) {
    throw new AppError("VALIDATION_ERROR", "Invalid input", {
      issues: [
        { path: "toPosition", message: `Must be between 0 and ${maxPosition}` },
      ],
    });
  }
  if (sameList && toPosition === task.position) return;

  await tx.task.update({
    where: { id },
    data: { taskListId: destId, position: destCount },
  });
  await closeGap(tx, sourceId, task.position);
  await openGap(tx, destId, toPosition);
  await tx.task.update({ where: { id }, data: { position: toPosition } });
}
