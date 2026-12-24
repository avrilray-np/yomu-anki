-- Add optional loanword origin fields for cards and lookup history
ALTER TABLE yomu_cards ADD COLUMN origin_word TEXT NOT NULL DEFAULT '';
ALTER TABLE yomu_cards ADD COLUMN origin_lang TEXT NOT NULL DEFAULT '';

ALTER TABLE yomu_lookup_history ADD COLUMN origin_word TEXT;
ALTER TABLE yomu_lookup_history ADD COLUMN origin_lang TEXT;
