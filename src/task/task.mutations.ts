import { z } from "zod";
import { builder } from "../builder.js";
import { prisma } from "../db.js";
import { notFound, orNotFound } from "../errors.js";
import { idSchema, titleSchema } from "../validation.js";
import { closeGap, lockTaskList } from "./positions.js";

const addTaskSchema = z.object({ taskListId: idSchema, title: titleSchema });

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
