/**
 * SKILLNEST — Configuration
 *
 * Replace the placeholders below with your Supabase Project URL and Public/Anon Key
 * from: Supabase Dashboard -> Project Settings -> API.
 *
 * SECURITY NOTE:
 * - Only use the public `anon` key here.
 * - NEVER put the `service_role` key in frontend JavaScript.
 * - Alternatively, copy your credentials into `js/config.local.js` (gitignored)
 *   setting `window.SKILLNEST_LOCAL_CONFIG = { SUPABASE_URL: "...", SUPABASE_ANON_KEY: "..." }`.
 */
(function initConfig() {
  const localOverride = window.SKILLNEST_LOCAL_CONFIG || {};

  window.SKILLNEST_CONFIG = {
    SUPABASE_URL: localOverride.SUPABASE_URL || "https://lrqbweteqbxdflyvfkxf.supabase.co",
    SUPABASE_ANON_KEY: localOverride.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxycWJ3ZXRlcWJ4ZGZseXZma3hmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxMzAzOTcsImV4cCI6MjExMTcwNjM5N30.C2W-FShsaibJjp0Bi42klPZ4XRVcJCcnHNGU6Sbw9Is",
    APP_NAME: "SKILLNEST",
    APP_FULL_NAME: "Student Skill & Service Management",
    DEFAULT_AVATAR_BG: "#26745b",
    INSTITUTES: [
      { value: "Government Polytechnic, Mumbai (Autonomous)", label: "Government Polytechnic, Mumbai (Autonomous)" },
      { value: "Government Polytechnic, Malvan", label: "Government Polytechnic, Malvan" },
      { value: "VJTI Polytechnic Campus, Matunga", label: "VJTI Polytechnic Campus, Matunga" },
      { value: "Government Polytechnic, Pune (MSBTE)", label: "Government Polytechnic, Pune (MSBTE)" },
      { value: "Bharati Vidyapeeth Institute of Technology", label: "Bharati Vidyapeeth Institute of Technology" },
      { value: "MIT Polytechnic Engineering Wing", label: "MIT Polytechnic Engineering Wing" },
      { value: "Other Polytechnic / Engineering Institute", label: "Other Polytechnic / Engineering Institute" }
    ],
    DEPARTMENTS: [
      "Computer Engineering",
      "Information Technology",
      "AI & Data Science",
      "Electronics & Telecommunication",
      "Mechanical Engineering"
    ],
    SEMESTERS: [
      "Semester 1",
      "Semester 2",
      "Semester 3",
      "Semester 4",
      "Semester 5",
      "Semester 6"
    ],
    DEFAULT_SLOTS: [
      "4:00 PM - 4:45 PM",
      "5:00 PM - 5:45 PM",
      "6:00 PM - 6:45 PM",
      "7:00 PM - 7:45 PM"
    ]
  };
})();

