<img width="522" height="455" alt="hr" src="https://github.com/user-attachments/assets/cbec8181-aa9d-413a-9e83-9baf2d932a89" />

# Arcane

An HR suite. The REST API is written in [OphirScript](https://github.com/aceofophir/ophirscript) with [Phoenix](https://github.com/aceofophir/phoenix), data is in MariaDB through
[Scepter](https://github.com/aceofophir/Scepter), and the frontend is [Abyssal](https://github.com/eyszu/abyssal) built with Vite.

## Run it

You need Nim 2 (to build Ophir), MariaDB and Node 20.19 or newer.

```sh
# 1. Build Ophir. Use the copy in ophir/: Scepter needs its net, bytes and crypto additions.
cd ophir && sh build.sh && cd ..
export PATH="$PWD/ophir/bin:$PATH"

# 2. Create a database (run in the mariadb client)
#    CREATE DATABASE arcane CHARACTER SET utf8mb4;
#    CREATE USER 'arcane'@'127.0.0.1' IDENTIFIED BY 'choose-a-password';
#    GRANT ALL ON arcane.* TO 'arcane'@'127.0.0.1';
export DATABASE_URL=mariadb://arcane:choose-a-password@127.0.0.1:3306/arcane

# 3. Tables and demo data, then the API on port 3000
cd server
ophir seed.oph
ophir src/app.oph

# 4. In another terminal, the frontend on http://localhost:5173
cd web
npm install
npm run dev
```

Demo accounts all use the password `Arcane-demo-2026`: `employee@`, `ben@`, `manager@`, `hr@`,
`finance@`, `exec@` and `admin@arcane.test`.

For real use, start from an empty company instead of the demo, on a new database:

```sh
ADMIN_EMAIL=it@company.com ADMIN_PASSWORD='a long temporary one' \
HR_EMAIL=hr@company.com HR_PASSWORD='another long one' ophir seed.oph empty
```

This creates an administrator, an HR user and three leave types (Vacation, Sick, Unpaid). HR
adds everyone else; the administrator gives them roles.

## Before you pay anyone

The tax brackets and contribution rates created by the demo are **made-up samples**. Replace them
under Pay rules with the ones that apply to you, and have an accountant check a trial run. An
empty start has no pay rules at all.

Payroll is monthly. Unpaid leave reduces basic salary by working days and leaves the allowance in
full. Benefit premiums that the pay cannot cover are recorded as uncollected.

## Production

```sh
cd web && npm run build
cd ../server && STATIC_DIR=../web/dist SECURE_COOKIE=true ophir src/app.oph
```

| Variable | Default | |
|---|---|---|
| `DATABASE_URL` | `mariadb://arcane:arcane@127.0.0.1:3306/arcane` | |
| `PORT`, `HOST` | `3000`, `127.0.0.1` | |
| `UPLOAD_DIR` | `data/uploads` | relative to where you start the server |
| `STATIC_DIR` | unset | serve the built frontend |
| `SECURE_COOKIE` | `false` | set `true` behind HTTPS |
| `SESSION_HOURS` | `10` | |

- Put it behind a reverse proxy that does HTTPS.
- Run **one** API process. It takes writes one at a time to stop requests racing each other.
- Back up with `mariadb-dump` plus the upload folder. The in-app JSON export leaves out pay,
  bank and identity data and is not a backup.

## What is covered

| Area | Included |
|---|---|
| Self-service | profile, bank and emergency details, payslips, leave, time clock, timesheets, expenses, benefits, documents, typed-name signature, news and policy acknowledgement, training, reviews, goals, letters, grievances, surveys, directory, org chart |
| Managers | team view, approvals, shifts, tasks, training, goals, reviews, requisitions, probation |
| HR | records, hire and offboard, recruitment pipeline, interviews, review cycles, organisation, cases, CSV import and export, audit trail |
| Finance | monthly payroll with separate approval, journal and bank CSV files, pay rules, invoices, cost centres and budgets |
| Leadership | headcount, turnover, sick absence, gender mix, budget, payroll cost, ratings, compliance counts |
| Admin | roles, account reset and disable, two-step sign in, settings, data export |

**Not included:** single sign-on, native mobile apps (the web pages fit phones), email or push
notifications (there is an in-app inbox), multiple companies, languages or currencies, configurable
approval chains, live links to banks, ERPs or attendance devices, and any country's statutory
rules or forms. Calendar support is an `.ics` download.

**Choices you may want to change:** HR can add a salaried employee and see the temporary password
without a second approval. HR can change an employee's bank account before payroll is calculated;
the employee is notified, and calculated runs keep the account they were calculated with.

## Tests

With a freshly seeded demo database and the API running:

```sh
node --test server/test/api.test.mjs
```

## Layout

```
server/src/resources.oph  who can see and do what, for each list-and-form module
server/src/engine.oph     the permission-checked REST layer they run on
server/src/payroll.oph    pay calculation
server/src/routes/        sign in, people, time and documents, analytics and admin
web/src/pages/            screens (module.js draws every module from server metadata)
```
---

<img width="836" height="470" alt="Neon Phoenix PALM Stack Wallpaper" src="https://github.com/user-attachments/assets/d1cd7a39-efb4-4b16-b3ab-2c442170405e" />
