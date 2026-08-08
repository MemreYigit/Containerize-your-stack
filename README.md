# Containerize your stack

A small Task API (Express + TypeScript) backed by Postgres, fully containerized with Docker
Compose. Tasks have a `title` and a `done` flag; the API supports full CRUD plus basic
filtering, stats, and a reset endpoint, and ships with interactive Swagger docs at `/docs`.

## Run it

One command starts the API and the database, creates the `tasks` table, and seeds it with
three sample tasks:

```bash
cp .env.example .env
docker compose up
```

The API is then available at `http://localhost:3000`.

## Configuration

Copy [.env.example](.env.example) to `.env` and fill in real values before running the app
**outside** of Docker (e.g. `npm run dev` on your host). `.env` is git-ignored — never commit it.

| Variable       | Description                                    |
| -------------- | ----------------------------------------------- |
| `DATABASE_URL` | Postgres connection string, e.g. `postgres://postgres:YOUR_PASSWORD@localhost:5432/YOUR_DATABASE` |

Note: when running via `docker compose up`, the `api` service already gets a working
`DATABASE_URL` from [compose.yaml](compose.yaml) pointing at the `db` service, so `.env` isn't
required for the containerized stack — only for running the app directly on your host.

## Endpoints

| Method | Path         | Description                                      | Success | Errors |
| ------ | ------------ | ------------------------------------------------- | ------- | ------ |
| GET    | `/tasks`     | List tasks (supports `done`, `search`, `limit`, `offset` query params) | 200 | 400 |
| GET    | `/tasks/:id` | Get a single task by id                            | 200 | 400, 404 |
| POST   | `/tasks`     | Create a task (`{ "title": string }`)              | 201 | 400 |
| PUT    | `/tasks/:id` | Update a task's `title` and/or `done`              | 200 | 400, 404 |
| DELETE | `/tasks/:id` | Delete a task                                       | 204 | 400, 404 |
| GET    | `/stats`     | Total / done / open task counts                     | 200 | – |
| POST   | `/reset`     | Truncate and reseed the `tasks` table               | 200 | – |
| GET    | `/health`    | Health check                                         | 200 | – |
| GET    | `/docs`      | Swagger UI                                           | 200 | – |

## Example

```
$ curl -i -X POST http://localhost:3000/tasks -H "Content-Type: application/json" -d '{"title":"Buy milk"}'
HTTP/1.1 201 Created
X-Powered-By: Express
Content-Type: application/json; charset=utf-8
Content-Length: 87

{"message":"Task created successfully","task":{"id":4,"title":"Buy milk","done":false}}
```

## Data in Postgres

Verified directly against the running `db` container via `docker compose exec db psql -U postgres -d tasks`:

```
$ docker compose exec db psql -U postgres -d tasks -c "\dt" -c "SELECT * FROM tasks;"
         List of relations
 Schema | Name  | Type  |  Owner
--------+-------+-------+----------
 public | tasks | table | postgres
(1 row)

 id | title  | done
----+--------+------
  1 | Task 1 | f
  2 | Task 2 | t
  3 | Task 3 | f
(3 rows)
```

## Stack

- Node.js + TypeScript ([server.ts](server.ts), run via `tsx`)
- Express
- `pg` (node-postgres)
- Postgres 16
- Docker Compose ([compose.yaml](compose.yaml)) — `api` waits on the `db` healthcheck before starting
