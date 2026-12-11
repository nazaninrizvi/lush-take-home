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
    args: { input: t.arg({ type: AddTaskInput, required: true }) },
    resolve: (query, _root, { input }) => {
      const { taskListId, title } = addTaskSchema.parse(input);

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

const AddTaskInput = builder.inputType("AddTaskInput", {
  description: "A new task, added to the end of a list.",
  fields: (t) => ({
    taskListId: t.id({
      required: true,
      description: "The list to add the task to.",
    }),
    title: t.string({
      required: true,
      description: "Task title, 1 to 200 characters (trimmed).",
    }),
  }),
});

const UpdateTaskInput = builder.inputType("UpdateTaskInput", {
  description:
    "Fields to change on a task. Only the fields you send are updated.",
  fields: (t) => ({
    id: t.id({ required: true, description: "The task to update." }),
    title: t.string({
      description: "New title, 1 to 200 characters (trimmed).",
    }),
    completed: t.boolean({ description: "New completed state." }),
  }),
});

builder.mutationField("updateTask", (t) =>
  t.prismaField({
    type: "Task",
    description: "Partial update: only the fields you send are changed.",
    args: { input: t.arg({ type: UpdateTaskInput, required: true }) },
    resolve: (query, _root, { input }) => {
      const { id, ...data } = updateTaskSchema.parse({
        id: input.id,
        title: input.title ?? undefined,
        completed: input.completed ?? undefined,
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
    args: {
      id: t.arg.id({ required: true, description: "The task to delete." }),
    },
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

const MoveTaskInput = builder.inputType("MoveTaskInput", {
  description:
    "Where to move a task: a position in its own list, or in another list.",
  fields: (t) => ({
    id: t.id({ required: true, description: "The task to move." }),
    toPosition: t.int({
      required: true,
      description:
        "Zero-based position the task should end up at. Within a list: 0 to n-1. Into another list: 0 to n (n appends).",
    }),
    toTaskListId: t.id({
      description:
        "Destination list. Leave out to move within the task's current list.",
    }),
  }),
});

builder.mutationField("moveTask", (t) =>
  t.prismaField({
    type: "Task",
    description:
      "Moves a task within its list or into another list, keeping every list's positions 0 to n-1.",
    args: { input: t.arg({ type: MoveTaskInput, required: true }) },
    resolve: (query, _root, { input }) => {
      const { id, toPosition, toTaskListId } = moveTaskSchema.parse({
        id: input.id,
        toPosition: input.toPosition,
        toTaskListId: input.toTaskListId ?? undefined,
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
