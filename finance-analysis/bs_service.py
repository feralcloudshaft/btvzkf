# -*- coding: utf-8 -*-
"""
baostock 服务层
================
职责：
1. 进程内统一登录会话管理（登录一次、会话复用、失败指数退避重试）
2. 股票代码规范化（纯数字自动加 sh./sz./bj. 前缀）
3. 公司名称 / 所属行业自动识别
4. 四项财务能力（盈利/营运/偿债/成长）年度数据获取
5. 空值清洗、口径换算（分数转百分数、元转亿元、资产负债率计算值）
6. 查询结果缓存（避免同一 (代码, 年份, 能力) 重复请求 baostock）

数据口径说明（重要）：
- baostock 返回的比率类字段为小数（如 roeAvg=0.384 表示 38.4%），本层统一换算为百分数（38.43）。
- 金额字段单位为元，本层统一换算为亿元。
- baostock 的 liabilityToAsset（资产负债率）字段经实测系统性失真（约偏小 100 倍），
  本层改用 assetToEquity（权益乘数=总资产/股东权益）反推：资产负债率 = (1 - 1/assetToEquity) * 100%。
- baostock 未收录北交所（bj.）股票，查询返回空，由上层提示"未收录"。
"""
import atexit
import threading
import time
from collections import OrderedDict

import baostock as bs

# --------------------------------------------------------------------------
# 常量与指标定义
# --------------------------------------------------------------------------

_LOGIN_LOCK = threading.Lock()
_QUERY_LOCK = threading.Lock()          # baostock 客户端非线程安全，所有查询串行化
_LOGGED_IN = False
_LOGIN_RETRIES = 5                      # 登录重试次数
_RETRY_BASE = 1.5                       # 指数退避基数（秒）

# 转换规则
T_PCT = "pct"    # 分数 → 百分数（×100）
T_YI = "yi"      # 元 → 亿元（÷1e8）
T_RAW = "raw"    # 原样

# 四项财务能力定义：key -> 指标清单
# 每个指标: field=baostock字段名, label=中文名, unit=展示单位, t=转换规则
CAPABILITIES = {
    "profit": {
        "label": "盈利能力",
        "query": "profit",
        "indicators": [
            {"field": "roeAvg",    "label": "净资产收益率(ROE)", "unit": "%",  "t": T_PCT},
            {"field": "npMargin",  "label": "销售净利率",       "unit": "%",  "t": T_PCT},
            {"field": "gpMargin",  "label": "销售毛利率",       "unit": "%",  "t": T_PCT},
            {"field": "netProfit", "label": "净利润",           "unit": "亿元", "t": T_YI},
            {"field": "epsTTM",    "label": "每股收益(EPS-TTM)", "unit": "元", "t": T_RAW},
            {"field": "MBRevenue", "label": "主营业务收入",     "unit": "亿元", "t": T_YI},
        ],
    },
    "operation": {
        "label": "营运能力",
        "query": "operation",
        "indicators": [
            {"field": "NRTurnRatio",   "label": "应收账款周转率",   "unit": "次", "t": T_RAW},
            {"field": "NRTurnDays",    "label": "应收账款周转天数", "unit": "天", "t": T_RAW},
            {"field": "INVTurnRatio",  "label": "存货周转率",       "unit": "次", "t": T_RAW},
            {"field": "INVTurnDays",   "label": "存货周转天数",     "unit": "天", "t": T_RAW},
            {"field": "CATurnRatio",   "label": "流动资产周转率",   "unit": "次", "t": T_RAW},
            {"field": "AssetTurnRatio", "label": "总资产周转率",    "unit": "次", "t": T_RAW},
        ],
    },
    "solvency": {
        "label": "偿债能力",
        "query": "balance",
        "indicators": [
            {"field": "currentRatio",    "label": "流动比率",       "unit": "倍", "t": T_RAW},
            {"field": "quickRatio",      "label": "速动比率",       "unit": "倍", "t": T_RAW},
            {"field": "cashRatio",       "label": "现金比率",       "unit": "倍", "t": T_RAW},
            {"field": "liabilityToAsset", "label": "资产负债率",    "unit": "%",  "t": T_RAW, "computed": True},
            {"field": "assetToEquity",   "label": "产权比率(权益乘数)", "unit": "倍", "t": T_RAW},
            {"field": "YOYLiability",    "label": "负债同比增长率", "unit": "%",  "t": T_PCT},
        ],
    },
    "growth": {
        "label": "成长能力",
        "query": "growth",
        "indicators": [
            {"field": "YOYEquity",   "label": "净资产同比增长率",   "unit": "%", "t": T_PCT},
            {"field": "YOYAsset",    "label": "总资产同比增长率",   "unit": "%", "t": T_PCT},
            {"field": "YOYNI",       "label": "净利润同比增长率",   "unit": "%", "t": T_PCT},
            {"field": "YOYEPSBasic", "label": "每股收益同比增长率", "unit": "%", "t": T_PCT},
            {"field": "YOYPNI",      "label": "归母净利润同比增长率", "unit": "%", "t": T_PCT},
        ],
    },
}

# 可换算为百分数的字段（保证解析时按百分数输出）
_PCT_FIELDS = {"roeAvg", "npMargin", "gpMargin",
               "YOYEquity", "YOYAsset", "YOYNI", "YOYEPSBasic", "YOYPNI", "YOYLiability"}
_YI_FIELDS = {"netProfit", "MBRevenue"}

_QUARTER = 4  # 年报口径（Q4 为全年累计数据）

# --------------------------------------------------------------------------
# 登录会话管理
# --------------------------------------------------------------------------


def _ensure_login():
    """确保已登录 baostock。进程内只登录一次；失败按指数退避重试。"""
    global _LOGGED_IN
    if _LOGGED_IN:
        return
    with _LOGIN_LOCK:
        if _LOGGED_IN:
            return
        last_err = None
        for attempt in range(_LOGIN_RETRIES):
            try:
                lg = bs.login()
            except Exception as exc:  # noqa: BLE001 网络异常等
                last_err = f"异常: {exc}"
            else:
                if lg.error_code == "0":
                    _LOGGED_IN = True
                    return
                last_err = f"{lg.error_code} {lg.error_msg}"
            time.sleep(_RETRY_BASE * (2 ** attempt))
        raise RuntimeError(f"baostock 登录失败（{_LOGIN_RETRIES} 次重试后仍失败）: {last_err}")


@atexit.register
def _logout_at_exit():
    global _LOGGED_IN
    if _LOGGED_IN:
        try:
            bs.logout()
        except Exception:  # noqa: BLE001
            pass
        _LOGGED_IN = False


# --------------------------------------------------------------------------
# 查询与缓存
# --------------------------------------------------------------------------

_cache = OrderedDict()
_cache_lock = threading.Lock()
_CACHE_MAX = 8192


def _cached(key, producer):
    with _cache_lock:
        if key in _cache:
            _cache.move_to_end(key)  # LRU：最近使用移到末尾
            return _cache[key]
    value = producer()
    with _cache_lock:
        _cache[key] = value
        if len(_cache) > _CACHE_MAX:
            _cache.popitem(last=False)  # 淘汰最久未用的条目
    return value


def _query_rows(query_name, **kwargs):
    """执行一次 baostock 查询并返回 [ {field: value}, ... ]，串行化 + 缓存。"""
    def _produce():
        _ensure_login()
        query_func = {
            "profit": bs.query_profit_data,
            "operation": bs.query_operation_data,
            "balance": bs.query_balance_data,
            "growth": bs.query_growth_data,
            "stock_basic": bs.query_stock_basic,
            "stock_industry": bs.query_stock_industry,
        }[query_name]
        with _QUERY_LOCK:
            rs = query_func(**kwargs)
            rows = []
            while rs.error_code == "0" and rs.next():
                rows.append(dict(zip(rs.fields, rs.get_row_data())))
            if rs.error_code != "0":
                raise RuntimeError(f"baostock 查询失败: {rs.error_code} {rs.error_msg}")
            return rows

    key = (query_name, tuple(sorted(kwargs.items())))
    return _cached(key, _produce)


# --------------------------------------------------------------------------
# 代码规范化
# --------------------------------------------------------------------------


def normalize_code(raw):
    """把用户输入的股票代码规范化为 baostock 格式（sh./sz./bj. + 6位数字）。

    支持：'600519' / 'sh.600519' / 'SH.600519' / '000858' / '300750' / 'bj.430047'
    规则：6/9 开头 → sh.；0/2/3 开头 → sz.；4/8 开头 → bj.
    """
    if raw is None:
        raise ValueError("股票代码不能为空")
    s = str(raw).strip().lower().replace(" ", "")
    if not s:
        raise ValueError("股票代码不能为空")
    if "." in s:
        prefix, num = s.split(".", 1)
        if prefix in ("sh", "sz", "bj") and num.isdigit() and len(num) == 6:
            return f"{prefix}.{num}"
        raise ValueError(f"无法识别的代码格式：{raw}（应为 6 位数字，或带 sh./sz./bj. 前缀）")
    if not s.isdigit():
        raise ValueError(f"股票代码应为纯数字或带前缀：{raw}")
    if len(s) != 6:
        raise ValueError(f"股票代码应为 6 位数字：{raw}")
    if s[0] in ("6", "9"):
        return f"sh.{s}"
    if s[0] in ("0", "2", "3"):
        return f"sz.{s}"
    if s[0] in ("4", "8"):
        return f"bj.{s}"
    raise ValueError(f"无法识别股票代码所属交易所：{raw}")


# --------------------------------------------------------------------------
# 数值清洗与换算
# --------------------------------------------------------------------------


def _to_number(value, transform):
    """把 baostock 字符串值转为数值；空串/非数字 → None。"""
    if value is None:
        return None
    s = str(value).strip()
    if s == "" or s in ("--", "-", "nan", "NaN", "None"):
        return None
    try:
        num = float(s)
    except (ValueError, TypeError):
        return None
    if transform == T_PCT:
        return num * 100.0
    if transform == T_YI:
        return num / 1e8
    return num


# --------------------------------------------------------------------------
# 公司识别
# --------------------------------------------------------------------------


def lookup_company(raw_code):
    """识别公司名称与行业。返回 dict。"""
    code = normalize_code(raw_code)

    def _basic():
        rows = _query_rows("stock_basic", code=code)
        return rows[0] if rows else None

    def _industry():
        rows = _query_rows("stock_industry", code=code)
        return rows[0] if rows else None

    basic = _basic()
    industry_row = _industry()
    if basic is None:
        return {
            "input": str(raw_code).strip(),
            "code": code,
            "name": code,  # 未收录时以代码代替
            "industry": industry_row["industry"] if industry_row else None,
            "found": False,
            "warning": "该代码在 baostock 中未收录（可能为北交所股票、已退市或代码有误）",
        }
    return {
        "input": str(raw_code).strip(),
        "code": code,
        "name": basic.get("code_name") or code,
        "industry": industry_row["industry"] if industry_row else None,
        "classification": industry_row.get("industryClassification") if industry_row else None,
        "ipo_date": basic.get("ipoDate") or None,
        "found": True,
        "warning": None,
    }


# --------------------------------------------------------------------------
# 四项能力数据获取
# --------------------------------------------------------------------------


def _fetch_capability(code, year, cap_key):
    """获取单只股票单一年份某一能力的指标值 dict {field: value}。"""
    cap = CAPABILITIES[cap_key]
    rows = _query_rows(cap["query"], code=code, year=int(year), quarter=_QUARTER)
    if not rows:
        return {}
    row = rows[0]
    result = {}
    for ind in cap["indicators"]:
        field = ind["field"]
        if ind.get("computed"):
            # 资产负债率：由权益乘数反推 (1 - 1/assetToEquity) * 100%
            ate = _to_number(row.get("assetToEquity"), T_RAW)
            result[field] = None if (ate is None or ate <= 0) else (1.0 - 1.0 / ate) * 100.0
        else:
            result[field] = _to_number(row.get(field), ind["t"])
    return result


def analyze(target_code, peer_codes, start_year, end_year):
    """分析主入口。

    返回结构：
    {
      "target": {...公司信息...},
      "peers": [{...公司信息...}],
      "industry_input": str|None,
      "years": [int,...],
      "capabilities": {
         cap_key: {"label": ..., "indicators": [...], "data": {code: {year: {field: value}}}}
      },
      "warnings": [str,...],
      "stats": {...}
    }
    """
    import time as _time

    t0 = _time.time()
    target = lookup_company(target_code)
    peers = []
    seen = {target["code"]}
    for pc in peer_codes:
        info = lookup_company(pc)
        if info["code"] in seen:
            continue
        seen.add(info["code"])
        peers.append(info)

    years = list(range(int(start_year), int(end_year) + 1))
    if not years or int(start_year) > int(end_year):
        raise ValueError("年份范围无效：起始年份不能大于结束年份")
    if len(years) > 21:
        raise ValueError("年份范围过大：最多支持 21 个年份")
    if len(peers) + 1 > 21:
        raise ValueError("股票数量过多：目标 + 对比最多支持 21 只")

    stocks = [target] + peers
    capabilities = {}
    for cap_key, cap in CAPABILITIES.items():
        data = {info["code"]: {} for info in stocks}
        for info in stocks:
            code = info["code"]
            for year in years:
                data[code][str(year)] = _fetch_capability(code, year, cap_key)
        capabilities[cap_key] = {
            "label": cap["label"],
            "indicators": [{"field": i["field"], "label": i["label"], "unit": i["unit"]}
                           for i in cap["indicators"]],
            "data": data,
        }

    warnings = []
    for info in stocks:
        if not info.get("found"):
            warnings.append(f"{info['code']}：{info['warning']}")
    # 数据完整性提示：某些年份可能无数据（上市前/退市后/未收录）
    empty_years = []
    for info in stocks:
        if not info.get("found"):
            continue
        for year in years:
            yr = str(year)
            has_any = any(
                any(v is not None for v in capabilities[cap_key]["data"][info["code"]][yr].values())
                for cap_key in capabilities
            )
            if not has_any:
                empty_years.append(f"{info['name']}({info['code']}) {year}年")
    if empty_years:
        shown = empty_years[:5]
        more = f" 等 {len(empty_years)} 项" if len(empty_years) > 5 else ""
        warnings.append("以下组合无数据（可能尚未上市/已退市）：" + "、".join(shown) + more)

    return {
        "target": target,
        "peers": peers,
        "industry_input": None,  # 由路由层回填
        "years": years,
        "capabilities": capabilities,
        "warnings": warnings,
        "stats": {
            "elapsed_ms": int((_time.time() - t0) * 1000),
            "cache_size": len(_cache),
        },
    }
