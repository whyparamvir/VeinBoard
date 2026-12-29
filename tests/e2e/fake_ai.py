"""A stand-in AI: reads the prompt from stdin and answers from the sample charts."""
import sys, os, json, time
mode = sys.argv[1] if len(sys.argv) > 1 else "good"
here = os.path.dirname(os.path.abspath(__file__))
prompt = sys.stdin.buffer.read().decode("utf-8", "replace")
n_file = os.path.join(here, "calls.txt")
n = int(open(n_file).read() or 0) + 1 if os.path.exists(n_file) else 1
open(n_file, "w").write(str(n))
open(os.path.join(here, f"prompt-{n}.txt"), "w", encoding="utf-8").write(prompt)
samples = os.path.join(here, "..", "..", "samples")
def sample(name): return open(os.path.join(samples, name + ".chart.json"), encoding="utf-8").read()
if mode == "slow":
    time.sleep(120)
if mode == "signin":
    sys.stderr.write("Failed to authenticate. Please run /login\n"); sys.exit(1)
if mode == "garbage":
    print("Sorry, I had a think and here is a poem instead."); sys.exit(0)
which = "totals" if mode.endswith("totals") else "whole"
c = json.loads(sample(which))
if mode.startswith("gap"):
    # leaves out the last step for good: the board has to say so
    c["steps"] = c["steps"][:-1]
if mode.startswith("retry") and n == 1:
    c["steps"] = c["steps"][:2]
if mode.startswith("html"):
    c["title"] = "<img src=x onerror=window.PWNED=1>"; c["steps"][0]["title"] = "<script>window.PWNED=1</script>"
print("Here is the chart you asked for:\n```json\n" + json.dumps(c, ensure_ascii=False) + "\n```")
