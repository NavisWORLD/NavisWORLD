"""Build the exact named public headword directory, not unreviewed definitions."""
from collections import defaultdict
from hashlib import sha256
import ast
import json
from pathlib import Path
import re
import sys

source = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(source / "scripts"))
from zeref_educational_screen import load_oracle, prompt_hash, _gate_hashes
from zeref_self_study import _screen_literal_sources

root = Path(__file__).resolve().parents[1]
folder = root / "docs/zeref-brain/lexicon/catalog"
folder.mkdir(parents=True, exist_ok=True)
shelf = source / "evidence/zeref-dictionary-shelf"
manifest = json.loads((shelf / "manifest.json").read_text())
raw = (shelf / "whole-set-wordlist.txt").read_bytes()
digest = lambda v: sha256(v).hexdigest()
whole = manifest["whole_set"]
words = raw.decode().splitlines()
assert len(words) == len(set(words)) == whole["total"] == 38757
assert words == sorted(words) and all(re.fullmatch("[a-z][a-z'-]{1,30}", w) for w in words)
assert digest(raw) == whole["wordlist_sha256"]
oracle = load_oracle()
prompts, _, _ = _screen_literal_sources(source)
character = next(ast.literal_eval(n.value) for n in ast.parse(
    (source / 'scripts/zeref_character_check.py').read_text()).body if isinstance(n, ast.Assign)
    and any(isinstance(t, ast.Name) and t.id == 'CHARACTER_PROMPTS' for t in n.targets))
gate = _gate_hashes(list(prompts) + character)
if not gate or not prompts or not character:
    raise ValueError("missing current gate")
forbidden = gate | oracle["hashes"]
def forms(w):
    return (f"What does {w} mean?", f"Define {w}", f"Use {w} correctly in a sentence.",
            f"What is {w}?", f"What is a {w}?", f"What is an {w}?", f"Meaning of {w}", f"Use {w} in a sentence.")
# Hash-only exclusions: do not publish a plaintext list of evaluation terms.
blocked = sorted(digest(("cst-dictionary-deny/v1:"+w).encode()) for w in words
                 if any(prompt_hash(q) in forbidden for q in forms(w)))
def compact(d):
    return (json.dumps(d,sort_keys=True,ensure_ascii=False,separators=(",",":"))+"\n").encode()
def write(name,d,limit=65536):
    b=compact(d)
    if len(b)>limit: raise ValueError("catalog bound")
    (folder/name).write_bytes(b)
    return {"sha256":digest(b),"bytes":len(b)}
groups=defaultdict(list)
for w in words:groups[w[0]].append(w)
notice=("Copyright 2000-2018 by Kevin Atkinson. Permission to use, copy, modify, distribute and sell these word lists, "
        "the associated scripts, the output created from the scripts, and its documentation for any purpose is hereby granted without fee, "
        "provided that the above copyright notice appears in all copies and that both that copyright notice and this permission notice appear in supporting documentation.")
index={"schema":"cst-whole-dictionary-directory/v1","named_set":whole["name"],"source_wordlist_sha256":digest(raw),
       "indexed_headwords":len(words),"heldout_excluded":len(blocked),"oracle_sha256":oracle["oracle_file_sha256"],
       "gate_hash_count":len(gate),"gate_hash_sha256":digest(("".join(h+"\n" for h in sorted(gate))).encode()),
       "license_notice":notice,"definitions_ingested":False,
       "deny":write("deny.json",{"schema":"cst-dictionary-deny/v1","hashes":blocked}),
       "letters":{}}
for letter, group in sorted(groups.items()):
    index["letters"][letter]={**write(letter+".json",{"schema":"cst-dictionary-letter/v1","copyright":"Copyright 2000-2018 by Kevin Atkinson","words":group}),"rows":len(group)}
h=write("index.json",index,8192)["sha256"]
module=root/"docs/zeref-brain/dictionary-live.mjs"
t=module.read_text()
t,n=re.subn(r"const CATALOG = '[a-f0-9]{64}';","const CATALOG = '"+h+"';",t)
if n!=1:raise ValueError("catalog binding absent")
module.write_text(t)
rev=h[:16]
for rel,pattern in (
    ("docs/zeref-brain/talk-dictionary.mjs", r"(dictionary-live\.mjs\?v=whole1-)[a-f0-9]{16}"),
    ("docs/chat.js", r"(talk-dictionary\.mjs\?v=dictionary2-[a-f0-9]{16}-whole1)(?:-[a-f0-9]{16})?"),
    ("docs/index.html", r"(chat\.js\?v=[^\"\s]*?-whole1)(?:-[a-f0-9]{16})?"),
):
    p=root/rel
    replacement=(lambda m:m[1]+rev) if "dictionary-live" in pattern else (lambda m:m[1]+"-"+rev)
    s,n=re.subn(pattern,replacement,p.read_text())
    if n!=1:raise ValueError("catalog cache binding "+rel)
    p.write_text(s)
print(json.dumps({"indexed":len(words),"blocked":len(blocked),"letters":len(groups),"catalog_sha256":h,"source_sha256":digest(raw)}))
