-- ============================================================
-- SRRC Steel Stock (สต๊อกเหล็กโรงหล่อ) — Supabase Schema
-- ออกแบบให้รองรับการเชื่อมข้อมูลกับระบบ "สต๊อกงาน Precast" ในอนาคต
-- วิธีใช้: คัดลอกทั้งหมดไปวางใน Supabase -> SQL Editor -> Run
-- ============================================================

-- 1. ตารางรายการเหล็กหลัก (Master Items)
CREATE TABLE IF NOT EXISTS public.steel_master_items (
    item_id      TEXT PRIMARY KEY,               -- เช่น 'Ø 12_1000'
    item_code    TEXT UNIQUE NOT NULL,           -- รหัสมาตรฐานสำหรับเชื่อม Precast เช่น 'DB12-1000'
    size         TEXT NOT NULL,                  -- เช่น 'Ø 12'
    length_cm    INTEGER NOT NULL,               -- ความยาว (ซม.) เช่น 1000, 1200
    start_qty    NUMERIC(12, 2) NOT NULL DEFAULT 0, -- สต๊อกยกมา (เส้น)
    min_qty      NUMERIC(12, 2) NOT NULL DEFAULT 0, -- จุดแจ้งเตือนของใกล้หมด (เส้น)
    sort_order   INTEGER NOT NULL DEFAULT 0,
    is_active    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. ตารางประวัติรับเข้า / เบิกออก (Transactions)
CREATE TABLE IF NOT EXISTS public.steel_transactions (
    id           BIGSERIAL PRIMARY KEY,
    t_group_id   TEXT NOT NULL,                  -- เลขที่ชุดรายการ เช่น '10122026#1'
    t_date       DATE NOT NULL,                  -- วันที่บันทึก (YYYY-MM-DD)
    item_id      TEXT NOT NULL REFERENCES public.steel_master_items(item_id) ON UPDATE CASCADE,
    size         TEXT NOT NULL,
    length_cm    INTEGER NOT NULL,
    tx_type      TEXT NOT NULL CHECK (tx_type IN ('รับ', 'เบิก')),
    qty          NUMERIC(12, 2) NOT NULL CHECK (qty > 0),
    ref_no       TEXT NOT NULL DEFAULT '',       -- เลขที่ใบเบิก / รหัสชิ้นงาน Precast
    note         TEXT NOT NULL DEFAULT '',       -- หมายเหตุเพิ่มเติม
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_steel_tx_group ON public.steel_transactions (t_group_id);
CREATE INDEX IF NOT EXISTS idx_steel_tx_date  ON public.steel_transactions (t_date DESC);
CREATE INDEX IF NOT EXISTS idx_steel_tx_item  ON public.steel_transactions (item_id);
CREATE INDEX IF NOT EXISTS idx_steel_tx_ref   ON public.steel_transactions (ref_no);

-- 3. View สรุปยอดสต๊อกคงเหลือปัจจุบัน (ให้เว็บสต๊อกเหล็กและระบบ Precast ดึงใช้งานร่วมกันได้ทันที)
CREATE OR REPLACE VIEW public.steel_current_stock AS
SELECT
    m.item_id,
    m.item_code,
    m.size,
    m.length_cm,
    m.start_qty,
    COALESCE(SUM(CASE WHEN t.tx_type = 'รับ' THEN t.qty ELSE 0 END), 0) AS total_in,
    COALESCE(SUM(CASE WHEN t.tx_type = 'เบิก' THEN t.qty ELSE 0 END), 0) AS total_out,
    m.start_qty + COALESCE(SUM(CASE WHEN t.tx_type = 'รับ' THEN t.qty ELSE -t.qty END), 0) AS current_qty,
    m.min_qty,
    m.sort_order,
    m.is_active
FROM public.steel_master_items m
LEFT JOIN public.steel_transactions t ON t.item_id = m.item_id
GROUP BY m.item_id, m.item_code, m.size, m.length_cm, m.start_qty, m.min_qty, m.sort_order, m.is_active
ORDER BY m.sort_order ASC, m.item_id ASC;

-- 4. ข้อมูลเหล็กตั้งต้น 10 รายการ (ตรงตาม steel_final_v9)
INSERT INTO public.steel_master_items (item_id, item_code, size, length_cm, start_qty, sort_order) VALUES
    ('Ø 6_1000',  'RB6-1000',  'Ø 6',  1000, 0, 1),
    ('Ø 9_1000',  'RB9-1000',  'Ø 9',  1000, 0, 2),
    ('Ø 12_1000', 'DB12-1000', 'Ø 12', 1000, 0, 3),
    ('Ø 12_1200', 'DB12-1200', 'Ø 12', 1200, 0, 4),
    ('Ø 16_1000', 'DB16-1000', 'Ø 16', 1000, 0, 5),
    ('Ø 16_1200', 'DB16-1200', 'Ø 16', 1200, 0, 6),
    ('Ø 20_1000', 'DB20-1000', 'Ø 20', 1000, 0, 7),
    ('Ø 20_1200', 'DB20-1200', 'Ø 20', 1200, 0, 8),
    ('Ø 25_1000', 'DB25-1000', 'Ø 25', 1000, 0, 9),
    ('Ø 25_1200', 'DB25-1200', 'Ø 25', 1200, 0, 10)
ON CONFLICT (item_id) DO NOTHING;

-- 5. สิทธิ์การใช้งาน (Row Level Security)
-- เปิดใช้งานสำหรับแอปภายในโรงหล่อผ่าน Anon Key (ปรับเพิ่มระบบ Login ทีหลังได้)
ALTER TABLE public.steel_master_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.steel_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all on steel_master_items" ON public.steel_master_items;
CREATE POLICY "Allow all on steel_master_items"
    ON public.steel_master_items
    FOR ALL
    USING (TRUE)
    WITH CHECK (TRUE);

DROP POLICY IF EXISTS "Allow all on steel_transactions" ON public.steel_transactions;
CREATE POLICY "Allow all on steel_transactions"
    ON public.steel_transactions
    FOR ALL
    USING (TRUE)
    WITH CHECK (TRUE);
