"""The whole loop with a coding agent: loop.py <veinboard.exe>. A stand-in agent talks to the real program
the way Claude Code does, and a stand-in reviewer uses the board's own addresses. Nothing outside a
temporary folder is touched, and no browser opens."""
import json, os, queue, re, shutil, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request
exe = os.path.abspath(sys.argv[1]); here = os.path.dirname(os.path.abspath(__file__)); samples = os.path.join(here, "..", "..", "samples")
work = tempfile.mkdtemp(prefix="vb-loop-"); root = os.path.join(work, "top3"); home = os.path.join(work, "home"); os.makedirs(os.path.join(home, ".claude"))
shutil.copytree(os.path.join(samples, "top3"), root)
env = {**os.environ, "USERPROFILE": home, "HOME": home, "VEINBOARD_NO_BROWSER": "1", "CLAUDE_PROJECT_DIR": root}
fails = []; boards = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"   <- {str(info)[:900]}")); ok or fails.append(name)
def sample(name): return json.load(open(os.path.join(samples, name + ".chart.json"), encoding="utf-8"))

class Agent:
    """An app connected through MCP. Answers arrive by call number, in any order."""
    def __init__(self, name="claude-code", cwd=work, command=None):
        self.p = subprocess.Popen(command or [exe, "mcp"], cwd=cwd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", env=env)
        self.n = 0; self.got = {}; self.notes = []; self.news = queue.Queue(); threading.Thread(target=self.read, daemon=True).start()
        self.result(self.send("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": name, "version": "1"}}))
        self.write({"jsonrpc": "2.0", "method": "notifications/initialized"})
    def read(self):
        for line in self.p.stdout: self.news.put(json.loads(line))
    def write(self, m): self.p.stdin.write(json.dumps(m) + "\n"); self.p.stdin.flush()
    def send(self, method, params): self.n += 1; self.write({"jsonrpc": "2.0", "id": self.n, "method": method, "params": params}); return self.n
    def start(self, tool, args={}): return self.send("tools/call", {"name": tool, "arguments": args, "_meta": {"progressToken": self.n + 1}})
    def result(self, i, limit=15):
        end = time.time() + limit
        while i not in self.got and time.time() < end:
            try: m = self.news.get(timeout=max(.01, end - time.time()))
            except queue.Empty: break
            if "id" in m: self.got[m["id"]] = m
            else: self.notes.append(m)
        return self.got.get(i)
    def text(self, i, limit=15):
        m = self.result(i, limit); return m and m["result"]["content"][0]["text"]
    def tool(self, name, args={}): return self.text(self.start(name, args))
    def leave(self): self.p.stdin.close(); return self.p.wait(10)

class Page:
    """What the board's page does."""
    def __init__(self, address): m = re.match(r"(http://127\.0\.0\.1:\d+)/#(\w+)$", address); self.base, self.token = m.groups()
    def call(self, path, body=None):
        r = urllib.request.Request(self.base + path, data=None if body is None else json.dumps(body).encode(), headers={"X-VeinBoard-Token": self.token, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(r, timeout=15) as f: return f.status, json.loads(f.read())
        except urllib.error.HTTPError as e: return e.code, json.loads(e.read())
    def until(self, path, ok, limit=8):
        end = time.time() + limit
        while True:
            d = self.call(path)[1]
            if ok(d) or time.time() > end: return d
            time.sleep(.1)

def place():
    d = os.path.join(home, ".veinboard", "open")
    for n in os.listdir(d) if os.path.isdir(d) else []:
        if n.endswith(".json"): return json.load(open(os.path.join(d, n)))["address"]
def pids(): # boards this test started, found by the folder that only this test has
    out = subprocess.run(["powershell", "-NoProfile", "-Command", "Get-CimInstance Win32_Process -Filter \"Name='%s'\" | %% { \"$($_.ProcessId) $($_.CommandLine)\" }" % os.path.basename(exe)], capture_output=True, text=True).stdout
    return [int(l.split()[0]) for l in out.splitlines() if os.path.basename(work) in l and "--background" in l]
try:
    run = lambda *a: subprocess.run([exe, *a], cwd=root, capture_output=True, text=True, encoding="utf-8", env=env, timeout=20)
    r = run("connect", "claude", "codex"); print("     people see:", r.stderr.strip().replace("\n", "\n       "))
    entry = json.load(open(os.path.join(root, ".mcp.json")))["mcpServers"]["veinboard"]; toml = open(os.path.join(root, ".codex", "config.toml")).read()
    check("connect sets up both", r.returncode == 0 and entry["args"] == ["mcp"] and "tool_timeout_sec = 1800" in toml and all(os.path.exists(os.path.join(root, d, "skills", "veinboard", "SKILL.md")) for d in (".claude", ".agents")), (r, entry, toml))
    try:
        import tomllib; t = tomllib.loads(toml)["mcp_servers"]["veinboard"]; check("Codex's settings are valid TOML", t["command"] == entry["command"] and t["args"][0] == "mcp", t)
    except ImportError: print("     (this Python can't read TOML)")
    a = Agent(command=[entry["command"], *entry["args"]])
    check("nothing is written before the agent uses VeinBoard", not os.path.exists(os.path.join(root, ".veinboard")))
    check("the agent finds the project it was started for", "whole: not explained yet" in a.tool("list_parts"))
    check("with no chart, asking for a review says what to do first", "Explain the whole program first" in a.tool("ask_for_review"))
    a.tool("get_part", {"part": "whole"}); t = a.tool("submit_chart", {"part": "whole", "chart": sample("whole")}); check("after the overview, the next step is the review", "ask_for_review" in t and "Saved" in t, t)

    w = a.start("ask_for_review"); end = time.time() + 12
    while not place() and time.time() < end: time.sleep(.1)
    page = Page(place()); d = page.until("/api/agent", lambda d: d["state"] == "waiting")
    check("the board opens by itself and knows who is waiting", d["state"] == "waiting" and d["name"] == "Claude Code", d)
    check("the review isn't answered early", w not in a.got)
    check("other calls work during the wait", "whole: explained" in a.tool("list_parts") and w not in a.got)
    page.call("/api/feedback", {"part": "whole", "steps": ["s2", "s3"], "text": "Say which line was wrong instead of just stopping."})
    d = page.call("/api/agent")[1]; check("feedback isn't sent before Send is pressed", d["fresh"] == 1 and d["sent"] == "" and a.text(w, 1) is None, d)
    t0 = time.time(); s, d = page.call("/api/send", {}); t = a.text(w, 5); took = time.time() - t0
    check("Send wakes the agent", s == 200 and t and "which line was wrong" in t and "answer_feedback" in t, (s, d, t)); print(f"     it took {took:.2f} s"); check("within a second or so", took < 2, took)
    fid = re.search(r"Feedback (fb-\w+)", t).group(1)
    d = page.until("/api/agent", lambda d: d["state"] == "working"); check("the board says the agent has it", d["sent"] == "taken" and d["state"] == "working" and d["fresh"] == 0, d)

    # The agent changes the code, answers, and explains again what is out of date.
    f = os.path.join(root, "main.blood"); src = open(f, encoding="utf-8").read(); open(f, "w", encoding="utf-8", newline="").write(src.replace("trim()", "trim().to_lower()", 1))
    old = page.call("/api/agent")[1]["stamp"]
    t = a.tool("answer_feedback", {"id": fid, "status": "done", "reply": "It now names the line that was wrong."}); check("the agent answers", t.startswith("Saved"), t)
    d = page.call("/api/chart?part=whole")[1]["feedback"][0]; check("the answer is under the feedback", d["state"] == "done" and d["talk"] == [{"by": "Claude Code", "text": "It now names the line that was wrong."}], d)
    check("an open page is told to look again", page.call("/api/agent")[1]["stamp"] != old)
    t = a.tool("list_parts"); check("the agent is told what is out of date", "out of date" in t and 'get_part with {"part": "whole"}' in t, t)
    a.tool("get_part", {"part": "whole"}); c = sample("whole"); c["steps"][1]["detail"] = "Now says which line was wrong"; a.tool("submit_chart", {"part": "whole", "chart": c})
    d = page.call("/api/chart?part=whole")[1]; check("the new chart is on the board", d["state"] == "fresh" and d["saved"]["by"] == "Claude Code" and d["saved"]["chart"]["steps"][1]["detail"].startswith("Now"), d["state"])

    w = a.start("ask_for_review"); page.until("/api/agent", lambda d: d["state"] == "waiting")
    s, d = page.call("/api/explain", {"part": "top3.totals"}); check("the board asks the waiting agent to explain a part", s == 200 and d["state"] == "working" and "Claude Code" in d["message"], (s, d))
    t = a.text(w, 5); check("the agent hears which part", t and "top3.totals" in t and "get_part" in t, t)
    d = page.call("/api/chart?part=top3.totals")[1]["job"]; check("the board shows that it is being done", d["state"] == "working" and d["message"] == "Claude Code is explaining this", d)
    a.tool("get_part", {"part": "top3.totals"}); a.tool("submit_chart", {"part": "top3.totals", "chart": sample("totals")})
    d = page.call("/api/chart?part=top3.totals")[1]; check("the part appears", d["saved"] and d["job"]["state"] == "done", d["job"])

    w = a.start("ask_for_review"); page.until("/api/agent", lambda d: d["state"] == "waiting")
    s, d = page.call("/api/feedback/reply", {"part": "whole", "id": fid, "text": "Also say how many lines were skipped."}); check("the reviewer can answer back", s == 200 and d["feedback"][0].get("state", "") == "", d)
    check("that counts as something new", page.call("/api/agent")[1]["fresh"] == 1)
    page.call("/api/send", {}); t = a.text(w, 5); check("the agent gets the whole talk", t and "names the line that was wrong" in t and "how many lines were skipped" in t, t)
    a.tool("answer_feedback", {"id": fid, "status": "question", "reply": "Should blank lines count?"}); d = page.call("/api/chart?part=whole")[1]["feedback"][0]; check("the agent can ask back", d["state"] == "question", d)
    a.tool("answer_feedback", {"id": fid, "status": "done", "reply": "It says how many."})

    w = a.start("ask_for_review"); page.until("/api/agent", lambda d: d["state"] == "waiting")
    a.write({"jsonrpc": "2.0", "method": "notifications/cancelled", "params": {"requestId": w, "reason": "interrupted"}}); d = page.until("/api/agent", lambda d: d["state"] == "working"); check("interrupting the agent stops the wait", d["state"] == "working", d)
    page.call("/api/feedback", {"part": "whole", "steps": ["s6"], "text": "Show the totals too."}); page.call("/api/send", {}); time.sleep(1)
    d = page.call("/api/agent")[1]; check("what is sent meanwhile is kept", d["sent"] == "sent", d)
    t = a.tool("get_feedback"); check("the agent gets it the next time it is asked", "Show the totals too" in t and "pressed Send" in t, t)
    fid = re.search(r"Feedback (fb-\w+)", t).group(1); a.tool("answer_feedback", {"id": fid, "status": "done", "reply": "It shows them."})
    w = a.start("ask_for_review"); page.until("/api/agent", lambda d: d["state"] == "waiting"); s, d = page.call("/api/send", {}); t = a.text(w, 5)
    check("nothing left to change ends the review", d["what"] == "right" and t and "looks right" in t and "call ask_for_review again" not in t, (d, t))

    # A second connection, and a second start, share the one board.
    b = Agent("codex-mcp-client", command=[exe, "mcp", "--wait", "3", root]); w = b.start("ask_for_review"); d = page.until("/api/agent", lambda d: d["name"] == "Codex"); check("Codex can take over", d["state"] == "waiting" and d["name"] == "Codex", d)
    check("one project has one board", len(pids()) == 1, pids())
    r = run("--no-open"); check("starting VeinBoard again finds the open board", r.returncode == 0 and "already open" in r.stderr, r)
    t = b.text(w, 8); check("a wait ends before the app's limit", t and "still looking" in t, t); check("Codex leaves cleanly", b.leave() == 0)
    page.call("/api/explain", {"part": "top3.ranked"}); d = page.call("/api/chart?part=top3.ranked")[1]["job"]; check("a part can be asked for while the agent is busy", d["state"] == "working" and "next" in d["message"], d)
    check("the agent leaves cleanly", a.leave() == 0); d = page.until("/api/chart?part=top3.ranked", lambda d: d["job"]["state"] == "failed", 25); check("the board notices that the agent is gone", d["job"]["state"] == "failed" and "closed" in d["job"]["message"], d["job"])
    d = page.call("/api/agent")[1]; check("and says so", d["state"] == "gone", d)
    s, d = page.call("/api/connect", {"tool": "claude"}); check("the board can connect a tool itself", s == 200 and "/veinboard" in d["text"], (s, d))
    s, d = page.call("/api/connect", {"tool": "../x"}); check("and refuses one it doesn't know", s == 422, (s, d))
    r = run("disconnect"); check("disconnect removes all of it", r.returncode == 0 and not os.path.exists(os.path.join(root, ".mcp.json")) and not os.path.exists(os.path.join(root, ".codex", "config.toml")) and not os.path.exists(os.path.join(root, ".claude", "skills", "veinboard")), r)
finally:
    for p in pids(): subprocess.run(["taskkill", "/PID", str(p), "/F"], capture_output=True)
time.sleep(.3); shutil.rmtree(work, ignore_errors=True)
print("\nALL GOOD" if not fails else f"\n{len(fails)} FAILED: {fails}"); sys.exit(bool(fails))
