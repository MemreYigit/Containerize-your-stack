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

Copy [.env.example](.env.example) to `.env` and fill in real values. `.env` is git-ignored —
never commit it; only the placeholder-filled `.env.example` is tracked.

| Variable            | Description                                    |
| ------------------- | ----------------------------------------------- |
| `POSTGRES_PASSWORD` | Password Postgres is initialized with; also used to build the `api` container's `DATABASE_URL`. Read by [compose.yaml](compose.yaml) via Compose's automatic `.env` substitution — no credentials are hardcoded there. |
| `POSTGRES_DB`       | Database name Postgres is initialized with, and that `DATABASE_URL` points at. |
| `DATABASE_URL`      | Postgres connection string, e.g. `postgres://postgres:YOUR_PASSWORD@localhost:5432/YOUR_DATABASE`. Only used when running the app **outside** Docker (e.g. `npm run dev` on your host) — the containerized `api` service builds its own from `POSTGRES_PASSWORD`/`POSTGRES_DB` instead. |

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
| GET    | `/health`    | Health check — runs `SELECT 1` against Postgres      | 200 | 503 |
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

## Why volumes exist

A container's writable layer dies with the container: `docker run postgres` (no `-v`), create rows, `docker rm`
it, start a fresh one — the `tasks` table is simply gone, because Postgres never wrote its data anywhere
outside that ephemeral layer. The `taskdata` volume in [compose.yaml](compose.yaml) keeps `/var/lib/postgresql/data`
on the host instead, so the data outlives any single `db` container.

## Image size

The [Dockerfile](Dockerfile) is multi-stage: a `builder` stage installs full `npm` deps and compiles
TypeScript to plain JS with `tsc`, then the final stage installs only production deps and copies in
the compiled `dist/`, leaving `typescript`, `tsx`, `esbuild`, and `@types/*` out of the shipped image.

| | Size |
| - | - |
| Before (single-stage, `tsx` + devDependencies included) | 372MB |
| After (multi-stage, compiled JS + production deps only) | 283MB |

## Stack

- Node.js + TypeScript ([server.ts](server.ts), run via `tsx` locally / compiled with `tsc` for the image)
- Express
- `pg` (node-postgres)
- Postgres 16
- `redis` (node-redis) — not used by any endpoint yet, wired up ahead of a later feature
- Redis 7
- Docker Compose ([compose.yaml](compose.yaml)) — `api` waits on the `db` and `redis` healthchecks before starting
