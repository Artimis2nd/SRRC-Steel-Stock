// ============================================================
// SRRC Steel Stock — Data Layer (Supabase Cloud + Local Mode)
// ============================================================

const DEFAULT_MASTER_ITEMS = [
  { item_id: 'Ø 6_1000',  item_code: 'RB6-1000',  size: 'Ø 6',  length_cm: 1000, start_qty: 0, min_qty: 0, sort_order: 1,  is_active: true },
  { item_id: 'Ø 9_1000',  item_code: 'RB9-1000',  size: 'Ø 9',  length_cm: 1000, start_qty: 0, min_qty: 0, sort_order: 2,  is_active: true },
  { item_id: 'Ø 12_1000', item_code: 'DB12-1000', size: 'Ø 12', length_cm: 1000, start_qty: 0, min_qty: 0, sort_order: 3,  is_active: true },
  { item_id: 'Ø 12_1200', item_code: 'DB12-1200', size: 'Ø 12', length_cm: 1200, start_qty: 0, min_qty: 0, sort_order: 4,  is_active: true },
  { item_id: 'Ø 16_1000', item_code: 'DB16-1000', size: 'Ø 16', length_cm: 1000, start_qty: 0, min_qty: 0, sort_order: 5,  is_active: true },
  { item_id: 'Ø 16_1200', item_code: 'DB16-1200', size: 'Ø 16', length_cm: 1200, start_qty: 0, min_qty: 0, sort_order: 6,  is_active: true },
  { item_id: 'Ø 20_1000', item_code: 'DB20-1000', size: 'Ø 20', length_cm: 1000, start_qty: 0, min_qty: 0, sort_order: 7,  is_active: true },
  { item_id: 'Ø 20_1200', item_code: 'DB20-1200', size: 'Ø 20', length_cm: 1200, start_qty: 0, min_qty: 0, sort_order: 8,  is_active: true },
  { item_id: 'Ø 25_1000', item_code: 'DB25-1000', size: 'Ø 25', length_cm: 1000, start_qty: 0, min_qty: 0, sort_order: 9,  is_active: true },
  { item_id: 'Ø 25_1200', item_code: 'DB25-1200', size: 'Ø 25', length_cm: 1200, start_qty: 0, min_qty: 0, sort_order: 10, is_active: true },
];

const LS_KEYS = {
  CONFIG: 'srrc_steel_sb_config',
  MASTER: 'srrc_steel_local_master',
  TX:     'srrc_steel_local_tx',
};

window.SteelDB = (() => {
  let sbClient = null;
  let mode = 'local'; // 'cloud' | 'local'

  function getConfig() {
    if (window.SRRC_STEEL_CONFIG && window.SRRC_STEEL_CONFIG.url && window.SRRC_STEEL_CONFIG.anonKey) {
      return {
        url: window.SRRC_STEEL_CONFIG.url.trim(),
        anonKey: window.SRRC_STEEL_CONFIG.anonKey.trim(),
        fromFile: true,
      };
    }
    try {
      const raw = localStorage.getItem(LS_KEYS.CONFIG);
      if (!raw) return { url: '', anonKey: '', fromFile: false };
      const parsed = JSON.parse(raw);
      return {
        url: (parsed.url || '').trim(),
        anonKey: (parsed.anonKey || '').trim(),
        fromFile: false,
      };
    } catch {
      return { url: '', anonKey: '', fromFile: false };
    }
  }

  function init() {
    ensureLocalSeed();
    const cfg = getConfig();
    if (cfg.url && cfg.anonKey && window.supabase && typeof window.supabase.createClient === 'function') {
      try {
        sbClient = window.supabase.createClient(cfg.url, cfg.anonKey);
        mode = 'cloud';
      } catch (err) {
        console.error('Supabase init error:', err);
        sbClient = null;
        mode = 'local';
      }
    } else {
      sbClient = null;
      mode = 'local';
    }
    return mode;
  }

  function getMode() {
    return mode;
  }

  function saveConfig(url, anonKey) {
    localStorage.setItem(LS_KEYS.CONFIG, JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() }));
    return init();
  }

  function clearConfig() {
    localStorage.removeItem(LS_KEYS.CONFIG);
    return init();
  }

  async function testConnection(url, anonKey) {
    if (!url || !anonKey) throw new Error('กรุณากรอก Supabase URL และ Anon Key ให้ครบ');
    if (!window.supabase) throw new Error('โหลดไลบรารี Supabase ไม่สำเร็จ (ตรวจสอบอินเทอร์เน็ต)');
    const testClient = window.supabase.createClient(url.trim(), anonKey.trim());
    const { data, error } = await testClient.from('steel_master_items').select('item_id').limit(1);
    if (error) throw new Error(error.message || 'เชื่อมต่อไม่สำเร็จ (ตรวจสอบว่ารัน schema.sql แล้ว)');
    return { ok: true, count: (data || []).length };
  }

  // --- LocalStorage helpers ---
  function ensureLocalSeed() {
    if (!localStorage.getItem(LS_KEYS.MASTER)) {
      localStorage.setItem(LS_KEYS.MASTER, JSON.stringify(DEFAULT_MASTER_ITEMS));
    }
    if (!localStorage.getItem(LS_KEYS.TX)) {
      localStorage.setItem(LS_KEYS.TX, JSON.stringify([]));
    }
  }

  function readLocalMaster() {
    ensureLocalSeed();
    return JSON.parse(localStorage.getItem(LS_KEYS.MASTER) || '[]')
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  }

  function writeLocalMaster(items) {
    localStorage.setItem(LS_KEYS.MASTER, JSON.stringify(items));
  }

  function readLocalTx() {
    ensureLocalSeed();
    return JSON.parse(localStorage.getItem(LS_KEYS.TX) || '[]');
  }

  function writeLocalTx(txs) {
    localStorage.setItem(LS_KEYS.TX, JSON.stringify(txs));
  }

  // --- Core CRUD ---
  async function getMasterItems() {
    if (mode === 'cloud') {
      const { data, error } = await sbClient
        .from('steel_master_items')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return data || [];
    }
    return readLocalMaster().filter(x => x.is_active !== false);
  }

  async function getStockSummary() {
    if (mode === 'cloud') {
      const { data, error } = await sbClient
        .from('steel_current_stock')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });
      if (error) throw error;
      return (data || []).map(r => ({
        ...r,
        start_qty: Number(r.start_qty || 0),
        total_in: Number(r.total_in || 0),
        total_out: Number(r.total_out || 0),
        current_qty: Number(r.current_qty || 0),
        min_qty: Number(r.min_qty || 0),
      }));
    }

    const masters = readLocalMaster().filter(x => x.is_active !== false);
    const txs = readLocalTx();
    return masters.map(m => {
      let total_in = 0;
      let total_out = 0;
      for (const t of txs) {
        if (t.item_id === m.item_id) {
          if (t.tx_type === 'รับ') total_in += Number(t.qty || 0);
          else if (t.tx_type === 'เบิก') total_out += Number(t.qty || 0);
        }
      }
      const start_qty = Number(m.start_qty || 0);
      return {
        ...m,
        start_qty,
        total_in,
        total_out,
        current_qty: start_qty + total_in - total_out,
        min_qty: Number(m.min_qty || 0),
      };
    });
  }

  async function getAllTransactions() {
    if (mode === 'cloud') {
      const { data, error } = await sbClient
        .from('steel_transactions')
        .select('*')
        .order('t_date', { ascending: false })
        .order('id', { ascending: false });
      if (error) throw error;
      return data || [];
    }
    return readLocalTx().sort((a, b) => {
      if (a.t_date !== b.t_date) return a.t_date < b.t_date ? 1 : -1;
      return (b.id || 0) - (a.id || 0);
    });
  }

  async function getHistoryGroups() {
    const txs = await getAllTransactions();
    const map = new Map();
    for (const t of txs) {
      if (!map.has(t.t_group_id)) {
        map.set(t.t_group_id, {
          t_group_id: t.t_group_id,
          t_date: t.t_date,
          ref_no: t.ref_no || '',
          note: t.note || '',
          item_count: 0,
          total_in: 0,
          total_out: 0,
        });
      }
      const g = map.get(t.t_group_id);
      g.item_count += 1;
      if (t.tx_type === 'รับ') g.total_in += Number(t.qty || 0);
      else g.total_out += Number(t.qty || 0);
      if (!g.ref_no && t.ref_no) g.ref_no = t.ref_no;
      if (!g.note && t.note) g.note = t.note;
    }
    return Array.from(map.values());
  }

  async function getGroupTransactions(groupId) {
    if (mode === 'cloud') {
      const { data, error } = await sbClient
        .from('steel_transactions')
        .select('*')
        .eq('t_group_id', groupId)
        .order('id', { ascending: true });
      if (error) throw error;
      return data || [];
    }
    return readLocalTx().filter(t => t.t_group_id === groupId);
  }

  function formatGroupBaseDate(isoDate) {
    // '2026-12-10' -> '10122026'
    const [y, m, d] = isoDate.split('-');
    return `${d}${m}${y}`;
  }

  async function generateNextGroupId(isoDate) {
    const base = formatGroupBaseDate(isoDate);
    let existingGroups = [];
    if (mode === 'cloud') {
      const { data, error } = await sbClient
        .from('steel_transactions')
        .select('t_group_id')
        .eq('t_date', isoDate);
      if (error) throw error;
      existingGroups = [...new Set((data || []).map(r => r.t_group_id))];
    } else {
      existingGroups = [...new Set(readLocalTx().filter(t => t.t_date === isoDate).map(t => t.t_group_id))];
    }
    let maxSeq = 0;
    for (const gid of existingGroups) {
      const parts = gid.split('#');
      if (parts.length === 2) {
        const n = parseInt(parts[1], 10);
        if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
      }
    }
    return `${base}#${maxSeq + 1}`;
  }

  async function saveTransactionGroup({ editGroupId, t_date, ref_no, note, entries }) {
    if (!entries || entries.length === 0) {
      throw new Error('กรุณากรอกจำนวนรับเข้า หรือ เบิกออก อย่างน้อย 1 รายการ');
    }
    const cleanRef = (ref_no || '').trim();
    const cleanNote = (note || '').trim();

    let groupId = editGroupId;
    if (editGroupId) {
      // ถ้าแก้ไขแล้วเปลี่ยนวันที่ ให้สร้างเลขที่ใหม่ตามวันที่ใหม่
      const oldRows = await getGroupTransactions(editGroupId);
      const oldDate = oldRows[0]?.t_date;
      await deleteTransactionGroup(editGroupId);
      if (oldDate && oldDate !== t_date) {
        groupId = await generateNextGroupId(t_date);
      }
    } else {
      groupId = await generateNextGroupId(t_date);
    }

    const rowsToInsert = entries.map(e => ({
      t_group_id: groupId,
      t_date,
      item_id: e.item_id,
      size: e.size,
      length_cm: Number(e.length_cm),
      tx_type: e.tx_type,
      qty: Number(e.qty),
      ref_no: cleanRef,
      note: cleanNote,
    }));

    if (mode === 'cloud') {
      const { error } = await sbClient.from('steel_transactions').insert(rowsToInsert);
      if (error) throw error;
    } else {
      const txs = readLocalTx();
      let nextId = txs.reduce((max, t) => Math.max(max, Number(t.id || 0)), 0) + 1;
      for (const r of rowsToInsert) {
        txs.push({ id: nextId++, ...r, created_at: new Date().toISOString() });
      }
      writeLocalTx(txs);
    }
    return groupId;
  }

  async function deleteTransactionGroup(groupId) {
    if (mode === 'cloud') {
      const { error } = await sbClient
        .from('steel_transactions')
        .delete()
        .eq('t_group_id', groupId);
      if (error) throw error;
    } else {
      const txs = readLocalTx().filter(t => t.t_group_id !== groupId);
      writeLocalTx(txs);
    }
  }

  async function updateMasterItems(updates) {
    // updates: [{ item_id, start_qty, min_qty }]
    if (mode === 'cloud') {
      for (const u of updates) {
        const { error } = await sbClient
          .from('steel_master_items')
          .update({
            start_qty: Number(u.start_qty || 0),
            min_qty: Number(u.min_qty || 0),
            updated_at: new Date().toISOString(),
          })
          .eq('item_id', u.item_id);
        if (error) throw error;
      }
    } else {
      const masters = readLocalMaster();
      const map = new Map(updates.map(u => [u.item_id, u]));
      for (const m of masters) {
        const u = map.get(m.item_id);
        if (u) {
          m.start_qty = Number(u.start_qty || 0);
          m.min_qty = Number(u.min_qty || 0);
        }
      }
      writeLocalMaster(masters);
    }
  }

  async function addMasterItem({ size, length_cm, item_code, start_qty, min_qty }) {
    const cleanSize = size.trim();
    const len = parseInt(length_cm, 10);
    if (!cleanSize || Number.isNaN(len) || len <= 0) {
      throw new Error('กรุณากรอกขนาดและความยาวให้ถูกต้อง');
    }
    const item_id = `${cleanSize}_${len}`;
    const code = (item_code || `${cleanSize.replace(/[^a-zA-Z0-9]/g, '')}-${len}`).trim().toUpperCase();
    const masters = await getMasterItems();
    const maxOrder = masters.reduce((mx, m) => Math.max(mx, Number(m.sort_order || 0)), 0);

    const newItem = {
      item_id,
      item_code: code,
      size: cleanSize,
      length_cm: len,
      start_qty: Number(start_qty || 0),
      min_qty: Number(min_qty || 0),
      sort_order: maxOrder + 1,
      is_active: true,
    };

    if (mode === 'cloud') {
      const { error } = await sbClient.from('steel_master_items').insert([newItem]);
      if (error) throw error;
    } else {
      const all = readLocalMaster();
      if (all.some(x => x.item_id === item_id)) {
        throw new Error(`มีรายการ ${item_id} อยู่แล้ว`);
      }
      all.push(newItem);
      writeLocalMaster(all);
    }
    return newItem;
  }

  async function exportBackupJson() {
    const [master_items, transactions] = await Promise.all([
      getMasterItems(),
      getAllTransactions(),
    ]);
    return {
      app: 'SRRC-Steel-Stock',
      version: '1.0',
      exported_at: new Date().toISOString(),
      mode,
      master_items,
      transactions,
    };
  }

  async function importBackupJson(payload) {
    if (!payload || !Array.isArray(payload.master_items) || !Array.isArray(payload.transactions)) {
      throw new Error('รูปแบบไฟล์ Backup ไม่ถูกต้อง');
    }
    if (mode === 'cloud') {
      const { error: mErr } = await sbClient
        .from('steel_master_items')
        .upsert(payload.master_items, { onConflict: 'item_id' });
      if (mErr) throw mErr;

      if (payload.transactions.length > 0) {
        const cleanTx = payload.transactions.map(({ id, created_at, ...rest }) => rest);
        // ลบเฉพาะ group ที่ซ้ำก่อนนำเข้าเพื่อกันข้อมูลเบิ้ล
        const gids = [...new Set(cleanTx.map(t => t.t_group_id))];
        for (const gid of gids) {
          await sbClient.from('steel_transactions').delete().eq('t_group_id', gid);
        }
        const { error: tErr } = await sbClient.from('steel_transactions').insert(cleanTx);
        if (tErr) throw tErr;
      }
    } else {
      writeLocalMaster(payload.master_items);
      writeLocalTx(payload.transactions);
    }
  }

  return {
    init,
    getMode,
    getConfig,
    saveConfig,
    clearConfig,
    testConnection,
    getMasterItems,
    getStockSummary,
    getAllTransactions,
    getHistoryGroups,
    getGroupTransactions,
    saveTransactionGroup,
    deleteTransactionGroup,
    updateMasterItems,
    addMasterItem,
    exportBackupJson,
    importBackupJson,
  };
})();
