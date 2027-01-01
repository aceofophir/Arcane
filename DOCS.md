# Arcane technical guide

How to install, run, call, operate and extend Arcane. `README.md` is the short introduction.

1. [Architecture](#1-architecture)
2. [Installation](#2-installation)
3. [Configuration](#3-configuration)
4. [Deployment](#4-deployment)
5. [Security model](#5-security-model)
6. [API reference](#6-api-reference)
7. [Record modules](#7-record-modules)
8. [Payroll](#8-payroll)
9. [Data model](#9-data-model)
10. [Extending Arcane](#10-extending-arcane)
11. [Operations](#11-operations)
12. [Testing](#12-testing)
13. [Known limits](#13-known-limits)

## 1. Architecture

| Layer | Technology |
|---|---|
| API | OphirScript with the Phoenix framework, in `server/` |
| Database | MariaDB through the Scepter driver |
| Frontend | Abyssal, built with Vite, in `web/` |
| Files | Uploaded documents on the API server's disk |

```
browser ──> HTTPS proxy ──> primary process
                              ├── worker 1 ──┐
                              ├── worker 2 ──┼── MariaDB
                              └── worker N ──┘
                                     └── UPLOAD_DIR (local disk)
```

The primary only watches the workers. Workers share one port and handle all requests. They share no memory: sessions, lockout counters and locks are all in the database.

| Path | Contents |
|---|---|
| `server/src/app.oph` | Entry point, middleware, generic record routes, error handling |
| `server/src/serve.oph` | Starts and supervises workers |
| `server/src/lock.oph` | Cross-worker locks (MariaDB `GET_LOCK`) |
| `server/src/auth.oph` | Passwords, one-time codes, sessions, role checks, audit, notifications |
| `server/src/engine.oph` | Permission-checked CRUD and workflow engine |
| `server/src/resources.oph` | Definitions of the record modules |
| `server/src/menu.oph` | Navigation for each role |
| `server/src/payroll.oph` | Payroll calculation, approval and exports |
| `server/src/routes/` | Sign-in, people, time and documents, dashboards and administration |
| `server/schema.sql`, `server/seed.oph` | Tables and starting data |
| `server/lib/` | Bundled Phoenix and Scepter |
| `web/src/` | Frontend pages and API client |
| `ophir/` | The OphirScript interpreter source |

## 2. Installation

### Requirements

- Linux
- Nim 2.x and a C compiler, to build OphirScript
- OpenSSL 3 (`libssl3`) and PCRE2 (`libpcre2-8-0`) at run time
- MariaDB (tested with 10.11)
- Node.js 20.19+ or 22.12+, for the frontend

### Steps

```sh
# build the interpreter
cd ophir && ./build.sh && cd ..
export PATH="$PWD/ophir/bin:$PATH"
```

Create the database in the `mariadb` client:

```sql
CREATE DATABASE arcane CHARACTER SET utf8mb4;
CREATE USER 'arcane'@'127.0.0.1' IDENTIFIED BY 'choose-a-password';
GRANT ALL ON arcane.* TO 'arcane'@'127.0.0.1';
```

```sh
export DATABASE_URL=mariadb://arcane:choose-a-password@127.0.0.1:3306/arcane
cd server
ophir seed.oph          # demo data; see below for an empty company
ophir src/app.oph       # API on http://127.0.0.1:3000

# second terminal
cd web && npm install && npm run dev     # http://localhost:5173
```

The Vite server forwards `/api` to `http://127.0.0.1:3000`. Set `API_URL` to point it elsewhere.

### Starting data

`seed.oph` creates the tables and does nothing more if any user already exists.

- **Demo:** `ophir seed.oph`. Accounts are `employee@`, `ben@`, `manager@`, `hr@`, `finance@`, `exec@` and `admin@arcane.test`. The password is `Arcane-demo-2026`, or `DEMO_PASSWORD` if set.
- **Real use:** on a new database, create only an administrator, an HR user and three leave types. Both must change the password at first sign-in.

```sh
ADMIN_EMAIL=it@company.com ADMIN_PASSWORD='a long temporary one' \
HR_EMAIL=hr@company.com HR_PASSWORD='another long one' ophir seed.oph empty
```

The demo tax and contribution rules are **made-up samples**. An empty start has none. Enter your own under Pay rules before running payroll.

## 3. Configuration

All settings are environment variables.

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | `mariadb://arcane:arcane@127.0.0.1:3306/arcane` | Percent-encode special characters in the password. Add `?sslmode=verify-full&ca=/path/ca.pem` for a remote server |
| `HOST` | `127.0.0.1` | Listen address |
| `PORT` | `3000` | Listen port |
| `WORKERS` | cores, up to 8 | 1 to 64. `1` runs a single process |
| `UPLOAD_DIR` | `data/uploads` | Relative to the directory you start from |
| `STATIC_DIR` | unset | Serve the built frontend from this directory |
| `SECURE_COOKIE` | `false` | Set `true` behind HTTPS |
| `SESSION_HOURS` | `10` | Session lifetime |
| `LOG` | `true` | Request logging |

Each worker can open up to 11 database connections (8 for queries, 3 for locks). Keep `WORKERS × 11` below MariaDB's `max_connections`, which is 151 by default.

Company settings are stored in the database and edited by an administrator:

| Setting | Default | Meaning |
|---|---|---|
| `company` | Arcane | Name shown in the app and on letters |
| `currency` | PHP | Three-letter code |
| `tz_offset` | 480 | Company time zone, in minutes from UTC |
| `work_start` | 09:00 | Clock-ins after this are marked late |

## 4. Deployment

```sh
cd web && npm install && npm run build
cd ../server
STATIC_DIR=../web/dist SECURE_COOKIE=true ophir src/app.oph
```

Run one Arcane per database and port. Do not start several copies to get more processes; use `WORKERS`.

### HTTPS proxy

Arcane does not serve HTTPS. A starting point for nginx (not tested with this build):

```nginx
server {
  listen 443 ssl;
  server_name hr.example.com;
  ssl_certificate     /etc/ssl/hr.crt;
  ssl_certificate_key /etc/ssl/hr.key;
  client_max_body_size 10m;          # uploads are limited to 8 MB

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    add_header Strict-Transport-Security "max-age=31536000" always;
  }
}
```

### PM2

Save as `server/ecosystem.config.cjs`:

```js
module.exports = {
  apps: [{
    name: 'arcane',
    cwd: __dirname,
    script: 'src/app.oph',
    interpreter: '/absolute/path/to/ophir/bin/ophir',
    instances: 1,
    exec_mode: 'fork',
    kill_timeout: 8000,
    env: {
      DATABASE_URL: 'mariadb://arcane:PASSWORD@127.0.0.1:3306/arcane',
      PORT: '3000',
      WORKERS: '2',
      STATIC_DIR: '../web/dist',
      SECURE_COOKIE: 'true',
    },
  }],
}
```

```sh
pm2 start ecosystem.config.cjs
pm2 startup      # follow the printed command
pm2 save
```

- Keep `instances: 1` and fork mode. PM2's cluster mode is for Node only, and extra instances start extra copies of Arcane.
- `pm2 reload` restarts the app, with a short interruption.
- PM2's memory and CPU figures do not appear to include the workers.

### Process behavior

- A worker that stops is replaced after one second. More than `WORKERS + 3` stops within a minute shuts Arcane down.
- `SIGINT`, `SIGTERM` or `SIGHUP` to the primary stops the workers. Requests in progress are cut off.
- Starting a second copy on a port already in use fails with `Address already in use`. Two copies started at the same instant can both succeed and share the port.

## 5. Security model

- **Passwords:** PBKDF2-SHA256, 120,000 rounds, random salt, 10 to 200 characters.
- **Lockout:** five wrong passwords lock an account for 15 minutes. This is per account; there is no per-IP rate limit, so add one at the proxy if you need it.
- **Two-step sign-in:** optional TOTP (RFC 6238, SHA-1, 6 digits, 30 seconds). Each code works once.
- **Sessions:** random token in an `HttpOnly`, `SameSite=Strict` cookie named `arcane`. Only its hash is stored.
- **CSRF:** every request other than `GET` and `HEAD` needs the header `x-arcane: 1`.
- **Temporary passwords:** until changed, only `/me`, `/password` and `/logout` work.
- **Audit:** sign-ins, record changes, exports and document downloads are logged.

### Roles

Each user has one role. "Team" means the person and everyone below them in the reporting line.

| Role | Main access |
|---|---|
| `employee` | Own records, requests, payslips and documents; directory |
| `manager` | Also: team records and approvals, shifts, tasks, training, requisitions |
| `executive` | Team access, plus analytics, payroll view and approval, recruitment view, requisition approval |
| `hr` | All personnel records, hiring and offboarding, HR modules, analytics, audit |
| `finance` | Payroll, pay rules, expenses, invoices, budgets, analytics |
| `admin` | Users, roles, company settings, data export, audit |

Safeguards that apply whatever the role:

- Nobody approves their own request.
- HR cannot change their own salary or allowance.
- Whoever creates a payroll run cannot approve it.
- Whoever created or last edited an invoice cannot approve it.
- HR cannot change the sign-in email of an administrator, or offboard one.
- Administrators cannot change their own account on the users page.

## 6. API reference

All paths start with `/api`. Send and receive JSON. Request bodies must be objects of at most 500 KB.

### Money and dates

- **Money you send** is in major units: `1250.50`.
- **Money you receive** is in whole cents: `125050`. CSV exports use major units.
- Dates are `YYYY-MM-DD`, times are `HH:MM`, and timestamps are company local time.

### Example

```sh
B=http://127.0.0.1:3000/api

curl -c me.txt -H 'x-arcane: 1' -H 'content-type: application/json' \
  -d '{"email":"employee@arcane.test","password":"Arcane-demo-2026"}' $B/login

curl -b me.txt $B/me

curl -b me.txt -H 'x-arcane: 1' -H 'content-type: application/json' \
  -d '{"category":"Meals","amount":12.5,"expense_date":"2027-01-04","description":"Lunch"}' \
  $B/data/expenses
```

### Errors

Errors are `{"error": "message"}`.

| Status | Meaning |
|---|---|
| 400 | Invalid input |
| 401 | Not signed in, or sign-in failed. `"mfa": true` means send `code` too |
| 403 | Not allowed, or the `x-arcane` header is missing |
| 404 | Not found, or not visible to you |
| 409 | Conflict: duplicate, record changed, or wrong state |
| 429 | Too many wrong passwords |
| 500 | Server fault; details are in the server log |
| 503 | A lock stayed busy for 10 seconds; try again |

### Sign-in and account

| Method and path | Body | Notes |
|---|---|---|
| `POST /login` | `email`, `password`, `code?` | Sets the cookie |
| `POST /logout` | | |
| `GET /me` | | User, company, currency, menu, unread count |
| `POST /password` | `password`, `new_password` | Signs out other sessions |
| `POST /mfa/setup` | `password` | Returns `secret` and `uri` |
| `POST /mfa/enable` | `code` | |
| `POST /mfa/disable` | `password` | |

### People

| Method and path | Who | Notes |
|---|---|---|
| `GET /directory` | anyone | Current staff, work details only |
| `GET /profile` | anyone | Own record and leave balances |
| `PUT /profile` | anyone | Contact, emergency, bank and tax fields. Bank or tax changes need `password` |
| `GET /employees` | hr, finance | |
| `GET /employees/:id` | anyone | Fields depend on who asks |
| `POST /employees` | hr | Hire. Returns a temporary password |
| `PUT /employees/:id` | hr | |
| `POST /employees/:id/confirm` | manager of the person, hr | Onboarding to probation, then to active |
| `POST /employees/:id/offboard` | hr | `end_date` |
| `POST /employees/:id/terminate` | hr | After offboarding; disables sign-in |
| `GET /export/employees.csv` | hr | |
| `POST /import/employees` | hr | `csv` text: header plus 1 to 100 rows |

Hiring needs `first_name`, `last_name`, `email` and `hire_date`. Optional: `salary`, `allowance`, `department_id`, `position_id`, `manager_id`, `location`, `gender`, `birth_date`, `phone`, `address`, emergency, bank and tax fields.

The import reads these columns: `first_name`, `last_name`, `email`, `hire_date`, `gender`, `location`, `salary`, `allowance`. The response lists each line with its temporary password or its error.

### Time, documents, news and surveys

| Method and path | Who | Notes |
|---|---|---|
| `GET /clock`, `POST /clock` | anyone | `POST` clocks in, then out |
| `GET /documents` | anyone | HR sees all; others see their own and company files |
| `POST /documents` | anyone | Multipart: `file`, `title?`, `category?`. HR may add `employee_id` (or `company`) and `needs_signature=true` |
| `GET /documents/:id/file` | owner, hr, receipt approvers | |
| `POST /documents/:id/sign` | owner | `name` must match the full name |
| `DELETE /documents/:id` | uploader or hr | Signed files and claim receipts are kept |
| `GET /posts` | anyone | |
| `POST /posts` | hr | `kind` (`announcement`, `policy`, `handbook`), `title`, `body`, `needs_ack?` |
| `DELETE /posts/:id` | hr | |
| `POST /posts/:id/ack` | anyone | |
| `GET /pulse` | anyone | HR and executives also get results, shown from three answers up |
| `POST /pulse/:id` | anyone | `rating` 1 to 5, `comment?`. Answers are not linked to people |
| `GET /notifications`, `POST /notifications/read` | anyone | |
| `GET /calendar.ics` | anyone | Own leave, shifts and interviews |

Uploads: one file, up to 8 MB, PDF, PNG, JPG, TXT or DOCX, judged by extension. Files are not virus-scanned. Categories: `contract`, `identification`, `receipt`, `certificate`, `policy`, `other`.

### Dashboards and administration

| Method and path | Who |
|---|---|
| `GET /dashboard` | anyone |
| `GET /analytics` | hr, executive, finance |
| `GET /audit` | admin, hr (latest 500) |
| `GET /admin/users` | admin |
| `PUT /admin/users/:id` | admin: `role`, `active`, `unlock`, `reset_mfa`, `reset_password` |
| `GET /admin/settings`, `PUT /admin/settings` | admin |
| `GET /admin/export.json` | admin; no pay, bank or identity numbers from employee records |

Changing a user signs them out.

### Record modules

| Method and path | Purpose |
|---|---|
| `GET /meta/:module` | Title, fields and whether you can create |
| `GET /lookup/:name` | Choices for reference fields |
| `GET /data/:module` | Rows you may see (at most 2,000) |
| `GET /data/:module/export.csv` | The same rows as CSV |
| `POST /data/:module` | Create; returns `{id}`. `employee_id` defaults to you |
| `PUT /data/:module/:id` | Change only the fields sent |
| `DELETE /data/:module/:id` | Delete |
| `POST /data/:module/:id/:action` | Workflow action |

Each returned row has:

- `_version`: changes when the record changes
- `_actions`: actions you can take now
- `_edit`: fields you can change
- `_delete`: whether you can delete it

Approvals and rejections must send the `_version` you saw, so that nobody approves a record that changed in the meantime. A rejection also needs a `note`.

```sh
curl -b boss.txt -H 'x-arcane: 1' -H 'content-type: application/json' \
  -d '{"version":"<_version from the list>","note":"OK"}' $B/data/expenses/1/approve
```

## 7. Record modules

"Own", "team" and "all" say which rows a role reaches. Further rules depend on the record's status.

| Module | Create | Workflow |
|---|---|---|
| `leave` | anyone own; hr all | pending → approved or rejected (manager, executive, hr); cancel before it starts (owner) |
| `attendance` | time clock only | pending → approved or rejected (manager, executive, hr) |
| `timesheets` | anyone own | pending → approved or rejected (manager, executive, hr) |
| `shifts` | manager, executive (team); hr | none |
| `expenses` | anyone own | pending → approved or rejected (manager, executive, finance) → reimbursed by payroll |
| `invoices` | finance | pending → approved (finance, executive) → paid (finance) |
| `goals` | anyone own; manager, executive team; hr | open → achieved |
| `reviews` | launching a cycle | self_review → manager_review → completed |
| `cycles` | hr | draft → open → closed |
| `tasks` | manager, executive (team); hr | open → done |
| `letters` | anyone own | pending → approved or rejected (hr) |
| `benefits` | hr | none |
| `enrollments` | anyone own | pending → approved or rejected (hr) → ended |
| `courses` | hr | none |
| `learning` | manager, executive (team); hr | assigned → completed (owner) |
| `requisitions` | manager, executive own; hr | pending → approved or rejected (executive, hr) → filled |
| `candidates` | hr | applied → screening → interview → offer → hired, or rejected |
| `interviews` | hr | none |
| `cases` | anyone own (grievance); hr | open → investigating → resolved |
| `departments` | hr | none; finance can edit cost centre and budget |
| `positions` | hr | none |
| `leavetypes` | hr | none |
| `holidays` | hr | none |
| `surveys` | hr | none |
| `payrules` | finance | none |

Rules worth knowing:

- Leave counts Monday to Friday, less holidays. A request cannot cross a calendar year or overlap another, and paid leave cannot exceed the balance.
- Timesheet weeks start on Monday, with at most 100 hours. Editing one sends it back to pending.
- A pending expense, leave or timesheet is the owner's to change; approval freezes it.
- A manager sees their own review's feedback and rating only once it is completed, like anyone else.

## 8. Payroll

Payroll is monthly, one run per period.

| Step | Request | Who |
|---|---|---|
| Calculate | `POST /payroll/runs` `{period: "2027-01", pay_date?}` | finance |
| Review | `GET /payroll/runs`, `GET /payroll/runs/:id` | finance, hr, executive |
| Discard a draft | `DELETE /payroll/runs/:id` | finance |
| Approve | `POST /payroll/runs/:id/approve` | finance or executive, not the creator |
| Export | `GET /payroll/runs/:id/journal.csv`, `/bank.csv` | finance, after approval |
| Pay | `POST /payroll/runs/:id/pay` | finance |
| Payslips | `GET /payroll/mine` | each employee, paid runs only |

"Pay" records that payment was made and notifies staff. It does not move money; upload the bank file to your bank yourself.

### Calculation

Working days are Monday to Friday, less holidays.

```
basic         = salary    × days employed in the month / working days
allowance     = allowance × days employed in the month / working days
unpaid leave  = salary    × unpaid leave days / working days
gross         = basic + allowance − unpaid leave

contribution  = base × rate + fixed        (per contribution rule)
                base = gross, raised to "from amount", capped at "up to amount"
employer part = base × employer rate
taxable       = gross − employee contributions
tax           = fixed + (taxable − from) × rate     (the bracket containing taxable)
net           = taxable − tax − benefit premiums + reimbursements
```

- Enter tax brackets so that they do not overlap or leave gaps. "Up to amount" 0 means no upper limit.
- Benefit premiums are collected only as far as pay stretches; the rest is shown as uncollected.
- Approved, unpaid expense claims of the people in the run are added to their pay.
- Bank details are copied into the payslip at calculation. To pick up a change, delete the draft and calculate again.

## 9. Data model

Money columns are whole cents. The full definitions are in `server/schema.sql`.

| Area | Tables |
|---|---|
| Organisation | `departments`, `positions`, `employees`, `settings`, `holidays` |
| Access | `users`, `sessions`, `audit_log`, `notifications` |
| Time | `leave_types`, `leave_requests`, `attendance`, `timesheets`, `shifts` |
| Money | `expenses`, `invoices`, `payroll_runs`, `payslips`, `pay_rules`, `benefit_plans`, `enrollments` |
| Talent | `requisitions`, `candidates`, `interviews`, `review_cycles`, `reviews`, `goals`, `courses`, `assignments` |
| Workplace | `documents`, `posts`, `acks`, `tasks`, `letters`, `cases`, `surveys`, `survey_voters`, `survey_answers` |

`employees` holds the person; `users` holds their sign-in. Employee status runs `onboarding` → `probation` → `active` → `offboarding` → `terminated`.

## 10. Extending Arcane

### Add a record module

A list-and-form module needs no frontend code. Example: company assets.

1. Add the table to `server/schema.sql`, then create it in your database. `seed.oph` runs the schema each time, so running it again is enough for a new table.

```sql
CREATE TABLE IF NOT EXISTS assets (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, name VARCHAR(160) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'issued',
  FOREIGN KEY (employee_id) REFERENCES employees(id));
```

2. Add the definition inside `resources` in `server/src/resources.oph`:

```javascript
  assets: {
    title: "Company assets", one: "asset", table: "assets", owner: "employee_id", status: "status",
    read: { "*": "own", hr: "all" }, create: hrAll, update: hrAll,
    fields: [who(), f("name", "Asset", "text", need), statusField()],
    actions: [{ name: "return", label: "Mark returned", from: ["issued"], to: "returned", who: hrAll }],
  },
```

3. Add `module("assets", "Assets")` to a group in `server/src/menu.oph`.
4. Restart the API. Add the table to the export list in `routes/insight.oph` if the data export should include it.

| Definition key | Meaning |
|---|---|
| `table`, `title`, `one` | Table name, page title, singular name |
| `owner` | Column holding the employee a row belongs to |
| `status` | Workflow column |
| `read`, `create`, `update`, `remove` | Scope by role: `own`, `team`, `all`; `"*"` is any role |
| `visible(row, ctx)` | Extra read permission |
| `editable(ctx, row)` | When a row may be changed or deleted |
| `prepare(req, data, row)` | Validate or fill data before saving |
| `after(req, row, event)` | Runs after a create |
| `actions` | `name`, `label`, `from`, `to`, `who`; optional `column`, `notSelf`, `decides`, `ask`, `required`, `check`, `guard`, `after` |
| `order` | SQL ordering |

Field types: `text`, `long`, `int`, `number`, `money`, `date`, `time`, `select` (with `options`), `bool`, `ref` (with `ref`). Field options: `required`, `readonly`, `initial`, `min`, `upto`, `max`, `write(ctx, row)`, `show(ctx, row)`.

A `decides` action also writes a `decided_by` column, and `ask` names the column that stores the note. A new `ref` target needs entries in both `lookups` and `labelJoins` in `engine.oph`.

### Add a custom route

Add it to a router in `server/src/routes/`. Check access with `roles(...)`, pass values as `?` parameters, and record changes with `audit(...)`. A new page in `web/src/pages/` also needs a route in `web/src/main.js` and a menu entry.

### Rules for multiple workers

- Keep shared state (caches, counters, rate limits) in the database.
- Wrap "check, then write" in `exclusively(key, work)` from `lock.oph`, or use a transaction with `FOR UPDATE`.
- Never call `exclusively` inside a job that already holds a lock; the lock connections can run out.
- Top-level code runs in every process, so keep one-off startup work out of it.

## 11. Operations

### Backup and restore

Back up the database and the upload folder together.

```sh
mariadb-dump --single-transaction arcane > arcane.sql
tar czf uploads.tar.gz -C server/data uploads
```

```sh
mariadb arcane < arcane.sql
tar xzf uploads.tar.gz -C server/data
```

Backups hold pay, bank and identity data, so protect them. The in-app JSON export is not a backup.

### Upgrading

Stop Arcane, back up, replace the code, rebuild OphirScript if `ophir/` changed, then start. There is no migration tool: `CREATE TABLE IF NOT EXISTS` adds new tables only, so column changes need a manual `ALTER TABLE`.

### Troubleshooting

| Problem | What to do |
|---|---|
| `Address already in use` | Something is on the port, often an Arcane still running |
| `workers keep stopping` | Read the errors above it; start with `WORKERS=1` to isolate |
| `something went wrong` on every request | Check the server log and `DATABASE_URL` |
| `missing request header` | Send `x-arcane: 1` |
| Signed in but immediately signed out | `SECURE_COOKIE=true` needs HTTPS |
| `too many connections` | Lower `WORKERS` or raise `max_connections` |
| Locked account | Wait 15 minutes, or an admin unlocks it |

If the only administrator is locked out or has lost their authenticator, fix it in the database:

```sql
UPDATE users SET failed = 0, locked_until = 0, totp_enabled = 0, totp_secret = NULL
WHERE email = 'it@company.com';
```

## 12. Testing

The API tests change data, so use a disposable database. With it freshly seeded and the API running:

```sh
node --test server/test/api.test.mjs
```

`API` overrides the address (default `http://127.0.0.1:3000/api`).

## 13. Known limits

- Generic record changes run one at a time across all workers, so extra cores mostly speed up reads and sign-ins.
- Uploads are on local disk. Run Arcane on one host.
- Module lists return at most 2,000 rows, with no paging.
- One company, one currency, one time zone offset with no daylight saving.
- No email or push notifications, single sign-on, or bank, ERP or attendance device links.
- No country's statutory payroll rules or forms are built in.
