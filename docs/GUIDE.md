# VeinBoard guide

Everything the [README](../README.md) leaves out.

- [Commands](#commands)
- [Working with Claude Code or Codex](#working-with-claude-code-or-codex)
- [Any other app that speaks MCP](#any-other-app-that-speaks-mcp)
- [Choosing an AI](#choosing-an-ai)
- [Using the board](#using-the-board)
- [Where things are saved](#where-things-are-saved)
- [Privacy](#privacy)
- [When something doesn't work](#when-something-doesnt-work)

## Commands

| Command | What it does |
|---|---|
| `veinboard` | Opens the board for the program in this folder |
| `veinboard <folder>` | Opens the board for a program somewhere else |
| `veinboard connect [claude\|codex]` | Sets this folder up for Claude Code, Codex, or whichever it finds |
| `veinboard disconnect` | Undoes that |
| `veinboard explain <folder> [part]` | Explains one part without opening the board |
| `veinboard mcp [folder]` | Lets any other AI app connect through MCP |
| `--port 7373` | Uses this port |
| `--no-open` | Doesn't open the browser |

If the folder with `veinboard.exe` isn't in your `PATH`, type the full path instead of `veinboard`.

Leave the terminal window open while you use the board. Ctrl+C stops it. Starting VeinBoard twice for the same
program opens the board that is already running.

## Working with Claude Code or Codex

Run `veinboard connect` in the folder where you start the agent. It adds:

| For | Settings | Skill |
|---|---|---|
| Claude Code | an entry in `.mcp.json` | `.claude/skills/veinboard/SKILL.md` |
| Codex | a marked part in `.codex/config.toml` | `.agents/skills/veinboard/SKILL.md` |

Nothing else in those files changes, and `veinboard disconnect` takes it all out again. The board has the same
**Connect** buttons.

Restart the agent, allow VeinBoard when it asks, then type `/veinboard` (Claude Code) or `$veinboard` (Codex). Codex
only reads these settings in a folder you have told it to trust.

What happens next:

1. The agent explains the whole program and opens the board. Then it waits for you, even for a long time.
2. **Send** hands it everything you marked wrong or wrote. It gets this within a second.
3. It changes the code, explains the changed parts again, and answers under each piece of feedback. The board updates by
   itself.
4. Press **Not right yet** to send something back, or **It looks right** to finish.

Good to know:

- **Explain this**, on a part nobody has explained yet, asks the agent to do it.
- If you interrupt the agent, or it isn't running, what you sent is kept. Type `/veinboard` there and it picks it up.
- The agent is told not to change code before you press Send, unless you ask it to.

## Any other app that speaks MCP

**Choose your AI** on the board shows the exact settings for your folder. They look like this:

```json
{
  "mcpServers": {
    "veinboard": {
      "command": "C:\\path\\to\\veinboard.exe",
      "args": ["mcp", "C:\\path\\to\\your\\program"]
    }
  }
}
```

Then ask the app to "review this program with VeinBoard". An app that stops slow tools after a minute asks again by
itself while you look at the board.

## Choosing an AI

You only need this when no coding agent is connected. Press **Choose your AI** on the board.

| What you have | How it connects | Where your code goes |
|---|---|---|
| A subscription | Claude Code, Codex, Gemini CLI, OpenCode or GitHub Copilot, through its command-line tool | To that company |
| An API key | Anthropic, OpenAI, Google Gemini, OpenRouter, or any service with an OpenAI-style address | To that company |
| An open-source model | Ollama, LM Studio, llama.cpp, or any program with an OpenAI-style address | Nowhere, if the model runs on your computer |
| Something else | Any command that reads a question and prints an answer | Depends on the command |

A key you type is kept in memory until VeinBoard closes and is never written to disk. To keep one for good, put it in
the environment variable the screen names.

## Using the board

- **Pick a step** to read what happens there. Red marks what stops or crashes the program.
- **Look inside** opens the chart of that step.
- **Right** and **Wrong** (or the R and W keys) mark a step. The drop fills up as you go.
- **Select several**, or Ctrl and click, gives one piece of feedback on many steps.
- **Speak** writes what you say into the box, where you can correct it before saving.
- **Copy all feedback** gives you a list with files and line numbers, for a person or for another AI.

When the code changes, its chart says so. After it is explained again, steps that changed ask to be checked again.

## Where things are saved

| What | Where |
|---|---|
| Charts, marks and feedback | `.veinboard` in the program's folder. Commit it to share a review. |
| Your choice of AI, without any key | `.veinboard/settings.json` in your home folder |

## Privacy

- The board only answers on your own computer, and only to the page VeinBoard opened.
- Your code goes to the AI you chose, and nowhere else. With a model on your own computer, it goes nowhere.
- Speech is turned into text by your browser, on your computer when the browser can do that. If it would use an online
  service instead, the page asks you first.

## When something doesn't work

| What you see | What to do |
|---|---|
| Windows warns about an unknown publisher | The program isn't signed. Choose **More info**, then **Run anyway**, or [build it yourself](../README.md#build-it-yourself). |
| `VCRUNTIME140.dll` was not found | Install Microsoft's [Visual C++ Redistributable](https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist) (X64). Most computers have it already. |
| "There is no Blood code in …" | Give the folder that holds your `.blood` files. |
| "… needs you to sign in again" | Open that tool once in a terminal, sign in, and try again. |
| Claude Code or Codex doesn't know `/veinboard` | Run `veinboard connect` in the folder where you start it, and start it again. In Claude Code, `/mcp` shows whether VeinBoard is connected. |
| "… isn't listening right now" | The agent isn't waiting. Type `/veinboard` there and it gets what you sent. |
| "This explanation is incomplete" | The AI left something out, and the board lists what. Press **Explain again**, or choose a stronger model. |
| The page says that VeinBoard has stopped | Start it again. Everything you saved is kept. |

Anything else: [open an issue](https://github.com/whyparamvir/VeinBoard/issues).
