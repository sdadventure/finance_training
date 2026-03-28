const STORAGE_KEY = "trading_journal_rows_v1";

const schema = [
  "date",
  "total_assets",
  "shares",
  "sse50_close",
  "csi300_close",
  "csi500_close",
  "chinext_close",
  "account_nav",
  "amount_pnl",
  "friend1_pnl",
  "friend2_pnl",
];

const headerAliases = {
  date: ["date", "日期", "交易日期"],
  total_assets: ["total_assets", "总资产", "资产"],
  shares: ["shares", "份额"],
  sse50_close: ["sse50_close", "上证50指数收盘价", "上证50收盘价", "上证50"],
  csi300_close: ["csi300_close", "沪深300指数收盘价", "沪深300收盘价", "沪深300"],
  csi500_close: ["csi500_close", "中证500指数收盘价", "中证500收盘价", "中证500"],
  chinext_close: ["chinext_close", "创业板指数收盘价", "创业板收盘价", "创业板"],
  account_nav: ["account_nav", "账户净值", "净值"],
  amount_pnl: ["amount_pnl", "金额收益", "盈亏", "当日盈亏"],
  friend1_pnl: ["friend1_pnl", "朋友1盈亏", "朋友1资金盈亏"],
  friend2_pnl: ["friend2_pnl", "朋友2盈亏", "朋友2资金盈亏"],
};

let rows = [];
let accountChart;
let benchmarkChart;
let friendChart;

function normalizeHeader(raw) {
  return String(raw || "").trim().toLowerCase();
}

function mapHeaders(rawRow) {
  const mapped = {};
  for (const [k, aliases] of Object.entries(headerAliases)) {
    mapped[k] = null;
    for (const alias of aliases) {
      const idx = rawRow.findIndex((h) => normalizeHeader(h) === normalizeHeader(alias));
      if (idx >= 0) {
        mapped[k] = idx;
        break;
      }
    }
  }
  return mapped;
}

function toNum(v) {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function excelDateToISO(value) {
  if (typeof value === "number") {
    const utcDays = Math.floor(value - 25569);
    const utcValue = utcDays * 86400;
    const dateInfo = new Date(utcValue * 1000);
    const y = dateInfo.getUTCFullYear();
    const m = String(dateInfo.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dateInfo.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (value instanceof Date && !Number.isNaN(value)) {
    return value.toISOString().slice(0, 10);
  }
  const s = String(value || "").trim();
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function normalizeRow(r) {
  const safe = { ...r };
  safe.date = excelDateToISO(safe.date);
  for (const key of schema.filter((k) => k !== "date")) {
    safe[key] = toNum(safe[key]);
  }
  if (safe.account_nav == null && safe.total_assets != null && safe.shares) {
    safe.account_nav = safe.total_assets / safe.shares;
  }
  return safe;
}

function sortRows() {
  rows.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
}

function saveRows() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
}

function loadRows() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      rows = JSON.parse(raw).map(normalizeRow);
      sortRows();
    } catch {
      rows = [];
    }
  }
}

function renderTable() {
  const tbody = document.querySelector("#dataTable tbody");
  tbody.innerHTML = "";
  rows.forEach((r, idx) => {
    const tr = document.createElement("tr");
    const cells = [
      r.date,
      r.total_assets,
      r.shares,
      r.sse50_close,
      r.csi300_close,
      r.csi500_close,
      r.chinext_close,
      r.account_nav,
      r.amount_pnl,
      r.friend1_pnl,
      r.friend2_pnl,
    ];
    cells.forEach((c) => {
      const td = document.createElement("td");
      td.textContent = typeof c === "number" ? c.toFixed(4) : c ?? "";
      tr.appendChild(td);
    });
    const action = document.createElement("td");
    const del = document.createElement("button");
    del.textContent = "删除";
    del.className = "danger";
    del.onclick = () => {
      rows.splice(idx, 1);
      saveRows();
      renderAll();
    };
    action.appendChild(del);
    tr.appendChild(action);
    tbody.appendChild(tr);
  });
}

function normalizeSeries(baseArr) {
  const base = baseArr.find((v) => v != null && v !== 0);
  if (!base) return baseArr.map(() => null);
  return baseArr.map((v) => (v == null ? null : v / base));
}

function calcFriendNav(friendKey, initialCapital) {
  let cum = 0;
  return rows.map((r) => {
    const pnl = r[friendKey] ?? 0;
    cum += pnl;
    return initialCapital > 0 ? (initialCapital + cum) / initialCapital : null;
  });
}

function buildCharts() {
  const labels = rows.map((r) => r.date);
  const accountNav = rows.map((r) => r.account_nav);
  const sse50 = normalizeSeries(rows.map((r) => r.sse50_close));
  const csi300 = normalizeSeries(rows.map((r) => r.csi300_close));
  const csi500 = normalizeSeries(rows.map((r) => r.csi500_close));
  const chinext = normalizeSeries(rows.map((r) => r.chinext_close));

  const f1Capital = toNum(document.getElementById("friend1Capital").value) || 100000;
  const f2Capital = toNum(document.getElementById("friend2Capital").value) || 100000;
  const friend1Nav = calcFriendNav("friend1_pnl", f1Capital);
  const friend2Nav = calcFriendNav("friend2_pnl", f2Capital);

  if (accountChart) accountChart.destroy();
  if (benchmarkChart) benchmarkChart.destroy();
  if (friendChart) friendChart.destroy();

  accountChart = new Chart(document.getElementById("accountChart"), {
    type: "line",
    data: {
      labels,
      datasets: [{ label: "账户净值", data: accountNav, borderColor: "#206cff", tension: 0.15 }],
    },
    options: { responsive: true, plugins: { title: { display: true, text: "账户净值" } } },
  });

  benchmarkChart = new Chart(document.getElementById("benchmarkChart"), {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "上证50(归一化)", data: sse50, borderColor: "#f39c12", tension: 0.15 },
        { label: "沪深300(归一化)", data: csi300, borderColor: "#2ecc71", tension: 0.15 },
        { label: "中证500(归一化)", data: csi500, borderColor: "#9b59b6", tension: 0.15 },
        { label: "创业板(归一化)", data: chinext, borderColor: "#e74c3c", tension: 0.15 },
      ],
    },
    options: { responsive: true, plugins: { title: { display: true, text: "基准指数净值曲线（首日=1）" } } },
  });

  friendChart = new Chart(document.getElementById("friendChart"), {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "朋友1净值", data: friend1Nav, borderColor: "#16a085", tension: 0.15 },
        { label: "朋友2净值", data: friend2Nav, borderColor: "#8e44ad", tension: 0.15 },
      ],
    },
    options: { responsive: true, plugins: { title: { display: true, text: "朋友资金净值" } } },
  });
}

function renderAll() {
  sortRows();
  renderTable();
  buildCharts();
}

function parseXlsx(file, mode = "replace") {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const wb = XLSX.read(e.target.result, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true });
      if (!matrix.length) return alert("Excel 为空");

      const headers = matrix[0].map((h) => String(h || "").trim());
      const mapped = mapHeaders(headers);
      if (mapped.date == null) return alert("未识别到“日期/date”列");

      const parsed = [];
      for (let i = 1; i < matrix.length; i++) {
        const row = matrix[i];
        if (!row || row.length === 0) continue;
        const out = {};
        schema.forEach((k) => {
          const idx = mapped[k];
          out[k] = idx == null ? null : row[idx];
        });
        if (!out.date) continue;
        parsed.push(normalizeRow(out));
      }

      rows = mode === "replace" ? parsed : rows.concat(parsed);
      rows = rows.filter((r) => r.date);

      const dedup = new Map();
      rows.forEach((r) => dedup.set(r.date, r));
      rows = [...dedup.values()];

      saveRows();
      renderAll();
    } catch (err) {
      console.error(err);
      alert("解析 Excel 失败，请检查格式是否正确。");
    }
  };
  reader.readAsArrayBuffer(file);
}

function initEvents() {
  const xlsxInput = document.getElementById("xlsxInput");
  document.getElementById("replaceBtn").onclick = () => {
    const file = xlsxInput.files?.[0];
    if (!file) return alert("请先选择 xlsx 文件");
    parseXlsx(file, "replace");
  };
  document.getElementById("appendBtn").onclick = () => {
    const file = xlsxInput.files?.[0];
    if (!file) return alert("请先选择 xlsx 文件");
    parseXlsx(file, "append");
  };

  document.getElementById("entryForm").onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const obj = {};
    schema.forEach((k) => (obj[k] = fd.get(k)));
    const row = normalizeRow(obj);
    if (!row.date) return alert("日期不能为空");
    rows = rows.filter((r) => r.date !== row.date).concat(row);
    saveRows();
    renderAll();
    e.target.reset();
  };

  document.getElementById("clearAllBtn").onclick = () => {
    if (!confirm("确定要清空所有数据吗？")) return;
    rows = [];
    saveRows();
    renderAll();
  };

  ["friend1Capital", "friend2Capital"].forEach((id) => {
    document.getElementById(id).addEventListener("change", buildCharts);
  });
}

loadRows();
initEvents();
renderAll();
