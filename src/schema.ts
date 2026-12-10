import SchemaBuilder from "@pothos/core";

const builder = new SchemaBuilder({});

builder.queryType({
  fields: (t) => ({
    hello: t.string({
      args: {
        name: t.arg.string({ required: false }),
      },
      resolve: (_, args) => `Hello, ${args.name ?? "World"}!`,
    }),
  }),
});

export const schema = builder.toSchema();
