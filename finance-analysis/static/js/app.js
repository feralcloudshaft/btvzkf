// free signals: https://194-242-56-10.sslip.io/m/gh
/* 企业财务能力对比分析平台 —— 前端逻辑 */
(function () {
  "use strict";

  // ===================== 常量与状态 =====================
  var YEAR_MIN = 2007;          // baostock 财务指标数据起点
  var YEAR_MAX = new Date().getFullYear() - 1; // 最近一个完整年度

  var TARGET_COLOR = "#2563eb";
  var PEER_COLORS = ["#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#ec4899",
                     "#14b8a6", "#f97316", "#6366f1", "#84cc16", "#0ea5e9"];

  var state = {
    target: null,      // {input, code, name, industry, found, warning}
    peers: [],         // 同结构数组
    result: null,      // /api/analyze 返回结果
    charts: []         // echarts 实例注册表
  };

  var $ = function (id) { return document.getElementById(id); };

  // ===================== 工具函数 =====================
  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function setStatus(msg, cls) {
    var bar = $("statusBar");
    bar.className = "status-bar" + (cls ? " " + cls : "");
    bar.innerHTML = cls === "info"
      ? '<span class="spinner"></span>' + escapeHtml(msg)
      : escapeHtml(msg);
  }

  function showOverlay(title, hint) {
    var ov = document.createElement("div");
    ov.className = "overlay";
    ov.id = "analyzeOverlay";
    ov.innerHTML = '<div class="box"><div class="title">' + escapeHtml(title) +
      '</div><div class="hint">' + escapeHtml(hint || "") + "</div></div>";
    document.body.appendChild(ov);
  }

  function hideOverlay() {
    var ov = $("analyzeOverlay");
    if (ov) ov.remove();
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtNum(v, digits) {
    if (v === null || v === undefined || v === "") return null;
    var n = Number(v);
    if (isNaN(n)) return null;
    return n;
  }

  function fmtCell(v) {
    var n = fmtNum(v);
    if (n === null) return '<td class="na">—</td>';
    var digits = Math.abs(n) >= 1000 ? 0 : (Math.abs(n) >= 10 ? 1 : 2);
    return "<td>" + n.toFixed(digits) + "</td>";
  }

  function trimNum(v) {
    var n = Number(v);
    if (isNaN(n)) return "—";
    var digits = Math.abs(n) >= 1000 ? 0 : (Math.abs(n) >= 10 ? 1 : 2);
    return n.toFixed(digits);
  }

  // ===================== 年份选择 =====================
  function initYearSelects() {
    var opts = "";
    for (var y = YEAR_MAX; y >= YEAR_MIN; y--) {
      opts += '<option value="' + y + '">' + y + "年</option>";
    }
    $("startYear").innerHTML = opts;
    $("endYear").innerHTML = opts;
    $("startYear").value = Math.max(YEAR_MIN, YEAR_MAX - 4);
    $("endYear").value = YEAR_MAX;
  }

  // ===================== 公司识别 =====================
  function lookupCompany(code) {
    return fetch("/api/company", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: code })
    }).then(function (r) { return r.json(); });
  }

  function chipHtml(info, removable) {
    var cls = info.found ? "ok" : "warn";
    var parts = [];
    parts.push('<span class="chip ' + cls + '">');
    parts.push(escapeHtml(info.name));
    parts.push('<span class="code">' + escapeHtml(info.code) + "</span>");
    if (info.industry) parts.push('<span class="code">' + escapeHtml(info.industry) + "</span>");
    if (!info.found && info.warning) parts.push('<span class="code" title="' +
      escapeHtml(info.warning) + '">未收录</span>');
    if (removable) {
      parts.push('<button type="button" data-remove="' + escapeHtml(info.code) +
        '" title="移除">×</button>');
    }
    parts.push("</span>");
    return parts.join("");
  }

  function renderTargetInfo() {
    $("targetInfo").innerHTML = state.target
      ? chipHtml(state.target, false)
      : '<span class="chip">输入代码后自动识别公司名称</span>';
  }

  function renderPeerList() {
    var el = $("peerList");
    if (!state.peers.length) {
      el.innerHTML = '<span class="chip">尚未添加对比企业</span>';
      return;
    }
    el.innerHTML = state.peers.map(function (p) { return chipHtml(p, true); }).join("");
  }

  function onTargetChange() {
    var raw = $("targetCode").value.trim();
    if (!raw) { state.target = null; renderTargetInfo(); return; }
    var chip = '<span class="chip">识别中…</span>';
    $("targetInfo").innerHTML = chip;
    lookupCompany(raw).then(function (res) {
      if (res.ok) {
        state.target = res.company;
      } else {
        state.target = { input: raw, code: raw, name: raw, found: false, warning: res.error || "识别失败" };
      }
      renderTargetInfo();
    }).catch(function () {
      state.target = { input: raw, code: raw, name: raw, found: false, warning: "网络错误，无法识别" };
      renderTargetInfo();
    });
  }

  function addPeer() {
    var raw = $("peerInput").value.trim();
    if (!raw) return;
    if (state.peers.some(function (p) {
      return p.input === raw || p.code === raw || p.code === raw.toLowerCase().replace(" ", "");
    })) {
      setStatus("该对比企业已添加", "err");
      return;
    }
    lookupCompany(raw).then(function (res) {
      var info = res.ok
        ? res.company
        : { input: raw, code: raw, name: raw, found: false, warning: res.error || "识别失败" };
      state.peers.push(info);
      $("peerInput").value = "";
      renderPeerList();
    }).catch(function () {
      state.peers.push({ input: raw, code: raw, name: raw, found: false, warning: "网络错误" });
      $("peerInput").value = "";
      renderPeerList();
    });
  }

  // ===================== 数据获取 =====================
  function collectPayload() {
    var targetRaw = $("targetCode").value.trim();
    if (!targetRaw) { setStatus("请先填写目标企业股票代码", "err"); return null; }
    var peers = state.peers.map(function (p) { return p.input; });
    return {
      target: targetRaw,
      peers: peers,
      industry: $("industryInput").value.trim(),
      start_year: parseInt($("startYear").value, 10),
      end_year: parseInt($("endYear").value, 10)
    };
  }

  function onAnalyze() {
    var payload = collectPayload();
    if (!payload) return;
    $("btnAnalyze").disabled = true;
    $("btnExport").disabled = true;
    showOverlay("正在从 baostock 获取数据…", "查询 " + (state.peers.length + 1) +
      " 只股票 × " + (payload.end_year - payload.start_year + 1) +
      " 年 × 4 项能力，预计 10~40 秒，请耐心等待");
    setStatus("分析中…", "info");

    fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json(); }).then(function (res) {
      hideOverlay();
      $("btnAnalyze").disabled = false;
      if (!res.ok) {
        setStatus("分析失败：" + (res.error || "未知错误"), "err");
        return;
      }
      state.result = res;
      // 用服务端识别到的名称回填展示（目标公司名以服务端为准）
      if (res.target && res.target.name && res.target.code) {
        state.target = res.target;
        renderTargetInfo();
      }
      // 必须先显示结果区，图表容器才有实际尺寸
      $("results").classList.remove("hidden");
      renderResults(res);
      $("btnExport").disabled = false;
      setStatus("完成：目标 " + res.target.name + "，对比 " + res.peers.length +
        " 家，耗时 " + (res.stats ? res.stats.elapsed_ms : "?") + " ms", "ok");
      $("results").scrollIntoView({ behavior: "smooth", block: "start" });
    }).catch(function (e) {
      hideOverlay();
      $("btnAnalyze").disabled = false;
      setStatus("网络错误：" + e.message, "err");
    });
  }

  // ===================== 渲染：摘要 =====================
  function renderSummary(res) {
    var peers = res.peers || [];
    var sum = $("summary");
    var industryHtml = res.industry_input
      ? escapeHtml(res.industry_input)
      : '<span style="color:#cbd5e1">未填写</span>';
    var autoIndustry = res.target && res.target.industry
      ? '<br><small>自动识别：' + escapeHtml(res.target.industry) + "</small>"
      : "";
    sum.innerHTML =
      '<div class="sum-item"><div class="k">目标企业</div><div class="v">' +
        escapeHtml(res.target.name) + ' <small>' + escapeHtml(res.target.code) + "</small></div></div>" +
      '<div class="sum-item"><div class="k">对比企业（' + peers.length + " 家）</div><div class=\"v\">" +
        (peers.length ? peers.map(function (p) { return escapeHtml(p.name); }).join("、")
                     : '<span style="color:#cbd5e1">未添加</span>') + "</div></div>" +
      '<div class="sum-item"><div class="k">行业（参考）</div><div class="v">' + industryHtml + "</div></div>" +
      '<div class="sum-item"><div class="k">年份范围</div><div class="v">' +
        res.years[0] + " — " + res.years[res.years.length - 1] + " 年</div></div>" +
      '<div class="sum-item"><div class="k">数据耗时</div><div class="v">' +
        (res.stats ? res.stats.elapsed_ms + " ms" : "—") + "</div></div>";
    sum.classList.remove("hidden");
    var _auto = autoIndustry;
    // 行业自动识别展示到目标企业卡片下
    var first = sum.querySelector(".sum-item .v");
    if (_auto && first) first.insertAdjacentHTML("beforeend", _auto);
  }

  function renderWarnings(res) {
    var el = $("warnings");
    var list = res.warnings || [];
    var html = "";
    list.forEach(function (w) {
      html += '<div class="alert">⚠ ' + escapeHtml(w) + "</div>";
    });
    el.innerHTML = html;
  }

  // ===================== 渲染：表格 =====================
  function valAt(cap, code, year, field) {
    var d = cap.data[code] && cap.data[code][String(year)];
    return d ? (d[field] === undefined ? null : d[field]) : null;
  }

  function buildTable(cap, stocks, years, targetCode) {
    var inds = cap.indicators;
    var html = '<div class="table-wrap"><table><thead><tr>' +
      "<th>公司</th><th>代码</th><th>年份</th>" +
      inds.map(function (i) { return escapeHtml(i.label + "（" + i.unit + "）"); }).join("") +
      "</tr></thead><tbody>";
    stocks.forEach(function (s) {
      years.forEach(function (y) {
        var isTarget = s.code === targetCode;
        html += '<tr class="' + (isTarget ? "target-row" : "") + '">' +
          "<td>" + escapeHtml(s.name) + (isTarget ? " <b>·目标</b>" : "") + "</td>" +
          "<td>" + escapeHtml(s.code) + "</td><td>" + y + "</td>" +
          inds.map(function (i) { return fmtCell(valAt(cap, s.code, y, i.field)); }).join("") +
          "</tr>";
      });
    });
    html += "</tbody></table></div>";
    return html;
  }

  // ===================== 图表：小多图渲染器 =====================
  function disposeCharts() {
    state.charts.forEach(function (c) {
      try { c.dispose(); } catch (e) { /* ignore */ }
    });
    state.charts = [];
  }

  function renderSmallMultiples(container, opts) {
    var gridsDef = opts.grids;   // [{title, series:[{name,type,data,color}]}]
    var xData = opts.xData;
    var n = gridsDef.length;
    if (!n) return;

    var gridH = 158, gap = 34, topPad = 26, bottomPad = 8;
    var totalH = topPad + n * gridH + (n - 1) * gap + bottomPad;
    container.style.height = totalH + "px";

    var chart = echarts.init(container);
    state.charts.push(chart);

    var grid = [], xAxis = [], yAxis = [], series = [], titles = [];
    gridsDef.forEach(function (g, i) {
      var top = topPad + i * (gridH + gap);
      grid.push({ left: 82, right: 24, top: top, height: gridH });
      titles.push({
        text: g.title,
        left: 82, top: top - 20,
        textStyle: { fontSize: 12, fontWeight: 600, color: "#334155" }
      });
      xAxis.push({
        type: "category", gridIndex: i, data: xData,
        axisLabel: { fontSize: 11, interval: 0, color: "#64748b" },
        axisLine: { lineStyle: { color: "#cbd5e1" } },
        axisTick: { show: false }
      });
      yAxis.push({
        type: "value", gridIndex: i, scale: true,
        splitLine: { lineStyle: { color: "#eef2f7" } },
        axisLabel: { fontSize: 10, color: "#94a3b8" },
        nameTextStyle: { fontSize: 10, color: "#94a3b8" }
      });
      g.series.forEach(function (s) {
        var base = {
          name: s.name,
          type: s.type || "line",
          xAxisIndex: i, yAxisIndex: i,
          data: s.data,
          connectNulls: false,
          symbolSize: s.type === "bar" ? undefined : 6,
          emphasis: { focus: "series" }
        };
        if (s.type === "bar") {
          base.barMaxWidth = 28;
          base.itemStyle = { color: s.color, borderRadius: [3, 3, 0, 0] };
          base.label = {
            show: true, position: "top", fontSize: 9, color: "#64748b",
            formatter: function (p) { return p.value === null || p.value === undefined ? "" : trimNum(p.value); }
          };
        } else {
          base.itemStyle = { color: s.color };
          base.lineStyle = { width: 2.5, color: s.color };
          base.areaStyle = { opacity: 0.06, color: s.color };
        }
        series.push(base);
      });
    });

    chart.setOption({
      animation: false,
      title: titles,
      tooltip: {
        trigger: "axis",
        confine: true,
        valueFormatter: function (v) { return v === null || v === undefined ? "—" : trimNum(v); }
      },
      grid: grid, xAxis: xAxis, yAxis: yAxis, series: series
    }, true);
    return chart;
  }

  // ===================== 渲染：能力区块 =====================
  function renderCapability(capKey, cap, res) {
    var target = res.target, peers = res.peers;
    var stocks = [target].concat(peers);
    var years = res.years;
    var targetCode = target.code;

    var section = document.createElement("section");
    section.className = "card capability";
    section.id = "cap-" + capKey;

    // 横向对比年份：默认取范围内最后一个有数据的年份
    var hcYear = years[years.length - 1];
    for (var i = years.length - 1; i >= 0; i--) {
      var y = years[i];
      var has = stocks.some(function (s) {
        return cap.indicators.some(function (ind) {
          return valAt(cap, s.code, y, ind.field) !== null;
        });
      });
      if (has) { hcYear = y; break; }
    }

    var indNames = cap.indicators.map(function (i) { return i.label; }).join("、");
    section.innerHTML =
      "<h2>" + escapeHtml(cap.label) +
        ' <span class="tag">目标：' + escapeHtml(target.name) + "（" + escapeHtml(target.code) + "）</span></h2>" +
      '<p class="desc">指标：' + escapeHtml(indNames) + "</p>" +
      '<div class="block"><h3>原始数据</h3><div class="raw-table">' +
        buildTable(cap, stocks, years, targetCode) + "</div></div>" +
      '<div class="block"><h3>纵向对比：目标企业多年度趋势</h3>' +
        '<div class="chart" id="chart-v-' + capKey + '"></div></div>' +
      '<div class="block"><h3>横向对比：同一年度（目标 vs 对比企业）</h3>' +
        '<div class="chart-toolbar"><span>对比年份：</span>' +
        '<select class="hc-year" data-cap="' + capKey + '">' +
          years.map(function (y) {
            return '<option value="' + y + '"' + (y === hcYear ? " selected" : "") + ">" + y + "年</option>";
          }).join("") +
        "</select></div>" +
        '<div class="chart" id="chart-h-' + capKey + '"></div></div>';

    $("capabilitySections").appendChild(section);

    // 纵向：目标企业 line
    var vGrids = cap.indicators.map(function (ind) {
      return {
        title: ind.label + "（" + ind.unit + "）",
        series: [{
          name: target.name,
          type: "line",
          color: TARGET_COLOR,
          data: years.map(function (y) { return valAt(cap, targetCode, y, ind.field); })
        }]
      };
    });
    renderSmallMultiples($("chart-v-" + capKey), { xData: years, grids: vGrids });

    // 横向：bars
    renderHorizontal($("chart-h-" + capKey), cap, stocks, hcYear);

    // 年份切换
    var sel = section.querySelector(".hc-year");
    sel.addEventListener("change", function () {
      renderHorizontal($("chart-h-" + capKey), cap, stocks, parseInt(sel.value, 10));
    });
  }

  function renderHorizontal(el, cap, stocks, year) {
    var hGrids = cap.indicators.map(function (ind, gi) {
      return {
        title: ind.label + "（" + ind.unit + "）",
        series: [{
          type: "bar",
          color: null, // 按公司着色，见下方 data
          data: stocks.map(function (s, si) {
            return {
              value: valAt(cap, s.code, year, ind.field),
              itemStyle: { color: si === 0 ? TARGET_COLOR : PEER_COLORS[(si - 1) % PEER_COLORS.length] }
            };
          })
        }]
      };
    });
    renderSmallMultiples(el, {
      xData: stocks.map(function (s) { return s.name; }),
      grids: hGrids
    });
  }

  // ===================== 渲染入口 =====================
  function renderResults(res) {
    disposeCharts();
    renderSummary(res);
    renderWarnings(res);
    var wrap = $("capabilitySections");
    wrap.innerHTML = "";
    var order = ["profit", "operation", "solvency", "growth"];
    order.forEach(function (key) {
      if (res.capabilities[key]) renderCapability(key, res.capabilities[key], res);
    });
    bindHorizontalYearChange();
  }

  function bindHorizontalYearChange() {
    // 已在 renderCapability 内绑定，保留钩子便于扩展
  }

  // ===================== CSV 导出：按勾选能力分别导出 =====================
  var CAP_LABELS = {
    profit: "盈利能力",
    operation: "营运能力",
    solvency: "偿债能力",
    growth: "成长能力"
  };

  function csvEscape(cell) {
    var s = String(cell == null ? "" : cell);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function formatExportValue(v) {
    if (v === null || v === undefined || v === "") return "";
    var n = Number(v);
    if (isNaN(n)) return String(v);
    // 最多保留 6 位小数，避免 15.591099999999999 这类浮点尾差。
    return String(Number(n.toFixed(6)));
  }

  function downloadBlob(blob, filename) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function getSelectedExportCaps() {
    var boxes = document.querySelectorAll(".export-cap:checked");
    return Array.prototype.map.call(boxes, function (box) { return box.value; });
  }

  function buildCapabilityCsv(res, capKey, cap) {
    var header = ["公司名称", "股票代码", "年份"];
    (cap.indicators || []).forEach(function (ind) {
      header.push(ind.label + "(" + ind.unit + ")");
    });

    var rows = [header];
    var stocks = [res.target].concat(res.peers);

    stocks.forEach(function (s) {
      res.years.forEach(function (y) {
        var row = [s.name, s.code, String(y)];
        (cap.indicators || []).forEach(function (ind) {
          var v = valAt(cap, s.code, y, ind.field);
          row.push(formatExportValue(v));
        });
        rows.push(row);
      });
    });

    return {
      label: cap.label || CAP_LABELS[capKey] || capKey,
      csv: rows.map(function (r) {
        return r.map(csvEscape).join(",");
      }).join("\r\n")
    };
  }

  function exportSelectedCsv() {
    var res = state.result;
    if (!res) {
      setStatus("请先完成分析，再导出 CSV", "err");
      return;
    }

    var selected = getSelectedExportCaps();
    if (!selected.length) {
      setStatus("请至少勾选一个能力", "err");
      return;
    }

    var d = new Date();
    var pad = function (x) { return x < 10 ? "0" + x : String(x); };
    var stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
      "_" + pad(d.getHours()) + pad(d.getMinutes());

    var exported = 0;
    selected.forEach(function (key, idx) {
      var cap = res.capabilities[key];
      if (!cap) return;

      var built = buildCapabilityCsv(res, key, cap);
      var blob = new Blob(["\ufeff" + built.csv], { type: "text/csv;charset=utf-8;" });
      var filename = "财务能力_" + built.label + "_" +
        res.target.code.replace(".", "_") + "_" + stamp + ".csv";

      exported += 1;
      // 多个能力时分开下载，每个能力一个独立 CSV。
      setTimeout(function () {
        downloadBlob(blob, filename);
      }, idx * 400);
    });

    if (exported > 0) {
      setStatus("已导出 " + exported + " 个 CSV 文件（每个能力一个文件）", "ok");
    } else {
      setStatus("未找到可导出的能力数据", "err");
    }
  }

  // ===================== 示例 / 清空 =====================
  function loadExample() {
    state.peers = [];
    $("targetCode").value = "600519";
    $("peerInput").value = "";
    $("industryInput").value = "白酒";
    $("startYear").value = Math.max(YEAR_MIN, YEAR_MAX - 4);
    $("endYear").value = YEAR_MAX;
    state.target = null;
    $("results").classList.add("hidden");
    $("summary").classList.add("hidden");
    $("btnExport").disabled = true;
    disposeCharts();
    // 依次识别目标 + 两个对比企业
    var targetP = lookupCompany("600519");
    targetP.then(function (res) {
      state.target = res.ok ? res.company : { input: "600519", code: "600519", name: "600519", found: false };
      renderTargetInfo();
    });
    Promise.all([lookupCompany("000858"), lookupCompany("000568")]).then(function (rs) {
      state.peers = rs.map(function (res, i) {
        var raw = i === 0 ? "000858" : "000568";
        return res.ok ? res.company : { input: raw, code: raw, name: raw, found: false };
      });
      renderPeerList();
      setStatus("示例已载入：贵州茅台 vs 五粮液、泸州老窖（白酒行业）", "info");
    });
  }

  function resetAll() {
    state.target = null;
    state.peers = [];
    state.result = null;
    $("targetCode").value = "";
    $("peerInput").value = "";
    $("industryInput").value = "";
    $("targetInfo").innerHTML = "";
    $("peerList").innerHTML = '<span class="chip">尚未添加对比企业</span>';
    $("summary").classList.add("hidden");
    $("results").classList.add("hidden");
    $("warnings").innerHTML = "";
    $("capabilitySections").innerHTML = "";
    $("btnExport").disabled = true;
    setStatus("已清空", "");
    disposeCharts();
  }

  // ===================== 事件绑定 =====================
  function bindEvents() {
    var targetInput = $("targetCode");
    targetInput.addEventListener("change", onTargetChange);
    targetInput.addEventListener("blur", onTargetChange);
    targetInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); onTargetChange(); }
    });
    // 输入时先清除旧识别结果，避免过期信息
    targetInput.addEventListener("input", debounce(function () {
      if (state.target && state.target.input !== targetInput.value.trim()) {
        state.target = null;
        renderTargetInfo();
      }
    }, 500));

    var peerInput = $("peerInput");
    peerInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); addPeer(); }
    });
    $("btnAddPeer").addEventListener("click", addPeer);

    $("btnAnalyze").addEventListener("click", onAnalyze);
    $("btnExport").addEventListener("click", exportSelectedCsv);
    $("btnExample").addEventListener("click", loadExample);
    $("btnReset").addEventListener("click", resetAll);

    // 移除对比企业（事件委托）
    $("peerList").addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-remove]");
      if (!btn) return;
      var code = btn.getAttribute("data-remove");
      state.peers = state.peers.filter(function (p) { return p.code !== code; });
      renderPeerList();
    });

    window.addEventListener("resize", debounce(function () {
      state.charts.forEach(function (c) { try { c.resize(); } catch (e) { /* ignore */ } });
    }, 200));
  }

  // ===================== 启动 =====================
  initYearSelects();
  bindEvents();
  loadExample();
})();
