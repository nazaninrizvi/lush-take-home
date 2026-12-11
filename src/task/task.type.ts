import { z } from "zod";
import { builder } from "../builder.js";
import { prisma } from "../db.js";
import { notFound } from "../errors.js";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  paginationSchema,
} from "../pagination.js";
import { idSchema } from "../validation.js";

builder.prismaObject("Task", {
  description: "A single task within a task list.",
  fields: (t) => ({
    id: t.exposeID("id"),
    title: t.exposeString("title"),
    completed: t.exposeBoolean("completed", {
      description: "Whether the task is done.",
    }),
    position: t.exposeInt("position", {
      description:
        "Zero-based order within its list. Positions are always 0 to n-1 with no gaps.",
    }),
    taskList: t.relation("taskList", {
      description: "The list this task belongs to.",
    }),
  }),
});

builder.queryField("task", (t) =>
  t.prismaField({
    type: "Task",
    description: "A single task by id. Returns NOT_FOUND if it doesn't exist.",
    args: { id: t.arg.id({ required: true, description: "The task's id." }) },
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
      taskListId: t.arg.id({
        required: true,
        description: "The list to read tasks from.",
      }),
      completed: t.arg.boolean({
        description:
          "Only return completed (true) or open (false) tasks. Leave out for all.",
      }),
      limit: t.arg.int({
        description: `Page size, 1 to ${MAX_PAGE_SIZE}. Defaults to ${DEFAULT_PAGE_SIZE}.`,
      }),
      offset: t.arg.int({
        description: "Number of tasks to skip. Defaults to 0.",
      }),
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
