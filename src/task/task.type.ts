import { z } from "zod";
import { builder } from "../builder.js";
import { prisma } from "../db.js";
import { notFound } from "../errors.js";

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
      const id = z.uuid().parse(args.id);
      const task = await prisma.task.findUnique({ ...query, where: { id } });
      if (!task) throw notFound("Task", id);
      return task;
    },
  }),
);
