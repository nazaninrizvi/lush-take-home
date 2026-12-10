import SchemaBuilder from "@pothos/core";

import { builder } from "./builder.js";
import "./taskList/taskList.type.js";
import "./task/task.type.js";

builder.queryField("hello", (t) => t.string({ resolve: () => "world" }));

export const schema = builder.toSchema();
