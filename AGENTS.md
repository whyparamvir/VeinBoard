# For anyone working on VeinBoard

Read `docs/DESIGN.md` first: it is the contract.

- Blood 0.0.26 is at `~/.blood/bin/blood`. Its skill is `~/.blood/share/blood/skill/SKILL.md`; read it before writing Blood.
- `blood check`, `blood lint` and `blood test`. Tests run natively and need Clang: set `BLOOD_CC` to
  `clang.exe` if it isn't found. `blood test --engine vm` needs no compiler, but skips every test that
  touches files, settings or other programs, which is most of them.
- After changing anything in `web/`, run `blood run veinboard.bundle.main` to rebuild `src/assets.blood`.
- `python -X utf8 tests/e2e/e2e.py veinboard.exe` tries the built program from start to finish with a
  stand-in AI (Windows).
- `python -X utf8 tests/e2e/loop.py veinboard.exe` does the same for the back and forth with a coding agent. Both can
  run at once. They set `VEINBOARD_NO_BROWSER`, which keeps VeinBoard from opening the browser.
