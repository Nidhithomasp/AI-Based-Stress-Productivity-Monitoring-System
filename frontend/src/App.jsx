import React, { useState } from "react";
import DefectDetectionTask from "./tasks/DefectDetectionTask";
import LabelCheckingTask from "./tasks/LabelCheckingTask";
import BundleVerificationTask from "./tasks/BundleVerificationTask";
import ProductionEntryTask from "./tasks/ProductionEntryTask";
import ResultsPage from "./pages/ResultsPage";

const API = "http://localhost:8000";

const TASKS = [
  {
    id: 1,
    name: "Defect Detection",
    icon: "🔍",
    instruction:
      "Inspect each garment image and draw around the visible defect area. After marking a defect, classify the defect correctly. Some images may contain multiple defects.",
    canvasPrompt: "Draw around the defect area(s) in the garment image",
    color: "#e11d48",
  },
  {
    id: 2,
    name: "Label Checking",
    icon: "🏷️",
    instruction:
      "Compare the reference details with the garment label. Do not assume a mismatch exists. Edit the label only if needed, or choose No Mismatch, then click Submit.",
    canvasPrompt: "Compare details, edit if needed, or choose No Mismatch",
    color: "#7c3aed",
  },
  {
    id: 3,
    name: "Bundle Verification",
    icon: "📦",
    instruction: "Verify bundle information and mark incorrect bundle items.",
    canvasPrompt: "Mark incorrect bundle items",
    color: "#0284c7",
  },
  {
    id: 4,
    name: "Production Entry",
    icon: "📝",
    instruction: "Enter production values accurately and maintain clarity.",
    canvasPrompt: "Write values in the fields",
    color: "#059669",
  },
];

const LEVELS = [
  { key: "easy",   label: "Easy",   timer: null, color: "#4ade80" },
  { key: "medium", label: "Medium", timer: 30,   color: "#f59e0b" },
  { key: "hard",   label: "Hard",   timer: 20,   color: "#ef4444" },
];

export default function App() {
  const [phase,             setPhase]             = useState("selection");
  const [taskIdx,           setTaskIdx]           = useState(0);
  const [levelIdx,          setLevelIdx]          = useState(0);
  const [sessionId,         setSessionId]         = useState(null);
  const [sessionResult,     setSessionResult]     = useState(null);
  const [pendingTaskResult, setPendingTaskResult] = useState(null);
  const [selfReport,        setSelfReport]        = useState({ stress: 3, fatigue: 3, difficulty: 3 });
  const [productivity,      setProductivity]      = useState(null);
  const [industry,          setIndustry]          = useState("");
  const [mode,              setMode]              = useState("");
  const [teamId,            setTeamId]            = useState("");
  const [employeeId,        setEmployeeId]        = useState("");
  const [department,        setDepartment]        = useState("");
  const [eegValues,         setEegValues]         = useState([]);

  const task  = TASKS[taskIdx];
  const level = LEVELS[levelIdx];

  // ─── Start Session ────────────────────────────────────────────────────────────
  async function startSession() {
    try {
      const res  = await fetch(`${API}/api/session/start`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({}),
      });
      const data = await res.json();
      const sid  = data.session_id;
      setSessionId(sid);

      if (industry === "other") {
        setMode("eeg");
        setPhase("eeg");
      } else if (mode === "eeg") {
        setPhase("eeg");
      } else if (mode === "task") {
        setPhase("instruction");
      } else {
        alert("Please select a mode before continuing.");
      }

      return sid;
    } catch (err) {
      console.error("Session start error:", err);
      return null;
    }
  }

  // ─── Task Complete ─────────────────────────────────────────────────────────────
  function handleTaskComplete(taskResult) {
    setPendingTaskResult(taskResult);
    setPhase("selfReport");
  }

  // ─── Submit Task + Self Report ─────────────────────────────────────────────────
  async function submitTaskResultWithSelfReport() {
    const payload = {
      session_id:      sessionId,
      task_id:         task.id,
      level:           level.key,
      accuracy:        pendingTaskResult?.accuracy        ?? 0,
      completion_time: pendingTaskResult?.completion_time ?? 0,
      errors:          pendingTaskResult?.errors          ?? 0,
      hesitations:     pendingTaskResult?.hesitations     ?? 0,
      corrections:     pendingTaskResult?.corrections     ?? 0,
      self_report:     selfReport,
      task_metrics:    pendingTaskResult?.task_metrics    || {},
    };

    try {
      await fetch(`${API}/api/task-complete`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(payload),
      });
      moveNext(sessionId);
    } catch (err) {
      console.error("Task submit error:", err);
    }
  }

  // ─── Move to Next Level / Task / Results ──────────────────────────────────────
  function moveNext(sid) {
    setSelfReport({ stress: 3, fatigue: 3, difficulty: 3 });

    if (levelIdx < LEVELS.length - 1) {
      setLevelIdx(levelIdx + 1);
      setPhase("instruction");
    } else if (taskIdx < TASKS.length - 1) {
      setTaskIdx(taskIdx + 1);
      setLevelIdx(0);
      setPhase("instruction");
    } else {
      loadResults(sid);
    }
  }

  // ─── Load Final Results ────────────────────────────────────────────────────────
  async function loadResults(sid) {
    try {
      // Only fetch task session data in task mode
      let sessionData = { task_results: [], overall_score: 0, overall_label: "N/A" };
      if (mode === "task") {
        const res = await fetch(`${API}/api/session/${sid}`);
        sessionData = await res.json();
      }
      setSessionResult(sessionData);

      // Build final-result payload
      let payload = { industry, mode };
      if (industry === "garment") {
        payload.team_id = Number(teamId);
        if (mode === "task") {
          payload.task_stress = sessionData.overall_score;
        } else {
          payload.eeg_values = eegValues;
        }
      } else {
        // "other" industry — always EEG
        payload.employee_id = Number(employeeId);
        payload.department  = department;
        payload.mode        = "eeg";
        payload.eeg_values  = eegValues;
      }

      const res2    = await fetch(`${API}/api/final-result`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(payload),
      });
      const prodData = await res2.json();
      setProductivity(prodData);

      setPhase("results");
    } catch (err) {
      console.error("Results fetch error:", err);
    }
  }

  // ─── EEG Submit ───────────────────────────────────────────────────────────────
  async function handleEegSubmit() {
    let sid = sessionId;
    if (!sid) {
      sid = await startSession();
      if (!sid) return;
    }
    loadResults(sid);
  }

  // ─── Render ───────────────────────────────────────────────────────────────────
  return (
    <div style={styles.container}>

      {/* Navbar */}
      <nav style={styles.nav}>
        <div style={styles.logo}>🧵 STRESSLENS</div>
        {phase !== "intro" && phase !== "results" && phase !== "selection" && (
          <div style={styles.stepIndicator}>
            {mode === "task"
              ? `Task ${taskIdx + 1}/4 • ${level.label}`
              : industry === "other"
              ? "EEG Mode"
              : `${industry} • ${mode}`}
          </div>
        )}
      </nav>

      <main style={styles.main}>

        {/* ── Selection ── */}
        {phase === "selection" && (
          <div style={styles.cardCenter}>
            <h2 style={styles.cardTitle}>Select Mode</h2>

            <select
              style={styles.select}
              value={industry}
              onChange={(e) => { setIndustry(e.target.value); setMode(""); }}
            >
              <option value="">Select Industry</option>
              <option value="garment">Garment</option>
              <option value="other">Other</option>
            </select>

            {industry === "garment" && (
              <select
                style={styles.select}
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                <option value="">Select Mode</option>
                <option value="task">Task</option>
                <option value="eeg">EEG</option>
              </select>
            )}

            {industry === "garment" && (
              <input
                style={styles.input}
                placeholder="Enter Team ID"
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
              />
            )}

            {industry === "other" && (
              <>
                <input
                  style={styles.input}
                  placeholder="Employee ID"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                />
                <input
                  style={styles.input}
                  placeholder="Department"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                />
              </>
            )}

            <button style={styles.primaryBtn} onClick={() => setPhase("intro")}>
              Continue
            </button>
          </div>
        )}

        {/* ── Intro ── */}
        {phase === "intro" && (
          <div style={styles.cardCenter}>
            <h1 style={styles.heroTitle}>Stress Monitor</h1>
            <p style={styles.heroSub}>Industrial Behavioral Assessment Protocol</p>
            <button style={styles.primaryBtn} onClick={startSession}>
              Initialize Session
            </button>
          </div>
        )}

        {/* ── EEG Input ── */}
        {phase === "eeg" && (
          <div style={styles.cardCenter}>
            <h2 style={styles.cardTitle}>Enter EEG Values</h2>
            <p style={styles.heroSub}>Paste 14 comma-separated EEG readings below.</p>
            <input
              style={styles.input}
              placeholder="e.g. 0.12, 0.45, 0.33, ..."
              onChange={(e) =>
                setEegValues(e.target.value.split(",").map((v) => Number(v.trim())))
              }
            />
            <button style={styles.primaryBtn} onClick={handleEegSubmit}>
              Submit EEG
            </button>
          </div>
        )}

        {/* ── Instruction ── */}
        {phase === "instruction" && (
          <div style={styles.cardCenter}>
            <div style={{ ...styles.iconCircle, border: `2px solid ${task.color}` }}>
              {task.icon}
            </div>
            <h2 style={styles.cardTitle}>{task.name}</h2>
            <div style={{ ...styles.badge, background: level.color }}>
              {level.label} Mode
            </div>
            <p style={styles.instructionText}>{task.instruction}</p>
            <button style={styles.primaryBtn} onClick={() => setPhase("task")}>
              Start Task
            </button>
          </div>
        )}

        {/* ── Task ── */}
        {phase === "task" && (
          <div style={styles.cardWide}>
            <div style={styles.taskHeader}>
              <div>
                <h3 style={styles.miniLabel}>{task.name}</h3>
                <p style={styles.canvasPrompt}>{task.canvasPrompt}</p>
              </div>
              {level.timer && (
                <div style={styles.timerBadge}>⏱ {level.timer}s</div>
              )}
            </div>
            <div style={styles.taskViewport}>
              {task.id === 1 && <DefectDetectionTask   level={level} onComplete={handleTaskComplete} />}
              {task.id === 2 && <LabelCheckingTask      level={level} onComplete={handleTaskComplete} />}
              {task.id === 3 && <BundleVerificationTask level={level} onComplete={handleTaskComplete} />}
              {task.id === 4 && <ProductionEntryTask    level={level} onComplete={handleTaskComplete} />}
            </div>
          </div>
        )}

        {/* ── Self Report ── */}
        {phase === "selfReport" && (
          <div style={styles.cardCenter}>
            <h2 style={styles.cardTitle}>Post-Task Feedback</h2>
            <p style={styles.heroSub}>Rate your perceived state during the last task.</p>

            {["stress", "fatigue", "difficulty"].map((k) => (
              <div key={k} style={styles.sliderGroup}>
                <div style={styles.sliderHeader}>
                  <label style={styles.label}>{k.toUpperCase()}</label>
                  <span style={styles.valText}>{selfReport[k]}</span>
                </div>
                <input
                  type="range" min="1" max="5"
                  value={selfReport[k]}
                  style={styles.slider}
                  onChange={(e) =>
                    setSelfReport((p) => ({ ...p, [k]: Number(e.target.value) }))
                  }
                />
              </div>
            ))}

            <button style={styles.primaryBtn} onClick={submitTaskResultWithSelfReport}>
              Submit Results
            </button>
          </div>
        )}

        {/* ── Results — full page component ── */}
        {phase === "results" && (
          <ResultsPage
            sessionResult={sessionResult}
            productivity={productivity}
            mode={mode}
            TASKS={TASKS}
          />
        )}

      </main>
    </div>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = {
  container:       { background: "#0b1020", minHeight: "100vh", color: "white", fontFamily: "'Inter', sans-serif" },
  nav:             { padding: "20px 40px", display: "flex", justifyContent: "space-between", borderBottom: "1px solid #1e293b", background: "rgba(11,16,32,0.8)", backdropFilter: "blur(10px)", position: "sticky", top: 0, zIndex: 10 },
  logo:            { fontWeight: 900, letterSpacing: "1px", color: "#38bdf8" },
  stepIndicator:   { fontSize: "13px", fontWeight: 600, color: "#94a3b8" },
  main:            { display: "flex", justifyContent: "center", padding: "60px 20px" },
  cardCenter:      { width: "100%", maxWidth: "450px", background: "#111827", padding: "40px", borderRadius: "24px", border: "1px solid #1f2937", textAlign: "center", boxShadow: "0 20px 50px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", gap: "12px" },
  cardWide:        { width: "100%", maxWidth: "1000px", background: "#111827", padding: "40px", borderRadius: "24px", border: "1px solid #1f2937" },
  heroTitle:       { fontSize: "32px", fontWeight: 800, margin: "0 0 10px 0" },
  heroSub:         { color: "#94a3b8", marginBottom: "10px" },
  cardTitle:       { fontSize: "24px", fontWeight: 700, margin: "10px 0" },
  primaryBtn:      { width: "100%", background: "#38bdf8", color: "#0c4a6e", border: "none", padding: "14px", borderRadius: "12px", fontSize: "16px", fontWeight: 700, cursor: "pointer" },
  instructionText: { color: "#cbd5e1", lineHeight: 1.6, margin: "10px 0 10px" },
  iconCircle:      { width: "60px", height: "60px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 10px", fontSize: "24px", background: "#1e293b" },
  badge:           { display: "inline-block", padding: "4px 12px", borderRadius: "20px", fontSize: "11px", fontWeight: 800, textTransform: "uppercase", color: "#000" },
  select:          { width: "100%", background: "#1e293b", color: "white", border: "1px solid #334155", padding: "12px", borderRadius: "10px", fontSize: "14px", cursor: "pointer" },
  input:           { width: "100%", background: "#1e293b", color: "white", border: "1px solid #334155", padding: "12px", borderRadius: "10px", fontSize: "14px", boxSizing: "border-box" },
  taskHeader:      { display: "flex", justifyContent: "space-between", marginBottom: "20px", borderBottom: "1px solid #1f2937", paddingBottom: "20px" },
  miniLabel:       { margin: 0, fontSize: "18px" },
  canvasPrompt:    { margin: "5px 0 0", color: "#94a3b8", fontSize: "14px" },
  timerBadge:      { background: "#ef444433", color: "#ef4444", padding: "8px 16px", borderRadius: "8px", fontWeight: 700 },
  taskViewport:    { minHeight: "400px", background: "#0b1020", borderRadius: "12px", border: "1px solid #1f2937" },
  sliderGroup:     { textAlign: "left", marginBottom: "24px" },
  sliderHeader:    { display: "flex", justifyContent: "space-between", marginBottom: "10px" },
  label:           { fontSize: "11px", fontWeight: 700, color: "#64748b", letterSpacing: "0.5px" },
  valText:         { fontWeight: 800, color: "#38bdf8" },
  slider:          { width: "100%", accentColor: "#38bdf8", cursor: "pointer" },
};
