"""Build static letter shards from a reviewed Beast Box checkout. No live scraper."""
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import re
import sys

source = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(source / "scripts"))
from zeref_dictionary_shelf import validate_entry
from zeref_educational_screen import load_oracle, prompt_hash, _gate_hashes
from zeref_self_study import _screen_literal_sources
import ast

folder = Path(__file__).resolve().parents[1] / "docs" / "zeref-brain" / "lexicon"
folder.mkdir(exist_ok=True)
path = source / "evidence/zeref-dictionary-shelf/entries.jsonl"
hash_bytes = lambda raw: hashlib.sha256(raw).hexdigest()
oracle = load_oracle()

prompts, _, _ = _screen_literal_sources(source)
character = next(ast.literal_eval(n.value) for n in ast.parse(
    (source / 'scripts/zeref_character_check.py').read_text()).body if isinstance(n, ast.Assign)
    and any(isinstance(t, ast.Name) and t.id == 'CHARACTER_PROMPTS' for t in n.targets))
gate = {prompt_hash(x) for x in list(prompts)+character}
if not gate or not character or not prompts:
    raise ValueError("missing gate")
gate = _gate_hashes(list(prompts) + character)
forbidden = gate | oracle["hashes"]
examples = {
    "caterpillar": "A green caterpillar ate the last leaf.",
    "adapt": "We adapt the design to fit smaller screens.",
    "bright": "A bright lamp lit the room.",
    "warm": "The bread was still warm from the oven.",
    "apple": "I picked a red apple from the tree.",
    "light": "Sunlight filled the room with light.",
    "garden": "We grow beans in the garden.",
    "ocean": "The ship crossed the ocean.",
    "telescope": "I used a telescope to see the moon.",
    "butterfly": "A butterfly landed on a flower.",
}
shards = defaultdict(dict)
excluded = used = 0
for raw in path.read_bytes().splitlines():
    row = json.loads(raw)
    if not validate_entry(row) or row['license'] != "CC-BY-SA-4.0" or row["source"] != "wiktionary":
        raise ValueError("unverified source")
    w = row["word"]
    if any(prompt_hash(s) in forbidden for s in (f"What does {w} mean?",f"Define {w}",
            f"Use {w} correctly in a sentence.", f"What is {w}?", f"What is a {w}?", f"What is an {w}?", f"Meaning of {w}", f"Use {w} in a sentence.")):
        excluded += 1
        continue
    if w in shards[w[0]]:
        raise ValueError("duplicate")
    example = examples.get(w) or row.get("example", "")
    if not re.search(r"(?<![a-z'-])"+re.escape(w)+r"(?![a-z'-])",example,re.I):
        example = ""
    used += bool(example)
    shards[w[0]][w] = [row['definition'], row.get('part_of_speech',''),example,
        'original' if w in examples else 'Wiktionary' if example else None, row["source_url"],hash_bytes(raw)]
def compact(data):
    return (json.dumps(data,sort_keys=True,ensure_ascii=False,separators=(',',':'))+'\n').encode()
index = {"schema":"talk-dictionary/v2","source_sha256":hash_bytes(path.read_bytes()),
    "source_rows":len(path.read_bytes().splitlines()),
    "gate_hash_sha256":hash_bytes(("".join(h+"\n" for h in sorted(gate))).encode()),
    "oracle_sha256":oracle["oracle_file_sha256"],"gate_hash_count":len(gate),
    "heldout_hash_count":len(oracle["hashes"]),"excluded":excluded,"examples":used,
    "rows":sum(map(len,shards.values())),"license":"CC-BY-SA-4.0",
    "credit":"Wiktionary contributors. Definitions and selected examples from the reviewed Zeref shelf. Original examples marked separately.",
    "license_url":"https://creativecommons.org/licenses/by-sa/4.0/","letters":{}}
LIMIT = 65536
def write_shard(name, data):
    buf = compact(data)
    if len(buf) > LIMIT:
        raise ValueError("dictionary shard exceeds byte budget")
    (folder / name).write_bytes(buf)
    return {"sha256": hash_bytes(buf), "bytes": len(buf)}

def publish_letter(letter, data):
    # Direct one-letter map while it fits; otherwise a verified bounded
    # range table points to exactly one further shard per eligible lookup.
    name = letter + ".json"
    if len(compact(data)) <= LIMIT:
        return {**write_shard(name, data), "rows": len(data)}
    parts = []
    batch = {}
    def flush():
        part_name = f"{letter}-{len(parts):03d}.json"
        parts.append({**write_shard(part_name, batch), "file": part_name,
                      "first": next(iter(batch)), "last": next(reversed(batch)),
                      "rows": len(batch)})
    for word, row in sorted(data.items()):
        batch[word] = row
        if len(compact(batch)) > LIMIT:
            del batch[word]
            if not batch:
                raise ValueError("single dictionary row exceeds byte budget")
            flush()
            batch = {word: row}
    if batch:
        flush()
    return {**write_shard(name, {"schema": "talk-dictionary-letter/v2", "parts": parts}),
            "rows": len(data), "split": True}

for letter, data in sorted(shards.items()):
    index["letters"][letter] = publish_letter(letter, data)
buf = compact(index)
if len(buf) > 8192:
    raise ValueError("dictionary index exceeds byte budget")
(folder / "index.json").write_bytes(buf)
# Rebind the client to the exact reviewed index; old cached code fails
# closed on a change, so the calling module URL is versioned as well.
module = folder.parent / "talk-dictionary.mjs"
text = module.read_text()
updated, count = re.subn(r"const INDEX = '[a-f0-9]{64}';",
                         "const INDEX = '" + hash_bytes(buf) + "';", text)
if count != 1:
    raise ValueError("dictionary client digest binding missing")
module.write_text(updated)
# Invalidate the calling module and its script on every new source
# publication, without hand-editing cache keys or weakening integrity.
rev = hash_bytes(buf)[:16]
chat = folder.parent.parent / "chat.js"
updated, count = re.subn(r"talk-dictionary\.mjs\?v=(?:focus1|dictionary2(?:-[a-f0-9]{16})?)",
                         "talk-dictionary.mjs?v=dictionary2-" + rev, chat.read_text())
if count != 1:
    raise ValueError("dictionary Talk route binding missing")
chat.write_text(updated)
profile = folder.parent.parent / "index.html"
updated, count = re.subn(r'(chat\.js\?v=[^"\s]*?-dictionary2-)[a-f0-9]{16}',
                         lambda m: m[1] + rev, profile.read_text())
if count != 1:
    raise ValueError("dictionary profile cache binding missing")
profile.write_text(updated)
print(index["rows"], excluded, used, hash_bytes(buf))
# Rebuild full directory and its deny digest from the same reviewed source.
import subprocess
subprocess.run([sys.executable, str(folder.parent.parent.parent / "scripts" / "build_whole_dictionary_catalog.py"), str(source)], check=True)
