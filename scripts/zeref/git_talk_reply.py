#!/usr/bin/env python3
"""GitHub Actions hosted Zeref chat. No external inference service or browser model."""
from __future__ import annotations
import hashlib, json, os, re, sys, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import zeref_common as z

MARK = "<!-- zeref-git-reply v1 "
TITLE_PREFIX = "[zeref]"
LABEL = "talk-to-zeref"
MAX_CHARS = 1000
MAX_BYTES = 1200
COOLDOWN_SECONDS = 90
HOURLY_CAP = 40
MAX_HISTORY_TURNS = 3
IDENTITY = ("You are Zeref, a young digital creature from The Beast Box. "
            "You are a language model still learning. Speak simply and kindly. "
            "Be honest when unsure. Do not claim to be conscious or to be Caleb. "
            "A visitor conversation is not training and does not change your checkpoint.")

def visitor_text(raw: str | None) -> str:
    text = (raw or "").replace("\r\n", "\n")
    for heading in ("### Your message", "### What do you want to say to Zeref?"):
        if heading in text:
            text = text.split(heading, 1)[1]
            text = re.split(r"\n### ", text, maxsplit=1)[0]
            break
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S).strip()
    return "" if text == "_No response_" else text

def parse_meta(body: str) -> dict | None:
    match = re.search(r"<!-- zeref-git-reply v1 (\{.*?\}) -->", body or "")
    if not match: return None
    try:
        value = json.loads(match.group(1))
        return value if isinstance(value, dict) else None
    except (ValueError, TypeError): return None

def fence(text: str) -> str:
    longest = run = 0
    for char in text:
        run = run + 1 if char == chr(96) else 0
        longest = max(longest, run)
    marker = chr(96) * max(3, longest + 1)
    return f"{marker}text\n{text}\n{marker}"

def api(method: str, path: str, token: str, payload=None):
    url = path if path.startswith("https://") else "https://api.github.com" + path
    headers = {"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json",
               "X-GitHub-Api-Version":"2022-11-28","User-Agent":"NavisWORLD-GitHub-Zeref-Runner/1"}
    data = None
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"
    try:
        with urllib.request.urlopen(urllib.request.Request(url,data=data,method=method,headers=headers),timeout=30) as response:
            raw=response.read(2_000_000)
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"GitHub API HTTP {error.code}") from error

def issue_comments(repo: str, number: int, token: str) -> list[dict]:
    return api("GET",f"/repos/{repo}/issues/{number}/comments?per_page=100",token)

def recent_door_comments(repo: str, token: str) -> list[dict]:
    since=(datetime.now(timezone.utc)-timedelta(hours=1)).isoformat().replace("+00:00","Z")
    query=urllib.parse.urlencode({"since":since,"per_page":100})
    return api("GET",f"/repos/{repo}/issues/comments?{query}",token)

def prompt_for(engine, history: list[tuple[str,str]], current: str, max_new: int=48) -> str:
    turns=list(history[-MAX_HISTORY_TURNS:])
    while True:
        parts=[IDENTITY]
        for user_text,answer in turns:
            parts.extend(("user: "+user_text,"assistant: "+answer))
        parts.extend(("user: "+current,"assistant:"))
        prompt="\n".join(parts)
        if len(engine.tokenizer.encode(prompt,add_bos=True))+max_new<=engine.model.config.max_seq_len:
            return prompt
        if turns:
            turns.pop(0)
            continue
        prefix=IDENTITY+"\nuser: "
        prefix_ids=engine.tokenizer.encode(prefix,add_bos=True)
        budget=max(1,engine.model.config.max_seq_len-max_new-len(prefix_ids)-2)
        current_ids=engine.tokenizer.encode(current,add_bos=False)
        current=engine.tokenizer.decode(current_ids[-budget:])
        return prefix+current+"\nassistant:"

def history_from_comments(issue: dict, comments: list[dict], login: str, source_id: str) -> list[tuple[str,str]]:
    history=[]
    initial=visitor_text(issue.get("body"))
    if initial: history.append((initial,""))
    for comment in comments:
        if str(comment.get("id")) == str(source_id):
            continue
        author=(comment.get("user") or {}).get("login")
        body=comment.get("body") or ""
        meta=parse_meta(body)
        if author.endswith("[bot]") and meta and meta.get("kind")=="reply" and meta.get("for")==login:
            if history and not history[-1][1]: history[-1]=(history[-1][0],str(meta.get("reply") or ""))
            continue
        if author==login and MARK not in body:
            text=visitor_text(body)
            if text: history.append((text,""))
    return [(q,a) for q,a in history if q and a][-MAX_HISTORY_TURNS:]

def post_reply(repo: str, number: int, token: str, login: str, source_id: str,
               reply: str, step: int, checkpoint_sha: str) -> None:
    metadata={"kind":"reply","for":login,"source_id":str(source_id),
              "at":datetime.now(timezone.utc).isoformat().replace("+00:00","Z"),
              "provider":"github-actions-native-rawrphos","step":step,
              "checkpoint_sha256":checkpoint_sha,"training_eligible":False,"reply":reply}
    meta=json.dumps(metadata,ensure_ascii=False).replace("--","\\u002d\\u002d")
    body=(f"{MARK}{meta} -->\n**Zeref** (approved checkpoint step {step}) replied to @{login}:\n\n"
          f"{fence(reply)}\n\n<sub>Computed on a GitHub Actions runner using the SHA-verified RAWRPHOS checkpoint. "
          "This public conversation is saved in this issue, is not training eligible, and does not "
          "modify his checkpoint. Replies are unedited. Not a claim of awareness.</sub>")
    api("POST",f"/repos/{repo}/issues/{number}/comments",token,{"body":body})

def handle_event(event: dict,event_name: str,repo: str,token: str,engine) -> str:
    issue=event.get("issue") or {}
    actor=(event.get("comment") or {}).get("user") if event_name=="issue_comment" else issue.get("user")
    actor=actor or {}
    login=actor.get("login") or ""
    labels={item.get("name") if isinstance(item,dict) else str(item) for item in issue.get("labels") or []}
    if issue.get("pull_request") or issue.get("state")!="open": return "skip: not an open issue"
    if not (str(issue.get("title") or "").lower().startswith(TITLE_PREFIX) or LABEL in labels): return "skip: not a Zeref issue"
    if actor.get("type")=="Bot" or login.endswith("[bot]"): return "skip: bot"
    if login!=(issue.get("user") or {}).get("login"): return "skip: only the issue author can use this thread"
    raw=(event.get("comment") or {}).get("body") if event_name=="issue_comment" else issue.get("body")
    message=visitor_text(raw)
    if not message: return "skip: empty message"
    if len(message)>MAX_CHARS or len(message.encode("utf-8"))>MAX_BYTES: return "skip: message exceeds the public door limit"
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]",message): return "skip: control characters"
    source_id=(event.get("comment") or {}).get("id") if event_name=="issue_comment" else issue.get("id")
    comments=issue_comments(repo,int(issue["number"]),token)
    if any((comment.get("user") or {}).get("login","").endswith("[bot]") and
           (meta:=parse_meta(comment.get("body") or "")) and str(meta.get("source_id"))==str(source_id)
           for comment in comments): return "skip: this event already received a reply"
    recent=recent_door_comments(repo,token)
    replies=[meta for comment in recent if (meta:=parse_meta(comment.get("body") or "")) and meta.get("kind")=="reply"]
    if len(replies)>=HOURLY_CAP: return "skip: hourly public chat cap reached"
    cutoff=datetime.now(timezone.utc)-timedelta(seconds=COOLDOWN_SECONDS)
    for meta in replies:
        if meta.get("for")==login:
            try:
                at=datetime.fromisoformat(str(meta.get("at")).replace("Z","+00:00"))
                if at>=cutoff: return "skip: visitor cooldown"
            except (ValueError,TypeError): pass
    history=history_from_comments(issue,comments,login,str(source_id))
    prompt=prompt_for(engine,history,message)
    seed=int.from_bytes(hashlib.sha256(str(source_id).encode()).digest()[:8],"big")%(2**63)
    reply=engine.complete(prompt,max_tokens=48,temperature=0.65,seed=seed).strip()
    if not reply: raise RuntimeError("native inference returned an empty reply")
    for prefix in ("\nuser:","\nassistant:"):
        if prefix in reply: reply=reply.split(prefix,1)[0].strip()
    if not reply: raise RuntimeError("native inference returned no usable reply")
    post_reply(repo,int(issue["number"]),token,login,source_id,reply,
               int(engine.metadata["training_steps"]),str(engine.metadata["checkpoint_sha256"]))
    return "posted one native Zeref reply"

def main() -> None:
    token=os.environ.get("GITHUB_TOKEN")
    event_path=os.environ.get("GITHUB_EVENT_PATH")
    checkpoint=os.environ.get("ZEREF_CHECKPOINT")
    expected_sha=os.environ.get("ZEREF_CHECKPOINT_SHA256")
    if not all((token,event_path,checkpoint,expected_sha)):
        raise SystemExit("missing GitHub token, event path, or verified checkpoint")
    from rawrphos.inference.engine import Engine
    engine=Engine(checkpoint,max_new_tokens=64,threads=2,expected_sha256=expected_sha)
    event=json.loads(Path(event_path).read_text(encoding="utf-8"))
    repo=os.environ.get("GITHUB_REPOSITORY",z.PROFILE_REPO)
    print(handle_event(event,os.environ.get("GITHUB_EVENT_NAME",""),repo,token,engine))
    print(json.dumps({"model_id":"rawrphos-native","training_steps":engine.metadata.get("training_steps"),
                      "checkpoint_sha256":engine.metadata.get("checkpoint_sha256"),
                      "load_seconds":engine.load_seconds,"guest_training_eligible":False},sort_keys=True))

if __name__=="__main__": main()
