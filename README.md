# Wreck-It Ralph

[En español](README.es.md)

An AI agent that uses your web application the way a careless, impatient or badly connected person would, tries to break it, and writes a report so that someone else can fix it. It doesn't fix anything and it doesn't look at security.

1. **An agent** drives a real browser and writes down each bug with a script: a list of steps in JSON that fails while the bug exists and passes once it's fixed. A script is data, not code, so running it is safe.
2. **A program with no model** runs each script three times, always on a freshly started copy of your application. Only what fails three out of three reaches the report as a bug. Everything else is listed separately, with the reason.
3. **The report** has, for each bug, the script, what was expected, what happened and a screenshot. It also says which screens the agent visited, which controls it never used, the exact model and the tokens spent.

![Part of a real report: a bug with its steps, what was expected, what happened and a screenshot](docs/informe.png)

The full report it comes from is in [`ejemplo/informe/`](ejemplo/informe/informe.md). **The command output, the agent and the reports are in Spanish** for now.

## Install

You need a computer with Linux, macOS or Windows, and:

1. **Node 22.13 or later**, from [nodejs.org](https://nodejs.org).
2. **Claude Code 2.1.295 or later**, signed in. An API key is not required: it uses your normal Claude Code login.

   ```bash
   curl -fsSL https://claude.ai/install.sh | bash      # macOS and Linux
   irm https://claude.ai/install.ps1 | iex             # Windows, in PowerShell
   ```

   Then run `claude` once and sign in. On Windows you also need [Git for Windows](https://git-scm.com/downloads/win), because the agent works through Git Bash.
3. **This repository and its Chromium:**

   ```bash
   git clone https://github.com/guillem-olalla/wreck-it-ralph.git
   cd wreck-it-ralph
   npm ci
   npx playwright install chromium
   ```

   On Linux, if Chromium complains about missing libraries: `npx playwright install --with-deps chromium`.

## Your first run, with the example

`ejemplo/app` is a small made-up application: the shared expenses of a flat. It has a few bugs, and the agent isn't told.

```bash
npm run ejemplo
```

It has a low limit, 80 actions and 15 minutes. At the end it prints where the report is: `pasadas/<name>/informe.md`, with its screenshots next to it. `pasadas/` is not in git.

## With your application

> **It must not point at real data.** The agent deletes, breaks and writes anything it can reach. Give it a database, accounts and keys that you can lose. Copies don't include your `.env` files or your environment variables, but **everything else in the folder is copied, including key files with any other name**, such as a JSON with credentials, and the application will use them. The same goes for the address of a real service written in your code.

One command, with the folder and the order that starts the application:

```bash
node sistema/probar.mjs --carpeta ../my-app --orden "npm start" --descripcion "What the application is for"
```

- **Each copy** is started from its own temporary folder on a free port, given in the `PORT` variable. If your application ignores `PORT`, put `{puerto}` in the order: `--orden "npx vite --port {puerto}"`.
- **Dependencies must already be installed** in the folder. The whole folder is copied each time, `node_modules` included.
- **What a copy never carries:** files called `.env`, `.env.*` or `*.env`, the `.git` folder, and links that lead outside the folder. The command tells you what it left out. Everything else goes in, so take real credentials out of the folder first, or replace them with test ones using `--datos`.
- **What the application receives:** `PATH`, language and time zone, and little else. Its home folder is a new, empty one. If your order depends on yours (nvm, corepack), put `HOME` in `--variables`.
- **The browser only opens the copy.** If your application needs something else on this machine, such as an API on another port, add it: `--puertos 4000,5000`. By default, none. What is on those ports isn't a copy: the agent can change or delete it, and it isn't restarted between checks. If something asks for a port that isn't on the list, it's blocked, and the command and the report tell you which one.
- **Test data is given explicitly:** `--variables test.env` for environment variables, with one `NAME=value` per line, and `--datos folder` for files placed on top of each copy.
- **Copies are closed** with all their processes as soon as they are no longer used, and also if you press Ctrl+C or something fails. If you interrupt it, what the agent had written down still appears in the report, as not checked. A process that detaches itself on purpose, such as a daemon or a Docker container, is yours to close.

The limit on ports also applies with `--fabrica`, below, and to the final check.

Other options: `--modelo`, `--acciones`, `--minutos`, `--arranque` and `--id`. `node sistema/probar.mjs --ayuda` explains them. The default model is `opus`.

**If starting a copy takes more than one order,** write your own address that starts a copy from scratch and answers a POST with `{"url":"http://127.0.0.1:…/"}`, and use `--fabrica http://127.0.0.1:3999/nueva` instead of `--carpeta` and `--orden`. If the answer also has `"cerrar":"http://127.0.0.1:…"`, that address gets a POST when the copy is no longer used.

**Step by step,** launching the agent yourself from a Claude Code conversation:

```bash
node sistema/pasada.mjs servicio                                   # in the background
node sistema/pasada.mjs nueva my-run --fabrica http://127.0.0.1:3999/nueva --descripcion "What the application is for"
node sistema/pasada.mjs encargo my-run solo                        # the exact text to launch the agent with
# launch a subagent with that text and wait for it to finish
node sistema/pasada.mjs informe my-run --registros <folder with the subagents' transcripts>
```

The transcripts folder is `~/.claude/projects/<project>/<session>/subagents/`: the model and the tokens come from there. This way the agent does see what Claude Code shows it from your conversation, and nothing denies it other tools.

## What it spends

It counts against your Claude plan. If `ANTHROPIC_API_KEY` is in your environment, Claude Code uses that key instead and you pay for it; the command warns you.

**The example:** the run saved in `ejemplo/informe/` took two and a half minutes and spent 24,000 new tokens, 7,000 output tokens and 207,000 re-read from the cache. Yours will differ.

**A whole application:** the number of actions is what decides it. In the 12 measured runs, with a limit of 450 actions (the default), the agent took between 5 and 7 minutes, and the final check between 1.5 and 4 more, which spend no tokens. Each run spent between 89,000 and 155,000 new and output tokens, plus 0.5 to 1.6 million re-read from the cache. Those are small applications: a bigger one may spend more.

Before starting, the command says the model and the limits. When it finishes, the tokens. The final check uses no model.

## Limits

**Of what it can do, in code:**
- The browser only opens the copy being tested and the ports you add with `--puertos`. It can't reach other applications on this machine or anything outside it. This limits the browser, not your application's server, which connects to whatever it wants.
- There is a limit of actions and of time, and another one for the check.
- The agent starts in an empty folder, without your `CLAUDE.md`, memory, hooks, skills or MCP servers. It can only run its own tool and look at its own screenshots. Anything else is denied without asking. If your organization manages Claude Code settings, those still apply.
- Your application is not locked in: it runs with your user, like when you start it yourself. That's why it must not point at real data.

**Of what you can share:**
- **The report hides your account's email.** If you sign in with a subscription, Claude Code gives that email to the agent, and no way to avoid it has been found. The agent may write it in your application or in a bug, so `informe.md` and `informe.json` show `[correo de la cuenta]` instead. A script that had it can't be repeated as it is, and the report says so.
- If the command can't find out which email it is, it writes the report anyway and warns you.
- **It may still be visible in a screenshot:** look at them before sharing the report.
- **Don't share `pasadas/`.** It keeps the full logs of each run, with nothing hidden.

**Of what it finds:**
- **It doesn't find every bug,** and it can't know about screens the agent never reached.
- A bug that repeats may be something done on purpose. Whoever reads the report decides.
- Only for what opens in a browser, and it tests in Chromium, not in Safari.
- "Visto y no repetido" (seen, not repeated) is what the agent saw and couldn't reproduce. Those are places to look, not checked bugs.

## How it has been measured

With made-up applications that have bugs put in on purpose, and traps, which look like bugs and aren't. Code decides what counts as found. Each group of eight bugs gets 450 actions and 60 minutes.

- **The test bench:** three applications, 48 bugs and 13 traps.
- **The reserve:** two more applications, 16 bugs and 4 traps, written after the tool was frozen, so it had never been tried on them.

**This version:**

| | Bugs found | False alarms | Traps it fell for |
|---|---|---|---|
| **Test bench, one round** | **40 of 48** | 6 | 2 |
| **Reserve, three rounds** | **11, 12 and 11 of 16** | 1, 1 and 1 | 0, 0 and 0 |

In the reserve, three of those finds are weak, one per round: the script hits a serious bug, but the report only describes a minor symptom of it. Without them it's 10, 11 and 10 of 16.

**The previous version,** on the same test bench, in three rounds:

| | Bugs found, of 48 | False alarms | Traps it fell for |
|---|---|---|---|
| Clicking at random | 6, 8 and 7 | 4, 9 and 2 | 2, 2 and 2 |
| The agent, previous version | 44, 40 and 40 | 3, 2 and 4 | 1, 1 and 1 |

One round of the test bench isn't enough to say whether this version finds more or fewer bugs than the previous one.

**The score may be optimistic.** The test bench was written by the same session that wrote the tool. The reserve was written by another one, but with a model of the same family as the agent, and so was the judging of the reports that code couldn't decide. All the rounds, the bad ones too, are in [`mediciones/`](mediciones/README.md).

An earlier idea with five agents sharing the work found fewer bugs and spent more. It stays in the repo as a discarded experiment.

## Contributing

Issues and pull requests from a fork are welcome, in English or Spanish.

- `npm test` runs everything. It takes a few minutes. The tests that launch Claude Code use yours against a fake local API: no model, no account, no cost. Without Claude Code they are skipped, and CI runs them on the three systems.
- [`CONTRIBUIR.md`](CONTRIBUIR.md) (in Spanish) explains what's in each folder and what must not be touched. In short: a new limit needs a test and a line in `test/mutacion.test.mjs`, and the agent isn't tuned with hints from the test applications.
- The commit trailers and the linked issue that you'll see in the history are only for the maintainer's own branches. A pull request from a fork doesn't need them.
- **Don't upload anything from a real application:** no reports, screenshots, names or data.
- Measuring (`banco/`, `medir/`, `referencias/`) only works on Linux.

## License

[MIT](LICENSE). It uses Playwright (Apache 2.0) and axe-core (MPL 2.0), unmodified. Claude Code is installed separately and has its own terms.
