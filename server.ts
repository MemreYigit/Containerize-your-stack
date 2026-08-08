import express, {type Express, type Request, type Response} from 'express';

const app: Express = express();
const port = 3000;

const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require('./openapi.json');
const Database = require('better-sqlite3');

app.use(express.json());

const db = new Database('tasks.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    done BOOLEAN NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )
`);

const SEED_TASKS = [
  { id: 1, title: 'Task 1', done: false },
  { id: 2, title: 'Task 2', done: true },
  { id: 3, title: 'Task 3', done: false },
];

const taskCount = db.prepare('SELECT COUNT(*) as count FROM tasks')

if (taskCount.get().count === 0) {
  const insert = db.prepare('INSERT INTO tasks (id, title, done) VALUES (?, ?, ?)')
  const seed = db.transaction((tasks: typeof SEED_TASKS) => {
    for (const task of tasks) {
      insert.run(task.id, task.title, task.done ? 1 : 0)
    }
  });
  seed(SEED_TASKS);
};

app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// Get all tasks extended with done status, search query and offset/limit pagination
app.get('/tasks', (req: Request, res: Response) => {
  const { done, search, offset, limit } = req.query;
  
  let sql = `SELECT * FROM tasks WHERE 1=1`;
  const params: (string | number)[] = [];

  if (done !== undefined) {
    if (done !== 'true' && done !== 'false') {
      return res.status(400).json({ error: 'Invalid done query parameter' });
    }
    sql += ' AND done = ?'
    params.push(done === 'true' ? 1 : 0);
  }

  if (search !== undefined) {
    const word = String(search).trim();
    if (word === '') {
      return res.status(400).json({ error: 'Search must not be empty' });
    }
    const escaped = word.toLowerCase().replace(/[\\%_]/g, '\\$&');
    sql += " AND LOWER(title) LIKE ? ESCAPE '\\'";
    params.push(`%${escaped}%`);
  }

  sql += " ORDER BY id";

  // --- pagination ---
  let limitNum: number | undefined;
  if (limit !== undefined) {
    if (typeof limit !== 'string' || limit.trim() === '') {
      return res.status(400).json({ error: 'Invalid limit query parameter' });
    }
    limitNum = Number(limit);
    if (!Number.isFinite(limitNum) || limitNum < 0) {
      return res.status(400).json({ error: 'Invalid limit query parameter' });
    }
  }

  let offsetNum = 0;
  if (offset !== undefined) {
    if (typeof offset !== 'string' || offset.trim() === '') {
      return res.status(400).json({ error: 'Invalid offset query parameter' });
    }
    offsetNum = Number(offset);
    if (!Number.isFinite(offsetNum) || offsetNum < 0) {
      return res.status(400).json({ error: 'Invalid offset query parameter' });
    }
  }

  // SQLite requires LIMIT to be present if OFFSET is used
  if (offsetNum > 0 && limitNum === undefined) {
    limitNum = -1; // -1 means "no limit" in SQLite
  }
  if (limitNum !== undefined) {
    sql += ' LIMIT ? OFFSET ?';
    params.push(limitNum, offsetNum);
  }

  const rows = db.prepare(sql).all(...params);
  return res.json(rows);
});

// Get task
app.get('/tasks/:id', (req: Request, res: Response) => {
  const taskId = Number(req.params.id);

  if (!Number.isInteger(taskId)) {
    return res.status(400).json({ error: 'Invalid task ID' });
  }

  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);

  if (!task) {
    return res.status(404).json({ error: `Task ${taskId} not found` });
  }

  return res.json(task);
});

// Create task
app.post('/tasks', (req: Request, res: Response) => {
  const title = req.body?.title;
  if (typeof title !== 'string' || title.trim() === '') {
    return res.status(400).json({ error: 'Title is required and cannot be empty' });
  }

  const result = db
    .prepare(`INSERT INTO tasks (title, done) VALUES (?, 0)`)
    .run(title.trim());

  const row = db
    .prepare(`SELECT * FROM tasks WHERE id = ?`)
    .get(result.lastInsertRowid);

  return res.status(201).json({ message: 'Task created successfully', task: row });
});

// Update task
app.put('/tasks/:id', (req: Request, res: Response) => {
  const taskId = Number(req.params.id);

  if (!Number.isInteger(taskId)) {
    return res.status(400).json({ error: 'Invalid task ID' });
  }

  const row = db.prepare(`SELECT * FROM tasks WHERE id = ?`).get(taskId);

  if(!row) {
    return res.status(404).json({ error: `Task ${taskId} not found` });
  }

  const { title, done } = req.body ?? {};
  const hasTitle = Object.prototype.hasOwnProperty.call(req.body ?? {}, 'title');
  const hasDone = Object.prototype.hasOwnProperty.call(req.body ?? {}, 'done');

  if (!hasTitle && !hasDone) {
    return res.status(400).json({ error: 'Request body must include title and/or done' });
  }

  let nextTitle = row.title;
  let nextDone = row.done;

  if (hasTitle) {
    if (typeof title !== 'string' || title.trim() === '') {
      return res.status(400).json({ error: 'Title cannot be empty' });
    }
    nextTitle = title.trim();
  }

  if (hasDone) {
    if (typeof done !== 'boolean') {
      return res.status(400).json({ error: 'Done must be a boolean' });
    }
    nextDone = done ? 1 : 0;
  }

  db.prepare(
    `UPDATE tasks SET title = ?, done = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(nextTitle, nextDone, taskId);

  const updated = db.prepare(`SELECT * FROM tasks WHERE id = ?`).get(taskId);
  res.json(updated);
});

// Delete task
app.delete('/tasks/:id', (req: Request, res: Response) => {
  const taskId = Number(req.params.id)

  if (!Number.isInteger(taskId)) {
    return res.status(400).json({ error: 'Invalid task ID' });
  }

  const result = db.prepare(`DELETE FROM tasks WHERE id = ?`).run(taskId);

  if (result.changes === 0) {
    return res.status(404).json({ error: `Task ${taskId} not found` });
  }

  res.status(204).send();
});

app.get('/stats', (req: Request, res: Response) => {
  const totalTasks = db.prepare('SELECT COUNT(*) as count FROM tasks').get().count;
  const doneTasks = db.prepare('SELECT COUNT(*) as count FROM tasks WHERE done = 1').get().count;
  const openTasks = totalTasks - doneTasks;

  return res.json({total: totalTasks, done: doneTasks, open: openTasks})
});

app.post('/reset', (req: Request, res: Response) => {
  const insert = db.prepare('INSERT INTO tasks (id, title, done) VALUES (?, ?, ?)');
  const reset = db.transaction((seedTasks: typeof SEED_TASKS) => {
    db.exec('DELETE FROM tasks');
    db.exec(`DELETE FROM sqlite_sequence WHERE name = 'tasks'`);
    for (const task of seedTasks) {
      insert.run(task.id, task.title, task.done ? 1 : 0);
    }
  });
  reset(SEED_TASKS);

  const rows = db.prepare('SELECT * FROM tasks ORDER BY id').all();
  return res.json({ message: 'Tasks reset successfully', tasks: rows });
});

app.get('/', (req: Request, res: Response) => {
  return res.json({ name: 'Task API', version: '1.0', endpoints: ["/tasks"] });
});

app.get('/health', (req: Request, res: Response) => {
  return res.json({ status: 'OK' });
});

app.listen(port, () => {
  console.log(`Server is running at http://localhost:${port}`);
});