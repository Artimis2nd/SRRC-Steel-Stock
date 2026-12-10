// ============================================================
// SRRC Steel Stock — Excel Exporter (.xlsx via SheetJS)
// ส่งออกชีตยอดคงเหลือปัจจุบัน + ชีตสรุปประวัติทั้งหมด + ชีตแยกตามเลขที่ใบรายการ (เหมือน V.9)
// ============================================================

window.SteelExcel = (() => {
  function formatThaiDate(isoDate) {
    if (!isoDate || !isoDate.includes('-')) return isoDate || '';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
  }

  function sanitizeSheetName(name) {
    return String(name || 'Sheet')
      .replace(/[\\/?*[\]:]/g, '-')
      .slice(0, 31);
  }

  async function exportAll() {
    if (typeof XLSX === 'undefined') {
      throw new Error('ไม่สามารถโหลดไลบรารี Excel (SheetJS) ได้ — กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต');
    }

    const [summary, transactions] = await Promise.all([
      window.SteelDB.getStockSummary(),
      window.SteelDB.getAllTransactions(),
    ]);

    const wb = XLSX.utils.book_new();

    // 1. ชีต: ยอดคงเหลือปัจจุบัน
    const summaryRows = summary.map(r => ({
      'รหัสเหล็ก': r.item_code,
      'ขนาด': r.size,
      'ความยาว (ซม.)': r.length_cm,
      'สต๊อกยกมา (เส้น)': r.start_qty,
      'รับเข้าสะสม (เส้น)': r.total_in,
      'เบิกออกสะสม (เส้น)': r.total_out,
      'คงเหลือปัจจุบัน (เส้น)': r.current_qty,
    }));
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    wsSummary['!cols'] = [
      { wch: 14 }, { wch: 10 }, { wch: 14 },
      { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 20 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'ยอดคงเหลือปัจจุบัน');

    // 2. ชีต: ประวัติรวมทั้งหมด (สะดวกสำหรับนำไป Pivot หรือดึงเข้า Precast)
    const allTxRows = [...transactions]
      .sort((a, b) => (a.t_date > b.t_date ? 1 : a.t_date < b.t_date ? -1 : (a.id || 0) - (b.id || 0)))
      .map(t => ({
        'เลขที่รายการ': t.t_group_id,
        'วันที่': formatThaiDate(t.t_date),
        'รหัส/ใบเบิก Precast': t.ref_no || '',
        'ขนาด': t.size,
        'ความยาว (ซม.)': t.length_cm,
        'ประเภท': t.tx_type,
        'จำนวน (เส้น)': Number(t.qty),
        'หมายเหตุ': t.note || '',
      }));
    const wsAll = XLSX.utils.json_to_sheet(allTxRows.length ? allTxRows : [{ 'หมายเหตุ': 'ยังไม่มีประวัติการรับ/เบิก' }]);
    wsAll['!cols'] = [
      { wch: 16 }, { wch: 12 }, { wch: 22 }, { wch: 10 },
      { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 26 },
    ];
    XLSX.utils.book_append_sheet(wb, wsAll, 'ประวัติรวมทั้งหมด');

    // 3. ชีตแยกตามเลขที่รายการ (คงโครงสร้างเหมือน steel_final_v9)
    const grouped = new Map();
    for (const t of [...transactions].reverse()) {
      if (!grouped.has(t.t_group_id)) grouped.set(t.t_group_id, []);
      grouped.get(t.t_group_id).push(t);
    }

    const usedNames = new Set(['ยอดคงเหลือปัจจุบัน', 'ประวัติรวมทั้งหมด']);
    for (const [gid, rows] of grouped.entries()) {
      let sn = sanitizeSheetName(gid);
      let idx = 1;
      while (usedNames.has(sn)) {
        sn = sanitizeSheetName(`${gid}_${idx++}`);
      }
      usedNames.add(sn);

      const sheetRows = rows.map(t => ({
        'วันที่': formatThaiDate(t.t_date),
        'ใบเบิก/งาน Precast': t.ref_no || '',
        'ขนาด': t.size,
        'ความยาว (ซม.)': t.length_cm,
        'ประเภท': t.tx_type,
        'จำนวน (เส้น)': Number(t.qty),
        'หมายเหตุ': t.note || '',
      }));
      const ws = XLSX.utils.json_to_sheet(sheetRows);
      ws['!cols'] = [
        { wch: 12 }, { wch: 20 }, { wch: 10 },
        { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 24 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, sn);
    }

    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const filename = `Steel_Report_${pad(now.getDate())}${pad(now.getMonth() + 1)}${now.getFullYear()}_${pad(now.getHours())}${pad(now.getMinutes())}.xlsx`;
    XLSX.writeFile(wb, filename);
    return filename;
  }

  return { exportAll };
})();
