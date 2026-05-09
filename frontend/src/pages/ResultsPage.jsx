import React from "react";

// ─── Recommendation Logic ─────────────────────────────────────────────────────
function getRecommendation(actual, final) {
  if (!actual || !final || actual === 0) return null;
  const drop = ((actual - final) / actual) * 100;

  if (drop < 10) {
    return {
      color:  "#4ade80",
      bg:     "#4ade8011",
      border: "#4ade8044",
      emoji:  "✅",
      title:  "Performing well — no intervention needed",
      items: [
        "Maintain current work rhythm and pace",
        "Optional: 5-min stretch break every 2 hours",
        "Stay hydrated throughout the shift",
        "Continue monitoring stress at end of shift",
      ],
    };
  }

  if (drop < 25) {
    return {
      color:  "#f59e0b",
      bg:     "#f59e0b11",
      border: "#f59e0b44",
      emoji:  "⚠️",
      title:  "Moderate stress detected — action recommended",
      items: [
        "Schedule a 10-min break within the next 30 minutes",
        "Rotate to a less cognitively demanding task if possible",
        "Offer hydration and a short walk away from workstation",
        "Reduce target quota slightly to ease cognitive load",
        "Re-assess after break — flag supervisor if stress persists",
      ],
    };
  }

  return {
    color:  "#ef4444",
    bg:     "#ef444411",
    border: "#ef444444",
    emoji:  "🚨",
    title:  "High stress — immediate action required",
    items: [
      "Immediate 15–20 min mandatory rest break",
      "Reassign worker to low-cognitive tasks for remainder of shift",
      "Supervisor check-in and brief wellness conversation",
      "Log incident and monitor closely throughout the day",
      "Consider early shift end if stress remains elevated",
      "Offer access to wellness or counseling support if available",
    ],
  };
}

// ─── Stress colour helper ─────────────────────────────────────────────────────
function stressColor(label) {
  if (label === "High")   return "#ef4444";
  if (label === "Medium") return "#f59e0b";
  return "#4ade80";
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function ResultsPage({ sessionResult, productivity, mode, TASKS }) {
  const rec  = getRecommendation(
    productivity?.actual_productivity,
    productivity?.final_productivity
  );
  const drop =
    productivity?.actual_productivity && productivity.actual_productivity !== 0
      ? (
          ((productivity.actual_productivity - productivity.final_productivity) /
            productivity.actual_productivity) *
          100
        ).toFixed(2)
      : null;

  return (
    <div style={s.wrapper}>

      {/* ── Page header ── */}
      <div style={s.pageHeader}>
        <div>
          <h1 style={s.heroTitle}>Final Results</h1>
          <p style={s.heroSub}>Session complete — full stress & productivity report</p>
        </div>

        {/* Overall score badge — task mode only */}
        {mode === "task" && sessionResult?.overall_score > 0 && (
          <div style={s.scoreBadge}>
            <div style={{ ...s.bigScore, color: stressColor(sessionResult.overall_label) }}>
              {sessionResult.overall_score}
            </div>
            <div style={{ ...s.scoreLabel, color: stressColor(sessionResult.overall_label) }}>
              {sessionResult.overall_label} Stress
            </div>
          </div>
        )}
      </div>

      {/* ── Final Productivity Card ── */}
      {productivity && (
        <div style={s.card}>
          <h2 style={s.sectionTitle}>Final Performance</h2>

          <div style={s.metricsRow}>
            <MetricTile
              label="Stress Level"
              value={`${productivity.stress_score}`}
              sub={productivity.stress_label}
              valueColor={stressColor(productivity.stress_label)}
            />
            <MetricTile
              label="Actual Productivity"
              value={typeof productivity.actual_productivity === "number"
                ? productivity.actual_productivity.toFixed(3)
                : productivity.actual_productivity}
              valueColor="#38bdf8"
            />
            <MetricTile
              label="Final Productivity"
              value={typeof productivity.final_productivity === "number"
                ? productivity.final_productivity.toFixed(3)
                : productivity.final_productivity}
              valueColor="#4ade80"
            />
            {drop !== null && (
              <MetricTile
                label="Productivity Drop"
                value={`${drop}%`}
                valueColor="#ef4444"
              />
            )}
          </div>

          {/* ── Recommendations ── */}
          {rec && (
            <div style={{ ...s.recBox, background: rec.bg, border: `1px solid ${rec.border}` }}>
              <div style={{ ...s.recTitle, color: rec.color }}>
                <span style={{ fontSize: 18 }}>{rec.emoji}</span>
                {rec.title}
              </div>
              <div style={s.recList}>
                {rec.items.map((item, i) => (
                  <div key={i} style={s.recItem}>
                    <span style={{ color: rec.color, fontWeight: 700, flexShrink: 0 }}>·</span>
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Per-task full report — task mode only ── */}
      {mode === "task" && sessionResult?.task_results?.length > 0 && (
        <>
          <h2 style={{ ...s.sectionTitle, marginTop: 32, marginBottom: 16 }}>
            Task-by-Task Stress Report
          </h2>

          {sessionResult.task_results.map((t, i) => {
            const taskDef = TASKS[t.task_id - 1];
            return (
              <div key={i} style={s.taskCard}>

                {/* Task header */}
                <div style={s.taskCardHeader}>
                  <div style={s.taskCardLeft}>
                    <span style={{ fontSize: 22 }}>{taskDef?.icon}</span>
                    <div>
                      <div style={s.taskCardName}>
                        Task {t.task_id} — {taskDef?.name}
                      </div>
                      <div style={s.taskCardLevel}>{t.level} level</div>
                    </div>
                  </div>
                  <div style={{ ...s.stressChip, background: stressColor(t.stress_label) + "22", color: stressColor(t.stress_label), border: `1px solid ${stressColor(t.stress_label)}44` }}>
                    {t.stress_label} Stress — {t.stress_score}
                  </div>
                </div>

                {/* Stress breakdown bar */}
                <div style={s.barRow}>
                  <span style={s.barLabel}>System stress</span>
                  <div style={s.barTrack}>
                    <div style={{ ...s.barFill, width: `${(t.system_stress ?? 0) * 100}%`, background: stressColor(t.stress_label) }} />
                  </div>
                  <span style={s.barVal}>{t.system_stress ?? "—"}</span>
                </div>
                <div style={s.barRow}>
                  <span style={s.barLabel}>Self-reported</span>
                  <div style={s.barTrack}>
                    <div style={{ ...s.barFill, width: `${(t.self_stress ?? 0) * 100}%`, background: "#a78bfa" }} />
                  </div>
                  <span style={s.barVal}>{t.self_stress ?? "—"}</span>
                </div>

                <div style={s.divider} />

                {/* Stats grid */}
                <div style={s.statGrid}>
                  <StatCell label="Accuracy"       value={`${t.accuracy}%`} />
                  <StatCell label="Time"            value={`${t.completion_time}s`} />
                  <StatCell label="Errors"          value={t.errors} />
                  <StatCell label="Stress Score"    value={t.stress_score} />
                  <StatCell label="Hesitations"     value={t.hesitations} />
                  <StatCell label="Corrections"     value={t.corrections} />
                  <StatCell label="Self — Stress"   value={t.self_report?.stress ?? "—"} />
                  <StatCell label="Self — Fatigue"  value={t.self_report?.fatigue ?? "—"} />
                  <StatCell label="Self — Difficulty" value={t.self_report?.difficulty ?? "—"} />
                </div>

                {/* Task-specific metrics if present */}
                {t.task_metrics && Object.keys(t.task_metrics).length > 0 && (
                  <>
                    <div style={s.divider} />
                    <div style={s.metricsLabel}>Task-specific metrics</div>
                    <div style={s.statGrid}>
                      {Object.entries(t.task_metrics).map(([key, val]) => (
                        <StatCell
                          key={key}
                          label={key.replace(/_/g, " ")}
                          value={typeof val === "number" ? val.toFixed ? val.toFixed(2) : val : String(val)}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </>
      )}

      {/* ── Restart ── */}
      <button style={s.restartBtn} onClick={() => window.location.reload()}>
        Restart Session
      </button>

    </div>
  );
}

// ─── Small sub-components ────────────────────────────────────────────────────

function MetricTile({ label, value, sub, valueColor }) {
  return (
    <div style={s.tile}>
      <div style={s.tileLabel}>{label}</div>
      <div style={{ ...s.tileValue, color: valueColor || "white" }}>{value}</div>
      {sub && <div style={{ ...s.tileSub, color: valueColor || "#94a3b8" }}>{sub}</div>}
    </div>
  );
}

function StatCell({ label, value }) {
  return (
    <div style={s.statCell}>
      <div style={s.statLabel}>{label}</div>
      <div style={s.statValue}>{value}</div>
    </div>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const s = {
  wrapper:        { width: "100%", maxWidth: 1060, fontFamily: "'Inter', sans-serif", color: "white" },
  pageHeader:     { display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 32 },
  heroTitle:      { fontSize: 32, fontWeight: 800, margin: "0 0 6px" },
  heroSub:        { color: "#64748b", fontSize: 14, margin: 0 },
  scoreBadge:     { textAlign: "right" },
  bigScore:       { fontSize: 52, fontWeight: 900, lineHeight: 1 },
  scoreLabel:     { fontWeight: 700, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.5px", marginTop: 4 },

  card:           { background: "#111827", border: "1px solid #1f2937", borderRadius: 20, padding: 28, marginBottom: 24 },
  sectionTitle:   { fontSize: 18, fontWeight: 700, margin: "0 0 20px", color: "#e2e8f0" },

  metricsRow:     { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 14, marginBottom: 24 },
  tile:           { background: "#0f172a", borderRadius: 14, padding: "16px 18px", border: "1px solid #1e293b" },
  tileLabel:      { fontSize: 11, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 8 },
  tileValue:      { fontSize: 26, fontWeight: 800, lineHeight: 1 },
  tileSub:        { fontSize: 12, fontWeight: 600, marginTop: 4, textTransform: "uppercase" },

  recBox:         { borderRadius: 14, padding: "18px 20px" },
  recTitle:       { fontWeight: 700, fontSize: 14, marginBottom: 12, display: "flex", alignItems: "center", gap: 8 },
  recList:        { display: "flex", flexDirection: "column", gap: 2 },
  recItem:        { display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, color: "#cbd5e1", padding: "5px 0", borderBottom: "1px solid #ffffff08" },

  taskCard:       { background: "#111827", border: "1px solid #1f2937", borderRadius: 18, padding: "24px 26px", marginBottom: 18 },
  taskCardHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 },
  taskCardLeft:   { display: "flex", alignItems: "center", gap: 14 },
  taskCardName:   { fontSize: 15, fontWeight: 700, color: "#f1f5f9" },
  taskCardLevel:  { fontSize: 12, color: "#64748b", marginTop: 2, textTransform: "capitalize" },
  stressChip:     { fontSize: 13, fontWeight: 700, padding: "6px 14px", borderRadius: 20 },

  barRow:         { display: "flex", alignItems: "center", gap: 12, marginBottom: 8 },
  barLabel:       { fontSize: 11, color: "#64748b", width: 100, flexShrink: 0, textAlign: "right" },
  barTrack:       { flex: 1, height: 6, background: "#1e293b", borderRadius: 99, overflow: "hidden" },
  barFill:        { height: "100%", borderRadius: 99, transition: "width 0.4s ease" },
  barVal:         { fontSize: 12, fontWeight: 700, color: "#94a3b8", width: 36, flexShrink: 0 },

  divider:        { borderTop: "1px solid #1e293b", margin: "18px 0" },
  statGrid:       { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 },
  statCell:       { background: "#0b1020", borderRadius: 10, padding: "10px 12px" },
  statLabel:      { fontSize: 10, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.4px", marginBottom: 5 },
  statValue:      { fontSize: 15, fontWeight: 700, color: "#e2e8f0" },
  metricsLabel:   { fontSize: 11, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 10 },

  restartBtn:     { marginTop: 40, width: "100%", background: "#38bdf8", color: "#0c4a6e", border: "none", padding: "14px", borderRadius: "12px", fontSize: "16px", fontWeight: 700, cursor: "pointer" },
};
