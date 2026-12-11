import { z } from "zod";
import { builder } from "../builder.js";
import { prisma } from "../db.js";
import { orNotFound } from "../errors.js";
import { idSchema, titleSchema } from "../validation.js";

const addTaskListSchema = z.object({ title: titleSchema });

builder.mutationField("addTaskList", (t) =>
  t.prismaField({
    type: "TaskList",
    description: "Creates an empty list for tasks to be added to.",
    args: { title: t.arg.string({ required: true }) },
    resolve: (query, _root, args) => {
      const { title } = addTaskListSchema.parse({ title: args.title });
      return prisma.taskList.create({ ...query, data: { title } });
    },
  }),
);

builder.mutationField("deleteTaskList", (t) =>
  t.field({
    type: "ID",
    description:
      "Deletes the list and all of its tasks. Returns the deleted id.",
    args: { id: t.arg.id({ required: true }) },
    resolve: async (_root, args) => {
      const id = idSchema.parse(args.id);
      await orNotFound("TaskList", id, () =>
        prisma.taskList.delete({ where: { id } }),
      );
      return id;
    },
  }),
);
