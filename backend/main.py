from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, Dict, Any, List
import pandas as pd
import joblib
import numpy as np
import uuid
from pathlib import Path
from pytorch_tabnet.tab_model import TabNetRegressor

# ─── Load Models ──────────────────────────────────────────────────────────────

eeg_model = joblib.load(Path("models") / "eeg_stress_xgb_model.pkl")
scaler    = joblib.load(Path("models") / "xg_scaler.pkl")
print("EEG model loaded.")

# Garment
garment_df      = pd.read_csv("data/garments_worker_productivity.csv")
garment_model   = joblib.load("models/best_model_Voting.pkl")
garment_scaler  = joblib.load("models/garment_scaler.pkl")
garment_columns = joblib.load("models/garment_columns.pkl")

# Other
other_df = pd.read_csv("data/preprocessed_no_new_columnss.csv")
other_df.columns = other_df.columns.str.strip().str.lower()
other_df["employee_id"] = range(1, len(other_df) + 1)

tabnet_model = TabNetRegressor()
tabnet_model.load_model("models/tabnet_model.zip")
other_columns = joblib.load("models/other_columns.pkl")

print("All models loaded.")

# ─── App ──────────────────────────────────────────────────────────────────────

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

sessions: dict = {}

# ─── Helpers ──────────────────────────────────────────────────────────────────

def adjust_productivity(base, stress, alpha=0.4):
    return float(base * (1 - alpha * stress))


def compute_eeg_stress(eeg_values):
    if len(eeg_values) != 14:
        return None, "Need exactly 14 values"

    base   = np.array(eeg_values)
    signal = []
    for _ in range(1920):
        variation = np.random.normal(0, 0.02, 14)
        signal.append(base + variation)

    signal = np.array(signal)
    X      = signal.reshape(1, -1)
    X      = scaler.transform(X)

    pred  = eeg_model.predict(X)[0]
    probs = eeg_model.predict_proba(X)[0]

    return {
        "stress_score": float(pred / 2),
        "stress_label": ["Low", "Medium", "High"][pred],
        "confidence":   float(max(probs)),
    }, None


def normalize(x, max_val):
    if max_val == 0:
        return 0
    return min(1.0, float(x) / float(max_val))


def compute_stress(task):
    m = task.get("task_metrics") or {}
    if hasattr(m, "dict"):
        m = m.dict()

    level        = task.get("level", "easy")
    time_ceiling = {"easy": 60, "medium": 40, "hard": 30}.get(level, 60)

    # ── Performance (50%) ────────────────────────────────────────────────────
    perf = (
        0.3 * normalize(task["errors"],          10) +
        0.3 * normalize(task["completion_time"], time_ceiling) +
        0.4 * (1 - normalize(task["accuracy"],   100))
    )

    # ── Behaviour (20%) ──────────────────────────────────────────────────────
    behavior = (
        0.5 * normalize(task["hesitations"], 10) +
        0.5 * normalize(task["corrections"], 20)
    )

    # ── Cognitive / task-specific (30%) ──────────────────────────────────────
    scores = []

    def add(val, direction="high_is_bad", ceiling=1.0):
        if val is None:
            return
        try:
            v = float(val)
        except (TypeError, ValueError):
            return
        n = min(1.0, v / ceiling) if ceiling != 0 else 0.0
        scores.append(n if direction == "high_is_bad" else 1.0 - n)

    # Task 1 — Defect Detection
    add(m.get("detection_accuracy"),                  "high_is_good", 100)
    add(m.get("classification_accuracy"),             "high_is_good", 100)
    add(m.get("avg_pressure_variation"),              "high_is_bad",  0.5)
    add(m.get("avg_image_time"),                      "high_is_bad",  30)
    add(m.get("wrong_classification_attempts_total"), "high_is_bad",  10)
    add(m.get("false_clicks"),                        "high_is_bad",  10)
    add(m.get("missed_defects"),                      "high_is_bad",  5)
    add(m.get("avg_box_area"),                        "high_is_bad",  50000)
    add(m.get("avg_draw_distance"),                   "high_is_bad",  2000)

    # Task 2 — Label Checking
    add(m.get("wrong_submits"),         "high_is_bad", 5)
    add(m.get("avg_question_time"),     "high_is_bad", 30)
    add(m.get("skipped_questions"),     "high_is_bad", 3)
    add(m.get("timed_out_questions"),   "high_is_bad", 3)
    total_q   = m.get("total_questions")
    correct_q = m.get("correct_answers")
    if total_q and correct_q is not None and float(total_q) > 0:
        add(float(correct_q) / float(total_q), "high_is_good", 1.0)

    # Task 3 — Bundle Verification
    add(m.get("precision"),         "high_is_good", 1.0)
    add(m.get("recall"),            "high_is_good", 1.0)
    add(m.get("f1_score"),          "high_is_good", 1.0)
    add(m.get("first_action_time"), "high_is_bad",  10)
    add(m.get("repeated_clicks"),   "high_is_bad",  10)
    add(m.get("missed_bundles"),    "high_is_bad",  5)
    add(m.get("wrong_selections"),  "high_is_bad",  5)

    # Task 4 — Production Entry
    eff = m.get("efficiency")
    if eff is not None:
        try:
            add(abs(float(eff) - 100), "high_is_bad", 100)
        except (TypeError, ValueError):
            pass
    add(m.get("wrong_submits"),           "high_is_bad", 5)
    add(m.get("submit_attempts_total"),   "high_is_bad", 5)
    add(m.get("first_attempt_time"),      "high_is_bad", 10)
    add(m.get("avg_attempt_time"),        "high_is_bad", 15)
    add(m.get("input_variability"),       "high_is_bad", 5)
    add(m.get("time_to_correct"),         "high_is_bad", time_ceiling)

    cognitive = sum(scores) / len(scores) if scores else 0.0

    # ── Self-report ───────────────────────────────────────────────────────────
    sr = task.get("self_report")
    self_stress = 0
    if sr:
        if hasattr(sr, "dict"):
            sr = sr.dict()
        try:
            self_stress = (sr["stress"] + sr["fatigue"] + sr["difficulty"]) / 3
            self_stress = (self_stress - 1) / 4  # normalize 1–5 → 0–1
        except Exception:
            self_stress = 0

    # ── System stress + fusion ────────────────────────────────────────────────
    system_stress = min(1.0, 0.5 * perf + 0.2 * behavior + 0.3 * cognitive)

    if self_stress > 0.7:
        score = 0.5 * system_stress + 0.5 * self_stress
    else:
        score = 0.8 * system_stress + 0.2 * self_stress

    score = min(1.0, score)

    task["system_stress"] = round(system_stress, 3)
    task["self_stress"]   = round(self_stress, 3)

    label = "Low" if score < 0.3 else "Medium" if score < 0.7 else "High"
    return {"score": round(score, 3), "label": label}


# ─── Pydantic Models ──────────────────────────────────────────────────────────

class SessionStart(BaseModel):
    worker_id: Optional[str] = None


class SelfReport(BaseModel):
    stress:     float
    fatigue:    float
    difficulty: float


class TaskComplete(BaseModel):
    session_id:      str
    task_id:         int
    level:           str
    accuracy:        float
    completion_time: float
    errors:          int
    hesitations:     int
    corrections:     int
    self_report:     SelfReport
    task_metrics:    Optional[Dict[str, Any]] = None


class FinalRequest(BaseModel):
    industry:    str
    mode:        Optional[str]         = None
    team_id:     Optional[int]         = None
    employee_id: Optional[int]         = None
    department:  Optional[str]         = None
    eeg_values:  Optional[List[float]] = None
    task_stress: Optional[float]       = None


# ─── Productivity GET endpoint ────────────────────────────────────────────────

@app.get("/api/predict-productivity")
def predict_productivity(
    industry:    str,
    team_id:     int = None,
    employee_id: int = None,
    department:  str = None,
):
    if industry.lower() == "garment":
        worker = garment_df[garment_df["team"] == team_id]
        if worker.empty:
            return {"error": "Team not found"}
        worker = worker.copy()
        worker.drop("date", axis=1, inplace=True)
        for col in worker.columns:
            if worker[col].isnull().sum() > 0:
                worker[col] = worker[col].fillna(worker[col].median())
        worker = pd.get_dummies(worker, columns=["quarter", "department", "day"], drop_first=True)
        X = worker.drop("actual_productivity", axis=1)
        for col in garment_columns:
            if col not in X.columns:
                X[col] = 0
        X    = X[garment_columns]
        X    = garment_scaler.transform(X)
        pred = garment_model.predict(X)
        return {"industry": "garment", "predicted_productivity": float(pred[0])}

    elif industry.lower() == "other":
        worker = other_df[
            (other_df["employee_id"] == employee_id) &
            (other_df["department"].str.lower() == department.lower())
        ]
        if worker.empty:
            return {"error": "Employee not found"}
        worker = worker.copy()
        X = worker.drop(columns=["performance_score"], errors="ignore")
        for col in other_columns:
            if col not in X.columns:
                X[col] = 0
        X    = X[other_columns].astype("float32")
        pred = tabnet_model.predict(X)
        return {"industry": "other", "predicted_productivity": float(pred[0])}


# ─── Session Start ────────────────────────────────────────────────────────────

@app.post("/api/session/start")
def start_session():
    sid = str(uuid.uuid4())
    sessions[sid] = []
    return {"session_id": sid}


# ─── Task Complete ────────────────────────────────────────────────────────────

@app.post("/api/task-complete")
def task_complete(body: TaskComplete):
    task   = body.dict()
    stress = compute_stress(task)
    task["stress"] = stress

    if body.session_id not in sessions:
        sessions[body.session_id] = []
    sessions[body.session_id].append(task)

    return {
        "task_id":         task["task_id"],
        "level":           task["level"],
        "stress_score":    stress["score"],
        "stress_label":    stress["label"],
        "fusion_type":     "adaptive",
        "system_stress":   task.get("system_stress"),
        "self_stress":     task.get("self_stress"),
        "accuracy":        task["accuracy"],
        "completion_time": task["completion_time"],
        "errors":          task["errors"],
        "hesitations":     task["hesitations"],
        "corrections":     task["corrections"],
        "self_report":     task["self_report"],
        "task_metrics":    task.get("task_metrics", {}),
    }


# ─── Session Results ──────────────────────────────────────────────────────────

@app.get("/api/session/{sid}")
def get_session(sid: str):
    tasks = sessions.get(sid, [])
    if not tasks:
        return {"task_results": [], "overall_score": 0, "overall_label": "Low"}

    results = []
    scores  = []

    for t in tasks:
        s = t["stress"]["score"]
        scores.append(s)
        results.append({
            "task_id":         t["task_id"],
            "level":           t["level"],
            "stress_score":    t["stress"]["score"],
            "stress_label":    t["stress"]["label"],
            "system_stress":   t.get("system_stress"),
            "self_stress":     t.get("self_stress"),
            "accuracy":        t["accuracy"],
            "completion_time": t["completion_time"],
            "errors":          t["errors"],
            "hesitations":     t["hesitations"],
            "corrections":     t["corrections"],
            "self_report":     t["self_report"],
            "task_metrics":    t.get("task_metrics", {}),
        })

    overall = sum(scores) / len(scores)
    label   = "Low" if overall < 0.33 else "Medium" if overall < 0.66 else "High"

    return {
        "task_results":  results,
        "overall_score": round(overall, 3),
        "overall_label": label,
    }


# ─── Final Result ─────────────────────────────────────────────────────────────

@app.post("/api/final-result")
def final_result(req: FinalRequest):

    industry = req.industry

    if industry.lower() == "garment" and req.mode is None:
        return {"error": "Mode (task/eeg) required for garment"}

    # 1. Stress
    if industry.lower() == "garment":
        if req.mode and req.mode.lower() == "task":
            if req.task_stress is None:
                return {"error": "task_stress required"}
            stress = req.task_stress
            result = {
                "stress_score": stress,
                "stress_label": "Low" if stress < 0.3 else "Medium" if stress < 0.7 else "High",
                "confidence":   1.0,
            }
        elif req.mode and req.mode.lower() == "eeg":
            if req.eeg_values is None:
                return {"error": "eeg_values required"}
            result, err = compute_eeg_stress(req.eeg_values)
            if err:
                return {"error": err}
            stress = result["stress_score"]
        else:
            return {"error": "Invalid mode"}

    elif industry.lower() == "other":
        if req.eeg_values is None:
            return {"error": "eeg_values required"}
        result, err = compute_eeg_stress(req.eeg_values)
        if err:
            return {"error": err}
        stress = result["stress_score"]

    else:
        return {"error": "Invalid industry"}

    # 2. Productivity
    if industry.lower() == "garment":
        worker = garment_df[garment_df["team"] == req.team_id]
        if worker.empty:
            return {"error": f"Team {req.team_id} not found"}

        worker = worker.copy()
        worker.drop("date", axis=1, inplace=True)

        for col in worker.columns:
            if worker[col].dtype in ["int64", "float64"]:
                worker[col] = worker[col].fillna(worker[col].median())
            else:
                worker[col] = worker[col].fillna(worker[col].mode()[0])

        worker = pd.get_dummies(worker, columns=["quarter", "department", "day"], drop_first=True)
        X = worker.drop("actual_productivity", axis=1)
        for col in garment_columns:
            if col not in X.columns:
                X[col] = 0
        X         = garment_scaler.transform(X[garment_columns])
        base_prod = garment_model.predict(X)[0]

    else:
        # Other industry
        worker = other_df[
            (other_df["employee_id"] == req.employee_id) &
            (other_df["department"] == req.department.lower())
        ]
        if worker.empty:
            return {"error": f"Employee {req.employee_id} in department '{req.department}' not found"}

        worker = worker.copy()
        worker.columns = worker.columns.str.strip()
        X = worker.drop(columns=["performance_score"], errors="ignore")
        for col in other_columns:
            if col not in X.columns:
                X[col] = 0
        X         = X[other_columns].astype("float32")
        base_prod = tabnet_model.predict(X)[0]

    # 3. Final
    new_prod = adjust_productivity(base_prod, stress)

    return {
        "stress_score":        round(stress, 3),
        "stress_label":        result["stress_label"],
        "actual_productivity": float(base_prod),
        "final_productivity":  float(new_prod),
    }
