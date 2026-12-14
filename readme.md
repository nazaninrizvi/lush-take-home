<a name="readme-top"></a>

<br />
<div align="center">
  <h3 align="center">Lush - Midweight backend developer take home project</h3>

  <p align="center">
    A GraphQL API for task lists with user-defined ordering, built with Node, TypeScript, GraphQL Yoga, Pothos, Prisma (Postgres), Zod and Vitest.
  </p>
</div>

- **GraphQL Yoga**: the HTTP server that handles GraphQL requests
- **Pothos**: defines the schema in TypeScript, with the Prisma plugin for types and batching
- **Zod**: validates input values inside resolvers
- **Prisma**: database access and migrations
- **PostgreSQL**: stores the data and enforces the constraints (unique positions, cascade delete)

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>
  <ol>
    <li><a href="#getting-started">Getting Started</a>
      <ul>
        <li><a href="#prerequisites">Prerequisites</a></li>
        <li><a href="#setup">Setup</a></li>
        <li><a href="#scripts">Scripts</a></li>
        <li><a href="#example-usage">Example usage</a></li>
      </ul>
    </li>
    <li><a href="#decisions">Decisions</a>
      <ul>
        <li><a href="#pagination">Pagination</a></li>
        <li><a href="#ordering-strategy">Ordering strategy</a></li>
        <li><a href="#deleting-a-list">Deleting a list</a></li>
        <li><a href="#error-handling">Error handling</a></li>
        <li><a href="#testing">Testing</a></li>
      </ul>
    </li>
    <li><a href="#bonus">Bonus</a></li>
    <li><a href="#improvements">Improvements</a></li>
    <li><a href="#ai-usage">AI usage</a></li>
  </ol>
</details>

<!-- GETTING STARTED -->

## Getting Started

### Prerequisites

- **Node 22** (pinned in `.nvmrc`)

  ```sh
  nvm install && nvm use
  node -v   # v22.x
  ```

- **PostgreSQL 16**, e.g. via [Docker](https://docs.docker.com/get-docker/)

### Setup

1. Install dependencies (this also installs the pre-commit hook)

   ```sh
   npm install
   ```

1. Create your `.env`

   ```sh
   cp .env.example .env
   ```

1. Start Postgres

   ```sh
   docker compose up -d
   ```

1. Generate the Prisma client, run migrations and seed sample data

   ```sh
   npx prisma generate
   npx prisma migrate deploy
   npx prisma db seed
   ```

1. Start the server

   ```sh
   npm run dev
   ```

   GraphiQL is served at http://localhost:4000/graphql

### Scripts

| Command                        | What it does                                                                      |
| ------------------------------ | --------------------------------------------------------------------------------- |
| `npm run dev`                  | Start the server with reload on change                                            |
| `npm test`                     | Run the Vitest suite (uses a separate `tasks_test` database, reset automatically) |
| `npm run typecheck`            | TypeScript, no emit                                                               |
| `npm run lint` / `lint:fix`    | Biome                                                                             |
| `LOG_QUERIES=true npm run dev` | Log every SQL query (see bonus)                                                   |

### Example usage

Open http://localhost:4000/graphql and run these one at a time, replacing the `<...>` placeholders with real ids from the earlier results:

```graphql
# All lists with their tasks, in order
query AllTasks {
  taskLists {
    id
    title
    tasks {
      id
      title
      completed
      position
    }
  }
}
```

```graphql
# A page of a list's open tasks using a LIST_ID from AllTasks
query OpenTasks {
  tasks(taskListId: "<LIST_ID>", completed: false, limit: 10, offset: 0) {
    id
    title
    position
  }
}
```

```graphql
# Move a task to position 0 of another list, using a TASK_ID from OpenTasks and another LIST_ID from AllTasks (leave out toTaskListId to move within its own list)
mutation {
  moveTask(
    input: { id: "<TASK_ID>", toPosition: 0, toTaskListId: "<OTHER_LIST_ID>" }
  ) {
    id
    position
    taskList {
      title
    }
  }
}
```

## Decisions

### Pagination

My pagination strategy was to use page limits/offsets. The client asks for a page size (or the limit; the default being 20 and the maximum is 50), and how many tasks to skip (offset). An example is if the client requested page 3 where the limit was 20, the offset would be 40 and so we would return the 41st–60th tasks in order. A drawback of using this method is that pages aren't stable if the list changes between requests. If a task is added, deleted or moved, everything after it shifts, so a client can see the same task twice or miss one. Another drawback to using limits/offsets is that it can be slow, particularly when you get to deeper pages. This is because you're throwing away the offset data on each page, because the database still reads every skipped row. The bigger the offset (e.g. page 20 at 50 per page skips 950 rows), the more wasted work and the slower it would be to fetch the data.

An alternative approach to completing this requirement was to use cursor-based pagination (the Relay Connections spec), where the client asks for "20 tasks after this one" ("this one" being the cursor). A drawback of cursor-based pagination is that it doesn't naturally support jumping to a specific page, and obtaining a total page count would require a separate count query.

Ultimately I felt that limit/offset was a better strategy. I felt that from a user experience point of view jumping directly to a page, rather than going through the whole list page-by-page, is useful. Cursor-based pagination is also more complicated to implement due to it needing a stable, unique sort key. As this API sorts tasks by position, which changes every time a task moves, implementing the cursor-based pagination would have required extra design and I was concerned about designing and implementing it in time. My biggest worry about my choice to use limits/offsets was that someone could miss an important task if it was moved while they were going through the list, however, I think that the trade-off is acceptable, because lists are typically small enough to fit on one page, and clients can refetch after changes.

### Ordering strategy

The initial order of a TaskList is determined when a new task is added; it is appended to the end of the list, and users can reorder them. Each task has a position, with the rule that there are no gaps in the list and no duplicates, so two tasks cannot both be at position 2. In order to move a task's position within a list, I have split the move into 4 steps. In the explanation below, the task I want to move is called "task Alpha" and the desired position for the task is called "position x":

1. Move "task Alpha" - the task gets moved to the end of the list.
2. "Fill in the gap" - the position of all of the tasks that were originally higher than "task Alpha" (as in if "task Alpha" was in position 4 originally, everything in a position greater than 4) get moved down the list by one (ie if there was a task in position 5 before "task Alpha" moved to the end of the list, now it would be position 4).
3. Make a gap for the desired position ("position x") - This is where every task that is at a position that is at an index that is the same or higher than "position x" shifts up by one, which frees up "position x".
4. Move "task Alpha" to the desired position - Now that there is space in "position x" for "task Alpha", "task Alpha" is able to safely move to its desired position.

For steps 2 and 3, because we cannot control the order that positions get updated, and Postgres checks the no-duplicates rule after every row it updates (not once at the end), they are each broken down into two sub-steps. First, we assign them negative positions, and once all tasks that need to be shifted are updated with negative positions, they are flipped to their positive position. For example with step 3, every task that is at a position at or higher than "position x" gets a negative number. If "position x" is 2, and the list has 5 tasks, what was originally at position 2 gets moved to position -3, what was position 3 becomes -4 and what was position 4 becomes -5. Once they are all negative, they get flipped back to their positive position, which is a real position in the list. These extra steps to make the numbers negative are to satisfy the rule where you cannot have two tasks in one position, because if we didn't do this intermediary step, we could be trying to move a task to a position where another task still is and hasn't moved from yet. These steps work whether the task moves up or down a list, and across lists too: a cross-list move fills the gap in the old list and makes a gap in the new one. There's one code path for every kind of move and fewer cases to get wrong.

A potential problem that could arise is if two separate users wanted to change the position of two different tasks at the same time, their steps could interleave, and the no-gaps/no-duplicates rule could be broken, because it could lead to the steps not being cleanly executed. To stop this, every move, delete and add mutation runs inside a database transaction, which first locks the list it is changing. Any other request that needs the same list needs to wait until the first one has finished.
Another problem with concurrent moves that I solved was if there were cross-list moves, for example I have two lists seeded; christmasDay and lushTasks. If someone tried to move a task from christmasDay to lushTasks (move A) at the same time that someone else tried to move a task from lushTasks to christmasDay (move B), they would hit a deadlock, because move A would get the lock for christmasDay and need the lock for lushTasks to successfully carry out the move, but move B would get the lock for lushTasks. To prevent this, both requests lock the lists in the same order (sorted by id), so that they both try to lock the same list first. Whichever request gets there first goes ahead, and the other waits without holding any locks, so there's nothing to deadlock on.
Finally, a request might have to wait for a lock while another request moves the same task to a different list. For example, two people move "task Alpha" out of christmasDay at the same time, one into lushTasks and one into a third list. Once the second request gets its lock, Alpha is no longer in christmasDay, so that request would be holding the lock for the wrong list. Instead of carrying on, it re-reads the task, sees it has moved, and returns a CONFLICT error asking the client to retry. This stops it from changing positions in a list the task isn't in any more.

An alternative approach to solve this requirement is fractional indexing, which allows you to move items in a list without touching any other items except the item that was moved. An example, is if I have three tasks A, B and C in the positions 1, 2 and 3 respectively, if I wanted to move task C to be in between task A and task B, the new position for task C would be 1.5 and so on. This is nice because I wouldn't have touched the position of task B, and for a larger scale with many tasks, this does cut down a lot of computational work. The drawbacks to this approach are that there is limited precision, if for example each time you moved a task just after task A, it would go from 2 -> 1.5 -> 1.25 -> 1.125 -> 1.0625 etc. and you run out of precision after around 54 divisions. Another drawback is the positions are quite arbitrary. Over time, the "position" could become meaningless - it would be hard to quickly find what was actually at position 2 if the second task in the list was actually at position 1.0325. Someone querying the database might not know this and it makes it difficult to use. Although the trade-off by using my method is that a move can update many rows in a long list, which might take more time, I think this is fine for to-do lists.

### Deleting a list

When deleting a TaskList, I used a cascade delete, which means that all tasks inside that list are also deleted. I chose this because a task should not be able to exist without having a list - even if a list just had one task in it, it still needed to be a list. You can see this in the schema: every task has a required taskListId, and the relation uses onDelete: Cascade. The biggest advantage of doing it this way is that the database does the cascade itself and tasks are not left behind without a list. The other options that I could have used were refusing to delete a list that was not empty or where all of the tasks were not complete, moving the tasks to another list or doing a soft delete, where the list was marked as deleted (given a "deletedAt" timestamp), but it still existed in the database, so could be restored at another time. I think having a soft delete is the best out of these alternative options, and I do see it being useful - it's used in other applications, for example when deleting a digital photo or email will send it to a recently deleted folder, where you have 30 days to restore it, or having a recycle bin/bin application on computers to recover deleted files. If I had more time, I'd have added soft deletes to make deleting a list recoverable.

### Error handling

Every error that the API returns has a message and a code, so clients can handle errors by code instead of by matching message text. There are four types of errors that the API could come across: NOT_FOUND, VALIDATION_ERROR, CONFLICT or INTERNAL.

- NOT_FOUND would be thrown if a query was made to request a resource that did not exist, ie. a Task or TaskList id that doesn't exist. The error also includes which entity and id weren't found. This is thrown either when a lookup finds nothing, or when Prisma reports 'record not found'.
- VALIDATION_ERRORs would be thrown if a query or mutation had an invalid value, for example trying to move a task to a position that was out of range. There are two layers of validation. First, GraphQL checks that the query matches the schema, and Yoga returns GRAPHQL_VALIDATION_FAILED. Then, inside the resolver, Zod checks the values (e.g. a position out of range), and the API returns VALIDATION_ERROR with an issues list containing each field's path and message.
- CONFLICT errors were mentioned earlier in the ordering strategy/concurrency section, and are thrown when there are two requests to move a task to two different lists. When the second request has finished waiting for its lock, it gets this CONFLICT error because the task no longer exists on the list it was initially at, so the client is prompted to retry.
- INTERNAL errors would be thrown if there was anything unexpected. The error is logged using console.error on the server, stopping sensitive information like SQL queries or stack traces from becoming exposed. The client only receives 'Internal server error', which is a lot more secure. This is handled in maskError in errors.ts, which Yoga calls for every error.

An alternative approach for error handling I could have done was to use "errors as data", where errors are part of the schema itself, for example moveTask could return the shape `Task | NotFoundError | ConflictError`. The advantage of doing this would be that it would make errors fully typed for the client, but as every mutation would need its own error type, I felt that using error codes was a more manageable approach, and it allowed it to be more consistent across the API.

### Testing

I chose integration tests over unit tests because the behaviour that matters most in this task (ordering, transactions, locks and the unique constraint) lives in the database, so mocking Prisma would have tested none of it. Each test sends a GraphQL request to the Yoga server in memory (`yoga.fetch`) and checks the result in a real Postgres database. This also tests the schema, Zod validation and error codes together.

The tests use a separate `tasks_test` database, so they never touch the dev data. It's reset and migrated before the run, and every table is emptied before each test, so tests can't affect each other. Test files run one at a time because they share the database. The tests also run in GitHub Actions on every push and pull request.

There are 20 tests:

- **6 for `moveTask` within a list:** moving up, down, to the first and last positions, to the same position, and positions past the end or negative (which must change nothing)
- **6 for `moveTask` across lists:** into the middle, to the end, into an empty list, past the end of the destination, and a missing task or destination list
- **1 for keeping order well-defined:** 200 random moves across three lists, checking after each one that no task was lost or duplicated. The random numbers are seeded, so any failure can be reproduced exactly.
- **3 for concurrency:** many moves on one list at the same time, two racing cross-list moves of the same task (one wins, the other gets `CONFLICT`), and a delete racing a move
- **2 for `deleteTask`:** it closes the gap, and returns `NOT_FOUND` for a missing task
- **2 for `deleteTaskList`:** deleting a list also deletes all its tasks (the cascade) without touching other lists, and `NOT_FOUND` for a missing list

Whenever a test reads a list, the helper `titlesIn` also checks that the positions are exactly 0 to n−1, so every test checks the ordering rule, not just the ordering tests. Responses are parsed with Zod rather than cast, so a test also fails if an error is missing its code.

The trade-off is that integration tests are slower and need Postgres running. With more time, I'd add fast unit tests for the pure functions (`toAppError`, `maskError`, the Zod schemas) and tests for the remaining queries and mutations.

## Bonus

I did two of the bonus tasks: avoiding n+1 and adding linting with a git hook.

Avoiding N+1 - Resolvers use Pothos's Prisma plugin: `t.prismaField` and `t.relation` which turn the GraphQL selection into a single Prisma query. They are then passed to each resolver as `query`. Nested relations are loaded in a batch instead of one query per list. To prove this, I added logging using the script `LOG_QUERIES=true npm run dev`. After running this, if you query `taskLists { tasks { title } }`, you can see that Prisma runs two SQL queries (one for the lists, then one for all their tasks with `WHERE task_list_id IN (...)`). If you add more lists and rerun this query, you can see that it stays at two.

Linting with a git hook - Biome handles linting and formatting. A Husky pre-commit hook runs `biome check` on staged files, with warnings treated as errors, so problems are caught before they're committed. CI runs the same check on every push and pull request.

## Improvements

With more time I would have liked to improve or slightly alter some of the decisions that I made

- For the pagination, I would implement a deferred join which would mitigate the slower request times for the deeper pages. This is where you find just the ids for the page first, using the index, and then fetch the full rows for only those ids
- For moves, I would have loved to try to come up with a way to only shift the tasks between the old and new position, or add an if-statement to see if the old position was higher up than the new position. I think there must be a way to have fewer moves that don't involve fractional indexing, and I would have loved to come up with a cleaner solution.
- For deletion I would add soft-delete, so that deleted lists can be restored, or at the very least, so that tasks can be moved to other lists. I would have done this by adding a deletedAt timestamp to the TaskList model and a mutation to restore TaskLists with deletedAt timestamps that are non null.
- For testing, I would have loved to start testing earlier. While I was doing manual testing throughout each step, I think that having written tests throughout the process would have been better, so I would have followed a process of TDD more thoroughly. I think that because I asked Claude to help me split my tasks into tickets I didn't think to include unit tests until writing this README, and reviewing the code again, so if I were to expand the project, I would start that practice.

## AI Usage

I used AI to assist me in this task.

Tools - Claude (chat only; no autocomplete or coding agents) throughout the project, and ChatGPT to review the finished README and code. I didn't use any agent instruction files (e.g. `CLAUDE.md` or `AGENTS.md`).

### What was AI-generated vs hand-written

- Code that was mostly AI-suggested, then adapted and tested by me: the move algorithm and locking, the test suite and helpers, error masking, and the CI workflow
- A mix; I did the first version and accepted some improvements from Claude's review: the Pothos types, queries and mutations, the Prisma schema, and the Zod input schemas
- Mostly mine: the seed data, the order I did the work in, the final decisions on pagination, ordering, deletion and errors, and this README (Claude drafted parts of some sections, which I rewrote in my own words)

How I checked it: everything was run through typecheck, Biome and the tests in CI. Each query and mutation was also tested manually in GraphiQL, and I made sure I could explain any code before committing it.

### Other ways AI was used

Breaking tasks into tickets - I used Claude to help me break this work into 10 tasks which I treated as tickets. They were the 10 tasks that were seeded in the "Lush tasks" TaskList. While this was really helpful as a rough structure, as I progressed through the task, there were things that I realised that I wanted to do in different order to what Claude suggested, for example not having a GitHub Action for the lint and typechecking felt weird to me, so I moved that ticket up to do earlier.

Helping me find specific resources - I also used Claude to help me find resources for some of the technologies I was less familiar with, for example I hadn't used either GraphQL Yoga or Pothos prior to this task, and I wanted to fully understand the code I was writing without spending too long looking across multiple resources to find the best documentation or tutorials, so I asked for resources to help. As I went along in the task, I asked Claude to help quiz me on the concepts so that I understood what I was doing.

Proofreading - at the end of the task, I asked Claude to check my work to make sure I fully met the brief. From that proofread, I found out that I was missing some crucial things, for example having descriptions everywhere, and it also helped me find some bugs, for example I had a bug with deleteTask, where if a task was being moved to another list at the same time it was being deleted, the delete could lock the wrong list and leave a gap in the other one. I fixed it so deleteTask checks for this and returns CONFLICT, the same as moveTask, and added a test for it.
