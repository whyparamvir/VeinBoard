<div align="center">

# VeinBoard

**Written in Blood. Explained in plain words.**

VeinBoard turns a program written in [Blood](https://github.com/anomalyco/blood), the programming language, into
flowcharts anyone can read. Check the logic step by step, say what should change, and your coding agent changes it.

[![VeinBoard in 30 seconds](docs/images/demo.gif)](https://github.com/whyparamvir/VeinBoard/releases/latest/download/veinboard-demo.mp4)

[Get the video with sound](https://github.com/whyparamvir/VeinBoard/releases/latest/download/veinboard-demo.mp4) ·
[Download for Windows](https://github.com/whyparamvir/VeinBoard/releases/latest/download/veinboard.exe) ·
[Guide](docs/GUIDE.md)

</div>

## What it does

AI writes a lot of code now, and somebody still has to say "yes, that's what I meant". VeinBoard lets you do that
without reading the code.

- **Logic, not code.** Every step is a plain sentence. There is no code on the board.
- **Shows where it breaks.** Red marks what stops or crashes the program, such as "one bad line: stops, with no message".
- **Lets you answer.** Mark steps right or wrong, write or say what should change, on one step or on several at once.
- **Closes the loop.** Press Send, and Claude Code or Codex gets your feedback, changes the code and answers on the board.
- **Works with the AI you have.** A subscription, an API key, or an open-source model on your own computer.

![A program as a flowchart, with one step selected](docs/images/board.png)

## Get started

You need Windows and a program written in Blood. To try it without one, use the sample in this repository.

**1. Download** [`veinboard.exe`](https://github.com/whyparamvir/VeinBoard/releases/latest/download/veinboard.exe) and
put it in a folder of its own, such as `C:\VeinBoard`. It is a single file. Windows may warn you, because the program isn't
signed: choose **More info**, then **Run anyway**. If it says that `VCRUNTIME140.dll` is missing, install Microsoft's
[Visual C++ Redistributable](https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist) (X64) once.

**2. Open a terminal** in the folder of your Blood program.

**3. Start it** in one of two ways.

### With Claude Code or Codex

```powershell
C:\VeinBoard\veinboard.exe connect
```

Start the agent again in that folder, allow VeinBoard when it asks, and type `/veinboard` in Claude Code or
`$veinboard` in Codex. The agent explains the program with the plan you already have, opens the board, and waits for you.

### On its own

```powershell
C:\VeinBoard\veinboard.exe
```

The board opens in your browser. Press **Choose your AI**, then **Explain this**.

### With the sample

```powershell
git clone https://github.com/whyparamvir/VeinBoard
C:\VeinBoard\veinboard.exe VeinBoard\samples\top3
```

## How to use it

**Read the chart from top to bottom.** Pick a step to see what happens there, and press **look inside** to open it.
Loops, questions and early endings are drawn as they run.

![Inside one step, with a loop](docs/images/look-inside.png)

**Say what should change.** Pick one step or several, mark them **Right** or **Wrong**, and write or speak. Then press
**Send**. The answer appears under your words. If it isn't right yet, say so and send it back.

![Feedback on two steps, with the agent's answer](docs/images/answers.png)

**Use any AI.** The board shows what is ready on your computer and says where your code goes with each choice.

![Choosing an AI](docs/images/choose-ai.png)

The [guide](docs/GUIDE.md) has every command, the settings for other apps, and help when something doesn't work.

## How far you can trust it

An AI writes the words, so they can be wrong. VeinBoard reads the code itself, checks each chart against it, and sends the
AI back to fix what it missed. Whatever is still missing is shown above the chart.

- It notices what is **left out**: a line nobody explained, a way to fail, a use of files, the screen or the network.
- It can't notice what is **described wrongly**. That is what your check is for.

## What to expect from this version

This is the first version, for Windows only and for programs written in Blood only.

| Tried | Not tried yet |
|---|---|
| The whole back and forth with stand-ins for the agent and the AI, on every build | A full session in Claude Code or Codex |
| Connecting to Claude Code | Gemini CLI, OpenCode, GitHub Copilot, Ollama and paid APIs |
| Explaining a real program of 650 functions with Claude | Speaking feedback with a real voice |

If you try one of these, [tell us how it went](https://github.com/whyparamvir/VeinBoard/issues).

## Build it yourself

VeinBoard is itself written in Blood. You need [Blood 0.0.26](https://github.com/anomalyco/blood/releases/tag/v0.0.26),
Clang, and the Visual Studio Build Tools with the Windows SDK.

```powershell
git clone https://github.com/whyparamvir/VeinBoard
cd VeinBoard
blood build veinboard.main -o veinboard.exe --release
```

Run the tests with `blood test`. [AGENTS.md](AGENTS.md) has the rest of the commands, and
[docs/DESIGN.md](docs/DESIGN.md) explains how it fits together.

## Credits

- [Blood](https://github.com/anomalyco/blood), the language, and the sample in `samples/top3` come from Anomaly, under
  the MIT License.
- The poster lettering is [Anton](https://fonts.google.com/specimen/Anton), under the SIL Open Font License.
- The full notices are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

VeinBoard isn't affiliated with Anomaly, Anthropic, OpenAI or any other company named here.

## License

VeinBoard is under the [MIT License](LICENSE). The parts listed under Credits keep their own licenses.
