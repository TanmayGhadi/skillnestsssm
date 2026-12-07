-- ============================================================================
-- SKILLNEST — INITIAL SKILL CATEGORIES SEED DATA
-- Run this file THIRD (after schema.sql and policies.sql) in Supabase SQL Editor.
-- Note: Student, Consultant, and Admin accounts are created via registration
-- and Supabase Auth (never hardcoded credentials in SQL seed files).
-- ============================================================================

INSERT INTO public.skills (skill_name, category, course_code, department, description, min_requirement, is_active)
VALUES
  ('Core Java & OOPs', 'Programming', 'CS-401', 'Computer Engineering', 'Object-oriented programming, inheritance, polymorphism, exception handling, and collections framework.', 'Grade A in Java Programming', TRUE),
  ('Advanced Java & Spring Boot', 'Programming', 'CS-502', 'Computer Engineering', 'JDBC, Servlets, JSP, multithreading, Spring Boot REST APIs, and JPA.', 'Grade A+ in Advanced Java', TRUE),
  ('Python & Data Structures', 'Programming', 'AI-301', 'AI & Data Science', 'Python 3 fundamentals, lists, dictionaries, trees, graphs, and algorithmic complexity.', 'Grade A in Python Programming', TRUE),
  ('C & C++ Programming', 'Programming', 'CS-202', 'Computer Engineering', 'Pointers, memory management, STL containers, and procedural/OOP design.', 'Grade A in Programming in C', TRUE),
  ('HTML5, CSS3 & Tailwind', 'Web Development', 'IT-302', 'Information Technology', 'Semantic HTML, responsive layouts, Flexbox/Grid, and Tailwind CSS architecture.', 'Portfolio or Lab Practical Pass', TRUE),
  ('JavaScript & Node.js APIs', 'Web Development', 'IT-502', 'Information Technology', 'Modern ES6+ JavaScript, DOM manipulation, Express routing, and RESTful API design.', 'GitHub repo + Lab sign-off', TRUE),
  ('PostgreSQL & Database Normalization', 'Database Management', 'CS-402', 'Computer Engineering', 'ER modeling, 1NF to BCNF normalization, complex SQL joins, triggers, and indexing.', 'Grade O or A+ in DBMS', TRUE),
  ('Supabase & Cloud Backend', 'Cloud & DevOps', 'IT-504', 'Information Technology', 'PostgreSQL Row Level Security, Auth flows, Storage buckets, and serverless APIs.', 'Verified Capstone Project', TRUE),
  ('Computer Networks & Subnetting', 'Computer Networking', 'IT-304', 'Information Technology', 'IPv4/IPv6 CIDR subnetting, OSI layers, TCP/IP, and Cisco Packet Tracer labs.', 'Grade A in Computer Networks', TRUE),
  ('Operating Systems & Linux CLI', 'Cloud & DevOps', 'CS-404', 'Computer Engineering', 'Process scheduling, deadlocks, memory paging, shell scripting, and Linux permissions.', 'Grade A in Operating Systems', TRUE),
  ('Software Engineering & UML', 'Software Engineering & UML', 'CS-405', 'Computer Engineering', 'Use-case, Class, Sequence diagrams, SDLC models, and Git branching workflows.', 'Approved Microproject Report', TRUE),
  ('Machine Learning Fundamentals', 'AI & Data Science', 'AI-403', 'AI & Data Science', 'NumPy, Pandas, Exploratory Data Analysis, Scikit-Learn regression & classification.', 'Grade A in Linear Algebra & ML', TRUE),
  ('Lab Practical & Viva Prep', 'Practical & Viva Prep', 'LAB-PREP', 'All Departments', 'Mock oral viva examinations, practical journal debugging, and external examiner prep.', '8.5+ CGPA', TRUE),
  ('Technical Interview & Resume Prep', 'Campus Placements', 'TPO-101', 'All Departments', 'Coding round strategy, project walkthroughs, and technical resume review.', 'Final Year / Placement Cell Verified', TRUE)
ON CONFLICT (skill_name) DO NOTHING;

-- ============================================================================
-- HOW TO PROMOTE YOUR FIRST ADMIN ACCOUNT (Run manually in SQL Editor):
-- After registering a faculty/admin account through pages/register.html, run:
--
--   UPDATE public.profiles
--   SET is_admin = TRUE, is_verified = TRUE
--   WHERE email = 'your-faculty-email@college.edu';
--
-- ============================================================================

