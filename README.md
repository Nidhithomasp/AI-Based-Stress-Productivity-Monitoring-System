StressLens – AI-Based Stress & Productivity Monitoring System

🔹Overview
-StressLens is a full-stack AI system that analyzes human stress using EEG signals and behavioral task data. It combines machine learning models with real-time   performance tracking to estimate stress levels and predict productivity impact in industrial environments.

-The system is designed for use in domains such as garment production and cognitive workload monitoring.

🔹Features
   -EEG-based stress prediction using XGBoost model
   -Behavioral task-based stress computation
   -Multi-task stress evaluation (4 industrial tasks)
   -Productivity prediction using ML models
   -Stress-integrated productivity adjustment
   -Adaptive recommendation system based on stress level
   -Real-time dashboard using React + FastAPI

🔹Machine Learning Models
   -XGBoost – EEG stress classification
   -Voting Regressor – Garment productivity prediction
   -TabNet Regressor – Other industry productivity prediction
   -StandardScaler – Feature normalization


🔹Tech Stack

🔹Frontend:

   -React.js
   -Vite
   -JavaScript

🔹Backend:

   -FastAPI
   -Python

🔹Machine Learning:

   -Scikit-learn
   -XGBoost
   -PyTorch TabNet
   -NumPy
   -Pandas


🔹System Workflow
   -User selects industry and mode (Task / EEG)
   -EEG or task-based metrics are collected
   -Stress is computed using ML + behavioral formulas
   -Productivity is predicted using trained models
   -Stress reduces productivity using coefficient α = 0.4
   -Final recommendations are generated based on productivity drop


🔹Key Formulas
   -Behavioral Stress Model (weighted metrics)
   -EEG Stress Classification (XGBoost)
   -Final Productivity = Base × (1 − α × Stress)
   -Productivity Drop (%) = ((Base − Final) / Base) × 100
   -α = 0.4 (stress impact coefficient)


🔹Project Structure
   -backend/
   -frontend/
   -models/
   -data/
   -main.py
   -requirements.txt
   -.gitignore
   -README.md


🔹How to Run
    🔹 Backend (FastAPI)
         -pip install -r requirements.txt
         -uvicorn main:app --reload
    🔹 Frontend (React)
         -npm install
         -npm run dev

🔹Use Cases
   -Industrial worker stress monitoring
   -Productivity optimization systems
   -Cognitive load analysis
   -Smart factory workforce management
