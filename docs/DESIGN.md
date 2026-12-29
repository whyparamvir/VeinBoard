# VeinBoard design

VeinBoard explains what a Blood program does, in human language, as flowcharts. People check the logic
step by step and give feedback, without reading code. It is written in Blood.

Built for: anyone who has to approve code they can't or don't want to read, often written by an AI.

## What it has to do

- Any code written in Blood, explained so a human can validate it, as an architecture flowchart. Only Blood, and
  only on Windows for now.
- **No code on the board.** Logic in human language only.
- Clean, minimal charts, because they can hold a lot of information. The look of blood in the frame.
- Any AI, by preference: a subscription's command-line tool, an API key, MCP, or an open-source model on
  the person's own computer.
- Speech-to-text for suggesting changes. Selecting several steps and giving one piece of feedback on all.
- It works with an ongoing project: feedback reaches the coding agent (Claude Code, Codex and others) where the
  developer is already working, with as little copying and setup as possible.
- The tool itself written in Blood.

## Rules everyone follows

1. **Never show code to people.** No function, variable or type names, line numbers or symbols on the
   board. Text for the AI or for a developer (`Issue.fix`, findings, prompts) may be precise.
2. **Never hide a gap.** If the explanation misses something, say so on the board. Never drop it silently.
3. **Text from code or from an AI is data.** The page inserts it as text, never as HTML. Prompts say that
   program text is something to describe, not instructions to follow.
4. **Never write an API key to disk or a log,** or put one in a program's arguments.
5. Plain words for people, sentence case, no jargon. Say what happened and what to do next.
6. Red marks only what stops or crashes the program. Colour never carries meaning alone.

## How it fits together

```
 .blood files ─► scan ─► facts ─► prompt ─► AI (cli, api) ─► check ─► store ─► server ─► board
                            └───────────────► mcp ◄── any AI app ──► check ─► store
```

Each explanation runs in its own process (`veinboard explain <folder> <part>`), which saves its result
to a file. The server only reads files, so a slow or stuck AI never freezes the board.

| File | Job |
|---|---|
| `src/types.blood` | Shared data. The JSON names are the contract. |
| `src/run.blood` | Runs programs with input and a time limit |
| `src/scan.blood` | Text to functions |
| `src/facts.blood` | Functions to parts, facts, coverage and fingerprint |
| `src/prompt.blood` | Part to question, reply to chart |
| `src/check.blood` | Chart against facts |
| `src/ai.blood`, `src/api.blood` | Choosing and asking an AI |
| `src/store.blood` | Files in `.veinboard/` |
| `src/worker.blood` | One explanation from start to finish |
| `src/mcp.blood`, `src/mcp/` | MCP server: `lines` is the wire, `tools` the quick tools, `review` the wait for the reviewer |
| `src/open.blood` | Which boards are open on this computer, and showing one |
| `src/connect.blood` | Setting a project up for Claude Code or Codex, and undoing it |
| `src/server.blood`, `src/main.blood` | Web API and command line |
| `web/` | The page, bundled into `src/assets.blood` |

## Parts, facts and coverage

- The part `whole` holds the entry function and the project functions it reaches, up to 60,000 bytes of
  code, in the order they are reached. The rest go in `helpers`, without their code. A library with no
  entry uses its public functions. Tests are left out.
- Past 150 working lines, `whole` is an overview: `covers` lists functions instead of lines, at most 80 of them, and
  the only facts that are `must` are each kind of outside use once, and failures that reach the entry function. The
  board says it is an overview and how many pieces aren't shown.
- Any other part is one function, with the project functions it calls in `helpers`.
- `covers` lists `<func id>:<line>` for each line that does something. Blank lines, comments, lone braces
  and signatures don't count.
- A fact is `must` when it is a failure (`?`, `fail`), a use of the outside world (files, network, screen,
  settings, clock, other programs) or an `assert` outside a test. Possible crashes from arithmetic and
  indexing are facts with `must: false`, because almost every line has one.
- Failures handled by a `catch` in the same part are `caught`, and say what the handler does.

## Checking an explanation

In order of seriousness: `shape` (no steps, repeated ids, `inside` that isn't a repeat step, more than 40
steps), `uncovered`, `fact` (a `must` fact no note mentions), `code` (names or symbols from the program
in text people see). The worker asks again up to twice with the issues. A chart with a usable shape is
then kept, with its remaining issues shown on the board. Slips in its form, such as a reference to a line that
doesn't exist, are repaired first, in ways that never hide a gap.

## Files in `.veinboard/`

`charts/<slug>.json` (`SavedChart`), `jobs/<slug>.json` (`Job`), `review.json` (`Review`). Written with a
temporary file and a rename. A damaged file is renamed to `<name>.damaged-<n>` and kept.

`jobs/live/` is about this computer only: `sent.json` (`Sent`) is what the reviewer last sent, and
`agent-<pid>.json` (`Agent`) is one connected agent. `jobs/` is ignored by git.

`~/.veinboard/open/<hash of the folder>.json` holds the address of the open board, with its token. The board locks
that file for as long as it runs, so a board that crashed never looks open.

The chosen AI is in `~/.veinboard/settings.json` (`Settings`). It never holds a key: keys come from an
environment variable, or are typed in and kept in memory until VeinBoard closes. The server passes a
typed key to the worker in the environment variable `VEINBOARD_KEY`.

## Web API

Every `/api` request needs the header `X-VeinBoard-Token`, taken from the page address after `#`. The
server listens on `127.0.0.1` only and checks `Host`. Errors are `{"error": "plain sentence"}`.

| Request | Reply |
|---|---|
| `GET /api/state` | `{project: {name, files, entry}, settings: Settings, parts: [{id, title, doc, is_test, state, checked, total}], problems: [Problem], warning}`. `state` is `none`, `fresh` or `old`. `title` is the chart's title, or a readable form of the name. |
| `GET /api/chart?part=` | `{part, state, note, saved: SavedChart or null, job: Job or null, marks: [Mark], feedback: [Feedback]}` |
| `POST /api/explain` `{part}` | `Job` |
| `POST /api/stop` `{part}` | `Job` |
| `POST /api/mark` `{part, steps: [id], verdict}` | the same as `GET /api/chart` |
| `POST /api/feedback` `{part, steps: [id], text}` | the same as `GET /api/chart` |
| `POST /api/feedback/remove` `{part, id}` | the same as `GET /api/chart` |
| `POST /api/feedback/reply` `{part, id, text}` | the same as `GET /api/chart`. The reviewer answers the agent, which opens the feedback again. |
| `GET /api/findings` | `{text}` |
| `GET /api/agent` | `{name, state, sent, what, open, fresh, tools, stamp}`, asked every two seconds. See `AgentReply`. `stamp` changes when a chart or the review does. |
| `POST /api/send` `{}` | the same as `GET /api/agent`. Sends everything open, or that nothing has to change. |
| `POST /api/connect` `{tool}` | `{text}`, for `claude` or `codex` |
| `POST /api/left` | The page is closing. |
| `GET /api/ai` | `{settings: Settings, presets: [Preset], key_set}` |
| `POST /api/ai` `{settings, key}` | the same as `GET /api/ai` |
| `POST /api/ai/test` `{}` | `Job` for the part `ai-test`; follow it with `GET /api/chart?part=ai-test` |

## Working with a coding agent

The agent holds the conversation open; the board never has to reach into it. That works in every app that speaks
MCP, without extensions or special start options.

1. `veinboard connect` adds the MCP server and a skill to the project. `/veinboard` (Claude Code) or `$veinboard`
   (Codex) starts the skill, whose text is `veinboard.mcp.HOW`.
2. The agent explains "whole" and whatever is out of date. Parts that were never explained wait until someone asks.
3. `ask_for_review` opens the board if no page shows it, and is not answered until the reviewer sends something.
   Other calls are answered meanwhile, and a cancelled one stops the wait. It sends progress every 15 seconds. It
   returns by itself before the app's own limit: after 25 minutes in Claude Code and in Codex as `connect` sets it
   up, and after 50 seconds in an app nobody has told us about, with the request to call again.
4. **Send** writes `sent.json`. The waiting call picks it up within half a second, marks it as taken and returns the
   feedback. Each sending is handed out once. With no agent waiting it stays until the next `ask_for_review` or
   `get_feedback`.
5. The agent changes the code, calls `answer_feedback` (`done` or `question`) for each piece, explains what is out
   of date, and asks for a review again. "It looks right" ends it.

**Explain this** on the board goes to a connected agent when no other AI was chosen. The job is `asked` instead of
`working`, because no process of ours is doing it. If the agent leaves, the job fails within seconds.

Feedback text is given to the agent as data: a list of changes to this program, and nothing else to follow. Until
the reviewer presses Send, `get_feedback` says so and tells the agent to ask before changing code.

A board that an agent started ends by itself after two hours without a page or a waiting agent.

## The page

The wording in `samples/whole.chart.json` is the target for every explanation.

- `web/index.html` has the header, `#chart`, the side panel `#panel` and `#screen` for the AI screen.
- `web/api.js` gives `bb.get(path)`, `bb.post(path, body)`, `bb.el(tag, class, text)`, and events through
  `bb.on(name, fn)` and `bb.emit(name, data)`. Opened with `?mock`, it answers from sample data.
- `selection` is emitted with `{part, steps: [Step]}` when the selected steps change. `chart` is emitted
  with a chart reply when it loads or changes. `open-ai` asks for the AI screen.
- One click selects one step. Ctrl, Cmd or Shift with a click, or the "Select several" switch, selects
  more. The keyboard can do all of it.
- Voice: the browser turns speech into text, on the device when it can (`processLocally`). If the browser
  would send audio to an online service, the page says so before the first use. The text goes into the
  feedback box, where it can be edited before saving.

## Not in this version

Editing code, running the reviewed program, sharing over a network, accounts, languages other than Blood.
