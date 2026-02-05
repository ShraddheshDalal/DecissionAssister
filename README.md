# Decision Intelligence System

A visual decision copilot for vendor decision-making with real-time decision tree visualization.

## Quick Start

### Option 1: Using Node.js (Recommended)
```bash
cd f:\alpha
npx -y serve
```
Then open http://localhost:3000 in your browser.

### Option 2: Using Python
```bash
cd f:\alpha
python -m http.server 3000
```
Then open http://localhost:3000 in your browser.

### Option 3: Direct File
Simply double-click `index.html` or open it in any browser.

## How to Use

1. Click the **"New"** button in the left panel
2. Answer the AI copilot's 6 questions on the right
3. Watch the decision tree grow in the center panel
4. View your decision's health score

## Features

- **Real-time Decision Tree**: Visual reasoning map grows with each answer
- **AI Copilot**: 6 targeted questions for vendor decisions
- **Health Scoring**: Transparent 0-100 score with color indicators
- **Three-Layer Intelligence**: Capture → Health Tracking → Insights
- **Local Storage**: Decisions persist across sessions

## Project Structure

```
f:\alpha\
├── index.html
├── css/
│   ├── main.css
│   ├── tree.css
│   └── chat.css
└── js/
    ├── app.js
    ├── decisionTree.js
    ├── aiCopilot.js
    ├── healthScore.js
    └── insights.js
```
