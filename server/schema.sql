CREATE TABLE IF NOT EXISTS departments (
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL UNIQUE, cost_center VARCHAR(30),
  budget BIGINT NOT NULL DEFAULT 0, headcount_plan INT NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS positions (
  id INT AUTO_INCREMENT PRIMARY KEY, title VARCHAR(100) NOT NULL, department_id INT, grade VARCHAR(20),
  headcount INT NOT NULL DEFAULT 1, successor_id INT, competencies TEXT,
  FOREIGN KEY (department_id) REFERENCES departments(id));
CREATE TABLE IF NOT EXISTS employees (
  id INT AUTO_INCREMENT PRIMARY KEY, emp_no VARCHAR(20) NOT NULL UNIQUE,
  first_name VARCHAR(80) NOT NULL, last_name VARCHAR(80) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE,
  phone VARCHAR(40), address VARCHAR(255), birth_date DATE, gender VARCHAR(20),
  department_id INT, position_id INT, manager_id INT, location VARCHAR(80),
  hire_date DATE NOT NULL, end_date DATE, status VARCHAR(20) NOT NULL DEFAULT 'onboarding',
  salary BIGINT NOT NULL DEFAULT 0, allowance BIGINT NOT NULL DEFAULT 0,
  bank_name VARCHAR(80), bank_account VARCHAR(60), tax_id VARCHAR(40), social_id VARCHAR(40),
  emergency_name VARCHAR(120), emergency_phone VARCHAR(40), emergency_relation VARCHAR(40),
  FOREIGN KEY (department_id) REFERENCES departments(id),
  FOREIGN KEY (position_id) REFERENCES positions(id),
  FOREIGN KEY (manager_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL UNIQUE, email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL, role VARCHAR(20) NOT NULL DEFAULT 'employee',
  active TINYINT NOT NULL DEFAULT 1, must_change TINYINT NOT NULL DEFAULT 0,
  totp_secret VARCHAR(64), totp_enabled TINYINT NOT NULL DEFAULT 0, totp_last BIGINT NOT NULL DEFAULT 0,
  failed INT NOT NULL DEFAULT 0, locked_until BIGINT NOT NULL DEFAULT 0,
  FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS sessions (
  token CHAR(64) PRIMARY KEY, user_id INT NOT NULL, expires BIGINT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS settings (k VARCHAR(50) PRIMARY KEY, v VARCHAR(255) NOT NULL);
CREATE TABLE IF NOT EXISTS audit_log (
  id INT AUTO_INCREMENT PRIMARY KEY, at DATETIME NOT NULL, user_email VARCHAR(190),
  action VARCHAR(60) NOT NULL, entity VARCHAR(60), entity_id INT, detail TEXT);
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, message VARCHAR(255) NOT NULL,
  link VARCHAR(120), at DATETIME NOT NULL, seen TINYINT NOT NULL DEFAULT 0,
  FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS leave_types (
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(60) NOT NULL UNIQUE, days_per_year INT NOT NULL,
  paid TINYINT NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS holidays (id INT AUTO_INCREMENT PRIMARY KEY, day DATE NOT NULL UNIQUE, name VARCHAR(100) NOT NULL);
CREATE TABLE IF NOT EXISTS leave_requests (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, leave_type_id INT NOT NULL,
  start_date DATE NOT NULL, end_date DATE NOT NULL, days INT NOT NULL, reason VARCHAR(500),
  status VARCHAR(20) NOT NULL DEFAULT 'pending', decided_by INT, decision_note VARCHAR(500),
  FOREIGN KEY (employee_id) REFERENCES employees(id), FOREIGN KEY (leave_type_id) REFERENCES leave_types(id));
CREATE TABLE IF NOT EXISTS attendance (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, work_date DATE NOT NULL,
  clock_in DATETIME, clock_out DATETIME, minutes INT NOT NULL DEFAULT 0, late TINYINT NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'pending', decided_by INT, decision_note VARCHAR(500),
  UNIQUE KEY one_per_day (employee_id, work_date), FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS timesheets (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, week_start DATE NOT NULL,
  hours DOUBLE NOT NULL, notes VARCHAR(1000), status VARCHAR(20) NOT NULL DEFAULT 'pending',
  decided_by INT, decision_note VARCHAR(500),
  UNIQUE KEY one_per_week (employee_id, week_start), FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS shifts (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, shift_date DATE NOT NULL,
  start_time VARCHAR(5) NOT NULL, end_time VARCHAR(5) NOT NULL, note VARCHAR(255),
  FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS expenses (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, category VARCHAR(40) NOT NULL,
  amount BIGINT NOT NULL, expense_date DATE NOT NULL, description VARCHAR(500) NOT NULL,
  document_id INT, status VARCHAR(20) NOT NULL DEFAULT 'pending', decided_by INT,
  decision_note VARCHAR(500), payroll_run_id INT, FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS invoices (
  id INT AUTO_INCREMENT PRIMARY KEY, vendor VARCHAR(120) NOT NULL, reference VARCHAR(60) NOT NULL,
  amount BIGINT NOT NULL, due_date DATE NOT NULL, department_id INT, status VARCHAR(20) NOT NULL DEFAULT 'pending',
  edited_by INT,
  created_by INT, decided_by INT, UNIQUE KEY vendor_ref (vendor, reference),
  FOREIGN KEY (department_id) REFERENCES departments(id));
CREATE TABLE IF NOT EXISTS payroll_runs (
  id INT AUTO_INCREMENT PRIMARY KEY, period CHAR(7) NOT NULL UNIQUE, pay_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft', created_by INT NOT NULL, approved_by INT);
CREATE TABLE IF NOT EXISTS payslips (
  id INT AUTO_INCREMENT PRIMARY KEY, run_id INT NOT NULL, employee_id INT NOT NULL, department_id INT,
  basic BIGINT NOT NULL, allowance BIGINT NOT NULL, unpaid_leave BIGINT NOT NULL, gross BIGINT NOT NULL,
  contributions BIGINT NOT NULL, tax BIGINT NOT NULL, benefits BIGINT NOT NULL,
  reimbursements BIGINT NOT NULL, net BIGINT NOT NULL, employer_cost BIGINT NOT NULL, breakdown TEXT NOT NULL,
  bank_name VARCHAR(80),
  bank_account VARCHAR(60),
  UNIQUE KEY one_per_run (run_id, employee_id),
  FOREIGN KEY (run_id) REFERENCES payroll_runs(id) ON DELETE CASCADE,
  FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS pay_rules (
  id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(20) NOT NULL, name VARCHAR(80) NOT NULL,
  min_amount BIGINT NOT NULL DEFAULT 0, max_amount BIGINT NOT NULL DEFAULT 0,
  rate DOUBLE NOT NULL DEFAULT 0, employer_rate DOUBLE NOT NULL DEFAULT 0, fixed BIGINT NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS benefit_plans (
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, description VARCHAR(1000),
  employee_cost BIGINT NOT NULL DEFAULT 0, employer_cost BIGINT NOT NULL DEFAULT 0, active TINYINT NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS enrollments (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, plan_id INT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending', decided_by INT, decision_note VARCHAR(500),
  FOREIGN KEY (employee_id) REFERENCES employees(id), FOREIGN KEY (plan_id) REFERENCES benefit_plans(id));
CREATE TABLE IF NOT EXISTS documents (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT, title VARCHAR(160) NOT NULL, category VARCHAR(40) NOT NULL,
  filename VARCHAR(200) NOT NULL, mime VARCHAR(100) NOT NULL, size INT NOT NULL, stored VARCHAR(80) NOT NULL,
  sha256 CHAR(64) NOT NULL, uploaded_by INT NOT NULL, uploaded_at DATETIME NOT NULL,
  needs_signature TINYINT NOT NULL DEFAULT 0, signed_name VARCHAR(160), signed_at DATETIME,
  FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS posts (
  id INT AUTO_INCREMENT PRIMARY KEY, kind VARCHAR(20) NOT NULL, title VARCHAR(160) NOT NULL, body TEXT NOT NULL,
  needs_ack TINYINT NOT NULL DEFAULT 0, published DATE NOT NULL);
CREATE TABLE IF NOT EXISTS acks (
  post_id INT NOT NULL, employee_id INT NOT NULL, at DATETIME NOT NULL, PRIMARY KEY (post_id, employee_id),
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS letters (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, kind VARCHAR(60) NOT NULL, purpose VARCHAR(255),
  status VARCHAR(20) NOT NULL DEFAULT 'pending', body TEXT, decided_by INT, decision_note VARCHAR(500),
  FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS courses (
  id INT AUTO_INCREMENT PRIMARY KEY, title VARCHAR(160) NOT NULL, description VARCHAR(1000), hours INT NOT NULL DEFAULT 1,
  link VARCHAR(255));
CREATE TABLE IF NOT EXISTS assignments (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, course_id INT NOT NULL, due_date DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'assigned', UNIQUE KEY once (employee_id, course_id),
  FOREIGN KEY (employee_id) REFERENCES employees(id), FOREIGN KEY (course_id) REFERENCES courses(id));
CREATE TABLE IF NOT EXISTS review_cycles (
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL UNIQUE, start_date DATE NOT NULL,
  end_date DATE NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'draft');
CREATE TABLE IF NOT EXISTS reviews (
  id INT AUTO_INCREMENT PRIMARY KEY, cycle_id INT NOT NULL, employee_id INT NOT NULL, reviewer_id INT,
  self_assessment TEXT, self_rating INT, feedback TEXT, rating INT,
  status VARCHAR(20) NOT NULL DEFAULT 'self_review', UNIQUE KEY once (cycle_id, employee_id),
  FOREIGN KEY (cycle_id) REFERENCES review_cycles(id), FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS goals (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, title VARCHAR(160) NOT NULL,
  description VARCHAR(1000), due_date DATE, progress INT NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'open', FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS tasks (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, title VARCHAR(200) NOT NULL,
  kind VARCHAR(20) NOT NULL DEFAULT 'general', due_date DATE, status VARCHAR(20) NOT NULL DEFAULT 'open',
  FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS requisitions (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, title VARCHAR(160) NOT NULL, department_id INT,
  headcount INT NOT NULL DEFAULT 1, justification VARCHAR(1000), status VARCHAR(20) NOT NULL DEFAULT 'pending',
  decided_by INT, decision_note VARCHAR(500),
  FOREIGN KEY (employee_id) REFERENCES employees(id), FOREIGN KEY (department_id) REFERENCES departments(id));
CREATE TABLE IF NOT EXISTS candidates (
  id INT AUTO_INCREMENT PRIMARY KEY, requisition_id INT NOT NULL, name VARCHAR(160) NOT NULL,
  email VARCHAR(190) NOT NULL, stage VARCHAR(20) NOT NULL DEFAULT 'applied', notes TEXT,
  FOREIGN KEY (requisition_id) REFERENCES requisitions(id));
CREATE TABLE IF NOT EXISTS interviews (
  id INT AUTO_INCREMENT PRIMARY KEY, candidate_id INT NOT NULL, employee_id INT NOT NULL,
  day DATE NOT NULL, start_time VARCHAR(5) NOT NULL, feedback TEXT,
  FOREIGN KEY (candidate_id) REFERENCES candidates(id), FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS cases (
  id INT AUTO_INCREMENT PRIMARY KEY, employee_id INT NOT NULL, kind VARCHAR(20) NOT NULL,
  subject VARCHAR(160) NOT NULL, details TEXT NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'open',
  hr_notes TEXT, resolution TEXT, FOREIGN KEY (employee_id) REFERENCES employees(id));
CREATE TABLE IF NOT EXISTS surveys (
  id INT AUTO_INCREMENT PRIMARY KEY, question VARCHAR(255) NOT NULL, active TINYINT NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS survey_voters (survey_id INT NOT NULL, employee_id INT NOT NULL, PRIMARY KEY (survey_id, employee_id));
CREATE TABLE IF NOT EXISTS survey_answers (
  id CHAR(32) PRIMARY KEY, survey_id INT NOT NULL, rating INT NOT NULL, comment VARCHAR(1000));
