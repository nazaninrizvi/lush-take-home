import { z } from "zod";
import { builder } from "../builder.js";
import { prisma } from "../db.js";
import { AppError, notFound, orNotFound } from "../errors.js";
import { idSchema, titleSchema } from "../validation.js";
import { closeGap, lockTaskList, lockTaskLists, openGap } from "./positions.js";

const addTaskSchema = z.object({ taskListId: idSchema, title: titleSchema });

const moveTaskSchema = z.object({
  id: idSchema,
  toPosition: z.number().int().min(0),
  toTaskListId: idSchema.optional(),
});

builder.mutationField("addTask", (t) =>
  t.prismaField({
    type: "Task",
    description: "Add a Task to the end of the TaskList",
    args: {
      taskListId: t.arg.id({ required: true }),
      title: t.arg.string({ required: true }),
    },
    resolve: (query, _root, args) => {
      const { taskListId, title } = addTaskSchema.parse({
        taskListId: args.taskListId,
        title: args.title,
      });

      return prisma.$transaction(async (tx) => {
        await lockTaskList(tx, taskListId);
        const last = await tx.task.aggregate({
          where: { taskListId },
          _max: { position: true },
        });
        const position = (last._max.position ?? -1) + 1;
        return tx.task.create({
          ...query,
          data: { taskListId, title, position },
        });
      });
    },
  }),
);

const updateTaskSchema = z
  .object({
    id: idSchema,
    title: titleSchema.optional(),
    completed: z.boolean().optional(),
  })
  .refine((d) => d.title !== undefined || d.completed !== undefined, {
    message: "Provide at least one of title or completed",
  });

builder.mutationField("updateTask", (t) =>
  t.prismaField({
    type: "Task",
    description: "Partial update: only the fields you send are changed.",
    args: {
      id: t.arg.id({ required: true }),
      title: t.arg.string(),
      completed: t.arg.boolean(),
    },
    resolve: (query, _root, args) => {
      const { id, ...data } = updateTaskSchema.parse({
        id: args.id,
        title: args.title ?? undefined,
        completed: args.completed ?? undefined,
      });
      return orNotFound("Task", id, () =>
        prisma.task.update({ ...query, where: { id }, data }),
      );
    },
  }),
);

builder.mutationField("deleteTask", (t) =>
  t.field({
    type: "ID",
    description: "Deletes a task and closes the gap. Returns the deleted id.",
    args: { id: t.arg.id({ required: true }) },
    resolve: async (_root, args) => {
      const id = idSchema.parse(args.id);

      return prisma.$transaction(async (tx) => {
        const task = await tx.task.findUnique({
          where: { id },
          select: { taskListId: true },
        });
        if (!task) throw notFound("Task", id);

        await lockTaskList(tx, task.taskListId);
        const deleted = await tx.task.delete({
          where: { id },
          select: { position: true },
        });
        await closeGap(tx, task.taskListId, deleted.position);
        return id;
      });
    },
  }),
);

builder.mutationField("moveTask", (t) =>
  t.prismaField({
    type: "Task",
    description:
      "Moves a task to a position in its own list, or in another list if toTaskListId is given.",
    args: {
      id: t.arg.id({ required: true }),
      toPosition: t.arg.int({ required: true }),
      toTaskListId: t.arg.id(),
    },
    resolve: (query, _root, args) => {
      const { id, toPosition, toTaskListId } = moveTaskSchema.parse({
        id: args.id,
        toPosition: args.toPosition,
        toTaskListId: args.toTaskListId ?? undefined,
      });

      return prisma.$transaction(async (tx) => {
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
        const destCount = await tx.task.count({
          where: { taskListId: destId },
        });
        const maxPosition = sameList ? destCount - 1 : destCount; // across lists you can append
        if (toPosition > maxPosition) {
          throw new AppError("VALIDATION_ERROR", "Invalid input", {
            issues: [
              {
                path: "toPosition",
                message: `Must be between 0 and ${maxPosition}`,
              },
            ],
          });
        }

        if (sameList && toPosition === task.position) {
          return tx.task.findUniqueOrThrow({ ...query, where: { id } });
        }

        await tx.task.update({
          where: { id },
          data: { taskListId: destId, position: destCount },
        });
        await closeGap(tx, sourceId, task.position);
        await openGap(tx, destId, toPosition);
        return tx.task.update({
          ...query,
          where: { id },
          data: { position: toPosition },
        });
      });
    },
  }),
);
