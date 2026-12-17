#!/usr/bin/env node
// Test tự động cho Code.gs (Dạy Bù + SOTW) — mock Google Apps Script API
const fs = require('fs');
const vm = require('vm');

// ================= MOCK =================
let FAIL = 0, PASS = 0;
function ok(cond, name) {
  if (cond) { PASS++; console.log('  ✅ ' + name); }
  else { FAIL++; console.log('  ❌ FAIL: ' + name); }
}
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name + (a === b ? '' : ` [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`)); }

let SHEET_SEQ = 1;

class MockRange {
  constructor(sheet, r, c, h, w) { this.sheet = sheet; this.r = r; this.c = c; this.h = h; this.w = w; }
  _get(r, c) {
    const row = this.sheet.rows[r - 1];
    if (!row) return '';
    const v = row[c - 1];
    return v === undefined ? '' : v;
  }
  _set(r, c, v) {
    this.sheet.writes = (this.sheet.writes || 0) + 1; // đếm lượt GHI — test "chỉ đọc file chính"
    while (this.sheet.rows.length < r) this.sheet.rows.push([]);
    const row = this.sheet.rows[r - 1];
    while (row.length < c) row.push('');
    row[c - 1] = v;
  }
  getValues() {
    const out = [];
    for (let i = 0; i < this.h; i++) {
      const row = [];
      for (let j = 0; j < this.w; j++) row.push(this._get(this.r + i, this.c + j));
      out.push(row);
    }
    return out;
  }
  setValues(vals) {
    for (let i = 0; i < vals.length; i++)
      for (let j = 0; j < vals[i].length; j++)
        this._set(this.r + i, this.c + j, vals[i][j]);
    return this;
  }
  getValue() { return this._get(this.r, this.c); }
  setValue(v) { this._set(this.r, this.c, v); return this; }
  setFormula(f) { this._set(this.r, this.c, f); return this; }
  // API thật của Google Range: ghi chú ô tách khỏi giá trị ô.
  getNote() { return this.sheet.notes[this.r + ':' + this.c] || ''; }
  setNote(note) { this.sheet.notes[this.r + ':' + this.c] = String(note || ''); return this; }
  clear() {
    if (this.h === 1 && this.w === 1) { this._set(this.r, this.c, ''); return this; }
    for (let i = 0; i < this.h; i++)
      for (let j = 0; j < this.w; j++) this._set(this.r + i, this.c + j, '');
    return this;
  }
  clearContent() { return this.clear(); }
  setFontWeight() { return this; } setFontStyle() { return this; } setFontColor() { return this; }
  setBackground(v) { this.sheet.bgRules.push({ r: this.r, c: this.c, h: this.h, w: this.w, bg: v }); return this; }
  setFontSize() { return this; }
  setDataValidation(rule) { this.sheet.validations.push({ r: this.r, c: this.c, h: this.h, w: this.w, rule }); return this; }
  clearDataValidations() {
    const overlap = (a1, a2, b1, b2) => a1 <= b2 && b1 <= a2;
    this.sheet.validations = this.sheet.validations.filter(v =>
      !overlap(this.r, this.r + this.h - 1, v.r, v.r + v.h - 1) ||
      !overlap(this.c, this.c + this.w - 1, v.c, v.c + v.w - 1));
    return this;
  }
  protect() {
    const p = {
      desc: '', editors: [],
      r: this.r, c: this.c, h: this.h, w: this.w,
      setDescription(d) { this.desc = d; return this; },
      getDescription() { return this.desc; },
      addEditors(e) { this.editors = this.editors.concat(e); return this; },
      canDomainEdit() { return false; },
      setDomainEdit() { return this; },
      remove: () => { this.sheet.protectedRanges = this.sheet.protectedRanges.filter(x => x !== p); },
    };
    this.sheet.protectedRanges.push(p);
    return p;
  }
  getSheet() { return this.sheet; }
  // API THẬT của Google Range: getRow/getColumn (mock từng thiếu → onEdit test fail ảo)
  getRow() { return this.r; }
  getColumn() { return this.c; }
}

class MockSheet {
  constructor(name) {
    this.name = name; this.id = SHEET_SEQ++; this.rows = []; this.hiddenRows = {}; this.notes = {};
    this.validations = []; this.protectedRanges = []; this.bgRules = []; this.cfRules = [];
  }
  getName() { return this.name; }
  getSheetId() { return this.id; }
  getLastRow() {
    let last = 0;
    this.rows.forEach((r, i) => { if (r && r.some(v => v !== '' && v !== undefined)) last = i + 1; });
    return last;
  }
  getRange(a, b, c, d) {
    if (typeof a === 'string') return new MockRange(this, 1, 1, 1, 1); // A1-string (chỉ dùng CF)
    if (c === undefined) return new MockRange(this, a, b, 1, 1);
    return new MockRange(this, a, b, c, d);
  }
  getDataRange() { const n = Math.max(this.getLastRow(), 1); return new MockRange(this, 1, 1, n, Math.max(this._maxCols(), 1)); }
  _maxCols() { let m = 1; this.rows.forEach(r => { if (r) m = Math.max(m, r.length); }); return m; }
  appendRow(row) {
    // tìm dòng trống cuối (giống Sheets appendRow thật — append sau dòng có data)
    let idx = this.getLastRow(); // 0-based vị trí append
    while (this.rows.length < idx + 1) this.rows.push([]);
    this.rows[idx] = row.slice();
    return this;
  }
  insertRows(rowIndex, amount) {
    const at = Math.max(rowIndex - 1, 0);
    for (let i = 0; i < amount; i++) this.rows.splice(at, 0, []);
    return this;
  }
  // Google Sheets API thật: chèn cột sau vị trí chỉ định, giữ nguyên dữ liệu cũ.
  insertColumnsAfter(columnPosition, howMany) {
    const at = columnPosition;
    this.rows.forEach(row => {
      for (let i = 0; i < howMany; i++) row.splice(at, 0, '');
    });
    return this;
  }
  deleteRow(rowIndex) { this.rows.splice(rowIndex - 1, 1); return this; }
  clear() { this.rows = []; return this; }
  getProtections() { return this.protectedRanges.slice(); }
  setConditionalFormatRules(rules) { this.cfRules = rules; return this; }
  getConditionalFormatRules() { return this.cfRules || []; }
  hideSheet() { this.hidden = true; return this; }
  showSheet() { this.hidden = false; return this; }
  hideRows(r, n) { n = n || 1; for (let i = r; i < r + n; i++) this.hiddenRows[i] = true; return this; }
  showRows(r, n) { n = n || 1; for (let i = r; i < r + n; i++) delete this.hiddenRows[i]; return this; }
  isRowHiddenByUser(r) { return !!this.hiddenRows[r]; }
  getMaxRows() { return Math.max(this.rows.length, 1000); }
  isSheetHidden() { return !!this.hidden; }
}

class MockSS {
  constructor() { this.sheets = {}; }
  getSheetByName(n) { return this.sheets[n] || null; }
  insertSheet(n) { const s = new MockSheet(n); this.sheets[n] = s; return s; }
  getSheets() { return Object.values(this.sheets); }
  getSpreadsheetLocale() { return STATE.sheetLocale; }
}

// State toàn cục test
const STATE = {
  ss: new MockSS(),
  alerts: [],
  fetches: [],
  confirms: [], // queue: true=YES, false=NO
  menuEntries: [],
  triggers: [],
  logs: [],
  sheetLocale: 'vi_VN', // file Google Sheet tiếng Việt → công thức phải dùng ';'
  ssFileChinh: null,     // bảng mock của FILE CHÍNH (độc lập với ss chính)
  openByIdLoi: false,    // giả lập Google chưa cấp quyền đọc file chính
};

function makeUi() {
  const menu = () => {
  const m = {
    addItem(name, fn) { STATE.menuEntries.push({ type: 'item', name, fn }); return m; },
    addSeparator() { STATE.menuEntries.push({ type: 'sep' }); return m; },
    // MÔ PHỎNG ĐÚNG HÀNH VI GOOGLE: addSubMenu ném lỗi nếu menu con đã được addToUi()
    // (bug thật 17/10: gọi addToUi() trong menu con → menu chính không hiện)
    addSubMenu(sub) {
      if (sub.added) throw new Error('Cannot add submenu "' + sub.name + '" — already added to UI');
      STATE.menuEntries.push({ type: 'sub', name: sub.name });
      return m;
    },
    addToUi() { m.added = true; return m; },
    name: '',
    added: false,
  };
  return m;
  };
  return {
    ButtonSet: { YES_NO: 'YES_NO' },
    Button: { YES: 'YES' },
    prompt(title, message) { STATE.prompts = STATE.prompts || []; const text = STATE.prompts.length ? STATE.prompts.shift() : ''; return { getSelectedButton: () => 'OK', getResponseText: () => text }; },
    alert(a, b) {
      if (typeof a === 'string' && b === undefined) { STATE.alerts.push(a); return 'OK'; }
      const ans = STATE.confirms.length ? STATE.confirms.shift() : true;
      STATE.alerts.push('[confirm] ' + a + ' → ' + ans);
      return ans ? 'YES' : 'NO';
    },
    createMenu(name) { const m = menu(); m.name = name; return m; },
  };
}

const ui = makeUi();

const dvBuilder = {
  requireValueInList(list, show) { this.list = list; return this; },
  requireCheckbox() { this.checkbox = true; return this; },
  setAllowInvalid(v) { this.allowInvalid = v; return this; },
  build() { return { list: this.list, checkbox: this.checkbox, allowInvalid: this.allowInvalid }; },
};

const Utilities = {
  formatDate(date, tz, fmt) {
    const d = new Date(date.getTime() + 7 * 3600 * 1000);
    const p = n => String(n).padStart(2, '0');
    const map = {
      'dd/MM/yyyy': `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`,
      'dd/MM': `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}`,
      'MM-yyyy': `${p(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`,
      'dd/MM HH:mm': `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`,
      'u': String(((d.getUTCDay() + 6) % 7) + 1),
    };
    if (!map[fmt]) throw new Error('Unsupported format: ' + fmt);
    return map[fmt];
  },
};

const SpreadsheetApp = {
  getActiveSpreadsheet: () => STATE.ss,
  // openById: file chính → bảng mock riêng; ĐÚNG NGUYÊN TẮC: mock này chỉ có read (writes được đếm ở _set)
  openById: (id) => {
    if (id && typeof sandbox !== 'undefined' && sandbox.FCHINH_ID && id === sandbox.FCHINH_ID) {
      if (STATE.openByIdLoi) throw new Error('Exception: You do not have permission to call openById');
      return STATE.ssFileChinh || null;
    }
    return STATE.ss;
  },
  getUi: () => ui,
  newDataValidation: () => Object.create(dvBuilder),
  // Builder mô phỏng đúng API THẬT của Google (ConditionalFormatRuleBuilder).
  // KHÔNG được "bịa" method theo code — bug 17/10: code gọi setFormulaRelativeFormula
  // (không tồn tại) mà mock y hệt → test PASS, Google thật TypeError.
  newConditionalFormatRule: () => Object.create(cfrBuilder),
  ProtectionType: { RANGE: 'RANGE' },
};
// DriveApp (API thật): iterator hasNext/next — STATE.driveFiles = [{getName, getUrl}]
const DriveApp = {
  getFolderById: () => ({
    getFiles: () => {
      const arr = STATE.driveFiles || [];
      let i = 0;
      return { hasNext: () => i < arr.length, next: () => arr[i++] };
    },
  }),
};
const cfrBuilder = {
  whenFormulaSatisfied(f) { this.f = f; return this; },
  setRanges(r) { this.ranges = r; return this; },
  setBackground(b) { this.bg = b; return this; },
  setFontColor(c) { this.fc = c; return this; },
  build() { return { f: this.f, ranges: this.ranges, bg: this.bg, fc: this.fc }; },
};

const sandbox = {
  SpreadsheetApp, Utilities, DriveApp,
  Logger: { log: (m) => STATE.logs.push(String(m)) },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: (key) => ({
      TELEGRAM_BOT_TOKEN: 'TEST_LEGACY_TOKEN',
      DAY_BU_BOT_TOKEN: 'TEST_DAY_BU_TOKEN',
      SOTW_BOT_TOKEN: 'TEST_SOTW_TOKEN',
      SOTW_CHAT_ID: '-1003955550981',
      SOTW_THREAD_ID: '22',
    })[key] || '',
    setProperty: (key, value) => { STATE.scriptProperties = STATE.scriptProperties || {}; STATE.scriptProperties[key] = value; }
  }) },
  UrlFetchApp: {
    fetch(url, opts) {
      opts = opts || {};
      const payload = opts.payload || {};
      STATE.fetches.push({ url, text: payload.text || '', payload });
      if (url.indexOf('/getMe') >= 0) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ result: { username: 'joy_lichlam_sotw_daybu_bot' } }) };
      if (STATE.failFetchAt && STATE.fetches.length === STATE.failFetchAt) return { getResponseCode: () => 500, getContentText: () => 'Lỗi mô phỏng' };
      return { getResponseCode: () => 200, getContentText: () => 'ok' };
    },
  },
  LockService: { getDocumentLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  ScriptApp: {
    getProjectTriggers: () => STATE.triggers.slice(),
    newTrigger(fn) {
      const t = {
        timeBased() { return t; }, onWeekDay() { return t; }, atHour() { return t; },
        create() { STATE.triggers.push({ fn, getHandlerFunction() { return fn; } }); return t; },
      };
      return t;
    },
    deleteTrigger(tr) { const i = STATE.triggers.indexOf(tr); if (i >= 0) STATE.triggers.splice(i, 1); },
    WeekDay: { SATURDAY: 'SATURDAY' },
  },
  console, Date, JSON, Math, Object, Array, String, Number, parseInt, isNaN,
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(__dirname + '/Code.gs', 'utf8'), sandbox, { filename: 'Code.gs' });

// Helpers test
function sheet(n) { return STATE.ss.getSheetByName(n); }
function rows(n) { return typeof n === 'string' ? sheet(n).rows : n.rows; }
function findRow(n, colIdx, val) {
  const rs = rows(n);
  for (let i = 1; i < rs.length; i++) if ((rs[i][colIdx] || '') === val) return i + 1;
  return -1;
}
function lastAlert() { return STATE.alerts[STATE.alerts.length - 1]; }

// ================= TESTS =================
console.log('\n=== T1: Nâng cấp sheet SOTW ===');
{
  // Tạo BAO_BU có sẵn data (mô phỏng sheet cũ của chị)
  const bao = STATE.ss.insertSheet('BAO_BU');
  bao.appendRow(['Ngày báo', 'GV báo', 'Tên bé', 'Lớp', 'Trình độ', 'Link Canva', 'Trạng thái', 'Ca xếp', 'Ghi chú']);
  // dòng mẫu CŨ (bản trước)
  bao.appendRow(['', '', '(ghi chú mẫu: nếu lớp không ai nghỉ, GV gõ "Không bù" ở đây)', '', '', '', '', '', '']);
  // data thật
  // Sheet CŨ thật: Tên bé ở cột C, Lớp ở cột D (migration sẽ hoán lại)
  bao.appendRow([new Date(), 'Ms. Vân', 'Bé Một', 'S1.005 - Peach', 'SP1', '', '', '', '']);
  bao.appendRow([new Date(), 'Ms. Vân', 'Bé Hai', 'S1.005 - Peach', 'SP1', '', '', '', '']);
  bao.appendRow([new Date(), 'Mr. Ngọc', 'Bé Ba', 'S1.001 - Cashew', 'Kids', '', '', '', '']);

  sandbox.nangCapSheetSotw();

  const sotw = sheet('DS HỌC SINH');
  ok(!!sotw, 'Tạo tab DS HỌC SINH');
  eq(sotw.getRange(2, 1).getValue(), 'Tên bé', 'Header DS HỌC SINH');
  eq(sotw.getRange(1, 1).getValue(), 'GV đang chọn:', 'Ô GV đang chọn');
  ok(sotw.cfRules.length === 1, 'Conditional formatting đã gắn');
  ok(sotw.validations.some(v => v.rule && v.rule.checkbox), 'Validation checkbox cột tick');

  eq(bao.getRange(1, 10).getValue(), 'SOTW', 'Cột J BAO_BU = SOTW');
  ok(String(bao.getRange(4, 10).getValue()).includes('HYPERLINK'), 'Hyperlink ở dòng data');
  ok(String(bao.getRange(4, 10).getValue()).includes(';"Mở'), 'J dùng ngách ";" theo locale vi_VN (không #ERROR!)');
  // 2 dòng mẫu mới, data giữ nguyên
  const r2 = bao.getRange(2, 9).getValue(), r3 = bao.getRange(3, 9).getValue();
  ok(String(r2).includes('(DÒNG MẪU)'), 'Dòng mẫu 1 tại row2');
  ok(String(r3).includes('(DÒNG MẪU)'), 'Dòng mẫu 2 tại row3');
  eq(bao.getRange(2, 11).getValue(), '', 'Dòng mẫu 1 để trống Ca đặc biệt');
  eq(bao.getRange(3, 11).getValue(), 'ĐB-01 | Thứ 4 | 14h00 - 15h30 | Ms. Vân', 'Dòng mẫu 2 có form Ca đặc biệt mới');
  eq(findRow(bao, 3, 'Bé Một'), 4, 'Data cũ trượt xuống row4 (không mất)');
  const pMau = bao.protectedRanges.find(pp => (pp.desc || '').indexOf('Dòng mẫu') >= 0);
  const pQl = bao.protectedRanges.find(pp => (pp.desc || '').indexOf('Chỉ quản lý sửa') >= 0);
  ok(!!pMau && pMau.editors.length === 3 && pMau.w === 12, 'Bảo vệ đủ 2 dòng mẫu gồm Ca đặc biệt/GV ưu tiên');
  ok(!!pQl && pQl.w === 1, 'Chỉ khóa Trạng thái; quản lý được đổi Ca xếp bằng dropdown');

  // chạy lại lần 2 → không thêm dòng mẫu trùng
  sandbox.nangCapSheetSotw();
  const cnt = bao.rows.filter(r => String((r[8] || '')).includes('(DÒNG MẪU)')).length;
  eq(cnt, 2, 'Chạy lại không tạo dòng mẫu trùng');
}

console.log('\n=== T2: onEdit bỏ qua dòng mẫu ===');
{
  const bao = sheet('BAO_BU');
  sandbox.onEdit({ range: bao.getRange(2, 3) }); // dòng mẫu
  ok(!bao.getRange(2, 1).getValue(), 'Dòng mẫu: không tự gõ ngày');
  sandbox.onEdit({ range: bao.getRange(4, 3) }); // dòng data
  ok(!!bao.getRange(4, 1).getValue(), 'Dòng data: tự gõ ngày');
}

// Replaced by the approved two-stage workflow test (T39).
console.log('\n=== T12: menu onOpen — workflow tuần + 4 menu con rõ việc ===');
{
  STATE.menuEntries.length = 0;
  STATE.logs.length = 0;
  try { sandbox.onOpen(); ok(true, 'onOpen OK'); }
  catch (e) { ok(false, 'onOpen lỗi: ' + e.message); }
  const items = STATE.menuEntries.filter(e => e.type === 'item');
  const subs = STATE.menuEntries.filter(e => e.type === 'sub');
  ['menuDongBoDS', 'gomNhom', 'xuLyCaseDacBiet', 'chotBaoBuTaoLichTinPH', 'chotLichTaoTinGV', 'guiTinChoGV', 'lamMoiTuanMoi'].forEach(fn => {
    ok(items.some(e => e.fn === fn), 'Nút chính workflow có: ' + fn);
  });
  eq(items.slice(0, 7).map(e => e.fn),
    ['menuDongBoDS', 'gomNhom', 'chotBaoBuTaoLichTinPH', 'xuLyCaseDacBiet', 'chotLichTaoTinGV', 'guiTinChoGV', 'lamMoiTuanMoi'],
    '7 nút đầu theo workflow hai giai đoạn');
  eq(subs.length, 4, 'Đúng 4 menu con');
  ok(subs.some(s => s.name.includes('Gửi tin / Nhắc việc')), 'Menu con: Gửi tin / Nhắc việc');
  ok(subs.some(s => s.name.includes('Backup / Thống kê / Chốt tháng')), 'Menu con: Backup / Thống kê / Chốt tháng');
  ok(subs.some(s => s.name.includes('Cập nhật dữ liệu phụ')), 'Menu con: Cập nhật dữ liệu phụ');
  ok(subs.some(s => s.name.includes('Cài đặt kỹ thuật')), 'Menu con: Cài đặt kỹ thuật');
  ok(items.some(e => e.fn === 'huongDanQuyTrinhDayBu'), 'Có hướng dẫn quy trình tuần + chốt tháng');
  ok(items.some(e => e.fn === 'lamMoiDanhSachCaXep'), 'Có nút làm mới danh sách Ca xếp');
  // Mọi hàm menu trỏ tới phải tồn tại
  const missing = items.filter(e => typeof sandbox[e.fn] !== 'function').map(e => e.fn);
  eq(missing.length, 0, 'Đủ hàm cho mọi nút menu');
  // Bắt lỗi bị nuốt trong try/catch của onOpen (bug thật 17/10: menu con addToUi
  // → addSubMenu ném lỗi → menu chính "📚 Dạy Bù" biến mất, chỉ còn menu con lèo ra ngoài)
  ok(!STATE.logs.some(l => String(l).includes('LỖI TẠO MENU')), 'onOpen không có lỗi bị nuốt');
}

console.log('\n=== T13: setupDayBu trên sheet TRỐNG (sheet mới) ===');
{
  STATE.ss = new MockSS(); // sheet mới hoàn toàn
  STATE.confirms.push(true);
  sandbox.setupDayBu();
  ok(!!sheet('BAO_BU') && !!sheet('LICH_BU') && !!sheet('LOP') && !!sheet('DS HỌC SINH'), 'Tạo đủ 4 tab');
  eq(rows('LOP').length, 26, 'Tab LOP đủ 25 lớp + header');
  eq(sheet('BAO_BU').getRange(1, 10).getValue(), 'SOTW', 'BAO_BU có cột SOTW');
  ok(String(sheet('BAO_BU').getRange(2, 9).getValue()).includes('(DÒNG MẪU)'), 'Có dòng mẫu 1');
  ok(String(sheet('BAO_BU').getRange(3, 9).getValue()).includes('(DÒNG MẪU)'), 'Có dòng mẫu 2');
  eq(sheet('DS HỌC SINH').getRange(2, 6).getValue(), '☑ SOTW tuần này', 'DS HỌC SINH header tick');
  ok(sheet('LOP').isSheetHidden(), 'Tab LOP bị ẩn sau khi tạo sheet');
  const cfr = sheet('DS HỌC SINH').getConditionalFormatRules();
  eq(cfr.length, 1, 'DS HỌC SINH có đúng 1 rule tô màu');
  ok(String(cfr[0].f).indexOf('=AND($B$1') === 0, 'Rule dùng whenFormulaSatisfied (API thật) + đúng công thức');
  // setupDayBu lần 2 → hủy (confirm NO)
  STATE.confirms.push(false);
  const rowsBefore = rows('BAO_BU').length;
  sandbox.setupDayBu();
  eq(rows('BAO_BU').length, rowsBefore, 'Trả lời KHÔNG → không xoá data');
}

console.log('\n=== T14: Nhắc GV báo bù + gửi tin GV + trigger ===');
{
  STATE.alerts.length = 0;
  const f0 = STATE.fetches.length;
  sandbox.nhacGVBaoBu();
  eq(STATE.fetches.length, f0 + 1, 'Nhắc GV gửi 1 tin');
  ok(STATE.fetches[STATE.fetches.length - 1].text.includes('DS HỌC SINH'), 'Tin nhắc có hướng dẫn SOTW');

  // LICH có ca ✅
  const lich = sheet('LICH_BU');
  lich.appendRow(['T5-1', 'Thứ 5', '17h30 - 19h00', 'Ms. Vân', 'Bé A', 'S1.005 - Peach', 'SP1', 'https://slide', '✅ Đi được', '', '', '✅ Đã học', '', '', '', '', 'T5-1 | Thứ 5 | 17h30 - 19h00 | Ms. Vân', 'DB-T14-1']);
  sandbox.chotLichTaoTin();
  const f1 = STATE.fetches.length;
  sandbox.guiTinChoGV();
  eq(STATE.fetches.length, f1 + 2, 'Gửi tin tổng hợp trước rồi 1 tin chi tiết cho GV');
  ok(STATE.fetches[f1+1].text.includes('TỔNG HỢP LỊCH DẠY BÙ'), 'Tin tổng hợp được gửi cuối sau tin chi tiết');
  ok(STATE.fetches[f1].text.includes('HỌC BÙ'), 'Nội dung tin GV đúng');

  sandbox.setupTriggerTuanBu();
  ok(lastAlert().includes('trigger'), 'Cài trigger thành công');

  // guiSOTW khi chưa tick gì (sheet mới chưa có data tick)
  const rs = sandbox.guiSOTW(false);
  ok(rs.msg.includes('Chưa bé nào') || rs.msg.includes('Chưa có tab'), 'SOTW chưa tick → báo đúng');
}

// Replaced by the approved two-stage workflow test (T39).
console.log('\n=== T17: Nâng cấp — hỏi cài trigger 1 lần + ẩn/hiện LOP ===');
{
  STATE.triggers.length = 0; // xoá để test nhánh "chưa có trigger"
  const lop = sheet('LOP');
  ok(!!lop && lop.isSheetHidden(), 'T13 đã ẩn tab LOP');
  sandbox.anTabLop();
  ok(!lop.isSheetHidden(), '🗜️ anTabLop: hiện lại được');
  STATE.confirms.push(true); // trả lời CÓ
  STATE.alerts.length = 0;
  sandbox.nangCapSheetSotw();
  eq(STATE.triggers.length, 1, 'Hỏi 1 lần → cài trigger backup T7');
  ok(lop.isSheetHidden(), 'Nâng cấp sheet: tự ẩn tab LOP');
  // Chạy lại: trigger đã có → KHÔNG hỏi nữa (không tiêu confirm)
  STATE.alerts.length = 0;
  sandbox.nangCapSheetSotw();
  ok(!STATE.alerts.some(a => a.indexOf('[confirm]') >= 0), 'Chạy lại KHÔNG hỏi cài trigger nữa');
  eq(STATE.triggers.length, 1, 'Không cài trùng trigger');
  sandbox.anTabLop();
  ok(!lop.isSheetHidden(), '🗜️ anTabLop: ẩn/hiện đảo đúng lần 2');
}

console.log('\n=== T18: Google thiếu API / 1 bước lỗi → nangCap KHÔNG chết giữa chừng ===');
{
  // A) Google không có method whenFormulaSatisfied (mô phỏng bug API thật)
  const saved = cfrBuilder.whenFormulaSatisfied;
  delete cfrBuilder.whenFormulaSatisfied;
  STATE.alerts.length = 0; STATE.logs.length = 0;
  try { sandbox.nangCapSheetSotw(); ok(true, 'A) nangCap chạy hết, không ném lỗi ra ngoài'); }
  catch (e) { ok(false, 'A) nangCap vẫn ném lỗi: ' + e.message); }
  cfrBuilder.whenFormulaSatisfied = saved;
  ok(STATE.logs.some(l => String(l).indexOf('Bỏ qua rule tô màu') >= 0), 'A) Lý do rule được ghi nhật ký');
  ok(String(sheet('BAO_BU').getRange(2, 10).getValue()).indexOf('HYPERLINK') >= 0, 'A) Cột J link vẫn hoạt động (các bước sau vẫn chạy)');
  // B) Một bước cốt lõi lỗi → vẫn chạy nốt, BÁO RÕ chỗ lỗi cuối popup
  const origDongMau = sandbox.taoDongMau;
  sandbox.taoDongMau = function () { throw new Error('giả lập lỗi dòng mẫu'); };
  STATE.alerts.length = 0;
  try { sandbox.nangCapSheetSotw(); ok(true, 'B) nangCap chạy hết dù có bước lỗi'); }
  catch (e) { ok(false, 'B) nangCap ném lỗi ra ngoài: ' + e.message); }
  sandbox.taoDongMau = origDongMau;
  ok(lastAlert().indexOf('gặp lỗi') >= 0, 'B) Popup báo rõ N chỗ gặp lỗi');
  ok(lastAlert().indexOf('giả lập lỗi dòng mẫu') >= 0, 'B) Nêu đúng tên bước lỗi');
  ok(lastAlert().indexOf('Bước tiếp') >= 0, 'Vẫn hiện hướng dẫn bước tiếp (không mất)');
}

console.log('\n=== T19: Ngách công thức theo locale + ghi đè ô J đang #ERROR! ===');
{
  const bao = sheet('BAO_BU');
  const ds = sheet('DS HỌC SINH');
  // Mô phỏng đúng triệu chứng Google thật: ô J lỗi + công thức gõ sai kiểu en-US
  bao.getRange(4, 10).setValue('#ERROR!');
  bao.getRange(5, 10).setFormula('=BROKEN("x","y")');
  STATE.sheetLocale = 'vi_VN';
  sandbox.themLinkSotw(bao, ds.getSheetId());
  ok(String(bao.getRange(4, 10).getValue()).indexOf('#ERROR!') < 0, 'Ô #ERROR! được ghi đè lại');
  ok(String(bao.getRange(5, 10).getValue()).indexOf('BROKEN') < 0, 'Công thức hỏng bị thay');
  ok(String(bao.getRange(4, 10).getValue()).includes(';"Mở'), 'vi_VN → dùng ";"');
  STATE.sheetLocale = 'en_US';
  sandbox.themLinkSotw(bao, ds.getSheetId());
  ok(String(bao.getRange(4, 10).getValue()).includes(',"Mở'), 'en_US → dùng ","');
  STATE.sheetLocale = 'vi_VN';
}

console.log('\n=== T20: Đồng bộ DS từ file chính — CHỈ ĐỌC, chỉ giữ bé trong file chính ===');
{
  // File chính mock: 2 tab, tab theo gid = 294797681 (đúng gid anh gửi)
  const fc = new MockSS();
  const khac = fc.insertSheet('Sheet1'); khac.id = 111;
  const goc = fc.insertSheet('DANH SACH'); goc.id = 294797681;
  goc.getRange(1, 1, 5, 4).setValues([
    ['STT', 'Họ và tên', 'Lớp', 'GV chính'],
    [1, 'Ngô Bảo Hàn', 'S1.001 - Cashew', 'Mr. Ngọc'],
    [2, 'Bé Mới Tên', 'S1.001 - Cashew', 'Mr. Ngọc'],
    [3, 'Bé Lớp Khác', 'S2.003 - Peanut', 'Ms. Vân'],
    [4, 'Bé GV Lạ', 'C2.002 - Chestnut', 'Cô Mai'],
  ]);
  goc.writes = 0; // reset bộ đếm TRƯỚC khi đồng bộ

  // DS hiện tại: 1 bé khớp file (đã có link+tick), 1 bé chỉ có trong DS
  const ds = sheet('DS HỌC SINH');
  ds.getRange(3, 1, 2, 6).setValues([
    ['Ngô Bảo Hàn', 'S1.001 - Cashew', 'Mr. Ngọc', 'Nam', 'https://x/a.png', true],
    ['Bé Chỉ Trong DS', 'S1.001 - Cashew', 'Mr. Ngọc', '', '', false],
  ]);

  STATE.ssFileChinh = fc;
  STATE.openByIdLoi = false;
  const kq = sandbox.dongBoAnToan(STATE.ss);
  ok(!kq.loi, 'Đồng bộ không lỗi' + (kq.loi ? ': ' + kq.loi : ''));
  eq(kq.tongNguon, 4, 'Đọc đủ 4 bé từ file chính (tab theo gid)');
  eq(kq.them, 3, '3 bé mới');
  ok(kq.boTen.includes('Bé Chỉ Trong DS'), 'Bé thiếu trong file chính → tự bỏ');
  ok(kq.gvLa.includes('Cô Mai'), 'GV lạ trong file chính được cảnh báo');

  // GIỮ link/tick/giới tính theo tên bé
  const dHan = findRow(ds, 0, 'Ngô Bảo Hàn');
  ok(dHan > 0, 'Bé khớp file vẫn có trong DS');
  eq(ds.getRange(dHan, 4).getValue(), 'Nam', 'Giới tính GIỮ');
  eq(ds.getRange(dHan, 5).getValue(), 'https://x/a.png', 'Link ảnh GIỮ');
  eq(ds.getRange(dHan, 6).getValue(), true, 'Tick SOTW GIữ');
  // Bé mới vào với GV lấy từ file chính
  const dMoi = findRow(ds, 0, 'Bé Mới Tên');
  ok(dMoi > 0, 'Bé mới được thêm');
  eq(ds.getRange(dMoi, 3).getValue(), 'Mr. Ngọc', 'GV chính lấy từ file chính');
  // Bé chỉ trong DS: file chính là nguồn chuẩn nên tự bỏ.
  const dBo = findRow(ds, 0, 'Bé Chỉ Trong DS');
  eq(dBo, -1, 'Bé chỉ trong DS được tự bỏ');
  // Tiêu đề2 hàng đầu không bị đụng
  eq(ds.getRange(1, 1).getValue(), 'GV đang chọn:', 'Hàng tiêu đề/filter nguyên vẹn');
  // NGUYÊN TẮC BẤT DI BẤT DỌNG: file chính 0 lượt ghi
  eq(goc.writes || 0, 0, 'CHỈ ĐỌC — file chính không 1 lần bị ghi');

  // Thiếu quyền → bọc an toàn, không ném exception
  STATE.openByIdLoi = true;
  const kq2 = sandbox.dongBoAnToan(STATE.ss);
  ok(!!kq2.loi, 'Thiếu quyền → trả {loi}, không ném lỗi');
  // Nút menu thiếu quyền → hướng dẫn cấp quyền
  STATE.alerts.length = 0;
  sandbox.menuDongBoDS();
  ok(lastAlert().indexOf('Chưa đọc được file chính') >= 0, 'Popup báo chưa đọc được');
  ok(lastAlert().indexOf('Cho phép') >= 0, 'Nêu bước Cho phép quyền');
  // Gom nhóm chạy được cả khi thiếu quyền (không chết)
  STATE.alerts.length = 0;
  try { sandbox.gomNhom(); ok(true, 'gomNhom vẫn chạy khi thiếu quyền file chính'); }
  catch (e) { ok(false, 'gomNhom ném lỗi vì thiếu quyền: ' + e.message); }
  ok(lastAlert().indexOf('chưa đọc được file chính') >= 0, 'Gom nhóm nhắc cách cấp quyền');
  STATE.openByIdLoi = false;

  // Nâng cấp sheet có nhắc kết quả đồng bộ
  STATE.alerts.length = 0;
  sandbox.nangCapSheetSotw();
  ok(lastAlert().indexOf('file chính') >= 0, 'Nâng cấp nhắc kết quả đồng bộ file chính');
}

console.log('\n=== T21: Đọc file chính — "Full name"/"Lớp", fallback tab, lỗi nêu rõ ===');
{
  // A) tab theo gid TRỐNG → tự fallback sang tab có header 'Full name' + 'Lớp'
  const fc = new MockSS();
  const trong = fc.insertSheet('Trang trắng'); trong.id = 294797681;
  const f2 = fc.insertSheet('DS GỐC'); f2.id = 777;
  f2.getRange(1, 1, 3, 3).setValues([
    ['Full name', 'Lớp', 'GV'],
    ['Bé Một A', 'S1.001 - Cashew', 'Mr. Ngọc'],
    ['Bé Hai A', 'S2.003 - Peanut', 'Ms. Vân'],
  ]);
  STATE.ssFileChinh = fc;
  STATE.openByIdLoi = false;
  const kq = sandbox.dongBoAnToan(STATE.ss);
  ok(!kq.loi, 'Fallback sang tab có tiêu đề' + (kq.loi ? ': ' + kq.loi : ''));
  eq(kq.tongNguon, 2, 'Đọc đủ 2 bé qua tab phụ');

  // B) Không tab nào có header → lỗi nêu SỐ tab + TÊN tab đã thử
  const fc2 = new MockSS();
  const a = fc2.insertSheet('Ảnh'); a.id = 294797681;
  a.getRange(1, 2, 2, 2).setValues([['Ghi chú', 'Khác'], ['abc', 'xyz']]);
  const b = fc2.insertSheet('Báo cáo'); b.id = 5;
  STATE.ssFileChinh = fc2;
  const kq2 = sandbox.dongBoAnToan(STATE.ss);
  ok(!!kq2.loi, 'Không có header → báo lỗi');
  ok(String(kq2.loi).indexOf('Đã thử 2 tab') >= 0, 'Nêu số tab đã thử');
  ok(String(kq2.loi).indexOf('"Ảnh"') >= 0 && String(kq2.loi).indexOf('"Báo cáo"') >= 0, 'Nêu tên các tab');
  ok(String(kq2.loi).indexOf('Full name') >= 0, 'Gợi ý header cần có');

  // C) Có cột Tên nhưng thiếu cột Lớp → báo ĐÚNG chỗ thiếu
  const fc3 = new MockSS();
  const c1 = fc3.insertSheet('DS'); c1.id = 294797681;
  c1.getRange(1, 1, 2, 2).setValues([['Full name', 'Ghi chú'], ['Bé A', 'x']]);
  STATE.ssFileChinh = fc3;
  const kq3 = sandbox.dongBoAnToan(STATE.ss);
  ok(!!kq3.loi && String(kq3.loi).indexOf('thiếu cột chứa chữ "Lớp"') >= 0, 'Báo đúng thiếu cột Lớp');
  STATE.ssFileChinh = fc;
}

console.log('\n=== T22: Lọc DS theo GV + lớp — ẩn dòng THẬT, dropdown theo dữ liệu ===');
{
  const ds = sheet('DS HỌC SINH');
  ds.showRows(3, 1000);
  ds.getRange(3, 1, 60, 6).clearContent();
  ds.getRange(3, 1, 6, 6).setValues([
    ['Bé V1', 'C2.001 - Strawberry', 'Ms. Uyên Vi', '', '', ''],
    ['Bé V2', 'C2.001 - Strawberry', 'Ms. Uyên Vi', '', '', ''],
    ['Bé N1', 'S2.006 - Avocado', 'Ms. Nhung', '', '', ''],
    ['Bé N2', 'S2.006 - Avocado', 'Ms. Nhung', '', '', ''],
    ['Bé N3', 'S1.005 - Peach', 'Ms. Nhung', '', '', ''],
    ['Bé K1', 'C2.002 - Chestnut', 'Ms. Vân', '', '', ''],
  ]);
  ds.getRange(1, 2).clearContent();
  ds.getRange(1, 4).clearContent();

  // 1) Chọn Ms. Nhung → hiện đúng 3 bé Nhung, ẩn 3 bé khác
  ds.getRange(1, 2).setValue('Ms. Nhung');
  sandbox.apLocDS(ds);
  ok(ds.isRowHiddenByUser(3) && ds.isRowHiddenByUser(4), 'Ẩn 2 dòng Ms. Uyên Vi');
  ok(!ds.isRowHiddenByUser(5) && !ds.isRowHiddenByUser(6) && !ds.isRowHiddenByUser(7), 'Hiện 3 dòng Ms. Nhung');
  ok(ds.isRowHiddenByUser(8), 'Ẩn dòng Ms. Vân');
  // Dropdown Lớp = CHỈ lớp của GV đang chọn
  const dvLop = ds.validations.filter(v => v.r === 1 && v.c === 4).pop();
  eq(dvLop.rule.list.join('|'), 'S2.006 - Avocado|S1.005 - Peach', 'Dropdown Lớp = lớp của Ms. Nhung');

  // 2) Chọn thêm lớp Peach → chỉ bé N3 (hàng 7) hiện
  ds.getRange(1, 4).setValue('S1.005 - Peach');
  sandbox.apLocDS(ds);
  ok(!ds.isRowHiddenByUser(7) && ds.isRowHiddenByUser(5) && ds.isRowHiddenByUser(6), 'Lọc tiếp theo lớp');

  // 3) Lớp không thuộc GV → tự xoá ô lớp, về 3 bé Nhung
  ds.getRange(1, 4).setValue('C2.001 - Strawberry');
  sandbox.apLocDS(ds);
  eq(String(ds.getRange(1, 4).getValue()), '', 'Lớp lạc GV → tự xoá ô chọn');
  ok(!ds.isRowHiddenByUser(5), 'Về lại danh sách bé Ms. Nhung');

  // 4) Người dùng đổi B1 → onEdit tự chạy lọc (không cần bấm nút nào)
  ds.getRange(1, 2).setValue('Ms. Vân');
  sandbox.onEdit({ range: ds.getRange(1, 2) });
  ok(!ds.isRowHiddenByUser(8) && ds.isRowHiddenByUser(5), 'onEdit B1 → lọc theo Ms. Vân');

  // 5) Xoá ô GV → hiện toàn bộ; dropdown GV lấy từ CHÍNH DỮ LIỆU
  ds.getRange(1, 2).clearContent();
  sandbox.onEdit({ range: ds.getRange(1, 2) });
  ok(!ds.isRowHiddenByUser(3) && !ds.isRowHiddenByUser(8), 'Xoá lọc → hiện toàn bộ');
  const dvGv = ds.validations.filter(v => v.r === 1 && v.c === 2).pop();
  ok(dvGv.rule.list.indexOf('Ms. Nhung') >= 0 && dvGv.rule.list.indexOf('Ms. Uyên Vi') >= 0,
    'Dropdown GV = tên GV có thật trong dữ liệu');

  // 6) Đồng bộ → bộ lọc tự chạy lại, chỉ giữ đúng danh sách từ file chính.
  const fcT22 = new MockSS(), srcT22 = fcT22.insertSheet('DANH SACH'); srcT22.id = 294797681;
  srcT22.getRange(1,1,7,3).setValues([
    ['Họ và tên','Lớp','GV chính'],
    ['Bé V1','C2.001 - Strawberry','Ms. Uyên Vi'], ['Bé V2','C2.001 - Strawberry','Ms. Uyên Vi'],
    ['Bé N1','S2.006 - Avocado','Ms. Nhung'], ['Bé N2','S2.006 - Avocado','Ms. Nhung'],
    ['Bé N3','S1.005 - Peach','Ms. Nhung'], ['Bé K1','C2.002 - Chestnut','Ms. Vân'],
    ['Bé Một A','S1.001 - Cashew','Mr. Ngọc']
  ]);
  STATE.ssFileChinh = fcT22; ds.getRange(1, 2).setValue('Ms. Uyên Vi');
  const kq = sandbox.dongBoAnToan(STATE.ss);
  ok(!kq.loi, 'Đồng bộ OK' + (kq.loi ? ': ' + kq.loi : ''));
  ok(!ds.isRowHiddenByUser(3) && !ds.isRowHiddenByUser(4), 'Bé Ms. Uyên Vi vẫn hiện sau đồng bộ');
  ok(ds.isRowHiddenByUser(5), 'Dòng mới từ GV khác bị ẩn theo filter');
}

console.log('\n=== T23: Đổi cột BAO_BU — Lớp ngay sau GV báo (sheet cũ tự chuyển) ===');
{
  const bao = sheet('BAO_BU');
  // Giả lập sheet CHƯA nâng cấp: header kiểu cũ + 1 dòng data kiểu cũ
  bao.getRange(1, 3).setValue('Tên bé');
  bao.getRange(1, 4).setValue('Lớp');
  bao.appendRow([new Date(), 'Ms. Vân', 'Bé Cũ CV', 'S1.005 - Peach', 'SP1', '', '', '', '']);
  const chuyen = sandbox.chuyenCotMoiBAOBU(bao);
  ok(chuyen === true, 'Nhận diện cột cũ → chuyển');
  eq(bao.getRange(1, 3).getValue(), 'Lớp', 'C1 = Lớp (ngay sau GV báo)');
  eq(bao.getRange(1, 4).getValue(), 'Tên bé', 'D1 = Tên bé');
  const dCu = findRow(bao, 3, 'Bé Cũ CV');
  ok(dCu > 0, 'Dữ liệu hoán cột đúng (tên về D)');
  eq(bao.getRange(dCu, 3).getValue(), 'S1.005 - Peach', 'Lớp về cột C');
  ok(sandbox.chuyenCotMoiBAOBU(bao) === false, 'Chạy lần 2 → bỏ qua (idempotent)');
}

console.log('\n=== T24: BAO_BU chọn nhanh GV → Lớp → Tên bé (cascade từ DS) ===');
{
  const bao = sheet('BAO_BU');
  // Chọn GV → dropdown Lớp = lớp của GV đó (theo DS HỌC SINH)
  bao.getRange(4, 2).setValue('Ms. Nhung');
  sandbox.apCascading(bao, 4);
  const dv3 = bao.validations.filter(v => v.r === 4 && v.c === 3).pop();
  ok(dv3 && dv3.rule.list && dv3.rule.list.indexOf('S2.006 - Avocado') >= 0,
    'Chọn GV → dropdown Lớp theo thiết lập LOP của Ms. Nhung');
  ok(dv3.rule.list.indexOf('S1.005 - Peach') < 0, 'LOP ưu tiên hơn GV cũ trong DS khi có khác biệt');
  ok(dv3.rule.list.indexOf('C2.001 - Strawberry') < 0, 'Không lẫn lớp của GV khác');
  // Chọn lớp → dropdown Tên bé = bé lớp đó
  bao.getRange(4, 3).setValue('S1.005 - Peach');
  sandbox.apCascading(bao, 4);
  const dv4 = bao.validations.filter(v => v.r === 4 && v.c === 4).pop();
  eq(dv4.rule.list.join('|'), 'Bé N3', 'Chọn lớp → dropdown Tên bé = bé lớp đó');
  // Xoá GV → dropdown Lớp về toàn bộ lớp trong DS
  bao.getRange(4, 2).clearContent();
  sandbox.apCascading(bao, 4);
  const dv3b = bao.validations.filter(v => v.r === 4 && v.c === 3).pop();
  ok(dv3b.rule.list.indexOf('S1.001 - Cashew') >= 0, 'Xoá GV → dropdown Lớp = mọi lớp trong DS');
  // Người dùng sửa B1 (GV) → onEdit tự chạy cascade
  bao.getRange(4, 2).setValue('Ms. Nhung');
  sandbox.onEdit({ range: bao.getRange(4, 2) });
  const dv3c = bao.validations.filter(v => v.r === 4 && v.c === 3).pop();
  ok(dv3c.rule.list.indexOf('S2.006 - Avocado') >= 0, 'onEdit cột GV → tự cập nhật dropdown Lớp');

  // ĐẢO CHIỀU: chọn TÊN BÉ trước → tự điền Lớp + GV
  const bao2 = sheet('BAO_BU');
  bao2.appendRow([new Date(), '', '', 'Bé N1', 'SP1', '', '', '', '']); // row mới: chỉ gõ tên
  const dMoi = findRow(bao2, 3, 'Bé N1');
  ok(dMoi > 0, 'Thêm dòng chỉ có tên bé');
  sandbox.apCascading(bao2, dMoi, undefined, 4);
  eq(bao2.getRange(dMoi, 3).getValue(), 'S2.006 - Avocado', 'Chọn tên bé → tự điền Lớp');
  eq(bao2.getRange(dMoi, 2).getValue(), 'Ms. Nhung', 'Chọn tên bé → tự điền GV báo (ô trống)');
  // onEdit cột D cũng chạy
  const bao3 = sheet('BAO_BU');
  bao3.appendRow([new Date(), '', '', 'Bé K1', '', '', '', '', '']);
  const dK1 = findRow(bao3, 3, 'Bé K1');
  sandbox.onEdit({ range: bao3.getRange(dK1, 4) });
  eq(bao3.getRange(dK1, 3).getValue(), 'C2.002 - Chestnut', 'onEdit cột Tên bé → tự điền Lớp');
  eq(bao3.getRange(dK1, 2).getValue(), 'Ms. Vân', 'onEdit cột Tên bé → tự điền GV');
  // Tên trùng 2 lớp → không tự điền, dropdown hiện 2 lớp đó
  STATE.ss.getSheetByName('DS HỌC SINH').appendRow(['Bé Trùng', 'S1.001 - Cashew', 'Mr. Ngọc', '', '', '']);
  STATE.ss.getSheetByName('DS HỌC SINH').appendRow(['Bé Trùng', 'S2.003 - Peanut', 'Ms. Vân', '', '', '']);
  const bao4 = sheet('BAO_BU');
  bao4.appendRow([new Date(), '', '', 'Bé Trùng', '', '', '', '', '']);
  const dTrung = findRow(bao4, 3, 'Bé Trùng');
  sandbox.apCascading(bao4, dTrung, undefined, 4);
  eq(bao4.getRange(dTrung, 3).getValue(), '', 'Tên trùng 2 lớp → KHÔNG tự điền Lớp');
  const dvTrung = bao4.validations.filter(v => v.r === dTrung && v.c === 3).pop();
  eq(dvTrung.rule.list.length, 2, 'Dropdown Lớp hiện 2 lớp của bé trùng tên');

  // Quản lý đổi GV của lớp trong tab LOP: BAO_BU phải lấy theo LOP ngay,
  // dù cột GV cũ trong DS HỌC SINH chưa kịp đồng bộ.
  const lopSh = sheet('LOP');
  const dCarrot = lopSh.rows.findIndex(r => r[0] === 'T2.002 - Carrot') + 1;
  const dsForOverride = sheet('DS HỌC SINH');
  dsForOverride.appendRow(['Bé Carrot Test', 'T2.002 - Carrot', '', '', '', '']);
  lopSh.getRange(dCarrot, 2).setValue('Ms. Uyên Vi');
  const dUy = bao.getLastRow() + 1;
  bao.appendRow([new Date(), 'Ms. Uyên Vi', '', '', 'SP1', '', '', '', '']);
  sandbox.apCascading(bao, dUy);
  const dvUy = bao.validations.filter(v => v.r === dUy && v.c === 3).pop();
  ok(dvUy.rule.list.indexOf('T2.002 - Carrot') >= 0, 'Đổi GV trong LOP → BAO_BU hiện đúng lớp của GV mới');
}

console.log('\n=== T27: 🔍 Kiểm tra / sửa thứ tự cột BAO_BU ===');
{
  const bao = sheet('BAO_BU');
  // 1 dòng bị ngược (C = tên, D = lớp) trong sheet header đúng
  bao.appendRow([new Date(), 'Ms. Vân', 'Bé Nguoc', 'S1.006 - Lychee', 'SP1', '', '', '', '']);
  STATE.alerts.length = 0;
  sandbox.kiemTraThuTuCot();
  ok(findRow(bao, 2, 'Bé Nguoc') < 0, 'Dòng ngược đã bị hoán (không còn tên ở cột C)');
  const dS106 = findRow(bao, 2, 'S1.006 - Lychee');
  ok(dS106 > 0 && bao.getRange(dS106, 4).getValue() === 'Bé Nguoc', 'Lớp về C, tên về D');
  ok(lastAlert().indexOf('ĐÃ TỰ SỬA') >= 0, 'Popup báo đã tự sửa');
  // Chạy lại → không còn gì để sửa
  STATE.alerts.length = 0;
  sandbox.kiemTraThuTuCot();
  ok(lastAlert().indexOf('Không dòng nào bị ngược') >= 0, 'Chạy lại → sạch');
  // Dòng không chắc (2 cột đều giống tên) → báo để anh xem tay
  bao.appendRow([new Date(), 'Ms. Vân', 'Bé La', 'Bé Lanh', 'SP1', '', '', '', '']);
  STATE.alerts.length = 0;
  sandbox.kiemTraThuTuCot();
  ok(lastAlert().indexOf('không chắc') >= 0, 'Dòng mơ hồ → báo anh xem tay');
  // Dọn lại
  const dLa = findRow(bao, 3, 'Bé La');
  bao.deleteRow(dLa);
}

// Replaced by the approved two-stage workflow test (T39).
console.log('\n=== T26: 🖼️ Gắn link ảnh từ folder Drive (khớp tên file) ===');
{
  const ds = sheet('DS HỌC SINH');
  // Thiếu link folder → hướng dẫn đầy đủ
  STATE.alerts.length = 0;
  sandbox.ganLinkAnhTuFolder();
  ok(lastAlert().indexOf('Ô H1') >= 0 || lastAlert().indexOf('ô H1') >= 0, 'Thiếu link → hướng dẫn dán vào ô H1');
  ok(lastAlert().indexOf('Bất kỳ ai có') >= 0, 'Hướng dẫn share folder');
  // Có link folder + file ảnh khớp tên bé
  ds.getRange(1, 8).setValue('https://drive.google.com/drive/folders/x1y2z3abcDEFG');
  STATE.driveFiles = [
    { getName: () => 'Bé Một A.png', getUrl: () => 'https://drive.google.com/file/d/AAA' },
    { getName: () => 'anh-la-khac.jpg', getUrl: () => 'https://drive.google.com/file/d/BBB' },
  ];
  STATE.alerts.length = 0;
  sandbox.ganLinkAnhTuFolder();
  const dAnh = findRow(ds, 0, 'Bé Một A');
  ok(dAnh > 0, 'Bé khớp tên file vẫn có trong DS');
  eq(ds.getRange(dAnh, 5).getValue(), 'https://drive.google.com/file/d/AAA', 'Link ảnh tự điền theo TÊN FILE (bỏ dấu)');
  // File thật có dạng MSHS-Họ tên.png: phải ưu tiên MSHS để không lệch khi tên có ký tự Unicode khác nhau.
  ds.getRange(dAnh, 7).setValue('HV152');
  STATE.driveFiles.push({ getName: () => 'HV152-Phạm Gia Khải.png', getUrl: () => 'https://drive.google.com/file/d/HV152' });
  ds.getRange(dAnh, 1).setValue('Phạm Gia Khải');
  STATE.alerts.length = 0;
  sandbox.ganLinkAnhTuFolder();
  eq(ds.getRange(dAnh, 5).getValue(), 'https://drive.google.com/file/d/HV152', 'Link ảnh tự điền theo MSHS trong tên file');
  ok(lastAlert().indexOf('Đã gắn 1') >= 0, 'Báo số link gồm ảnh khớp theo MSHS');
  // MSHS đúng nhưng phần họ tên trong file sai: vẫn ghép theo MSHS, đồng thời phải cảnh báo rõ để quản lý kiểm tra.
  STATE.driveFiles = [{ getName: () => 'HV152-Tên Ghi Nhầm.png', getUrl: () => 'https://drive.google.com/file/d/HV152-sai' }];
  STATE.alerts.length = 0;
  sandbox.ganLinkAnhTuFolder();
  eq(ds.getRange(dAnh, 5).getValue(), 'https://drive.google.com/file/d/HV152-sai', 'MSHS đúng vẫn gắn ảnh dù tên file khác');
  ok(lastAlert().indexOf('⚠️ MSHS và họ tên chưa khớp') >= 0, 'MSHS đúng nhưng tên sai → có cảnh báo');
  ok(lastAlert().indexOf('HV152') >= 0 && lastAlert().indexOf('Phạm Gia Khải') >= 0 && lastAlert().indexOf('Tên Ghi Nhầm') >= 0, 'Cảnh báo nêu MSHS, tên danh sách và tên file');
  ok(lastAlert().indexOf('Chưa khớp file ảnh') >= 0, 'Liệt kê bé chưa có ảnh');
  // Link sai dạng → báo rõ
  ds.getRange(1, 8).setValue('khong-phai-link');
  STATE.alerts.length = 0;
  sandbox.ganLinkAnhTuFolder();
  ok(lastAlert().indexOf('đúng dạng folder') >= 0, 'Link sai → báo đúng bệnh');
  ds.getRange(1, 8).clearContent();
  STATE.driveFiles = [];
}

console.log('\n=== T28: Ca đặc biệt — thứ tiếng Việt T2 đến CN ===');
{
  // Quy ước hệ thống: T2=1 ... T7=6, CN=0 (JavaScript / Utilities ISO).
  // Hàm này chưa tồn tại ở bản cũ: test phải đỏ trước khi sửa Code.gs.
  eq(sandbox.thuVietSangSo('T2'), 1, 'T2 được hiểu là Thứ 2');
  eq(sandbox.thuVietSangSo('T3'), 2, 'T3 được hiểu là Thứ 3');
  eq(sandbox.thuVietSangSo('T4'), 3, 'T4 được hiểu là Thứ 4, không phải Thứ 5');
  eq(sandbox.thuVietSangSo('T5'), 4, 'T5 được hiểu là Thứ 5');
  eq(sandbox.thuVietSangSo('T6'), 5, 'T6 được hiểu là Thứ 6');
  eq(sandbox.thuVietSangSo('T7'), 6, 'T7 được hiểu là Thứ 7');
  eq(sandbox.thuVietSangSo('CN'), 0, 'CN được hiểu là Chủ nhật');
  const caT2 = sandbox.parseCaDacBiet('T2 08h00-09h30 Ms. Vân');
  eq([caT2.thu, caT2.gio, caT2.gv], ['Thứ 2', '08h00-09h30', 'Ms. Vân'], 'Ca riêng T2 giữ đúng ngày, giờ, GV');
  const caCN = sandbox.parseCaDacBiet('CN 14h00-15h30 Mr. Đức Anh');
  eq([caCN.thu, caCN.gio, caCN.gv], ['Chủ nhật', '14h00-15h30', 'Mr. Đức Anh'], 'Ca riêng CN chỉ dùng GV dạy bù hợp lệ');
  eq(sandbox.parseCaDacBiet('CN 14h00-15h30 Ms. Hồng Anh'), null, 'Ca riêng không nhận GV đã rời cơ sở');
}

console.log('\n=== T29: Backup — cùng bé/cùng ca ở hai ngày vẫn lưu đủ ===');
{
  const lich = sheet('LICH_BU');
  lich.clear();
  lich.appendRow(['Ca', 'Thứ', 'Giờ', 'GV dạy', 'Tên bé', 'Lớp', 'Trình độ', 'Link Canva', 'PH xác nhận', 'Tin nhắn PH', 'Tin nhắn GV', 'Đã dạy', 'Ghi chú', 'Ngày học']);
  lich.appendRow(['T2-Riêng', 'Thứ 2', '08:00-09:30', 'Ms. Vân', 'Bé Backup Lặp', 'S1.005 - Peach', 'SP1', '', '✅ Đi được', '', '', '✅ Đã học', '', '03/11/2026']);
  sandbox.backupTuanBu(true);
  const bk = sheet('Backup tháng 11-2026');
  const sauLan1 = bk.rows.filter(r => r[5] === 'Bé Backup Lặp').length;
  lich.clear();
  lich.appendRow(['Ca', 'Thứ', 'Giờ', 'GV dạy', 'Tên bé', 'Lớp', 'Trình độ', 'Link Canva', 'PH xác nhận', 'Tin nhắn PH', 'Tin nhắn GV', 'Đã dạy', 'Ghi chú', 'Ngày học']);
  lich.appendRow(['T2-Riêng', 'Thứ 2', '08:00-09:30', 'Ms. Vân', 'Bé Backup Lặp', 'S1.005 - Peach', 'SP1', '', '✅ Đi được', '', '', '✅ Đã học', '', '10/11/2026']);
  sandbox.backupTuanBu(true);
  const sauLan2 = bk.rows.filter(r => r[5] === 'Bé Backup Lặp').length;
  eq([sauLan1, sauLan2], [1, 2], 'Hai buổi khác ngày của cùng bé/cùng ca đều được backup');
}

console.log('\n=== T29B: Backup — chỉ lưu hồ sơ cuối + Link Canva/Ghi chú ===');
{
  STATE.ss = new MockSS();
  const lich = STATE.ss.insertSheet('LICH_BU');
  lich.appendRow(['Ca', 'Thứ', 'Giờ', 'GV dạy', 'Tên bé', 'Lớp', 'Trình độ', 'Link Canva', 'PH xác nhận', 'Tin nhắn PH', 'Tin nhắn GV', 'Đã dạy', 'Ghi chú', 'Ngày học']);
  lich.appendRow(['T5-1', 'Thứ 5', '17h00-18h30', 'Mr. Ngọc', 'Bé Đi', 'L1', 'SP1', 'https://canva.example/di', '✅ Đi được', '', '', '', 'Ôn từ vựng Unit 3', '13/11/2026']);
  lich.appendRow(['T5-1', 'Thứ 5', '17h00-18h30', 'Mr. Ngọc', 'Bé Nghỉ', 'L1', 'SP1', 'https://canva.example/nghi', '❌ Nghỉ', '', '', '', 'PH xin nghỉ', '13/11/2026']);
  lich.appendRow(['T5-2', 'Thứ 5', '19h00-20h30', 'Mr. Ngọc', 'Bé Vắng', 'L1', 'SP1', 'https://canva.example/vang', 'Chờ Ms. Vân Anh', '', '', '❌ Vắng', 'Có mặt nhưng vắng', '13/11/2026']);
  lich.appendRow(['T6-1', 'Thứ 6', '17h00-18h30', 'Mr. Ngọc', 'Bé Xin Đổi', 'L1', 'SP1', 'https://canva.example/doi', '🔄 Xin đổi', '', '', '', 'Chờ đổi lịch', '14/11/2026']);
  lich.appendRow(['T6-2', 'Thứ 6', '19h00-20h30', 'Mr. Ngọc', 'Bé Tuần Sau', 'L1', 'SP1', 'https://canva.example/tuan-sau', 'Tuần sau (quá hạn)', '', '', '', 'Để tuần sau', '14/11/2026']);
  lich.appendRow(['T6-3', 'Thứ 6', '19h00-20h30', 'Mr. Ngọc', 'Bé Chờ', 'L1', 'SP1', '', 'Chờ Ms. Vân Anh', '', '', '', '', '14/11/2026']);
  sandbox.backupTuanBu(true);
  const bk = sheet('Backup tháng 11-2026');
  eq(bk.rows[0].slice(0, 12), ['Ngày backup', 'Ca', 'Thứ', 'Giờ', 'GV dạy', 'Tên bé', 'Lớp', 'PH xác nhận', 'Đã dạy', 'Ngày học', 'Link Canva', 'Ghi chú'], 'Backup mới có đủ 12 cột, Link Canva/Ghi chú nằm ở cuối');
  eq(bk.rows.slice(1).map(r => r[5]), ['Bé Đi', 'Bé Nghỉ', 'Bé Vắng'], 'Chỉ Đi được, Nghỉ và Đã học/Vắng được backup');
  eq(bk.rows[1].slice(10, 12), ['https://canva.example/di', 'Ôn từ vựng Unit 3'], 'Backup giữ đúng Link Canva và Ghi chú của từng bé');
  sandbox.backupTuanBu(true);
  eq(bk.rows.length, 4, 'Chạy backup lại không tạo buổi trùng khi chỉ sửa/lặp dữ liệu');
  eq(sandbox.tongHopBaoCaoBackup(bk.getDataRange().getValues()).nghi, 1, 'Thống kê vẫn đọc đúng cột cũ khi backup đã có 12 cột');
}

console.log('\n=== T30: Gửi tin GV có kiểm soát + dashboard ===');
{
  STATE.ss = new MockSS(); STATE.fetches.length = 0; STATE.alerts.length = 0;
  const bao = STATE.ss.insertSheet('BAO_BU');
  bao.appendRow(['Ngày báo', 'GV báo', 'Lớp', 'Tên bé', 'Trình độ', 'Link Canva', 'Trạng thái', 'Ca xếp', 'Ghi chú', 'SOTW', 'Ca đặc biệt', 'GV dạy bù ưu tiên']);
  bao.appendRow(['', '', 'L1', 'Bé Đã Học', 'SP1', '', 'Đã chốt chờ PH', 'T5-1 | Thứ 5 | 17h00-18h30 | Ms. Vân', '', '', '', '']);
  bao.appendRow(['', '', 'L1', 'Bé Chờ', 'SP1', '', 'Đã chốt chờ PH', '', '', '', '', '']);
  bao.appendRow(['', '', 'L2', 'Bé Đổi', 'SP2', '', 'Đã chốt chờ PH', '', '', '', '', '']);
  const lich = STATE.ss.insertSheet('LICH_BU');
  lich.appendRow(['Ca', 'Thứ', 'Giờ', 'GV dạy', 'Tên bé', 'Lớp', 'Trình độ', 'Link Canva', 'PH xác nhận', 'Tin nhắn PH', 'Tin nhắn GV', 'Đã dạy', 'Ghi chú', 'Ngày học', 'Đã gửi GV lúc', 'Đã chốt lịch lúc', 'Ca xếp (chọn)', 'Mã buổi']);
  lich.appendRow(['T5-1', 'Thứ 5', '17h00-18h30', 'Ms. Vân', 'Bé Đã Học', 'L1', 'SP1', '', '✅ Đi được', '', '', '✅ Đã học', '', '', '', '', 'T5-1 | Thứ 5 | 17h00-18h30 | Ms. Vân', 'DB-T30-1']);
  lich.appendRow(['T6-1', 'Thứ 6', '15h00-16h30', 'Ms. Vân', 'Bé Chờ', 'L1', 'SP1', '', 'Chờ Ms. Vân Anh', '', '', '', '', '', '', '', '', 'DB-T30-2']);
  lich.appendRow(['T6-2', 'Thứ 6', '17h00-18h30', 'Mr. Ngọc', 'Bé Đổi', 'L2', 'SP2', '', '🔄 Xin đổi', '', '', '', '', '', '', '', '', 'DB-T30-3']);
  // Chốt lịch xong, đổi lại 2 dòng dưới để chúng tiếp tục đại diện cho trạng thái chờ/xin đổi.
  sandbox.chotLichTaoTin();
  lich.getRange(3, 9).setValue('Chờ Ms. Vân Anh');
  lich.getRange(4, 9).setValue('🔄 Xin đổi');
  sandbox.guiTinChoGV();
  eq(STATE.fetches.length, 2, 'Lần đầu gửi tin tổng hợp rồi tin chi tiết cho ca đã chốt');
  eq(lich.getRange(1, 15).getValue(), 'Đã gửi GV lúc', 'Tự thêm cột đánh dấu gửi an toàn');
  ok(!!lich.getRange(2, 15).getValue(), 'Chỉ đánh dấu sau khi Telegram gửi thành công');
  sandbox.guiTinChoGV();
  eq(STATE.fetches.length, 2, 'Lần hai không gửi trùng');
  STATE.confirms.push(false); sandbox.guiLaiTinChoGV();
  eq(STATE.fetches.length, 2, 'Gửi lại bị chặn nếu không xác nhận');
  STATE.confirms.push(true); sandbox.guiLaiTinChoGV();
  eq(STATE.fetches.length, 4, 'Gửi lại tổng hợp rồi tin chi tiết sau xác nhận rõ ràng');
  sandbox.tongQuanCongViec();
  ok(lastAlert().includes('Chờ PH xác nhận: 1 bé'), 'Dashboard đếm bé chờ');
  ok(lastAlert().includes('PH xin đổi: 1 bé'), 'Dashboard đếm bé xin đổi');
  ok(lastAlert().includes('Ca đã chốt chưa gửi GV: 0 ca'), 'Dashboard đếm ca chưa gửi');
}

console.log('\n=== T31: Kiểm tra gom nhóm trước khi ghi lịch ===');
{
  const kq = sandbox.kiemTraDuLieuTruocKhiXep([
    { tenBe: 'Bé Thiếu', lop: '', trinhDo: '', link: '' },
    { tenBe: 'Bé A', lop: 'L1', trinhDo: 'SP1', link: '' },
    { tenBe: 'Bé B', lop: 'L1', trinhDo: 'SP2', link: 'x' }
  ], [
    { ma: 'T5-1', gv: 'Ms. Vân', thu: 'Thứ 5', gio: '17h00-18h30', bes: 5, trinhDos: 3 },
    { ma: 'T5-2', gv: 'Ms. Vân', thu: 'Thứ 5', gio: '17h30-18h45', bes: 1, trinhDos: 1 }
  ]);
  eq(kq.thieuThongTin, 1, 'Phát hiện bé thiếu tên/lớp/trình độ');
  eq(kq.thieuLink, 2, 'Tóm tắt bé thiếu link Canva');
  ok(kq.canhBao.some(x => x.includes('quá 4 bé')), 'Cảnh báo ca quá sức chứa');
  ok(kq.canhBao.some(x => x.includes('trùng giờ')), 'Cảnh báo cùng GV trùng giờ');
}

console.log('\n=== T32: Báo cáo tháng chỉ tính Đã học, chọn tháng ===');
{
  const ss = STATE.ss; const bk = ss.insertSheet('Backup tháng 11-2026');
  bk.appendRow(['Ngày backup', 'Ca', 'Thứ', 'Giờ', 'GV dạy', 'Tên bé', 'Lớp', 'PH xác nhận', 'Đã dạy', 'Ngày học']);
  bk.appendRow(['01/11/2026', 'T5-1', 'Thứ 5', '17h00-18h30', 'Ms. Vân', 'Bé Học', 'L1', '✅ Đi được', '✅ Đã học', '01/11/2026']);
  bk.appendRow(['01/11/2026', 'T5-1', 'Thứ 5', '17h00-18h30', 'Ms. Vân', 'Bé Vắng', 'L1', '✅ Đi được', '❌ Vắng', '01/11/2026']);
  bk.appendRow(['01/11/2026', 'T6-1', 'Thứ 6', '15h00-16h30', 'Mr. Ngọc', 'Bé Nghỉ', 'L2', '❌ Nghỉ', '❌ Nghỉ', '01/11/2026']);
  const t = sandbox.tongHopBaoCaoBackup(bk.getDataRange().getValues());
  eq([t.daHoc, t.vang, t.nghi, t.gioTheoGV['Ms. Vân'], t.gioTheoGV['Mr. Ngọc'] || 0], [2, 1, 1, 1.5, 0], 'Tính theo PH, liệt kê Vắng riêng và Nghỉ không tính giờ');
  sandbox.lamMoiThongKeTheoThang('11-2026');
  ok(String(sheet('THỐNG KÊ').getRange(1, 1).getValue()).includes('11-2026'), 'Báo cáo dùng tháng được chọn');
  ok(String(sheet('THỐNG KÊ').getDataRange().getValues().flat().join(' ')).includes('Bé vắng'), 'Báo cáo hiện số bé vắng');
}

console.log('\n=== T33: Làm mới tuần dừng an toàn khi backup lỗi ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.confirms.length = 0;
  const bao = STATE.ss.insertSheet('BAO_BU');
  bao.appendRow(['Ngày báo', 'GV báo', 'Lớp', 'Tên bé', 'Trình độ', 'Link Canva', 'Trạng thái', 'Ca xếp', 'Ghi chú']);
  bao.appendRow(['01/11/2026', '', 'L1', 'Bé Giữ Lại', 'SP1', '', '', '', '']);
  const lich = STATE.ss.insertSheet('LICH_BU');
  lich.appendRow(['Ca', 'Thứ', 'Giờ', 'GV dạy', 'Tên bé', 'Lớp', 'Trình độ', 'Link Canva', 'PH xác nhận']);
  lich.appendRow(['T5-1', 'Thứ 5', '17h00-18h30', 'Ms. Vân', 'Bé Trong Lịch', 'L1', 'SP1', '', '✅ Đi được']);
  const backupGoc = sandbox.backupTuanBu;
  sandbox.backupTuanBu = function() { return { ok: false, msg: 'Lỗi backup mô phỏng' }; };
  STATE.confirms.push(true);
  sandbox.lamMoiTuanMoi();
  eq(rows('LICH_BU').length, 2, 'Backup lỗi → LICH_BU không bị xoá');
  eq(rows('BAO_BU').length, 2, 'Backup lỗi → BAO_BU không bị xoá');
  ok(lastAlert().includes('DỪNG làm mới tuần'), 'Backup lỗi → báo dừng an toàn rõ ràng');
  sandbox.backupTuanBu = backupGoc;
}

console.log('\n=== T36: Dạy Bù dùng bot riêng ===');
{
  STATE.fetches.length = 0; STATE.alerts.length = 0;
  const rs = sandbox.guiTelegram('🧪 Tin thử Dạy Bù');
  ok(rs, 'Gửi thử Dạy Bù thành công');
  eq(STATE.fetches.length, 1, 'Gửi thử Dạy Bù tạo đúng 1 tin');
  eq(STATE.fetches[0].payload.chat_id, sandbox.CFG.GROUP_ID, 'Dạy Bù gửi đúng nhóm đã cài');
  eq(STATE.fetches[0].payload.message_thread_id, sandbox.CFG.TOPIC_ID, 'Dạy Bù gửi đúng Topic Dạy Bù');
  ok(STATE.fetches[0].url.includes('TEST_DAY_BU_TOKEN'), 'Dạy Bù chỉ dùng DAY_BU_BOT_TOKEN riêng');
  ok(!STATE.fetches[0].url.includes('TEST_LEGACY_TOKEN'), 'Dạy Bù không dùng TELEGRAM_BOT_TOKEN cũ');
}

console.log('\n=== T35: SOTW gửi đúng topic riêng ===');
{
  STATE.fetches.length = 0; STATE.alerts.length = 0;
  const rs = sandbox.guiTelegramSOTW('🏆 Tin thử SOTW');
  ok(rs, 'Gửi thử SOTW thành công');
  eq(STATE.fetches.length, 1, 'Gửi thử SOTW tạo đúng 1 tin');
  eq(STATE.fetches[0].payload.chat_id, '-1003955550981', 'SOTW gửi đúng nhóm Office - Joy');
  eq(STATE.fetches[0].payload.message_thread_id, 22, 'SOTW gửi đúng topic đã cài');
  ok(STATE.fetches[0].url.includes('TEST_SOTW_TOKEN'), 'SOTW chỉ dùng SOTW_BOT_TOKEN riêng');
  ok(!STATE.fetches[0].url.includes('TEST_DAY_BU_TOKEN'), 'SOTW không dùng token Dạy Bù/chấm công cũ');
  eq(STATE.fetches[0].text, '🏆 Tin thử SOTW', 'Nội dung tin thử SOTW giữ nguyên');
  eq(STATE.fetches[0].payload.parse_mode, 'HTML', 'SOTW dùng HTML để link Mở ảnh bấm được');
  STATE.fetches.length = 0;
}

console.log('\n=== T34: Ca đặc biệt cảnh báo rõ trước khi ghi lịch ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.confirms.length = 0;
  const bao = STATE.ss.insertSheet('BAO_BU');
  bao.appendRow(['Ngày báo', 'GV báo', 'Lớp', 'Tên bé', 'Trình độ', 'Link Canva', 'Trạng thái', 'Ca xếp', 'Ghi chú', 'SOTW', 'Ca đặc biệt']);
  bao.appendRow(['01/11/2026', '', 'L1', 'Bé Ca Riêng', 'SP1', 'https://slide', '', '', '', '', 'T5 17h30-18h45 Ms. Vân']);
  const lich = STATE.ss.insertSheet('LICH_BU');
  lich.appendRow(['Ca', 'Thứ', 'Giờ', 'GV dạy', 'Tên bé', 'Lớp', 'Trình độ', 'Link Canva', 'PH xác nhận']);
  lich.appendRow(['T5-1', 'Thứ 5', '17h00-18h30', 'Ms. Vân', 'Bé 1', 'L1', 'SP1', '', '✅ Đi được']);
  lich.appendRow(['T5-1', 'Thứ 5', '17h00-18h30', 'Ms. Vân', 'Bé 2', 'L1', 'SP1', '', '✅ Đi được']);
  lich.appendRow(['T5-1', 'Thứ 5', '17h00-18h30', 'Ms. Vân', 'Bé 3', 'L1', 'SP1', '', '✅ Đi được']);
  lich.appendRow(['T5-1', 'Thứ 5', '17h00-18h30', 'Ms. Vân', 'Bé 4', 'L1', 'SP1', '', '✅ Đi được']);
  STATE.confirms.push(false);
  const msg = sandbox.xepLichChinh(STATE.ss, bao, lich);
  eq(rows('LICH_BU').length, 5, 'Không xác nhận cảnh báo → không ghi ca đặc biệt');
  ok(msg.includes('Đã dừng gom lịch'), 'Không xác nhận cảnh báo → dừng gom lịch');
  ok(lastAlert().includes('trùng giờ') && lastAlert().includes('quá 4 bé'), 'Cảnh báo nêu trùng giờ và quá sức chứa');
}

console.log('\n=== T37: Chốt lịch tạo tin theo ca/GV đã sửa ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.fetches.length = 0;
  const lich = STATE.ss.insertSheet('LICH_BU');
  lich.appendRow(['Ca', 'Thứ', 'Giờ', 'GV dạy', 'Tên bé', 'Lớp', 'Trình độ', 'Link Canva', 'PH xác nhận', 'Tin nhắn PH', 'Tin nhắn GV', 'Đã dạy', 'Ghi chú', 'Ngày học', 'Đã gửi GV lúc', 'Đã chốt lịch lúc']);
  lich.appendRow(['T6-4', 'Thứ 6', '15h00 - 16h30', 'Mr. Đức Anh', 'Bé Chốt Lịch', 'L1', 'SP1', 'https://slide', '✅ Đi được', '', '', '', 'Ôn đọc', '07/11/2026', 'đã gửi cũ', '']);
  sandbox.taoCaiDatCaDayBu(STATE.ss); sandbox.chotLichTaoTin();
  eq(lich.getRange(2, 17).getValue(), 'T6-4 | Thứ 6 | 15h00 - 16h30 | Mr. Đức Anh', 'Lịch cũ tự có Ca xếp (chọn) khi nâng cấp');
  ok(String(lich.getRange(2, 11).getValue()).includes('Mr. Đức Anh'), 'Tin GV lấy GV cuối cùng trong LICH_BU');
  eq(lich.getRange(2, 15).getValue(), '', 'Chốt lại xoá mốc gửi cũ để gửi thông tin mới');
  ok(!!lich.getRange(2, 16).getValue(), 'Chốt lại ghi mốc chốt lịch');
}

console.log('\n=== T38: Cài đặt ca tạo đủ 6 ca và ưu tiên theo lớp ===');
{
  const ss = new MockSS();
  const cd = sandbox.taoCaiDatCaDayBu(ss);
  eq(cd.getRange(1, 1).getValue(), 'Mã ca', 'Có bảng cài đặt ca');
  eq(cd.getRange(2, 1, 6, 1).getValues().filter(r => r[0]).length, 6, 'Tạo sẵn 6 ca Dạy Bù');
  const ca = sandbox.layDanhSachCa(ss);
  eq(ca.length, 6, 'Đọc 6 ca từ sheet cài đặt');
  cd.getRange(2, 12).setValue('Ms. Vân');
  const uuTien = sandbox.layGvBuUuTienTheoLop(ss);
  eq(uuTien[cd.getRange(2, 10).getValue()], 'Ms. Vân', 'Ưu tiên GV theo lớp đọc từ sheet cài đặt');
}


console.log('\n=== T39: Workflow BAO_BU tạm → PH → GV theo ca chuẩn ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.fetches.length = 0;
  const bao = STATE.ss.insertSheet('BAO_BU');
  bao.appendRow(['Ngày báo', 'GV báo', 'Lớp', 'Tên bé', 'Trình độ', 'Link Canva', 'Trạng thái', 'Ca xếp', 'Ghi chú', 'SOTW', 'Ca đặc biệt', 'GV dạy bù ưu tiên']);
  bao.appendRow(['01/11/2026', 'Ms. Vân', 'L1', 'Bé Workflow', 'SP1', 'https://slide', '', '', '', '', '', '']);
  const lich = STATE.ss.insertSheet('LICH_BU');
  lich.appendRow(['Ca', 'Thứ', 'Giờ', 'GV dạy', 'Tên bé', 'Lớp', 'Trình độ', 'Link Canva', 'PH xác nhận', 'Tin nhắn PH', 'Tin nhắn GV', 'Đã dạy', 'Ghi chú', 'Ngày học', 'Đã gửi GV lúc', 'Đã chốt lịch lúc']);
  const cd = sandbox.taoCaiDatCaDayBu(STATE.ss), active = sandbox.layDanhSachCa(STATE.ss);
  eq(active[3].nhan, 'T6-2 | Thứ 6 | 15h00 - 16h30 | Ms. Vân', 'Ca chuẩn có nhãn gộp mã | thứ | giờ | GV');
  cd.getRange(2, 3).setValue('18h00 - 19h30');
  cd.getRange(2, 5).setValue('Mr. Đức Anh');
  sandbox.onEdit({range:cd.getRange(2, 5)});
  eq(cd.getRange(2, 4).getValue(), 'T4-1 | Thứ 4 | 18h00 - 19h30 | Mr. Đức Anh', 'Cột Ca hiển thị tự cập nhật ngay khi đổi giờ hoặc GV');
  const caSauSua = sandbox.layDanhSachCa(STATE.ss).filter(c => c.ma === 'T4-1')[0];
  eq(caSauSua.nhan, 'T4-1 | Thứ 4 | 18h00 - 19h30 | Mr. Đức Anh', 'Dropdown đọc nhãn mới từ dữ liệu ca thay vì nhãn cũ lưu sẵn');
  ok(active.filter(c => c.gio === '15h00 - 16h30').map(c => c.nhan).every(n => n.includes(' | Ms. Vân') || n.includes(' | Mr. Đức Anh')), 'Ca trùng giờ vẫn phân biệt được bằng GV');
  sandbox.xepLichTam(STATE.ss, bao, lich, true);
  const caTamLanDau = bao.getRange(2, 8).getValue();
  sandbox.xepLichTam(STATE.ss, bao, lich, true);
  eq(bao.getRange(2, 8).getValue(), caTamLanDau, 'Gom lần hai giữ nguyên ca tạm quản lý đã chọn');
  eq(rows('LICH_BU').length, 1, 'Gom chỉ ghi lịch tạm BAO_BU, không tạo LICH_BU');
  ok(String(bao.getRange(2, 8).getValue()).includes(' | ') && bao.getRange(2, 7).getValue() === 'Đã xếp tạm', 'BAO_BU giữ Ca xếp tự do và trạng thái tạm');
  sandbox.chotBaoBuTaoLichTinPH();
  eq(rows('LICH_BU').length, 2, 'Chốt BAO_BU tạo LICH_BU');
  ok(String(lich.getRange(2,10).getValue()).includes('thông báo lịch học bù'), 'Chốt BAO_BU tạo tin PH');
  eq(lich.getRange(2,11).getValue(), '', 'Chốt BAO_BU không tạo tin GV');
  lich.getRange(2,9).setValue('✅ Đi được'); sandbox.guiTinChoGV();
  eq(STATE.fetches.length, 0, 'Không gửi GV trước chốt LICH_BU');
  sandbox.chotLichTaoTinGV(); sandbox.guiTinChoGV();
  eq(STATE.fetches.length, 2, 'Chốt LICH_BU rồi gửi tin tổng hợp trước tin GV cho PH xác nhận');
  lich.getRange(2,17).setValue(active[3].nhan); sandbox.onEdit({range:lich.getRange(2,17)});
  eq([lich.getRange(2,1).getValue(),lich.getRange(2,2).getValue(),lich.getRange(2,3).getValue(),lich.getRange(2,4).getValue()], [active[3].ma,active[3].thu,active[3].gio,active[3].gv], 'Chọn ca LICH_BU tự cập nhật mã/thứ/giờ/GV');
}

console.log('\n=== T40: Chốt an toàn + đồng bộ ca cuối về BAO_BU ===');
{
  STATE.ss = new MockSS(); STATE.fetches.length = 0; STATE.alerts.length = 0;
  const bao = STATE.ss.insertSheet('BAO_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp','Ghi chú','SOTW','Ca đặc biệt','GV dạy bù ưu tiên']);
  bao.appendRow(['01/11/2026','Ms. Vân','L1','Bé A','SP1','link','','','','','','']);
  eq(bao.getRange(1,13).getValue(), '', 'BAO_BU dừng ở cột L, không thêm cột kỹ thuật M');
  const lich = STATE.ss.insertSheet('LICH_BU');
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)']);
  const cd=sandbox.taoCaiDatCaDayBu(STATE.ss), ca=sandbox.layDanhSachCa(STATE.ss)[0];
  bao.getRange(2,7).setValue('Đã xếp tạm'); bao.getRange(2,8).setValue(ca.nhan);
  sandbox.chotBaoBuTaoLichTinPH();
  const kyThuat=STATE.ss.getSheetByName('DỮ LIỆU KỸ THUẬT');
  ok(!!kyThuat && kyThuat.isSheetHidden(), 'Mã buổi được cất ở tab kỹ thuật ẩn, không ghi BAO_BU');
  eq(lich.getRange(2,18).getValue(), kyThuat.getRange(2,1).getValue(), 'LICH_BU liên kết đúng Mã buổi kỹ thuật');
  eq(bao.getRange(2,7).getValue(), 'Đã chốt chờ PH', 'Chốt BAO_BU chỉ chờ PH, chưa báo GV');
  lich.getRange(2,9).setValue('✅ Đi được'); sandbox.chotLichTaoTinGV(); sandbox.guiTinChoGV();
  eq(bao.getRange(2,7).getValue(), 'Đã báo GV', 'Telegram thành công mới phản ánh đã báo GV về BAO_BU');
  eq(bao.getRange(2,8).getValue(), lich.getRange(2,17).getValue(), 'BAO_BU nhận đúng ca cuối ở LICH_BU');
  const caDoi=sandbox.layDanhSachCa(STATE.ss)[1]; lich.getRange(2,17).setValue(caDoi.nhan); sandbox.onEdit({range:lich.getRange(2,17)});
  eq(lich.getRange(2,9).getValue(), 'Chờ Ms. Vân Anh', 'Đổi ca cuối bắt PH xác nhận lại');
  eq(lich.getRange(2,15).getValue(), '', 'Đổi ca xoá mốc gửi GV cũ');
  eq(lich.getRange(2,14).getValue(), sandbox.layNgayThu(caDoi.thu), 'Đổi ca cập nhật ngày học');
}

console.log('\n=== T40B: Đồng bộ gửi GV không ghi vào dòng âm khi có dòng BAO_BU trùng ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0;
  const bao = STATE.ss.insertSheet('BAO_BU'), lich = STATE.ss.insertSheet('LICH_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp']);
  bao.appendRow(['01/11/2026','Ms. Vân','L1','Bé Trùng','SP1','link','','']);
  bao.appendRow(['01/11/2026','Ms. Vân','L1','Bé Trùng','SP1','link','','']);
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)','Mã buổi']);
  lich.appendRow(['ĐB-01','Thứ 5','17h00 - 18h30','Mr. Ngọc','Bé Trùng','L1','SP1','link','✅ Đi được','','','','','','','','ĐB-01 | Thứ 5 | 17h00 - 18h30 | Mr. Ngọc','DB-TRUNG']);
  const kyThuat = STATE.ss.insertSheet('DỮ LIỆU KỸ THUẬT');
  kyThuat.appendRow(['Mã buổi','Khóa BAO_BU','GV nguồn Slide/Ghi chú']);
  kyThuat.appendRow(['DB-TRUNG','01/11/2026|L1|Bé Trùng|link','Ms. Vân']);
  let threw = false, loi = [];
  try { loi = sandbox.dongBoCaCuoiVeBaoBu(STATE.ss, bao, lich, [2], '01/11 10:00'); } catch (e) { threw = true; }
  ok(!threw, 'Dòng BAO_BU trùng không làm Google Sheet nhận hàng âm');
  ok(loi.length === 1 && loi[0].includes('trùng'), 'Dòng BAO_BU trùng được báo rõ để sửa, không đồng bộ nhầm');
}

console.log('\n=== T41: Chặn chốt ca tắt/quá chỗ ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0;
  const bao=STATE.ss.insertSheet('BAO_BU'), lich=STATE.ss.insertSheet('LICH_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp']);
  bao.appendRow(['','','L1','Bé sai','SP1','','Đã xếp tạm','Ca không tồn tại']);
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận']);
  sandbox.taoCaiDatCaDayBu(STATE.ss); sandbox.chotBaoBuTaoLichTinPH();
  eq(lich.getLastRow(),1,'Ca không còn Dùng bị chặn trước khi ghi LICH_BU');
  ok(lastAlert().includes('Chưa chốt'), 'Chặn chốt nêu rõ cần sửa ca');
}

console.log('\n=== T42: Chặn gửi GV nếu lịch cuối không còn ca hợp lệ ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0;
  const lich=STATE.ss.insertSheet('LICH_BU');
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)']);
  lich.appendRow(['T99','Thứ 6','15h00 - 16h30','Ms. Vân','Bé lịch sai','L1','SP1','','✅ Đi được','','','','','','','','Ca đã tắt']);
  sandbox.taoCaiDatCaDayBu(STATE.ss); sandbox.chotLichTaoTinGV();
  eq(lich.getRange(2,11).getValue(), '', 'Lịch cuối sai không tạo tin GV');
  ok(lastAlert().includes('lịch cuối cần sửa'), 'Chặn lịch cuối nêu rõ cần sửa');
}

console.log('\n=== T43: Ca đặc biệt ĐB-01 ưu tiên và đi trọn workflow ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.fetches.length = 0;
  const bao=STATE.ss.insertSheet('BAO_BU'), lich=STATE.ss.insertSheet('LICH_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp','Ghi chú','SOTW','Ca đặc biệt','GV dạy bù ưu tiên']);
  bao.appendRow(['01/11/2026','Ms. Vân','L1','Bé ĐB','SP1','link','','','', '', 'ĐB-01 | Thứ 5 | 17h00 - 18h30 | Mr. Ngọc','']);
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)','Mã buổi']);
  sandbox.taoCaiDatCaDayBu(STATE.ss);
  sandbox.datDropdownCaBaoBu(STATE.ss, bao);
  const validationH = bao.validations.filter(v => v.c === 8 && v.r <= 2 && 2 < v.r + v.h).pop();
  eq(validationH, undefined, 'Cột H không có dropdown, vẫn nhận ca đặc biệt qua nội dung nhập');
  const db=sandbox.parseCaDacBiet('ĐB-01 | Thứ 5 | 17h00 - 18h30 | Mr. Ngọc');
  eq([db.ma,db.thu,db.gio,db.gv],['ĐB-01','Thứ 5','17h00 - 18h30','Mr. Ngọc'],'Ca đặc biệt nhận đúng form ĐB-01 với Mr. Ngọc');
  // Mô phỏng copy dòng mẫu: đã mang trạng thái tạm nhưng Ca xếp H còn trống.
  bao.getRange(2,7).setValue('Đã xếp tạm');
  sandbox.xepLichTam(STATE.ss,bao,lich,true);
  eq(bao.getRange(2,8).getValue(),'ĐB-01 | Thứ 5 | 17h00 - 18h30 | Mr. Ngọc','Ca đặc biệt tự sửa Ca xếp dù dòng copy đã có trạng thái tạm');
  eq(bao.getRange(2,7).getValue(),'Đã xếp tạm','Ca đặc biệt vào trạng thái xếp tạm');
  eq(lich.getLastRow(),1,'Gom tạm ca đặc biệt chưa tạo LICH_BU');
  sandbox.chotBaoBuTaoLichTinPH();
  eq([lich.getRange(2,1).getValue(),lich.getRange(2,17).getValue()],['ĐB-01','ĐB-01 | Thứ 5 | 17h00 - 18h30 | Mr. Ngọc'],'Chốt ca đặc biệt sang LICH_BU đúng nhãn');
  lich.getRange(2,9).setValue('✅ Đi được'); sandbox.chotLichTaoTinGV(); sandbox.guiTinChoGV();
  eq(bao.getRange(2,7).getValue(),'Đã báo GV','Ca đặc biệt gửi thành công đồng bộ về BAO_BU');
  ok(!!sandbox.parseCaDacBiet('T4 14h00-15h30 Ms. Vân'),'Vẫn đọc form ca đặc biệt cũ để không kẹt dữ liệu');
}

console.log('\n=== T45: Dòng mẫu và Ca đặc biệt không bị validation chặn ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0;
  const bao=STATE.ss.insertSheet('BAO_BU'), lich=STATE.ss.insertSheet('LICH_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp','Ghi chú','SOTW','Ca đặc biệt','GV dạy bù ưu tiên']);
  bao.appendRow(['','Mr. Ngọc','S1.001 - Cashew','Không bù','','','','','(DÒNG MẪU) Lớp đi đủ','','','']);
  bao.appendRow(['','Mr. Ngọc','S2.001 - Pumpkin Seed','Iphone','SP1','','','ĐB-01 | Thứ 5 | 17h00 - 18h00 | Mr. Ngọc','(DÒNG MẪU) Ca riêng','','ĐB-01 | Thứ 5 | 17h00 - 18h00 | Mr. Ngọc','']);
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)']);
  sandbox.taoCaiDatCaDayBu(STATE.ss);
  const ds=sandbox.taoBangSotw(STATE.ss);
  ds.getRange(3,1,1,3).setValues([['Bé Test','S1.001 - Cashew','Mr. Ngọc']]);
  sandbox.datDropdownBaoBu(STATE.ss, bao);
  const tenValidations = bao.validations.filter(v => v.c === 4 && v.rule);
  ok(tenValidations.every(v => v.r >= 4), 'Dropdown Tên bé chỉ bắt đầu từ dòng dữ liệu 4, không chặn dòng mẫu');
  const caValidationH2 = bao.validations.filter(v => v.c === 8 && v.r <= 2 && 2 < v.r + v.h).pop();
  const caValidationH3 = bao.validations.filter(v => v.c === 8 && v.r <= 3 && 3 < v.r + v.h).pop();
  eq(caValidationH2, undefined, 'Dòng mẫu 1 không nhận dropdown ca thường');
  eq(caValidationH3, undefined, 'Dòng mẫu 2 có Ca đặc biệt không nhận dropdown ca thường');
}

console.log('\n=== T44: Trạng thái ON/OFF và làm mới Ca xếp ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0;
  const bao = STATE.ss.insertSheet('BAO_BU'), lich = STATE.ss.insertSheet('LICH_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp']);
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)']);
  const cd = sandbox.taoCaiDatCaDayBu(STATE.ss);
  eq(cd.getRange(2,6).getValue(), 'ON', 'Ca mặc định dùng trạng thái ON, không dùng chữ Dùng/Dừng');
  cd.getRange(2,6).setValue('OFF');
  sandbox.onEdit({range:cd.getRange(2,6)});
  ok(!sandbox.layDanhSachCa(STATE.ss).some(c => c.ma === 'T4-1'), 'Ca OFF không nằm trong danh sách Ca xếp');
  cd.getRange(2,6).setValue('ON');
  sandbox.onEdit({range:cd.getRange(2,6)});
  ok(sandbox.layDanhSachCa(STATE.ss).some(c => c.ma === 'T4-1'), 'Ca ON xuất hiện ngay trong danh sách Ca xếp');
  sandbox.lamMoiDanhSachCaXep();
  ok(lastAlert().includes('ca đang ON'), 'Làm mới thủ công nêu số ca đang ON');
}

console.log('\n=== T46: H BAO_BU nhập tự do, không còn dropdown ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.fetches.length = 0;
  const bao=STATE.ss.insertSheet('BAO_BU'), lich=STATE.ss.insertSheet('LICH_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp','Ghi chú','SOTW','Ca đặc biệt','GV dạy bù ưu tiên']);
  bao.appendRow(['','Mr. Ngọc','S1','Không bù','','','','','(DÒNG MẪU) Lớp đi đủ','','','']);
  bao.appendRow(['','Ms. Vân','L1','Bé ca thường','SP1','','','T6-5 | Thứ 6 | 16h30 - 18h00 | Ms. Vi','Ghi chú phải giữ','','']);
  bao.appendRow(['','Ms. Vân','L1','Bé ca xa','SP1','','','T6-4 | Thứ 6 | 15h00 - 16h30 | Uyên Vi','','','']);
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)']);
  // Mô phỏng rule cũ ở dòng đầu và cả dòng rất xa: nâng cấp phải xoá cả hai.
  bao.getRange(2,8,1,1).setDataValidation({list:['ca cũ'],allowInvalid:false});
  bao.getRange(777,8,1,1).setDataValidation({list:['ca cũ xa'],allowInvalid:true});
  const truoc={h3:bao.getRange(3,8).getValue(),h4:bao.getRange(4,8).getValue(),note:bao.getRange(3,9).getValue(),lich:JSON.stringify(lich.rows)};
  sandbox.datDropdownCaBaoBu(STATE.ss, bao);
  const ruleAt = row => bao.validations.filter(v => v.c === 8 && v.r <= row && row < v.r + v.h).pop();
  eq(ruleAt(2), undefined, 'H2 không còn dropdown');
  eq(ruleAt(3), undefined, 'H3 không còn dropdown');
  eq(ruleAt(777), undefined, 'H777 cũng bị xoá rule cũ');
  eq([bao.getRange(3,8).getValue(),bao.getRange(4,8).getValue(),bao.getRange(3,9).getValue()], [truoc.h3,truoc.h4,truoc.note], 'Xóa dropdown không đổi Ca xếp hoặc Ghi chú');
  eq(JSON.stringify(lich.rows),truoc.lich,'Xóa dropdown không sửa LICH_BU');
  sandbox.lamMoiDanhSachCaXep();
  eq(bao.validations.filter(v=>v.c===8).length,0,'Làm mới không tạo lại dropdown H');
  eq(STATE.fetches.length,0,'Làm mới không gửi Telegram');
}

console.log('\n=== T55: Mô tả ca tự đổi khi dán nhiều cột ===');
{
  STATE.ss = new MockSS();
  const cd=sandbox.taoCaiDatCaDayBu(STATE.ss);
  cd.getRange(2,1,2,5).setValues([
    ['T6-5','Thứ 6','16h30 - 18h00','Giờ cũ','Ms. Vi'],
    ['T6-4','Thứ 6','15h00 - 16h30','Giờ cũ','Uyên Vi']
  ]);
  // Dán vùng bắt đầu ở D, giao với cột E: vẫn phải dựng lại mô tả cho cả hai dòng.
  sandbox.onEdit({range:cd.getRange(2,4,2,2)});
  eq(cd.getRange(2,4).getValue(),'T6-5 | Thứ 6 | 16h30 - 18h00 | Ms. Vi','T6-5 hiển thị đúng giờ riêng sau khi dán');
  eq(cd.getRange(3,4).getValue(),'T6-4 | Thứ 6 | 15h00 - 16h30 | Uyên Vi','T6-4 hiển thị đúng GV riêng sau khi dán');
}

console.log('\n=== T47: Tin GV gom đúng tài liệu từng bé + giữ nguồn GV ===');
{
  const ca1 = { ma:'T6-2', thu:'Thứ 6', gio:'15h00 - 16h30', bes:[
    {ten:'Bé An', lop:' S1.001 ', link:'https://slide-a', ghiChu:'Ôn Unit 4', gvNguon:'GV B'},
    {ten:'Bé Bình', lop:'S1.001', link:' https://slide-a ', ghiChu:' Ôn Unit 4 ', gvNguon:'GV B'},
    {ten:'Bé Chi', lop:'S1.001', link:'https://slide-a', ghiChu:'Luyện nghe', gvNguon:'GV B'},
    {ten:'Bé Dũng', lop:'S2.003', link:'', ghiChu:'', gvNguon:''}
  ]};
  const ca2 = { ma:'T7-1', thu:'Thứ 7', gio:'08h00 - 09h30', bes:[
    {ten:'Bé Em', lop:'S3.001', link:'https://slide-e', ghiChu:'Ôn từ vựng', gvNguon:'GV B'}
  ]};
  const tin = sandbox.taoNoiDungTinGV('GV A', [ca1, ca2]);
  ok(tin.includes('📚 LỊCH HỌC BÙ — GV A') && tin.includes('CA T6-2') && tin.includes('CA T7-1'), 'Một GV nhận một tin có các khối ca riêng');
  ok(tin.includes('Bé An') && tin.includes('Bé Bình') && tin.includes('Bé Chi') && tin.includes('Bé Dũng'), 'Mỗi bé luôn có dòng tên riêng');
  ok(tin.includes('Dùng chung Slide + Ghi chú với Bé An'), 'Cùng lớp/slide/ghi chú (bỏ khoảng trắng thừa) chỉ in tài liệu một lần');
  ok(tin.includes('Bé Chi') && tin.includes('Ghi chú: Luyện nghe'), 'Ghi chú khác đi đúng dưới tên bé, không gom theo riêng nội dung');
  const canhBaoThieu = '⚠️ Thiếu Link Canva + Ghi chú. Nhờ thầy cô dạy bù báo lại để Văn Phòng kiểm tra trước giờ nhé.';
  ok(tin.includes('Bé Dũng') && tin.includes(canhBaoThieu), 'Thiếu slide/ghi chú vẫn gửi và hiện đúng cảnh báo riêng');
  eq((tin.match(/⚠️ Thiếu Link Canva \+ Ghi chú/g) || []).length, 1, 'Chỉ bé thiếu dữ liệu mới hiện cảnh báo');
  ok(!tin.includes('Chưa xác định GV nguồn Slide/Ghi chú'), 'Nguồn GV thiếu là thông tin nội bộ, không hiện trong tin Telegram');
  const tinThieuMotPhan = sandbox.taoNoiDungTinGV('GV A', [{ma:'T8-1',thu:'Thứ 2',gio:'17h00',bes:[
    {ten:'Bé Thiếu Ghi Chú',lop:'L9',link:'https://slide',ghiChu:'',gvNguon:'GV A'}
  ]}]);
  ok(tinThieuMotPhan.includes('Slide: https://slide') && tinThieuMotPhan.includes('⚠️ Thiếu Ghi chú.'), 'Thiếu riêng Ghi chú hiện đúng tên phần thiếu');
  ok((tin.match(/══════════════════/g) || []).length === 2 && (tin.match(/──────────/g) || []).length === 3, 'Có phân cách rõ giữa ca và giữa bé');
  const ss = new MockSS(); const bao = ss.insertSheet('BAO_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva']);
  bao.appendRow(['01/11/2026','GV B','L1','Bé Nguồn','SP1','https://slide']);
  const ma = sandbox.layMaBuoiBao(ss, bao.getRange(2,1,1,6).getValues()[0]);
  eq(sandbox.layGvNguonTaiLieu(ss, ma), 'GV B', 'Nguồn Slide/Ghi chú được lưu kín từ GV báo dù ca cuối có thể giao GV A');
  ok(ss.getSheetByName('DỮ LIỆU KỸ THUẬT').isSheetHidden(), 'Nguồn GV chỉ nằm trong tab kỹ thuật ẩn');
}

console.log('\n=== T50: Tin GV luôn dùng bản tài liệu đã chốt ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.fetches.length = 0;
  const bao = STATE.ss.insertSheet('BAO_BU'), lich = STATE.ss.insertSheet('LICH_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp','Ghi chú']);
  bao.appendRow(['25/11/2026','GV B','S1.006 - Lychee','Đinh Văn Khang','SP1','https://canva.link/old-family','Đã xếp tạm','T4-1 | Thứ 4 | 17h30 - 19h00 | Mr. Đức Anh','Family cũ']);
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)','Mã buổi']);
  sandbox.taoCaiDatCaDayBu(STATE.ss);
  const ma = sandbox.layMaBuoiBao(STATE.ss, bao.getRange(2,1,1,9).getValues()[0]);
  lich.appendRow(['T4-1','Thứ 4','17h30 - 19h00','Mr. Đức Anh','Đinh Văn Khang','S1.006 - Lychee','SP1','https://canva.link/old-family','✅ Đi được','','','','Family cũ','26/11/2026','','','T4-1 | Thứ 4 | 17h30 - 19h00 | Mr. Đức Anh',ma]);
  // GV sửa dữ liệu nguồn sau khi lịch đã tạo; không xoá lịch hay xác nhận PH.
  bao.getRange(2,6).setValue('https://canva.link/kiem-tra-moi');
  bao.getRange(2,9).setValue('1) Family - This is my family. 2) Foods - What 3 foods do you like?');
  eq(sandbox.layMaBuoiBao(STATE.ss, bao.getRange(2,1,1,9).getValues()[0]), ma, 'Đổi Link Canva không làm mất liên kết Mã buổi');
  sandbox.chotLichTaoTinGV();
  ok(String(lich.getRange(2,8).getValue()).includes('kiem-tra-moi') && String(lich.getRange(2,13).getValue()).includes('Foods'), 'Chốt GV đồng bộ tài liệu mới từ BAO_BU sang LICH_BU');
  eq(lich.getRange(2,9).getValue(), '✅ Đi được', 'Đổi tài liệu không làm mất PH xác nhận');
  sandbox.guiTinChoGV();
  const sent = STATE.fetches[STATE.fetches.length - 2].text;
  ok(sent.includes('kiem-tra-moi') && sent.includes('Foods') && !sent.includes('old-family'), 'Telegram gửi đúng bản tài liệu vừa chốt');
  lich.getRange(2,8).setValue('https://canva.link/sua-sau-chot');
  sandbox.guiTinChoGV();
  eq(STATE.fetches.length, 2, 'Sửa tài liệu sau chốt bị chặn, không gửi bản chưa duyệt');
  ok(STATE.fetches.length === 2, 'Nội dung chưa chốt không tạo thêm Telegram');
}

console.log('\n=== T51: Xung đột tài liệu và tin cập nhật cần xác nhận ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.fetches.length = 0; STATE.confirms.length = 0;
  const bao = STATE.ss.insertSheet('BAO_BU'), lich = STATE.ss.insertSheet('LICH_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp','Ghi chú']);
  bao.appendRow(['25/11/2026','GV B','L1','Bé Xung Đột','SP1','https://canva.link/nguon-1','Đã xếp tạm','T4-1 | Thứ 4 | 17h30 - 19h00 | Mr. Đức Anh','Nguồn 1']);
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)','Mã buổi']);
  sandbox.taoCaiDatCaDayBu(STATE.ss);
  const ma = sandbox.layMaBuoiBao(STATE.ss, bao.getRange(2,1,1,9).getValues()[0]);
  lich.appendRow(['T4-1','Thứ 4','17h30 - 19h00','Mr. Đức Anh','Bé Xung Đột','L1','SP1','https://canva.link/nguon-1','✅ Đi được','','','','Nguồn 1','26/11/2026','','','T4-1 | Thứ 4 | 17h30 - 19h00 | Mr. Đức Anh',ma]);
  sandbox.chotLichTaoTinGV(); sandbox.guiTinChoGV();
  eq(STATE.fetches.length, 2, 'Đã gửi tin tổng hợp và bản chi tiết đầu tiên');
  bao.getRange(2,6).setValue('https://canva.link/nguon-2'); bao.getRange(2,9).setValue('Nguồn 2');
  lich.getRange(2,8).setValue('https://canva.link/quan-ly'); lich.getRange(2,13).setValue('Quản lý sửa riêng');
  sandbox.chotLichTaoTinGV();
  eq(lich.getRange(2,8).getValue(), 'https://canva.link/nguon-2', 'BAO_BU luôn ghi đè tài liệu sang LICH_BU, không hỏi chọn bản');
  ok(!lastAlert().includes('xung đột'), 'Chốt không còn popup xung đột tài liệu');
  STATE.confirms.push(false); sandbox.guiTinChoGV();
  eq(STATE.fetches.length, 2, 'Huỷ gửi cập nhật không tạo Telegram mới');
  STATE.confirms.push(true); sandbox.guiTinChoGV();
  eq(STATE.fetches.length, 4, 'Gửi cập nhật có tin tổng hợp rồi tin chi tiết');
  ok(STATE.fetches[2].text.includes('nguon-2') && !STATE.fetches[2].text.includes('quan-ly'), 'Tin cập nhật dùng đúng nguồn BAO_BU');
}

console.log('\n=== T52: Tin tổng hợp và xem trước Telegram ===');
{
  const g={ 'Ms. Vân':{cas:[{ma:'T5-1',thu:'Thứ 5',gio:'17h30 - 19h00',bes:[
    {ten:'Bé Đủ',lop:'L1',link:'https://canva',ghiChu:'Ôn bài'},
    {ten:'Bé Thiếu',lop:'L2',link:'',ghiChu:'Ghi chú có sẵn'}
  ]}]}};
  const tong=sandbox.taoTinTongHopGV(g);
  ok(tong.includes('Thứ 5 | 17h30 - 19h00 | Ms. Vân | Bé Đủ | L1 | (chưa xác nhận)'), 'Tin tổng hợp có một dòng gọn đủ 6 cột cho bé đủ tài liệu');
  ok(tong.includes('Thứ 5 | 17h30 - 19h00 | Ms. Vân | Bé Thiếu | L2 | (chưa xác nhận) | ⚠️ Thiếu Link Canva'), 'Tin tổng hợp ghi cảnh báo thiếu ngay trong cùng dòng');
  eq(sandbox.taoCacTinTongHopGV(g, 90).length, 2, 'Tin tổng hợp dài được tách theo dòng bé, không cắt ngang');
}

console.log('\n=== T48: SOTW bảng gọn, chia phần và thiếu ảnh ===');
{
  const d = {
    tuan: 'Tuần 09/11 - 15/11', moc: '', warnings: [],
    list: [
      {ten:'Zed', lop:'T2.010 - Zoo', gv:'Ms. Vân', gt:'Nam', link:'https://drive.google.com/file/d/z'},
      {ten:'An', lop:'T2.004 - Pea', gv:'Ms. Vân', gt:'Nữ', link:'https://drive.google.com/file/d/a'},
      {ten:'Bình', lop:'T2.004 - Pea', gv:'Ms. Vân', gt:'Nam', link:''},
      {ten:'Cúc', lop:'T1.001 - Apple', gv:'Mr. Ngọc', gt:'Nữ', link:'https://drive.google.com/file/d/c'}
    ]
  };
  const parts = sandbox.taoCacPhanSotw(d, 190);
  ok(parts.length >= 2, 'Danh sách dài tự chia thành nhiều phần');
  const all = parts.join('\n');
  ok(parts.every((p, i) => p.includes(`Phần ${i + 1}/${parts.length}`)), 'Mỗi tin ghi đúng số phần tổng');
  const motKhoi = sandbox.taoCacPhanSotw(d, 10000).join('\n');
  eq((motKhoi.match(/Ms\. Vân\n/g) || []).length, 1, 'Mỗi GV chỉ có một tiêu đề, dù có nhiều lớp');
  eq((motKhoi.match(/Tên bé \| Giới tính \| Ảnh/g) || []).length, 2, 'Mỗi GV chỉ có một tiêu đề ba cột');
  ok(motKhoi.includes('Ms. Vân\nTên bé | Giới tính | Ảnh\nT2.004 - Pea\n2. An'), 'Khối GV mở bằng tên, ba cột rồi đến lớp đầu');
  ok(motKhoi.includes('3. Bình | Nam | Chưa có ảnh\nT2.010 - Zoo\n4. Zed'), 'Đổi lớp chỉ chèn tên lớp, không lặp GV/header');
  ok(!motKhoi.includes('An | Nữ | T2.004 - Pea'), 'Tên lớp không lặp trong dòng từng bé');
  ok(motKhoi.indexOf('Mr. Ngọc') < motKhoi.indexOf('Ms. Vân'), 'Nhóm giáo viên xếp theo ABC');
  ok(motKhoi.indexOf('T2.004 - Pea') < motKhoi.indexOf('T2.010 - Zoo'), 'Các lớp cùng GV xếp theo ABC');
  ok(motKhoi.includes('An | Nữ | <a href="https://drive.google.com/file/d/a">🖼️ Mở ảnh</a>'), 'Mỗi bé có đúng tên, giới tính và link ảnh chữ bấm được');
  ok(all.includes('Bình | Nam | Chưa có ảnh'), 'Bé thiếu link vẫn có trong danh sách và hiện Chưa có ảnh');
  ok(parts[parts.length - 1].includes('⚠️ 1 bé chưa có link ảnh: Bình.'), 'Phần cuối liệt kê tên bé thiếu link ảnh');
  ok(!all.includes('Đang chọn'), 'Không còn cảnh báo do GV đang chọn khác lớp học sinh');
}

console.log('\n=== T49: SOTW chỉ đánh dấu sau khi gửi đủ các phần ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.fetches.length = 0;
  const sotw = STATE.ss.insertSheet('DS HỌC SINH');
  sotw.getRange(1, 1, 3, 6).setValues([
    ['', '', '', '', '', ''],
    ['Tên bé', 'Lớp', 'GV chính', 'Giới tính', 'Link ảnh', '☑ SOTW tuần này'],
    ['Bé Gửi', 'L1', 'Ms. Vân', 'Nam', 'https://drive.google.com/file/d/gui', true]
  ]);
  const goc = sandbox.taoCacPhanSotw;
  sandbox.taoCacPhanSotw = () => ['📩 Phần 1/2', '📩 Phần 2/2'];
  const rsOk = sandbox.guiSOTW(false);
  eq(STATE.fetches.length, 2, 'Gửi đủ hai phần theo thứ tự');
  ok(rsOk.sent && rsOk.msg.includes('thành 2 phần'), 'Gửi đủ mới báo hoàn tất nhiều phần');
  ok(String(sotw.getRange(1, 6).getValue()).includes('đã gửi'), 'Gửi đủ mới ghi mốc đã gửi');
  sotw.getRange(1, 6).setValue(''); STATE.fetches.length = 0; STATE.failFetchAt = 2;
  const rsLoi = sandbox.guiSOTW(false);
  eq(STATE.fetches.length, 2, 'Lỗi phần 2 dừng đúng tại phần lỗi');
  ok(!rsLoi.sent && rsLoi.msg.includes('1/2 phần'), 'Lỗi giữa chừng báo đúng số phần đã gửi');
  eq(sotw.getRange(1, 6).getValue(), '', 'Lỗi giữa chừng không ghi mốc đã gửi');
  STATE.failFetchAt = 0; sandbox.taoCacPhanSotw = goc;
}

console.log('\n=== T53: Nhắc GV — Ghi chú “Không bù” là đã báo ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.fetches.length = 0;
  const bao = STATE.ss.insertSheet('BAO_BU');
  const lich = STATE.ss.insertSheet('LICH_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp','Ghi chú']);
  // Đúng tình huống thực tế: không có tên bé/lớp/link Canva, chỉ ghi Không bù tại Ghi chú.
  bao.appendRow(['','Ms. Nhung','','','','','','','  KHÔNG   BÙ.  ']);
  bao.appendRow(['','Ms. Uyên Vi','','','','','','','Khong bu']);
  // Cách cũ vẫn được chấp nhận.
  bao.appendRow(['','Ms. Vân','L1','Không bù','','','','','']);
  // Không được nhận nhầm câu tự do có chứa cụm “không bù”.
  bao.appendRow(['','Mr. Đức Anh','','','','','','','không bù được ca này']);
  // Dòng mẫu không được tính là một báo thật của Mr. Ngọc.
  bao.appendRow(['','Mr. Ngọc','L1','Không bù','','','','','(DÒNG MẪU) Ví dụ hướng dẫn']);
  const baoTruoc = JSON.stringify(bao.rows), lichTruoc = JSON.stringify(lich.rows);
  sandbox.nhacGVBaoBu();
  const tin = STATE.fetches[STATE.fetches.length - 1].text;
  ok(!tin.includes('Ms. Nhung') && !tin.includes('Ms. Uyên Vi') && !tin.includes('Ms. Vân'), 'Không nhắc GV đã báo Không bù ở Ghi chú hoặc cách cũ tại Tên bé');
  ok(tin.includes('Mr. Đức Anh') && tin.includes('Mr. Ngọc'), 'Vẫn nhắc ghi chú tự do và dòng mẫu không phải báo thật');
  ok(tin.includes('Ghi chú') && tin.includes('Tên bé'), 'Tin nhắc hướng dẫn cách mới và cách cũ');
  eq(JSON.stringify(bao.rows), baoTruoc, 'Nhắc GV không sửa dữ liệu BAO_BU');
  eq(JSON.stringify(lich.rows), lichTruoc, 'Nhắc GV không tạo hay sửa LICH_BU');
}

console.log('\n=== T54: Một cột Ca xếp — ca tay, kiểm lỗi và chuyển K cũ an toàn ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.fetches.length = 0;
  const bao = STATE.ss.insertSheet('BAO_BU'), lich = STATE.ss.insertSheet('LICH_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp','Ghi chú','SOTW','Ca đặc biệt','GV dạy bù ưu tiên']);
  bao.appendRow(['01/12/2026','Ms. Vân','K8','Bé A','SP1','https://slide','','T6-4 | Thứ 6 | 15h30 - 17h30 | Mr. Đức Anh','Ôn Unit 5, luyện đọc trang 12','','ĐB-01 | Thứ 4 | 14h00 - 15h30 | Ms. Vân','']);
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)','Mã buổi']);
  sandbox.taoCaiDatCaDayBu(STATE.ss);
  const caTay=sandbox.kiemTraCaXepTuyChinh(' T6-4 | Thứ 6 | 15:30 - 17:30 | Mr. Đức Anh ');
  eq([caTay.ok,caTay.ca.ma,caTay.ca.thu,caTay.ca.gio,caTay.ca.gv],[true,'T6-4','Thứ 6','15:30 - 17:30','Mr. Đức Anh'],'Ca tay bốn phần dùng đúng thứ, giờ, GV dù trùng mã danh mục');
  eq(sandbox.kiemTraCaXepTuyChinh('T6-4 | Thứ 6 | 25h30 - 17h30 | Mr. Đức Anh').ok,false,'Giờ 25h30 bị báo lỗi');
  eq(sandbox.kiemTraCaXepTuyChinh('T6-4 | Thứ 6 | 17h30 - 15h30 | Mr. Đức Anh').ok,false,'Giờ kết thúc trước bắt đầu bị báo lỗi');
  sandbox.onEdit({range:bao.getRange(2,8)});
  eq(bao.getRange(2,7).getValue(),'Đã xếp tạm','Nhập Ca xếp hợp lệ chỉ xếp tạm, chưa gửi tin');
  sandbox.xepLichTam(STATE.ss, bao, lich, true);
  eq(bao.getRange(2,8).getValue(),'T6-4 | Thứ 6 | 15h30 - 17h30 | Mr. Đức Anh','Gom nhóm không ghi đè Ca xếp tự nhập');
  sandbox.chotBaoBuTaoLichTinPH();
  eq([lich.getRange(2,1).getValue(),lich.getRange(2,2).getValue(),lich.getRange(2,3).getValue(),lich.getRange(2,4).getValue()],['T6-4','Thứ 6','15h30 - 17h30','Mr. Đức Anh'],'Chốt lịch dùng đúng dữ liệu Ca xếp tự nhập');
  eq(bao.getRange(2,9).getValue(),'Ôn Unit 5, luyện đọc trang 12','Ca tay không làm mất Ghi chú GV');
  const baoCu=STATE.ss.insertSheet('BAO_CU');
  baoCu.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp','Ghi chú','SOTW','Ca đặc biệt']);
  baoCu.appendRow(['','Ms. Vân','L1','Bé cũ','SP1','','Chờ','','','','ĐB-01 | Thứ 4 | 14h00 - 15h30 | Ms. Vân']);
  const chuyen=sandbox.chuyenCaDacBietCuSangCaXep(STATE.ss,baoCu);
  eq([chuyen.chuyen,baoCu.getRange(2,8).getValue()],[1,'ĐB-01 | Thứ 4 | 14h00 - 15h30 | Ms. Vân'],'K cũ chỉ chuyển sang H khi H trống');
  eq(sandbox.chuyenCaDacBietCuSangCaXep(STATE.ss,baoCu).chuyen,0,'Chuyển dữ liệu cũ chạy lại không đổi kết quả');
}

console.log('\n=== T56: Hai ca nghiệm thu giữ đúng qua gom và chốt, không gửi Telegram ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0; STATE.fetches.length = 0;
  const bao=STATE.ss.insertSheet('BAO_BU'), lich=STATE.ss.insertSheet('LICH_BU');
  bao.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp','Ghi chú','SOTW','Ca đặc biệt','GV dạy bù ưu tiên']);
  bao.appendRow(['01/12/2026','Ms. Vân','L1','Bé Vi','SP1','link','','T6-5 | Thứ 6 | 16h30 - 18h00 | Ms. Vi','Ghi chú Vi','','']);
  bao.appendRow(['01/12/2026','Ms. Vân','L2','Bé Uyên','SP1','link','','T6-4 | Thứ 6 | 15h00 - 16h30 | Uyên Vi','Ghi chú Uyên','','']);
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)','Mã buổi']);
  sandbox.taoCaiDatCaDayBu(STATE.ss);
  sandbox.xepLichTam(STATE.ss,bao,lich,true);
  eq([bao.getRange(2,8).getValue(),bao.getRange(3,8).getValue()],['T6-5 | Thứ 6 | 16h30 - 18h00 | Ms. Vi','T6-4 | Thứ 6 | 15h00 - 16h30 | Uyên Vi'],'Gom giữ nguyên cả hai ca nghiệm thu');
  sandbox.chotBaoBuTaoLichTinPH();
  eq([lich.getRange(2,1).getValue(),lich.getRange(2,2).getValue(),lich.getRange(2,3).getValue(),lich.getRange(2,4).getValue()],['T6-5','Thứ 6','16h30 - 18h00','Ms. Vi'],'Chốt giữ đúng T6-5, giờ 16h30–18h00, Ms. Vi');
  eq([lich.getRange(3,1).getValue(),lich.getRange(3,2).getValue(),lich.getRange(3,3).getValue(),lich.getRange(3,4).getValue()],['T6-4','Thứ 6','15h00 - 16h30','Uyên Vi'],'Chốt giữ đúng T6-4, GV Uyên Vi');
  eq([lich.getRange(2,13).getValue(),lich.getRange(3,13).getValue()],['Ghi chú Vi','Ghi chú Uyên'],'Chốt không mất Ghi chú');
  sandbox.xemTruocTinGV();
  eq(STATE.fetches.length,0,'Xem trước hai ca không gửi Telegram thật');
}

console.log('\n=== T57: Thống kê tháng — lịch sống + Backup, ngày học và không đếm trùng ===');
{
  STATE.ss = new MockSS(); STATE.alerts.length = 0;
  const bk11 = STATE.ss.insertSheet('Backup tháng 12-2026');
  bk11.appendRow(['Ngày backup','Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','PH xác nhận','Đã dạy','Ngày học','Link Canva','Ghi chú','Mã buổi']);
  // Backup ngày 01/12 nhưng buổi học 30/11: chỉ thuộc tháng 11.
  bk11.appendRow(['01/12/2026','T5-1','Thứ 5','17:30-19:00','Ms. Vân','Bé Tháng 11','L1','✅ Đi được','✅ Đã học','30/11/2026','','','DB-11']);
  // Bản cũ của cùng buổi; LICH_BU bên dưới phải thắng với kết quả Vắng.
  bk11.appendRow(['05/12/2026','T6-1','Thứ 6','17h30-19h00','Ms. Vân','Bé Trùng','L1','✅ Đi được','✅ Đã học','05/12/2026','','','DB-TRUNG']);
  const lich = STATE.ss.insertSheet('LICH_BU');
  lich.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)','Mã buổi']);
  lich.appendRow(['T6-1','Thứ 6','17h30-19h00','Ms. Vân','Bé Trùng','L1','','','✅ Đi được','','','❌ Vắng','','05/12/2026','','','','DB-TRUNG']);
  // Hai bé học chung một ca: 2 lượt học nhưng 1 ca, 1.5 giờ.
  lich.appendRow(['T6-2','Thứ 6','17:30-19:00','Ms. Vân','Bé A','L1','','','✅ Đi được','','','✅ Đã học','','12/12/2026','','','','DB-A']);
  lich.appendRow(['T6-2','Thứ 6','17:30-19:00','Ms. Vân','Bé B','L1','','','✅ Đi được','','','✅ Đã học','','12/12/2026','','','','DB-B']);
  const d11 = sandbox.docDuLieuThongKeDayBu(STATE.ss, '11-2026');
  const d12 = sandbox.docDuLieuThongKeDayBu(STATE.ss, '12-2026');
  const t12 = sandbox.tongHopBaoCaoDongDayBu(d12.rows);
  eq(d11.rows.length, 1, 'Ngày học 30/11 trong tab Backup tháng 12 vẫn thuộc tháng 11');
  eq([t12.daHoc, t12.vang, t12.caTheoGV['Ms. Vân'], t12.gioTheoGV['Ms. Vân']], [3,1,2,3], 'Lịch sống thắng Backup trùng; PH Đi được vẫn tính và cảnh báo xung đột');
  eq([sandbox.tinhSoGio('17h30–19h00'), sandbox.tinhSoGio('17:30 - 19:00'), sandbox.tinhSoGio('19:00-17:30')], [1.5,1.5,null], 'Đọc cả giờ h/:, giờ kết thúc sớm được báo lỗi');
  sandbox.lamMoiThongKeTheoThang('12-2026', true);
  const tk = sheet('THỐNG KÊ').getDataRange().getValues().flat().join(' ');
  ok(tk.includes('Đang xem tháng đã chọn') && tk.includes('Backup: 1 | Lịch đang làm: 3'), 'Bảng ghi rõ chế độ và hai nguồn dữ liệu');
  sandbox.lamMoiThongKeTheoThang('01-2027', false);
  ok(String(sheet('THỐNG KÊ').getRange(1,1).getValue()).includes('01-2027') && sheet('THỐNG KÊ').getDataRange().getValues().flat().join(' ').includes('Chưa có dữ liệu tháng 01-2027'), 'Tháng trống vẫn thay đúng tiêu đề, không giữ bảng tháng cũ');
}

{
  const rows = ['A','B','C'].map((ten,i)=>({ten,lop:'L1',ngayHoc:'31/12/2026',gv:i===1?' ms.   vân ':'Ms. Vân',gio:i===1?'15:00-16:30':'15h00–16h30',ca:'CA'+i,ph:'✅ Đi được',ketQua:''}));
  rows.push({ten:'Nghỉ',ngayHoc:'31/12/2026',gv:'Ms. Vân',gio:'15h00-16h30',ph:'❌ Nghỉ'});
  const t=sandbox.tongHopBaoCaoDongDayBu(rows);
  eq([t.daHoc,t.nghi,Object.values(t.caTheoGV).reduce((a,b)=>a+b,0),Object.values(t.gioTheoGV).reduce((a,b)=>a+b,0)],[3,1,1,1.5],'Đi được tương lai đủ tính; mã ca/định dạng giờ/tên GV không cộng đôi');
  const conflict=sandbox.tongHopBaoCaoDongDayBu([{...rows[0],ketQua:'❌ Vắng'}]);
  eq(conflict.daHoc,1,'PH Đi được vẫn là cơ sở tính khi có xung đột cần đối soát');
  ok(conflict.canhBao.join(' ').includes('A') && conflict.canhBao.join(' ').includes('Vắng'),'Liệt kê đúng bé có PH/kết quả xung đột');
}

{
  const ss=new MockSS(), b=ss.insertSheet('Backup tháng 12-2026'), l=ss.insertSheet('LICH_BU');
  const h=['Ngày Backup','Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','PH xác nhận','Đã dạy','Ngày học'];
  b.appendRow(h); l.appendRow(h);
  b.appendRow(['17/12/2026','OLD','Thứ 6','15h00-16h30','Ms. Vân','Bé A','L1','✅ Đi được','','18/12/2026']);
  l.appendRow(['17/12/2026','NEW','Thứ 6','15:00-16:30','Ms. Vân','Bé A','L1','❌ Nghỉ','','18/12/2026']);
  b.appendRow(['17/12/2026','OLD','Thứ 6','15h00-16h30','Ms. Vân','Thiếu ngày','L1','✅ Đi được','','']);
  const before=JSON.stringify([b.rows,l.rows]), d=sandbox.docDuLieuThongKeDayBu(ss,'12-2026');
  eq(d.rows.length,1,'Gộp đúng buổi dù mã ca/định dạng giờ khác; lịch sống thắng');
  eq(d.rows[0].ph,'❌ Nghỉ','Bản hiện hành giữ trạng thái mới');
  ok(d.canhBao.join(' ').includes('Thiếu ngày'),'Thiếu ngày được liệt kê, không biến mất im lặng');
  eq(JSON.stringify([b.rows,l.rows]),before,'Đối soát nguồn chỉ đọc');
}
{
  eq(sandbox.tinhSoGio('lỗi 15h00-16h30 phần dư'),null,'Giờ có rác không được âm thầm chấp nhận');
  const t=sandbox.tongHopBaoCaoDongDayBu([
    {ten:'A',ngayHoc:'10/12/2026',gv:'Ms. Vân',gio:'17:30-19:00',ph:'✅ Đi được'},
    {ten:'B',ngayHoc:'10/12/2026',gv:'Ms. Vân',gio:'18:00-19:30',ph:'✅ Đi được'}]);
  eq([t.caTheoGV['Ms. Vân'],t.gioTheoGV['Ms. Vân']],[2,3],'Hai khung giao nhau giữ riêng, không tự gộp');
  ok(t.canhBao.join(' ').includes('giao giờ'),'Cảnh báo hai ca giao một phần');
}
// Approved real-workbook date representation must not fall back to backup date.
{
  eq(sandbox.ngayDayBuThanhChuoi('Thu Dec 03 2026 00:00:00 GMT+0700 (Giờ Đông Dương)'), '03/12/2026', 'Đọc Ngày học dạng JavaScript đã lưu trong Backup thật');
  const d = sandbox.docDongThongKeDayBu(['Ngày Backup','Tên bé','Ngày học'], ['17/12/2026','Bé thiếu ngày',''], 'Backup');
  eq(d, null, 'Không đoán Ngày Backup khi thiếu ngày dạy');
}

{
  const g={'Ms. Vân':{cas:[{ma:'X',ngayHoc:'18/12/2026',thu:'Thứ 6',gio:'15:00-16:30',bes:[{ten:'Bé Nghỉ',lop:'L1',ph:'❌ Nghỉ',link:'',ghiChu:''}]}]}};
  const text=sandbox.taoTinTongHopGV(g);
  ok(text.includes('Ngày Dạy | Thứ | Giờ | GV dạy | Tên bé | Lớp | PH xác nhận'),'Bản copy đủ 7 cột đúng thứ tự');
  ok(text.split('\n').some(x=>x.includes('18/12/2026 | Thứ 6 | 15:00-16:30 | Ms. Vân | Bé Nghỉ | L1 | ❌ Nghỉ')&&x.includes('Thiếu Link Canva')),'Ngày, Nghỉ và cảnh báo trên cùng dòng bé');
}
{
  function seedGui(ph) {
    STATE.ss=new MockSS();STATE.fetches.length=0;STATE.alerts.length=0;STATE.confirms.length=0;
    const b=STATE.ss.insertSheet('BAO_BU'),l=STATE.ss.insertSheet('LICH_BU');
    b.appendRow(['Ngày báo','GV báo','Lớp','Tên bé','Trình độ','Link Canva','Trạng thái','Ca xếp','Ghi chú']);
    b.appendRow(['17/12/2026','GV nguồn','L1','Bé trạng thái','SP1','https://slide','','T4-1 | Thứ 4 | 17h30 - 19h00 | Mr. Đức Anh','Ôn bài']);
    l.appendRow(['Ca','Thứ','Giờ','GV dạy','Tên bé','Lớp','Trình độ','Link Canva','PH xác nhận','Tin nhắn PH','Tin nhắn GV','Đã dạy','Ghi chú','Ngày học','Đã gửi GV lúc','Đã chốt lịch lúc','Ca xếp (chọn)','Mã buổi']);
    sandbox.taoCaiDatCaDayBu(STATE.ss);
    const ma=sandbox.layMaBuoiBao(STATE.ss,b.getRange(2,1,1,9).getValues()[0]);
    l.appendRow(['T4-1','Thứ 4','17h30 - 19h00','Mr. Đức Anh','Bé trạng thái','L1','SP1','https://slide',ph,'','','','Ôn bài','23/12/2026','','','T4-1 | Thứ 4 | 17h30 - 19h00 | Mr. Đức Anh',ma]);
    sandbox.chotLichTaoTinGV();return l;
  }
  let l=seedGui('❌ Nghỉ');sandbox.guiTinChoGV();
  eq(STATE.fetches.length,2,'Bé Nghỉ vẫn được chốt/gửi trong ngữ cảnh GV');
  ok(STATE.fetches.every(f=>f.text.includes('❌ Nghỉ')),'Chi tiết và báo cáo cuối đều ghi Nghỉ');
  sandbox.chotLichTaoTinGV();sandbox.guiTinChoGV();eq(STATE.fetches.length,2,'Chốt lại không thay đổi là no-op, không gửi trùng');
  const before=JSON.stringify(l.rows), count=STATE.fetches.length;sandbox.xemTruocTinGV();
  eq([JSON.stringify(l.rows),STATE.fetches.length],[before,count],'Xem trước không sửa lịch/không gửi');
  l=seedGui('❌ Nghỉ');l.getRange(2,17).setValue('OLD | Thứ 4 | 17h30 - 19h00 | Mr. Đức Anh');
  eq(sandbox.kiemTraLichCuoiTruocGui(STATE.ss,l).length,0,'Nghỉ không chiếm sức chứa hoặc bị chặn bởi ca đã tắt');
  l=seedGui('✅ Đi được');STATE.failFetchAt=1;sandbox.guiTinChoGV();
  eq(STATE.fetches.length,1,'Chi tiết lỗi không gửi báo cáo hoàn tất');
  eq(l.getRange(2,15).getValue(),'','Chi tiết lỗi không ghi marker thành công');
  STATE.failFetchAt=0;sandbox.guiTinChoGV();eq(STATE.fetches.length,1,'Phản hồi không chắc chắn chặn retry để tránh trùng');
  l=seedGui('✅ Đi được');STATE.failFetchAt=2;sandbox.guiTinChoGV();
  ok(!!l.getRange(2,15).getValue(),'Báo cáo cuối lỗi vẫn giữ marker chi tiết đã gửi');
  STATE.failFetchAt=0;sandbox.guiTinChoGV();eq(STATE.fetches.length,2,'Báo cáo cuối lỗi không gây gửi lại chi tiết');
}
console.log('\n============================');
console.log(`PASS: ${PASS}  FAIL: ${FAIL}`);
process.exit(FAIL > 0 ? 1 : 0);
