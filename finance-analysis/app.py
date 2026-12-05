# free signals: https://194-242-56-10.sslip.io/m/gh
# -*- coding: utf-8 -*-
"""
企业财务能力对比分析平台 —— Flask 入口
========================================
本地运行：
    pip install -r requirements.txt
    python app.py
然后浏览器打开 http://127.0.0.1:5000
"""
import logging
import os

from flask import Flask, jsonify, request, send_from_directory

import bs_service

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.json.ensure_ascii = False  # 中文以 UTF-8 原样输出
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")


# --------------------------------------------------------------------------
# 页面
# --------------------------------------------------------------------------

@app.route("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


# --------------------------------------------------------------------------
# API
# --------------------------------------------------------------------------

@app.route("/api/company", methods=["POST"])
def api_company():
    """识别单只股票的公司名称与行业。body: {"code": "600519"}"""
    body = request.get_json(silent=True) or {}
    code = body.get("code", "")
    if not code:
        return jsonify({"error": "请提供股票代码"}), 400
    try:
        info = bs_service.lookup_company(code)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 503
    return jsonify({"ok": True, "company": info})


@app.route("/api/analyze", methods=["POST"])
def api_analyze():
    """获取目标企业与对比企业的四项能力数据。

    body: {
      "target": "600519",
      "peers": ["000858", "000568"],
      "industry": "白酒",          # 参考信息，仅展示
      "start_year": 2021,
      "end_year": 2025
    }
    """
    body = request.get_json(silent=True) or {}
    target = body.get("target", "")
    peers = body.get("peers") or []
    industry = body.get("industry") or ""
    start_year = body.get("start_year")
    end_year = body.get("end_year")

    if not target:
        return jsonify({"error": "请填写目标企业股票代码"}), 400
    if not isinstance(peers, list):
        return jsonify({"error": "对比企业参数格式错误"}), 400
    peers = [p for p in peers if str(p).strip()]
    try:
        start_year = int(start_year) if start_year is not None else 2021
        end_year = int(end_year) if end_year is not None else 2025
    except (TypeError, ValueError):
        return jsonify({"error": "年份参数无效"}), 400
    if start_year < 2007 or end_year > 2100 or start_year > end_year:
        return jsonify({"error": "年份范围无效（2007 ≤ 起始 ≤ 结束）"}), 400

    try:
        result = bs_service.analyze(target, peers, start_year, end_year)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 503

    result["industry_input"] = str(industry).strip() or None
    logging.info("analyze: target=%s peers=%s years=%s-%s elapsed=%sms",
                 target, peers, start_year, end_year, result["stats"]["elapsed_ms"])
    return jsonify({"ok": True, **result})


# --------------------------------------------------------------------------
# 错误兜底
# --------------------------------------------------------------------------

@app.errorhandler(404)
def not_found(_e):
    return jsonify({"error": "接口不存在"}), 404


@app.errorhandler(Exception)
def unhandled(e):
    app.logger.exception("unhandled error")
    return jsonify({"error": f"服务内部错误：{e}"}), 500


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    print("=" * 60)
    print("  企业财务能力对比分析平台已启动")
    print(f"  请在浏览器打开: http://127.0.0.1:{port}")
    print("  数据来源: baostock（首次查询需联网登录其服务器）")
    print("=" * 60)
    # 开发环境本地工具：threaded 支持并发请求；baostock 查询已在服务层串行化
    app.run(host="127.0.0.1", port=port, debug=False, threaded=True)
