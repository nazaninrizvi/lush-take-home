import { prisma } from "../src/db.js";

const tasks = (items: [title: string, completed: boolean][]) =>
  items.map(([title, completed], position) => ({ title, completed, position }));

async function main() {
  await prisma.taskList.deleteMany();

  const christmasDay = await prisma.taskList.create({
    data: {
      title: "Christmas Day",
      tasks: {
        create: tasks([
          ["Buy gifts", true],
          ["Buy groceries", false],
          ["Wrap gifts", true],
          ["Make seating plan", true],
          ["Get out extra china from china cabinet", false],
        ]),
      },
    },
    include: { tasks: true },
  });

  const lushTasks = await prisma.taskList.create({
    data: {
      title: "Lush Tasks",
      tasks: {
        create: tasks([
          ["Project setup", true],
          ["Prisma data model", true],
          ["Pothos builder and object types", true],
          ["Error handling foundation", true],
          ["Seed data and queries", false],
          ["Basic mutations", false],
          ["moveTask", false],
          ["Vitest and moveTask tests", false],
          ["Avoid N+1", false],
          ["README", false],
        ]),
      },
    },
    include: { tasks: true },
  });

  console.log(
    `Seeded "${christmasDay.title}" (${christmasDay.tasks.length} tasks)`,
  );
  console.log(`Seeded "${lushTasks.title}" (${lushTasks.tasks.length} tasks)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
