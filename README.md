# JourneyOS

JourneyOS is a demo app for a team that looks after rental apartments. A lot can go wrong in
that work. A gas leak has to wait because a sticking door was reported first. The same
dripping ceiling is reported twice and becomes two jobs. A customer gives up because the
rent is too high, even though there is a cheaper apartment in the same building.

The team types in what people tell them. Every repair and every apartment search has its own
case, and JourneyOS shows which ones need someone now. Fixed rules in the code decide which
repairs are urgent, which apartments fit and what may be saved. An AI can help, but it isn't
in charge. For now there is no real AI in the app, only a stand-in with ready-made answers.
Everything runs on your own computer, and all people and buildings are made up.

> **This is a demo. It can't be relied on to detect emergencies.** It can miss a danger, and
> it does not call anyone. In a real emergency, call your local emergency services.

The [full guide](docs/GUIDE.md) goes through every page and explains how the rules work. You
can also [start JourneyOS on your own computer](#start-it-on-your-computer).

## One week in two made-up buildings

![Today page with the headline "Seven things need you today", two drawn buildings with five lit windows, four cards with numbers, and a list that starts with a gas leak in a kitchen, marked Emergency](docs/screenshots/today.png)

Wren Applecart wrote that the living room ceiling was dripping, and a day later that it was
still dripping. JourneyOS noticed that both messages were about the same problem and added
the second one to the repair that was already open. Then Wren wrote that the kitchen smelled
of gas. The rules marked this as an emergency, so it went straight to the top of the Today
page.

Pia Fernglow can pay $1,800 a month, but the apartment Pia wanted costs $1,900. The rules
went through the rest of the building and found two empty apartments that Pia can afford.
Pia was offered the cheaper one and said no, so the Leasing page now suggests the other one.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/leasing.png" alt="Leasing page with four customers. Pia Fernglow is chosen, with a budget of $1,800 a month, and beside it is apartment 202 for $1,740 a month"><br><b>Leasing</b> finds another apartment when the first one doesn't work out.</td>
    <td width="50%"><img src="docs/screenshots/maintenance.png" alt="Maintenance page with a drawing of an apartment with four rooms, a form for a new report, and the latest reports, which start with the gas leak"><br><b>Maintenance</b> turns a message into a repair job and shows what is urgent.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/customer-cases.png" alt="Customer cases page with three columns. Needs you has seven cases, Under way has three and Done has four"><br><b>Customer cases</b> shows which cases need someone, which are under way and which are done.</td>
    <td width="50%"><img src="docs/screenshots/connections.png" alt="Connections page with the gas leak as a line with four stops, which are apartment 201, Wren Applecart, the work order and the message"><br><b>Connections</b> shows which person, apartment, message and repair belong together.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/ai-activity.png" alt="AI activity page with 15 blocks, one of them yellow with an exclamation mark, and a list of what happened"><br><b>AI activity</b> lists every task the AI got and what came of it.</td>
    <td width="50%"><img src="docs/screenshots/ai-performance.png" alt="AI performance page with 15 of 15 actions finished and three sample cases that have passed all their checks"><br><b>AI performance</b> counts the finished tasks and checks three sample cases.</td>
  </tr>
</table>

Every page has a night mode and fits a window as narrow as a phone.

<p>
  <img src="docs/screenshots/today-night.png" width="74%" alt="Today page in night mode, with the two buildings under a dark blue sky with a moon">
  <img src="docs/screenshots/today-phone.png" width="23%" alt="Today page in a narrow window, with a Menu button, the headline and the two buildings">
</p>

## Start it on your computer

You need Windows and about 2 GB of free space, but no AI account. First install these three
programs with their standard settings.

- [Git](https://git-scm.com/download/win)
- [Python](https://www.python.org/downloads/) 3.11 or newer, but not 3.14.1. Choose the
  "standalone installer" and tick "Add python.exe to PATH".
- [Node.js](https://nodejs.org/en/download) 20.9 or newer. Choose the Windows Installer
  (.msi).

**Step 1: Download JourneyOS.** Open PowerShell from the Start menu, paste these lines and
press Enter. If Windows warns you, choose "Paste anyway". This takes a few minutes. It is
finished when the last line ends with `JourneyOS>` and nothing new appears.

```powershell
cd ~
git clone https://github.com/rohansamuel7/JourneyOS.git
cd JourneyOS
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix frontend ci --no-fund
```

**Step 2: Start the backend.** Run these lines and leave the window open. The backend is
ready when you see `Uvicorn running on http://127.0.0.1:8000`.

```powershell
cd ~\JourneyOS
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Backend.ps1
```

**Step 3: Start the frontend.** Run these lines in a second PowerShell window and leave it
open too. The frontend is ready when you see `Ready in` and a time.

```powershell
cd ~\JourneyOS
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Frontend.ps1
```

**Step 4: Open http://127.0.0.1:3000 in your browser.** Use exactly this address, because
`localhost` shows no data. The first page can take a minute.

To stop, press Ctrl+C in both windows. If Windows asks a question, type `Y` and press Enter.
Next time, do only steps 2 to 4.

At first you see only a few cases. For the ones in the pictures, use the
[sample data](docs/DEVELOPMENT.md#sample-data-for-showing-journeyos). If something goes
wrong, there is [help in the guide](docs/GUIDE.md#if-it-does-not-start).

## How it is built

I directed the design and decisions and built JourneyOS with AI coding tools, including
Claude.

Two programs run side by side. The frontend draws the pages in your browser. The backend
applies the rules, and only the backend can open the saved records. So even a page with a
mistake in it can't save something that breaks a rule. A repair report and its urgency are
saved before the AI gets its task, because the AI may answer late or not at all.

| Part | Built with |
| --- | --- |
| Frontend | Next.js, React, TypeScript |
| Backend | Python, FastAPI, Pydantic |
| Saved records | SQLite, SQLAlchemy |
| Connections | NetworkX |

760 automatic tests check the rules and click through the pages in Microsoft Edge. More for
programmers: [setup](docs/DEVELOPMENT.md), [architecture](docs/ARCHITECTURE.md),
[saved data](docs/DATA_MODEL.md), [API](docs/API.md) and
[quality checks](docs/EVALUATION.md).

## What it can't do

JourneyOS is not ready for real customers, so please don't type in anything real. You can
save new repair reports, offers and answers, but you can't add buildings, people or new
apartment searches. The app has no login, and it doesn't send messages, call a repair
company or sign rental contracts. An accepted offer doesn't reserve the apartment, so two
customers can say yes to the same one.

The emergency check compares the words of a message with English word lists, and no list
covers every danger. In a small, informal test with 60 made-up messages on December 26,
2026, it missed 4 of 30 dangers and called 7 of 30 harmless messages an emergency. A few
words were added to the lists after that, but someone still has to read every report.

## Rights

This project is shared for viewing. You may run it on your own computer to try it. All rights reserved. Fonts and other third-party parts keep their own licences.
