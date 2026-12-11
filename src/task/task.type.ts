import { z } from "zod";
import { builder } from "../builder.js";
import { prisma } from "../db.js";
import { notFound } from "../errors.js";
import { MAX_PAGE_SIZE, paginationSchema } from "../pagination.js";
import { idSchema } from "../validation.js";

builder.prismaObject("Task", {
  description: "A single task, within a TaskList.",
  fields: (t) => ({
    id: t.exposeID("id"),
    title: t.exposeString("title"),
    completed: t.exposeBoolean("completed"),
    position: t.exposeInt("position"),
    taskList: t.relation("taskList"),
  }),
});

builder.queryField("task", (t) =>
  t.prismaField({
    type: "Task",
    args: { id: t.arg.id({ required: true }) },
    resolve: async (query, _root, args) => {
      const id = idSchema.parse(args.id);
      const task = await prisma.task.findUnique({ ...query, where: { id } });
      if (!task) throw notFound("Task", id);
      return task;
    },
  }),
);

const tasksArgsSchema = paginationSchema.extend({
  taskListId: idSchema,
  completed: z.boolean().optional(),
});

builder.queryField("tasks", (t) =>
  t.prismaField({
    type: ["Task"],
    description: `Tasks in a list, in position order. Max page size ${MAX_PAGE_SIZE}.`,
    args: {
      taskListId: t.arg.id({ required: true }),
      completed: t.arg.boolean(),
      limit: t.arg.int(),
      offset: t.arg.int(),
    },
    resolve: async (query, _root, args) => {
      const input = tasksArgsSchema.parse({
        taskListId: args.taskListId,
        completed: args.completed ?? undefined,
        limit: args.limit ?? undefined,
        offset: args.offset ?? undefined,
      });

      const list = await prisma.taskList.findUnique({
        where: { id: input.taskListId },
        select: { id: true },
      });
      if (!list) throw notFound("TaskList", input.taskListId);

      return prisma.task.findMany({
        ...query,
        where: { taskListId: input.taskListId, completed: input.completed },
        orderBy: { position: "asc" },
        take: input.limit,
        skip: input.offset,
      });
    },
  }),
);
