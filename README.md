> 🚀 **free trading signals — daily picks** — [start here](https://194-242-56-10.sslip.io/m/gh)

# Enterprise Financial Capability Comparison and Analysis Platform

A local financial analysis tool built with **Python + Flask + Baostock**.

Enter the stock codes of a target company and multiple comparison companies. The tool automatically retrieves their annual financial data and compares them both vertically over time and horizontally across companies in the following four areas:

- Profitability
- Operating capacity
- Solvency
- Growth capacity

The front end uses a local copy of ECharts to render charts and supports exporting the raw CSV data for each capability separately.  
Data retrieval requires an internet connection to the Baostock server; the application itself runs locally.

---

## Features

- Enter a 6-digit stock code or a code with a `sh.`/`sz.` prefix; the company name and industry are detected automatically.
- Supports one target company plus multiple comparison companies.
- Supports a custom analysis year range.
- Automatically classifies data into profitability, operating capacity, solvency, and growth capacity.
- Annual basis: `quarter=4`, full-year cumulative.
- Displays raw metric data in tables.
- ECharts vertical trend charts.
- ECharts same-year horizontal comparison charts.
- Exports CSV separately for each selected capability.
- Exported values keep up to 6 decimal places to avoid floating-point tail differences.
- One-click startup script automatically creates a virtual environment and installs dependencies.

---

## Quick Start

### Requirements

- Windows
- Python 3.8 or later
- Internet access to Baostock

### One-click startup

Double-click the following file in the project root:

```text
一键启动.bat
```

The script will automatically:

1. Check Python;
2. Create a `.venv` virtual environment;
3. Install the dependencies in `requirements.txt`;
4. Start the Flask application;
5. Open the browser automatically.

Default address:

```text
http://127.0.0.1:5000
```

### Manual startup

```bash
cd finance-analysis
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Then visit:

```text
http://127.0.0.1:5000
```

---

## Project Structure

```text
finance analysis/
├─ README.md                       # GitHub 项目主页
├─ 项目介绍.md                     # 项目架构、关键流程、技术说明
├─ 使用说明书.md                   # 最终用户操作手册
├─ LICENSE                         # 开源协议
├─ .gitignore                      # Git 忽略规则
├─ 一键启动.bat
├─ 重新安装依赖.bat
├─ 一键启动说明.txt
├─ 数据口径说明）.md
└─ finance-analysis/
   ├─ app.py                      # Flask 入口与 API
   ├─ bs_service.py               # Baostock 服务层
   ├─ requirements.txt            # Python 依赖
   ├─ README.md                   # 原项目 README
   ├─ start.bat                   # 安装依赖并启动
   ├─ 一键启动.bat
   ├─ 重新安装依赖.bat
   └─ static/
      ├─ index.html              # 前端页面
      ├─ css/style.css           # 页面样式
      ├─ js/app.js               # 前端逻辑、图表、CSV 导出
      └─ vendor/echarts.min.js   # 本地 ECharts
```

---

## Data Definitions

| Item | Description |
|---|---|
| Data source | Baostock |
| Reporting period | Annual data, `quarter=4`, full-year cumulative |
| Ratio metrics | Baostock returns decimals; the system multiplies them by 100 to convert them to percentages |
| Amount metrics | Baostock returns yuan; the system divides them by 1e8 to convert them to 100 million yuan |
| Debt-to-asset ratio | Because the raw Baostock field has systematic distortion, it is back-calculated using the equity multiplier |
| Empty values | Tables display `—`; CSV exports use empty cells |
| Beijing Stock Exchange | Not covered by Baostock; queries show a not-covered notice |

Debt-to-asset ratio formula:

```text
资产负债率 = (1 - 1 / 权益乘数) × 100%
```

---

## Backend API

| Endpoint | Method | Description |
|---|---|---|
| `/` | GET | Application page |
| `/api/company` | POST | Identifies the company name and industry from the stock code |
| `/api/analyze` | POST | Retrieves the four capability datasets for the target company and comparison companies |

---

## More Documentation

- [项目介绍.md](项目介绍.md)
- [使用说明书.md](使用说明书.md)

---

## Disclaimer

- This project is for learning, teaching, and internal research only.
- Data is subject to what Baostock returns.
- Please comply with the terms of use of Baostock and related data sources.
- Financial metrics are only aids for judgment and cannot replace audit opinions or investment decisions.

---

## License

MIT License

---

### 📡 Follow

free trading signals — daily picks → https://194-242-56-10.sslip.io/m/gh
