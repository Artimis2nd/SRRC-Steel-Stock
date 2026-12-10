// ============================================================
// SRRC Steel Stock — Main UI Controller
// ============================================================

(() => {
  let currentView = 'dashboard';
  let editGroupId = null;
  let sortDesc = true;
  let historyCache = [];
  let masterCache = [];

  const $ = id => document.getElementById(id);

  // --- Utilities ---
  function todayIso() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function formatThaiDate(iso) {
    if (!iso || !iso.includes('-')) return iso || '';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  function formatNum(n) {
    const num = Number(n || 0);
    return Number.isInteger(num)
      ? num.toLocaleString('th-TH')
      : num.toLocaleString('th-TH', { maximumFractionDigits: 2 });
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function updateModeBadge() {
    const mode = window.SteelDB.getMode();
    const badge = $('modeBadge');
    const text = $('modeBadgeText');
    if (mode === 'cloud') {
      badge.className = 'mode-badge mode-cloud';
      text.textContent = 'Supabase Cloud';
    } else {
      badge.className = 'mode-badge mode-local';
      text.textContent = 'Local Mode';
    }
  }

  // --- Navigation ---
  async function switchView(viewName, opts = {}) {
    currentView = viewName;
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-tab').forEach(t => {
      t.classList.toggle('active', t.dataset.view === viewName);
    });
    $(`view-${viewName}`).classList.add('active');

    if (viewName === 'dashboard') await loadDashboard();
    else if (viewName === 'entry') await loadEntryForm(opts.editGroupId || null);
    else if (viewName === 'history') await loadHistory();
    else if (viewName === 'settings') await loadSettings();
  }

  // --- 1. Dashboard ---
  async function loadDashboard() {
    const tbody = $('stockTableBody');
    try {
      const rows = await window.SteelDB.getStockSummary();
      let totalBars = 0;
      let lowCount = 0;

      tbody.innerHTML = '';
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-cell">ยังไม่มีรายการเหล็ก</td></tr>';
      } else {
        for (const r of rows) {
          totalBars += r.current_qty;
          const isNeg = r.current_qty < 0;
          const isLow = !isNeg && r.min_qty > 0 && r.current_qty <= r.min_qty;
          if (isNeg || isLow) lowCount += 1;

          const badgeClass = isNeg ? 'qty-badge neg' : isLow ? 'qty-badge low' : 'qty-badge';
          const tr = document.createElement('tr');
          tr.innerHTML = `
            <td><span class="code-pill">${escapeHtml(r.item_code)}</span></td>
            <td><strong>${escapeHtml(r.size)}</strong></td>
            <td class="num">${formatNum(r.length_cm)}</td>
            <td class="num hide-sm stat-in">+${formatNum(r.total_in)}</td>
            <td class="num hide-sm stat-out">-${formatNum(r.total_out)}</td>
            <td class="num"><span class="${badgeClass}">${formatNum(r.current_qty)}</span></td>
          `;
          tbody.appendChild(tr);
        }
      }

      $('kpiCount').textContent = formatNum(rows.length);
      $('kpiTotalBars').textContent = formatNum(totalBars);
      $('kpiLowCount').textContent = formatNum(lowCount);
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="6" class="empty-cell">โหลดข้อมูลไม่สำเร็จ: ${escapeHtml(err.message)}</td></tr>`;
    }
  }

  // --- 2. Entry / Edit Form ---
  async function loadEntryForm(groupId = null) {
    editGroupId = groupId;
    $('entryTitle').textContent = groupId ? `📝 แก้ไขรายการ ${groupId}` : '📝 บันทึก รับ/เบิก ใหม่';

    masterCache = await window.SteelDB.getMasterItems();
    const oldMap = {};
    let dateVal = todayIso();
    let refVal = '';
    let noteVal = '';

    if (groupId) {
      const oldRows = await window.SteelDB.getGroupTransactions(groupId);
      if (oldRows.length) {
        dateVal = oldRows[0].t_date;
        refVal = oldRows[0].ref_no || '';
        noteVal = oldRows[0].note || '';
        for (const r of oldRows) {
          oldMap[`${r.item_id}_${r.tx_type}`] = Number(r.qty);
        }
      }
    }

    $('entryDate').value = dateVal;
    $('entryRefNo').value = refVal;
    $('entryNote').value = noteVal;

    const tbody = $('entryTableBody');
    tbody.innerHTML = '';

    masterCache.forEach((item, idx) => {
      const inVal = oldMap[`${item.item_id}_รับ`] || 0;
      const outVal = oldMap[`${item.item_id}_เบิก`] || 0;

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>
          <strong>${escapeHtml(item.size)}</strong> (${formatNum(item.length_cm)} ซม.)
          <div><span class="code-pill">${escapeHtml(item.item_code)}</span></div>
        </td>
        <td class="num">
          <input class="entry-num input-in ${inVal > 0 ? 'in-active' : ''}"
                 type="number" inputmode="decimal" min="0" step="any"
                 data-idx="${idx}" data-item-id="${escapeHtml(item.item_id)}"
                 value="${inVal > 0 ? inVal : ''}" placeholder="0"
                 ${outVal > 0 ? 'disabled' : ''} />
        </td>
        <td class="num">
          <input class="entry-num input-out ${outVal > 0 ? 'out-active' : ''}"
                 type="number" inputmode="decimal" min="0" step="any"
                 data-idx="${idx}" data-item-id="${escapeHtml(item.item_id)}"
                 value="${outVal > 0 ? outVal : ''}" placeholder="0"
                 ${inVal > 0 ? 'disabled' : ''} />
        </td>
      `;
      tbody.appendChild(tr);

      const inEl = tr.querySelector('.input-in');
      const outEl = tr.querySelector('.input-out');

      inEl.addEventListener('input', () => {
        const v = parseFloat(inEl.value) || 0;
        inEl.classList.toggle('in-active', v > 0);
        if (v > 0) {
          outEl.value = '';
          outEl.disabled = true;
          outEl.classList.remove('out-active');
        } else {
          outEl.disabled = false;
        }
      });

      outEl.addEventListener('input', () => {
        const v = parseFloat(outEl.value) || 0;
        outEl.classList.toggle('out-active', v > 0);
        if (v > 0) {
          inEl.value = '';
          inEl.disabled = true;
          inEl.classList.remove('in-active');
        } else {
          inEl.disabled = false;
        }
      });

      // Enter key navigation (เหมือน V.9)
      inEl.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (!outEl.disabled) outEl.focus();
          else focusRowInput(idx + 1, '.input-in');
        }
      });
      outEl.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          focusRowInput(idx + 1, '.input-in');
        }
      });
    });
  }

  function focusRowInput(rowIdx, selector) {
    const el = document.querySelector(`#entryTableBody ${selector}[data-idx="${rowIdx}"]`);
    if (el && !el.disabled) {
      el.focus();
      el.select();
    }
  }

  async function handleSaveEntry(e) {
    e.preventDefault();
    const btn = $('btnSaveEntry');
    const t_date = $('entryDate').value;
    if (!t_date) return showToast('กรุณาเลือกวันที่บันทึก');

    const entries = [];
    const rows = document.querySelectorAll('#entryTableBody tr');
    rows.forEach((tr, idx) => {
      const item = masterCache[idx];
      const inEl = tr.querySelector('.input-in');
      const outEl = tr.querySelector('.input-out');
      const vi = !inEl.disabled ? parseFloat(inEl.value) || 0 : 0;
      const vo = !outEl.disabled ? parseFloat(outEl.value) || 0 : 0;
      if (vi > 0) {
        entries.push({ item_id: item.item_id, size: item.size, length_cm: item.length_cm, tx_type: 'รับ', qty: vi });
      }
      if (vo > 0) {
        entries.push({ item_id: item.item_id, size: item.size, length_cm: item.length_cm, tx_type: 'เบิก', qty: vo });
      }
    });

    if (!entries.length) {
      return showToast('กรุณากรอกจำนวนรับเข้า หรือ เบิกออก อย่างน้อย 1 รายการ');
    }

    btn.disabled = true;
    try {
      const gid = await window.SteelDB.saveTransactionGroup({
        editGroupId,
        t_date,
        ref_no: $('entryRefNo').value,
        note: $('entryNote').value,
        entries,
      });
      showToast(`บันทึกรายการ ${gid} เรียบร้อยแล้ว`);
      editGroupId = null;
      await switchView('dashboard');
    } catch (err) {
      showToast(`บันทึกไม่สำเร็จ: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  }

  // --- 3. History ---
  async function loadHistory() {
    const list = $('historyList');
    try {
      historyCache = await window.SteelDB.getHistoryGroups();
      renderHistory();
    } catch (err) {
      list.innerHTML = `<div class="card empty-cell">โหลดประวัติไม่สำเร็จ: ${escapeHtml(err.message)}</div>`;
    }
  }

  function renderHistory() {
    const list = $('historyList');
    const kw = ($('historySearch').value || '').trim().toLowerCase();

    let items = historyCache.filter(g => {
      if (!kw) return true;
      return (
        g.t_group_id.toLowerCase().includes(kw) ||
        formatThaiDate(g.t_date).includes(kw) ||
        (g.ref_no || '').toLowerCase().includes(kw) ||
        (g.note || '').toLowerCase().includes(kw)
      );
    });

    items.sort((a, b) => {
      if (a.t_date !== b.t_date) {
        return sortDesc ? (a.t_date < b.t_date ? 1 : -1) : (a.t_date > b.t_date ? 1 : -1);
      }
      return sortDesc ? b.t_group_id.localeCompare(a.t_group_id) : a.t_group_id.localeCompare(b.t_group_id);
    });

    if (!items.length) {
      list.innerHTML = '<div class="card empty-cell">ไม่พบประวัติการบันทึก</div>';
      return;
    }

    list.innerHTML = '';
    for (const g of items) {
      const card = document.createElement('div');
      card.className = 'history-card';
      card.innerHTML = `
        <div class="history-main">
          <div class="history-top">
            <span class="history-gid"># ${escapeHtml(g.t_group_id)}</span>
            <span class="history-date">📅 ${formatThaiDate(g.t_date)}</span>
            ${g.ref_no ? `<span class="ref-tag">🏷️ ${escapeHtml(g.ref_no)}</span>` : ''}
          </div>
          <div class="history-stats">
            <span>${g.item_count} รายการ</span>
            ${g.total_in > 0 ? `<span class="stat-in">รับเข้า +${formatNum(g.total_in)} เส้น</span>` : ''}
            ${g.total_out > 0 ? `<span class="stat-out">เบิกออก -${formatNum(g.total_out)} เส้น</span>` : ''}
          </div>
          ${g.note ? `<div class="history-note">หมายเหตุ: ${escapeHtml(g.note)}</div>` : ''}
        </div>
        <div class="history-actions">
          <button class="btn btn-ghost btn-edit" type="button">✏️ แก้ไข</button>
          <button class="btn btn-danger-ghost btn-del" type="button">🗑️ ลบ</button>
        </div>
      `;

      card.querySelector('.btn-edit').addEventListener('click', () => {
        switchView('entry', { editGroupId: g.t_group_id });
      });

      card.querySelector('.btn-del').addEventListener('click', async () => {
        if (!confirm(`ยืนยันการลบรายการ ${g.t_group_id} ใช่หรือไม่?`)) return;
        try {
          await window.SteelDB.deleteTransactionGroup(g.t_group_id);
          showToast(`ลบรายการ ${g.t_group_id} แล้ว`);
          await loadHistory();
        } catch (err) {
          showToast(`ลบไม่สำเร็จ: ${err.message}`);
        }
      });

      list.appendChild(card);
    }
  }

  // --- 4. Settings ---
  async function loadSettings() {
    const cfg = window.SteelDB.getConfig();
    $('sbUrl').value = cfg.url || '';
    $('sbKey').value = cfg.anonKey || '';
    $('sbStatusMsg').textContent = '';

    const tbody = $('configTableBody');
    try {
      masterCache = await window.SteelDB.getMasterItems();
      tbody.innerHTML = '';
      for (const item of masterCache) {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>
            <strong>${escapeHtml(item.size)}</strong> (${formatNum(item.length_cm)})
            <div><span class="code-pill">${escapeHtml(item.item_code)}</span></div>
          </td>
          <td class="num">
            <input class="entry-num cfg-start" type="number" inputmode="decimal" step="any"
                   data-item-id="${escapeHtml(item.item_id)}" value="${item.start_qty}" />
          </td>
          <td class="num">
            <input class="entry-num cfg-min" type="number" inputmode="decimal" min="0" step="any"
                   data-item-id="${escapeHtml(item.item_id)}" value="${item.min_qty || 0}" />
          </td>
        `;
        tbody.appendChild(tr);
      }
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="3" class="empty-cell">โหลดไม่สำเร็จ: ${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --- Event Bindings ---
  function bindEvents() {
    document.querySelectorAll('.nav-tab').forEach(tab => {
      tab.addEventListener('click', () => switchView(tab.dataset.view));
    });

    $('modeBadge').addEventListener('click', () => switchView('settings'));
    $('btnRefresh').addEventListener('click', async () => {
      await switchView(currentView, { editGroupId });
      showToast('อัปเดตข้อมูลล่าสุดแล้ว');
    });

    $('btnQuickEntry').addEventListener('click', () => switchView('entry'));
    $('btnCancelEntry').addEventListener('click', () => {
      editGroupId = null;
      switchView('dashboard');
    });
    $('btnResetEntry').addEventListener('click', () => loadEntryForm(editGroupId));
    $('entryForm').addEventListener('submit', handleSaveEntry);

    $('btnExportExcel').addEventListener('click', async () => {
      try {
        const fn = await window.SteelExcel.exportAll();
        showToast(`ส่งออกไฟล์ ${fn} เรียบร้อยแล้ว`);
      } catch (err) {
        showToast(err.message);
      }
    });

    $('historySearch').addEventListener('input', renderHistory);
    $('btnSortHistory').addEventListener('click', () => {
      sortDesc = !sortDesc;
      $('btnSortHistory').textContent = sortDesc ? 'วันที่: ใหม่ → เก่า ↕' : 'วันที่: เก่า → ใหม่ ↕';
      renderHistory();
    });

    $('btnSaveConfig').addEventListener('click', async () => {
      const btn = $('btnSaveConfig');
      btn.disabled = true;
      try {
        const updates = [];
        document.querySelectorAll('#configTableBody tr').forEach(tr => {
          const startEl = tr.querySelector('.cfg-start');
          const minEl = tr.querySelector('.cfg-min');
          if (startEl) {
            updates.push({
              item_id: startEl.dataset.itemId,
              start_qty: parseFloat(startEl.value) || 0,
              min_qty: parseFloat(minEl.value) || 0,
            });
          }
        });
        await window.SteelDB.updateMasterItems(updates);
        showToast('บันทึกสต๊อกเริ่มต้นเรียบร้อยแล้ว');
      } catch (err) {
        showToast(`บันทึกไม่สำเร็จ: ${err.message}`);
      } finally {
        btn.disabled = false;
      }
    });

    $('addItemForm').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await window.SteelDB.addMasterItem({
          size: $('newSize').value,
          length_cm: $('newLength').value,
          item_code: $('newCode').value,
          start_qty: 0,
          min_qty: 0,
        });
        $('addItemForm').reset();
        showToast('เพิ่มรายการเหล็กใหม่เรียบร้อยแล้ว');
        await loadSettings();
      } catch (err) {
        showToast(err.message);
      }
    });

    $('btnTestSb').addEventListener('click', async () => {
      const msg = $('sbStatusMsg');
      msg.className = 'status-msg';
      msg.textContent = 'กำลังทดสอบการเชื่อมต่อ...';
      try {
        await window.SteelDB.testConnection($('sbUrl').value, $('sbKey').value);
        msg.className = 'status-msg ok';
        msg.textContent = '✅ เชื่อมต่อ Supabase สำเร็จ! พบตาราง steel_master_items พร้อมใช้งาน';
      } catch (err) {
        msg.className = 'status-msg err';
        msg.textContent = `❌ ${err.message}`;
      }
    });

    $('supabaseForm').addEventListener('submit', async e => {
      e.preventDefault();
      const url = $('sbUrl').value.trim();
      const key = $('sbKey').value.trim();
      const msg = $('sbStatusMsg');
      try {
        await window.SteelDB.testConnection(url, key);
        window.SteelDB.saveConfig(url, key);
        updateModeBadge();
        msg.className = 'status-msg ok';
        msg.textContent = '✅ บันทึกและเชื่อมต่อ Supabase Cloud เรียบร้อยแล้ว';
        showToast('เปลี่ยนเป็นโหมด Supabase Cloud แล้ว');
        await loadSettings();
      } catch (err) {
        msg.className = 'status-msg err';
        msg.textContent = `❌ ${err.message}`;
      }
    });

    $('btnDisconnectSb').addEventListener('click', async () => {
      window.SteelDB.clearConfig();
      updateModeBadge();
      showToast('สลับกลับไปใช้ Local Mode แล้ว');
      await loadSettings();
    });

    $('btnBackupJson').addEventListener('click', async () => {
      try {
        const data = await window.SteelDB.exportBackupJson();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `srrc-steel-backup-${todayIso()}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
        showToast('ดาวน์โหลดไฟล์ Backup เรียบร้อยแล้ว');
      } catch (err) {
        showToast(`สำรองข้อมูลไม่สำเร็จ: ${err.message}`);
      }
    });

    $('inputRestoreJson').addEventListener('change', async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!confirm(`ยืนยันนำเข้าข้อมูล (${parsed.master_items?.length || 0} รายการเหล็ก, ${parsed.transactions?.length || 0} ประวัติ) เข้าสู่โหมดปัจจุบัน (${window.SteelDB.getMode()})?`)) {
          return;
        }
        await window.SteelDB.importBackupJson(parsed);
        showToast('นำเข้าข้อมูลเรียบร้อยแล้ว');
        await switchView('dashboard');
      } catch (err) {
        showToast(`นำเข้าไม่สำเร็จ: ${err.message}`);
      } finally {
        e.target.value = '';
      }
    });
  }

  // --- Init ---
  document.addEventListener('DOMContentLoaded', async () => {
    window.SteelDB.init();
    updateModeBadge();
    bindEvents();
    await loadDashboard();
  });
})();
