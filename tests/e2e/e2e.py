"""End-to-end: e2e.py <veinboard.exe>. Uses a copy of samples/top3 and a throwaway home folder."""
import http.client, http.server, json, os, re, shutil, subprocess, sys, tempfile, threading, time, urllib.request, urllib.error
exe = os.path.abspath(sys.argv[1]); here = os.path.dirname(os.path.abspath(__file__)); fake = os.path.join(here, "fake_ai.py"); samples = os.path.join(here, "..", "..", "samples")
work = tempfile.mkdtemp(prefix="bb-e2e-"); root = os.path.join(work, "top3"); home = os.path.join(work, "home"); os.makedirs(home)
shutil.copytree(os.path.join(samples, "top3"), root)
env = {**os.environ, "USERPROFILE": home, "HOME": home, "VEINBOARD_NO_BROWSER": "1"}; env.pop("VEINBOARD_KEY", None)
fails = []
def check(name, ok, info=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f"   <- {str(info)[:600]}")); ok or fails.append(name)
def reset():
    f = os.path.join(here, "calls.txt"); os.path.exists(f) and os.remove(f)
class Board:
    def __init__(self, port):
        self.p = subprocess.Popen([exe, root, "--no-open", "--port", str(port)], stderr=subprocess.PIPE, text=True, encoding="utf-8", env=env)
        line = self.p.stderr.readline(); m = re.search(r"(http://127\.0\.0\.1:\d+)/#(\w+)", line)
        if not m: self.p.kill(); sys.exit("no address: " + line)
        self.base, self.token = m.groups(); self.port = port
    def raw(self, path, headers=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=15)
        try:
            c.request("GET", path, headers=headers or {})
            r = c.getresponse(); body = r.read()
            return r.status, {k.lower(): v for k, v in r.getheaders()}, body
        finally: c.close()
    def call(self, path, body=None):
        h = {"X-VeinBoard-Token": self.token, "Content-Type": "application/json"}
        r = urllib.request.Request(self.base + path, data=None if body is None else json.dumps(body).encode(), headers=h)
        try:
            with urllib.request.urlopen(r, timeout=15) as f: return f.status, json.loads(f.read())
        except urllib.error.HTTPError as e: return e.code, json.loads(e.read())
    def wait(self, part, limit=40):
        t = time.time()
        while time.time() - t < limit:
            s, d = self.call("/api/chart?part=" + part)
            if d.get("job") and d["job"]["state"] != "working": return d
            time.sleep(.25)
        return d
    def close(self): self.p.kill(); self.p.wait()
def use(b, mode):
    s, d = b.call("/api/ai", {"settings": {"kind": "cli", "preset": "custom", "label": "Test AI", "command": [sys.executable, fake, mode], "timeout_s": 60}, "key": ""})
    check(f"choose the AI ({mode})", s == 200 and d["settings"]["label"] == "Test AI", (s, d)); reset()
b = Board(7421)
try:
    s1, _, _ = b.raw("/", {"Host": f"evil.example:{b.port}"})
    s2, _, _ = b.raw("/api/state", {"Host": f"evil.example:{b.port}", "X-VeinBoard-Token": b.token})
    check("a foreign Host header is refused", s1 == 403 and s2 == 403, (s1, s2))
    s1, _, _ = b.raw("/api/state")
    s2, _, _ = b.raw("/api/state", {"X-VeinBoard-Token": "wrong-token"})
    check("missing or wrong token is refused", s1 == 403 and s2 == 403, (s1, s2))
    s1, h1, _ = b.raw("/")
    s2, h2, _ = b.raw("/api/state", {"X-VeinBoard-Token": b.token})
    check("security headers are sent", s1 == 200 and s2 == 200 and all(h.get("content-security-policy") and h.get("x-content-type-options") == "nosniff" for h in (h1, h2)), (s1, s2, h1, h2))
    s, st = b.call("/api/state")
    ids = [p["id"] for p in st["parts"]]
    check("state lists the parts", s == 200 and "whole" in ids and "top3.totals" in ids, st)
    check("the project has a name", st["project"]["name"] == "top3", st["project"])
    check("no code in part titles", not any(re.search(r"[_.]|::", p["title"]) for p in st["parts"]), [p["title"] for p in st["parts"]])
    s, d = b.call("/api/explain", {"part": "whole"}); d2 = b.wait("whole") if s == 200 else d
    check("explaining with no AI chosen says what to do", "hoose" in json.dumps(d) + json.dumps(d2), (s, d, d2))
    use(b, "good")
    s, d = b.call("/api/explain", {"part": "whole"}); check("explain starts", s == 200 and d["state"] == "working", (s, d))
    d = b.wait("whole"); check("whole program explained", d["job"]["state"] == "done" and d["saved"] and d["state"] == "fresh", d.get("job"))
    check("no issues on the whole chart", d["saved"] and d["saved"]["issues"] == [], d["saved"] and d["saved"]["issues"])
    use(b, "good-totals"); b.call("/api/explain", {"part": "top3.totals"}); d = b.wait("top3.totals")
    check("one part explained", d["job"]["state"] == "done" and d["saved"]["issues"] == [], d.get("job") or d)
    if d["saved"] and d["saved"]["issues"]: print("     issues:", d["saved"]["issues"])
    s, d = b.call("/api/mark", {"part": "top3.totals", "steps": ["s1", "s2"], "verdict": "right"})
    check("mark two steps", s == 200 and sorted(m["step"] for m in d["marks"]) == ["s1", "s2"], d)
    s, d = b.call("/api/feedback", {"part": "top3.totals", "steps": ["s4", "s5"], "text": "Say which line was wrong instead of just stopping."})
    check("one piece of feedback on two steps", s == 200 and len(d["feedback"]) == 1 and d["feedback"][0]["steps"] == ["s4", "s5"], d)
    s, d = b.call("/api/findings"); check("findings hold the feedback and where it is", s == 200 and "which line was wrong" in d["text"] and "main.blood" in d["text"], d); print("-----\n" + d.get("text", "")[:1200] + "\n-----")
    b.close(); b = Board(7422)
    s, d = b.call("/api/chart?part=top3.totals"); check("everything survives a restart", d["saved"] and len(d["marks"]) == 2 and len(d["feedback"]) == 1 and d["state"] == "fresh", d)
    s, st = b.call("/api/state"); check("the part list counts what was checked", [(p["checked"], p["total"]) for p in st["parts"] if p["id"] == "top3.totals"][0][0] == 2, st["parts"])
    fid = d["feedback"][0]["id"]; s, d = b.call("/api/feedback/remove", {"part": "top3.totals", "id": fid}); check("remove feedback", s == 200 and d["feedback"] == [], d)
    use(b, "retry"); b.call("/api/explain", {"part": "whole"}); time.sleep(.3); d = b.wait("whole"); check("a poor first answer is asked again", d["job"]["state"] == "done" and d["saved"]["issues"] == [] and open(os.path.join(here, "calls.txt")).read() == "2", d.get("job"))
    p2 = open(os.path.join(here, "prompt-2.txt"), encoding="utf-8").read(); check("the second question says what was missed", len(p2) > 0 and "whole" in p2, p2[-600:])
    use(b, "gap"); b.call("/api/explain", {"part": "whole"}); time.sleep(.3); d = b.wait("whole"); check("a gap that stays is shown", d["saved"] and len(d["saved"]["issues"]) > 0, d.get("job")); print("     people see:", [i["text"] for i in (d["saved"] or {}).get("issues", [])])
    use(b, "garbage"); b.call("/api/explain", {"part": "whole"}); time.sleep(.3); d = b.wait("whole"); check("nonsense fails clearly and keeps the old chart", d["job"]["state"] == "failed" and d["saved"], d.get("job")); print("     people see:", d["job"]["message"])
    use(b, "signin"); b.call("/api/explain", {"part": "whole"}); time.sleep(.3); d = b.wait("whole"); check("signed out says so", d["job"]["state"] == "failed" and "sign" in d["job"]["message"].lower(), d.get("job")); print("     people see:", d["job"]["message"])
    use(b, "slow"); s, j = b.call("/api/explain", {"part": "whole"}); time.sleep(2); t = time.time(); b.call("/api/state"); check("the board stays quick while an AI is slow", time.time() - t < 1, time.time() - t)
    s, d = b.call("/api/stop", {"part": "whole"}); check("stop", s == 200 and d["state"] != "working", d); time.sleep(1)
    left = subprocess.run(["wmic", "process", "where", "name='python.exe'", "get", "CommandLine"], capture_output=True, text=True).stdout if shutil.which("wmic") else subprocess.run(["powershell", "-NoProfile", "-Command", "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | % CommandLine"], capture_output=True, text=True).stdout
    check("nothing left running after stop", "fake_ai.py slow" not in left.replace('"', ""), left)
    b.call("/api/explain", {"part": "whole"}); pid = 0
    for _ in range(40):
        pid = (b.call("/api/chart?part=whole")[1]["job"] or {}).get("pid", 0)
        if pid: break
        time.sleep(.1)
    check("a job says which process it is", pid > 0); subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True)
    d = b.wait("whole", 15); check("an explanation that dies is noticed", d["job"]["state"] == "failed", d["job"]); print("     people see:", d["job"]["message"])
    KEY = "sk-" + "test-0123456789abcdefghijklmnop"; seen = []
    class Fake(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"]))); seen.append((self.path, self.headers.get("Authorization"), body))
            text = open(os.path.join(samples, "whole.chart.json"), encoding="utf-8").read() if "Your job" in body["messages"][-1]["content"] else '{"ready": true}'
            out = json.dumps({"choices": [{"message": {"content": text}, "finish_reason": "stop"}]}).encode()
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(out))); self.end_headers(); self.wfile.write(out)
        def log_message(self, *a): pass
    fake_server = http.server.HTTPServer(("127.0.0.1", 0), Fake); threading.Thread(target=fake_server.serve_forever, daemon=True).start()
    web = {"kind": "api", "preset": "custom", "label": "Local test server", "style": "openai", "base_url": f"http://127.0.0.1:{fake_server.server_port}/v1", "model": "m", "key_env": "NO_SUCH_KEY", "timeout_s": 30}
    s, d = b.call("/api/ai", {"settings": web, "key": KEY}); check("a typed key is accepted", s == 200 and d["key_set"], (s, d))
    s, d = b.call("/api/ai", {"settings": {**web, "model": "m2"}, "key": ""}); check("changing the model keeps the key", d["key_set"], d.get("key_set"))
    b.call("/api/ai/test", {}); time.sleep(.3); d = b.wait("ai-test"); check("testing a web AI works", d["job"]["state"] == "done" and seen and seen[-1][1] == "Bearer " + KEY and seen[-1][2]["model"] == "m2", (d["job"], seen[-1:]))
    b.call("/api/explain", {"part": "whole"}); time.sleep(.3); d = b.wait("whole"); check("a web AI explains the program", d["job"]["state"] == "done" and d["saved"]["issues"] == [], d["job"])
    found = [os.path.join(r, n) for r, _, ns in os.walk(work) for n in ns if KEY.encode() in open(os.path.join(r, n), "rb").read()]; check("the key is nowhere on disk", not found, found)
    s, d = b.call("/api/ai", {"settings": {**web, "base_url": "http://127.0.0.1:9/v1"}, "key": ""}); check("a new address forgets the key", not d["key_set"], d.get("key_set"))
    s, d = b.call("/api/ai", {"settings": {**web, "model": KEY}, "key": ""}); check("a key in the wrong box is refused", s == 422 and "key box" in d["error"], (s, d)); fake_server.shutdown()
    s, _ = b.call("/api/ai", {"settings": {**web, "base_url": "http://example.com/v1", "key_env": ""}, "key": ""})
    s2, j = b.call("/api/ai/test", {}); time.sleep(.3); d = b.wait("ai-test") if s2 == 200 else {"job": {"state": "failed", "message": j.get("error", "")}}
    check("unencrypted remote AI address is refused", s == 200 and d["job"]["state"] == "failed" and "https://" in d["job"]["message"], (s, s2, d.get("job")))
    use(b, "good-totals"); b.call("/api/explain", {"part": "top3.totals"}); time.sleep(.3); d = b.wait("top3.totals"); check("punctuation from an AI arrives intact", "person’s" in d["saved"]["chart"]["title"], d["saved"]["chart"]["title"])
    use(b, "html"); b.call("/api/explain", {"part": "whole"}); time.sleep(.3); d = b.wait("whole")
    check("HTML from an AI stays plain data", d["job"]["state"] == "done" and d["saved"] and d["saved"]["chart"]["title"] == "<img src=x onerror=window.PWNED=1>" and d["saved"]["chart"]["steps"][0]["title"] == "<script>window.PWNED=1</script>", d.get("saved") or d.get("job"))
    mcp = subprocess.Popen([exe, "mcp", root], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", env=env)
    def rpc(i, method, params): mcp.stdin.write(json.dumps({"jsonrpc": "2.0", "id": i, "method": method, "params": params}) + "\n"); mcp.stdin.flush(); return json.loads(mcp.stdout.readline())
    r = rpc(1, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "e2e", "version": "1"}}); check("MCP answers", "result" in r, r)
    mcp.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n'); mcp.stdin.flush()
    tool = lambda i, name, args: rpc(i, "tools/call", {"name": name, "arguments": args})["result"]
    r = rpc(2, "tools/list", {}); check("MCP lists its tools", sorted(t["name"] for t in r["result"]["tools"]) == ["answer_feedback", "ask_for_review", "get_feedback", "get_part", "list_parts", "submit_chart"], r)
    r = tool(3, "get_part", {"part": "whole"}); check("an AI app can read a part", not r.get("isError") and "top3" in r["content"][0]["text"], r)
    r = tool(4, "submit_chart", {"part": "whole", "chart": json.load(open(os.path.join(samples, "whole.chart.json"), encoding="utf-8")), "by": "An MCP app"}); check("an AI app can hand in a chart", not r.get("isError"), r)
    s, d = b.call("/api/chart?part=whole"); check("the board shows who wrote it", d["saved"]["by"].startswith("An MCP app") and d["state"] == "fresh", d["saved"]["by"])
    ranged = json.load(open(os.path.join(samples, "totals.chart.json"), encoding="utf-8"))
    next(st for st in ranged["steps"] if st["id"] == "s4")["covers"] = ["top3.totals:12-14"]
    r = tool(5, "submit_chart", {"part": "top3.totals", "chart": ranged, "by": "An MCP app"}); check("MCP accepts a line range in covers", not r.get("isError"), r)
    s, d = b.call("/api/feedback", {"part": "top3.totals", "steps": ["s4"], "text": "Keep going past a bad line."})
    s2, fd = b.call("/api/findings")
    check("findings resolve a line range in covers", s == 200 and s2 == 200 and "main.blood:12-14" in fd["text"] and "no particular lines" not in fd["text"], (s, s2, fd))
    mcp.stdin.close(); check("MCP ends with the app", mcp.wait(10) == 0)
    f = os.path.join(root, "main.blood"); src = open(f, encoding="utf-8").read()
    open(f, "w", encoding="utf-8", newline="").write("// a comment on top\n" + src); s, d = b.call("/api/chart?part=top3.totals"); check("moving code down doesn't make a chart old", d["state"] == "fresh", d["state"])
    open(f, "w", encoding="utf-8", newline="").write(src.replace("trim()", "trim().to_lower()", 1)); s, d = b.call("/api/chart?part=top3.totals"); check("changing the logic does", d["state"] == "old", d["state"])
    open(f, "w", encoding="utf-8", newline="").write(src)
    s, d = b.call("/api/chart?part=no.such"); check("an unknown part is refused plainly", s == 404 or d.get("state") == "none", (s, d))
finally: b.close()
for args, name in (([os.path.join(work, "nowhere")], "a folder that isn't there"), ([home], "a folder with no Blood code")):
    try: r = subprocess.run([exe, *args, "--no-open", "--port", "7423"], capture_output=True, text=True, encoding="utf-8", env=env, timeout=10); check(name + " is refused", r.returncode == 2, r); print("     people see:", (r.stderr + r.stdout).strip()[:200])
    except subprocess.TimeoutExpired: check(name + " is refused", False, "kept running")
shutil.rmtree(work, ignore_errors=True)
print("\nALL GOOD" if not fails else f"\n{len(fails)} FAILED: {fails}"); sys.exit(bool(fails))
