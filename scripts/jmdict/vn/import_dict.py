"""
Nạp toàn bộ JMdict (--core-only: chỉ các từ đã chọn) + kết quả Gemini đã qua check.py vào các bảng dict_* (migration V18, V19, V20, V21).
Từ W061 trở đi chạy vn/merge_w.py trước để ghép nghĩa + câu ví dụ thành data/results/W0xx.json.

    python vn/import_dict.py                 # DB dev (MAZII_DB_URL hoặc postgresql://dev:dev@localhost:5432/nihon_mukae)
    python vn/import_dict.py --db-url ...    # DB khác

Chạy lại bao nhiêu lần cũng được (upsert): mọi từ đã chọn đều có mặt với nghĩa tiếng Anh của JMdict,
từ nào đã có kết quả Gemini thì có thêm nghĩa tiếng Việt, Hán Việt và câu ví dụ.
"""
import argparse
import glob
import json
import os
import sys

import psycopg2
from psycopg2.extras import Json, execute_values

sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from hanviet import HanViet, read_json_array  # noqa: E402
from jmdict_parse import iter_entries  # noqa: E402
from prepare import RESULTS, ROOT, SOURCES, headword, load_jlpt, pos_label, select  # noqa: E402
import config  # noqa: E402  (scripts/jmdict/config.py: DB_URL)


def load_results(prefix):
    """Gộp W001.json, W001_retry.json... thành {id hoặc chữ kanji: mục}. Kết quả sau ghi đè kết quả trước."""
    merged = {}
    for path in sorted(glob.glob(os.path.join(RESULTS, f"{prefix}*.json"))):
        # File còn trống (tạo sẵn để dán dần) hoặc chưa qua check.py thì bỏ qua
        for item in read_json_array(path):
            key = item.get("id" if prefix == "W" else "k") if isinstance(item, dict) else None
            if key is not None and ("m" in item or prefix == "K"):
                merged[key] = item
    return merged


def compose_han_viet(word, hv):
    """Hán Việt tự ghép khi mọi chữ kanji của từ chỉ có một âm trong bảng."""
    choices = hv.word_choices(word) if word else None
    if choices and all(len(c) == 1 for c in choices):
        return " ".join(c[0] for c in choices)
    return None


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--db-url", default=config.DB_URL)
    p.add_argument("--jmdict", default=os.path.join(ROOT, "JMdict_e"))
    p.add_argument("--core-only", action="store_true",
                   help="chỉ nạp các từ đã chọn (core, n2, n1, common), mặc định nạp toàn bộ JMdict")
    args = p.parse_args()

    hv = HanViet(SOURCES, RESULTS)
    words = load_results("W")
    kanji = load_results("K")
    entries = select(args.jmdict)
    if not args.core_only:
        # Phần còn lại của JMdict: chỉ có nghĩa tiếng Anh, nhóm other xếp sau khi tìm kiếm
        chosen_ids = {e["id"] for e in entries}
        jlpt = load_jlpt()
        for e in iter_entries(args.jmdict):
            if e["id"] not in chosen_ids and e["senses"]:
                e["group"] = "other"
                e["jlpt"] = jlpt.get(e["id"])
                entries.append(e)

    # Mục admin đã sửa tay (edited) giữ nguyên, mục admin đã xoá (dict_deleted) không nạp lại
    with psycopg2.connect(args.db_url) as conn, conn.cursor() as cur:
        cur.execute("SELECT id FROM dict_entries WHERE edited")
        edited = {r[0] for r in cur.fetchall()}
        cur.execute("SELECT id FROM dict_deleted")
        deleted = {r[0] for r in cur.fetchall()}
    entries = [e for e in entries if e["id"] not in deleted and e["id"] not in edited]
    words = {k: v for k, v in words.items() if k not in deleted and k not in edited}

    entry_rows, meaning_rows, example_rows = [], [], []
    for e in entries:
        ai = words.get(e["id"])
        han_viet = (ai or {}).get("hv") or compose_han_viet(e["word"], hv)
        entry_rows.append((
            e["id"], e["word"], e["reading"], headword(e), e["other_forms"], e["other_readings"],
            e["usually_kana"], pos_label(e["senses"][0]["pos"]) if e["senses"] else None,
            e["jlpt"], e["rank"], e["group"], han_viet,
            Json([s["gloss"] for s in e["senses"]]),
            json.dumps([s["gloss"] for s in e["senses"]], ensure_ascii=False, separators=(", ", ": ")),
        ))
        if ai:
            meaning_rows += [(e["id"], i, m["vi"]) for i, m in enumerate(ai["m"])]
            example_rows += [(e["id"], i, x["ja"], x["vi"], x.get("src", "ai"), x.get("sid"))
                             for i, x in enumerate(ai["ex"])]

    with psycopg2.connect(args.db_url) as conn, conn.cursor() as cur:
        execute_values(cur, """
            INSERT INTO dict_entries (id, word, reading, headword, other_forms, other_readings, usually_kana, pos,
                                      jlpt_level, freq_rank, priority_group, han_viet, gloss_en, gloss_text)
            VALUES %s
            ON CONFLICT (id) DO UPDATE SET
                word = EXCLUDED.word, reading = EXCLUDED.reading, headword = EXCLUDED.headword,
                other_forms = EXCLUDED.other_forms, other_readings = EXCLUDED.other_readings,
                usually_kana = EXCLUDED.usually_kana, pos = EXCLUDED.pos, jlpt_level = EXCLUDED.jlpt_level,
                freq_rank = EXCLUDED.freq_rank, priority_group = EXCLUDED.priority_group,
                han_viet = EXCLUDED.han_viet, gloss_en = EXCLUDED.gloss_en, gloss_text = EXCLUDED.gloss_text,
                updated_at = now()
        """, entry_rows, page_size=2000)

        # Nghĩa và ví dụ của các từ có kết quả mới: xoá bản cũ rồi chèn lại cho gọn.
        # Chỉ xoá nghĩa nguồn JMdict: nghĩa cộng đồng đã duyệt (source = community, idx từ 1000) được giữ.
        ids = sorted(words)
        if ids:
            cur.execute("DELETE FROM dict_meanings WHERE entry_id = ANY(%s) AND source = 'jmdict'", (ids,))
            cur.execute("DELETE FROM dict_examples WHERE entry_id = ANY(%s)", (ids,))
        execute_values(cur, "INSERT INTO dict_meanings (entry_id, idx, meaning) VALUES %s", meaning_rows, page_size=5000)
        execute_values(cur, "INSERT INTO dict_examples (entry_id, idx, ja, vi, source, source_id) VALUES %s",
                       example_rows, page_size=5000)

        execute_values(cur, """
            INSERT INTO dict_kanji (kanji, han_viet, meaning) VALUES %s
            ON CONFLICT (kanji) DO UPDATE SET han_viet = EXCLUDED.han_viet, meaning = EXCLUDED.meaning
        """, [(k, v["hv"], v.get("nghia")) for k, v in kanji.items()], page_size=2000)

    with_vi = sum(1 for e in entries if e["id"] in words)
    print(f"Đã nạp {len(entry_rows)} từ ({with_vi} có nghĩa tiếng Việt), {len(example_rows)} câu ví dụ, {len(kanji)} chữ kanji.")
    if edited or deleted:
        print(f"Bỏ qua {len(edited)} mục admin đã sửa và {len(deleted)} mục admin đã xoá.")


if __name__ == "__main__":
    main()
