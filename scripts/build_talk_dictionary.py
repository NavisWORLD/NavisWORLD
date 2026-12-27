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
from zeref_educational_screen import load_oracle, prompt_hash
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
            f"Use {w} correctly in a sentence.", f"What is {w}?",f"Use {w} in a sentence.")):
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
index = {"schema":"talk-dictionary/v1","source_sha256":hash_bytes(path.read_bytes()),
    "oracle_sha256":oracle["oracle_file_sha256"],"gate_hash_count":len(gate),
    "heldout_hash_count":len(oracle["hashes"]),"excluded":excluded,"examples":used,
    "rows":sum(map(len,shards.values())),"license":"CC-BY-SA-4.0",
    "credit":"Wiktionary contributors. Definitions and selected examples from the reviewed Zeref shelf. Original examples marked separately.",
    "license_url":"https://creativecommons.org/licenses/by-sa/4.0/","letters":{}}
for letter, data in shards.items():
    buf=compact(data)
    if len(buf)>65536:
        raise ValueError("split letter before publication")
    (folder/(letter+'.json')).write_bytes(buf)
    index['letters'][letter]={"sha256":hash_bytes(buf),"bytes":len(buf),"rows":len(data)}
(folder/'index.json').write_bytes(compact(index))
print(index['rows'],excluded,used,hash_bytes(compact(index)))
