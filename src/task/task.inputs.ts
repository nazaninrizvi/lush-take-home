import { z } from "zod";
import { builder } from "../builder.js";
import { idSchema, titleSchema } from "../validation.js";

export const AddTaskInput = builder.inputType("AddTaskInput", {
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

export const addTaskSchema = z.object({
  taskListId: idSchema,
  title: titleSchema,
});

export const UpdateTaskInput = builder.inputType("UpdateTaskInput", {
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

export const updateTaskSchema = z
  .object({
    id: idSchema,
    title: titleSchema.optional(),
    completed: z.boolean().optional(),
  })
  .refine((d) => d.title !== undefined || d.completed !== undefined, {
    message: "Provide at least one of title or completed",
  });

export const MoveTaskInput = builder.inputType("MoveTaskInput", {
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

export const moveTaskSchema = z.object({
  id: idSchema,
  toPosition: z.number().int().min(0),
  toTaskListId: idSchema.optional(),
});
