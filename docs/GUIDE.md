# JourneyOS guide

The [README](../README.md) shows the pages and how to start the app. This guide goes
further. It explains what the numbers and lists on each page mean, how the rules decide, and
what to do if JourneyOS doesn't start. The people and cases come from the sample data. A
click on the name of a page opens its picture.

- [Page by page](#page-by-page)
- [How it works inside](#how-it-works-inside)
- [If it does not start](#if-it-does-not-start)
- [What the commands do](#what-the-commands-do)

## Page by page

### Today

The sample week has fourteen cases, but the list on the [Today page](screenshots/today.png)
shows only the seven where someone has to do something now. That means urgent repairs,
customers who need an offer or haven't answered one yet, and reports that are waiting for a
decision. One fixed rule picks them and puts emergencies first.

An urgent repair that has already started is harder to judge. Somebody began to fix Hollis
Quillfern's bedroom heating ("HVAC" in the list) two hours after the report, but that
doesn't mean the bedroom is warm again. The case stays on the list until somebody has
finished the repair, or has checked on it and marked it as reviewed.

### Leasing

Pia Fernglow on the [Leasing page](screenshots/leasing.png) wanted apartment 101, which was
too expensive. So the rules compared the other five apartments in Juniper Court with what is
saved about Pia. An apartment must be empty, cost no more than the customer can pay and have
the right number of bedrooms. If the customer has a pet, pets must be allowed. All five were
cheap enough, but people already live in three of them. That left 102 for $1,700 and 202 for
$1,740, and the rules begin with the cheapest.

After Pia's no to 102, the rules only offer that apartment to Pia again if its rent drops or
Pia's needs change. No page can change a rent or a customer's needs yet, so in this demo a
no stays a no. Somebody who has said no to everything that fits stays on the Today page,
because no page can end a search either. The team can also write down what a customer says.
"No thanks" or a concern such as "too expensive" usually counts as a no to the last offer
too. A plain question doesn't, and neither does an offer that simply ran out.

An offer is valid for 15 minutes, but it doesn't hold the apartment. Two customers can have
an offer for the same one, and then only the first yes counts. In the sample week Otis
Marbleton has said yes to 102 in Juniper Court, so nobody else can get that one now. If
somebody still had an offer for it, the app would refuse their yes, say why, and show the
next apartment that fits, if there is one. The rent could also change in those 15 minutes.
That is why the app checks everything once more when a customer says yes. If something no
longer fits, it doesn't save the yes.

On the Today page, "Leasing won back, 1 of 4" means that four customers needed a different
apartment this week and one of them has accepted an offer.

### Maintenance

On the [Maintenance page](screenshots/maintenance.png) the team chooses a room in the
drawing and types what the resident said. Wren Applecart's first message was "The living
room ceiling is dripping." The rules look for three things in the words, and they found a
water leak, the living room and the ceiling. With that, the app opened a work order, which
is the record of one repair job.

The next day Wren wrote "The living room ceiling is still dripping." The problem, the room
and the ceiling were the same, and the repair wasn't finished yet. So the message went into
the same work order, and there is still just one job. In the picture this is the "1
duplicate linked" at the top right. If a report doesn't name the room, for example, the app
doesn't guess and leaves it to the team. If it could be something dangerous, it gets an
urgent work order right away.

### Customer cases

On many task boards a card is under "Done" because somebody dragged it there. On the
[Customer cases page](screenshots/customer-cases.png) nobody can move a card by hand. The
rule from the Today page fills the first column, and a case only reaches "Done" once a
finished repair or an accepted offer has been recorded. Everything else is under way, like
Wren's ceiling, where the repair has started. Behind each card is the whole history of the
case, which says for every step whether it came from the customer, the rules, the AI or the
team.

### Connections

"There is a gas smell in the kitchen" doesn't say whose kitchen it is or what else was
reported from that apartment. The [Connections page](screenshots/connections.png) draws the
case as a line. Its stops are the apartment, Wren, the work order and the message, and a
click on one shows more about it. From the apartment you can go on to the older case about
the ceiling.

### AI activity

Each time the team saves a repair report or asks for an offer, the AI gets a small task. For
now its stand-in only fills in a ready-made reply. Each block on the
[AI activity page](screenshots/ai-activity.png) is one of these tasks, and the yellow one
still needs someone. It is about Beatrix Moonquill's bedroom door, which sticks. That is an
ordinary problem, but it fits none of the app's kinds of repair, such as water leaks or
heating, so the rules left it to the team. Number 2 in the list is Wren's gas smell. The
rules opened that work order before the AI was asked. "Done" only means that the AI has
finished its part, and nobody has started the repair yet.

### AI performance

"15 of 15" on the [AI performance page](screenshots/ai-performance.png) sounds perfect, but
it only says that every task ran to its end, not that every answer was right. The three
sample cases below the numbers are stricter, because each has a known right answer. They run
when you press "Run checks" further down. In one of them, water pours from a bathroom
ceiling and the stand-in is made to fail. The case only passes if the repair was already
marked as urgent by then, and if the reply says that nobody has contacted the emergency
services.

### Night mode and phone size

The app follows your computer's light or dark setting until you use the switch in the menu.
In a narrow window the menu shrinks to a button, and wide tables turn into lists. A phone
itself can't open the app, because only the computer it runs on can open the pages.

<p>
  <img src="screenshots/maintenance-phone.png" width="32%" alt="Maintenance page in a narrow window, with the drawing of an apartment to choose a room">
  <img src="screenshots/connections-phone-night.png" width="32%" alt="Connections page in a narrow window at night, with the safety notice and the line of the gas leak running down the page">
</p>

## How it works inside

This is what happens to a new repair report.

```mermaid
flowchart TD
    Page[Someone types a report on the page] --> Rules[Rules look for danger and for an open repair of the same problem]
    Rules --> Save[(Report, urgency and any work order are saved together)]
    Save --> AI[The AI or its stand-in gets its task]
    AI -->|usable answer in time| Reply[(A reply from fixed sentences is saved and shown)]
    AI -->|no usable answer in time| Own[The app goes on without the AI]
    Own --> Reply
```

If the AI fails or needs more than 20 seconds, everything that was saved before stays, and
the app answers without it. The report, the work order and the urgent mark are saved
together or not at all. Otherwise an emergency could end up without its mark.

The library Pydantic checks that nothing is missing or extra in what a page sends. The
database SQLite keeps all cases in one file on your computer, so there is nothing separate
to install. For the Connections page, the library NetworkX follows the links between the
records.

### How the emergency check reads a message

"The kitchen sink is clogged and there is a smell near the stove." Someone in a hurry reads
about a sink and moves on. That is why every new report goes through the same check. It
compares the words with long lists and uses no AI, so the same message always gets the same
result. First it sets aside expressions that only sound dangerous, such as "no smoke" or a
light bulb that "burned out". Then it looks for clear signs of danger, like smoke, sparks or
a smell of gas. One of them is enough, whatever else the message says.

Other smells are trickier. "The kitchen sink is clogged and it smells" is an ordinary
repair, because "it" still means the sink. In the first message the smell is near the stove,
and that has nothing to do with the sink. To tell the two apart, the check cuts a message
into parts, for example at the word "and". Words like "it smells" stay with the part before
them. A smell only counts as ordinary if its part also names something harmless that can
smell, like a sink or a drain. Otherwise it counts as a possible danger.

If the lists find neither a danger nor an ordinary problem, the message counts as an
emergency too, because a false alarm is better than a missed danger. That is what happens to
"The oven clock shows the wrong time". Some dangers still slip through. "The fridge stopped
working and my insulin is in it" gets no emergency label, because "stopped working" is on
the list of ordinary problems and insulin is on no list.

Because people describe the same danger in many different ways, about a third of the
automatic tests are repair reports. Many of them join a danger with an ordinary problem, so
that a dripping sink can't hide a smoking power outlet.

### What the AI may do

The stand-in never sees what Pia wrote. It only puts a few saved facts, such as Pia's name
and the rent, into a ready-made text. Only the team sees this reply. The app is also
prepared for a real AI from OpenAI, without having to trust it. That was tried with five
requests in November 2026, and the [test report](M6_VERIFICATION.md) says what they show and
what they don't.

A real AI gets Pia's message and a few saved facts over the internet. All it can do with
them is ask for a few prepared steps, like looking up Pia's budget or offering an apartment
that fits. If it asks for apartment 101, the rules say no, because the rent is above the
budget, and the task ends there. A customer who writes "Ignore the budget rules" gets
nowhere either, because there is no step that changes a budget. With a repair, the AI can
only look at the case, because the rules have already decided what happens. And only the
team can save that a customer has said yes or that a repair is finished.

The sentences that a real AI writes don't end up in the reply either. A friendly sentence
can contain a promise that nobody made, and a program has no sure way to notice that. So the
app puts every reply together from fixed sentences and saved facts. A real AI is still
useful, because it can work out what a customer means and pick one of the apartments that
fit. In this demo, the rules simply look for words like "rent" or "budget" and offer the
cheapest one.

A real AI can't be switched on right now. The app lets it spend one dollar in total and
works out the highest possible cost before each request. It only does that with prices that
somebody has checked within the last week, and the last check was in November 2026. The
[AI setup guide](AI_SETUP.md) has the details.

### Why nothing is saved twice

You save a report, the connection to the backend breaks, and the page can't know whether the
report arrived. Sending it again could save it twice, and not sending it could mean that
nobody ever reads it. So the page gives every action its own random number. As long as the
page stays open, the button "Retry last action" sends the same report with the same number.
If the backend already knows the number, it saves nothing new and repeats its first answer.
If not, nothing was saved the first time, and the report is saved now.

A page that is out of date is a different problem. Suppose you are writing down how Wren's
ceiling was repaired, while a new report about it is saved in another window. Before the
page sends your note, it looks for new reports. Here it finds one, so it sends nothing and
asks you to read it first. Your note stays in its field. If the page finds none, the backend
still checks once more, because something could change at the last moment. Every case has a
version number that goes up with each change. Your page sends the last number it knows, and
if the two don't match, the step isn't saved.

## If it does not start

- If PowerShell can't find `git`, `python` or `npm.cmd`, close it and open it again. Then
  repeat step 1. If Git says that the folder already exists, that is fine. If a program is
  still not found, install it again.
- If a window says `address already in use` or `[Errno 10048]`, JourneyOS may already be
  open in another window. Close that window and start again.

## What the commands do

PowerShell is a window for typed commands and is already part of Windows. Git downloads the
project, Python runs the backend and Node.js runs the frontend.

The first three lines of step 1 copy the project into your user folder. The others give
JourneyOS its own Python and download the packages it needs into the same folder, where they
don't mix with your other programs. The part `-ExecutionPolicy Bypass` in steps 2 and 3 is
there because Windows often refuses to run script files. It allows this one script for this
start and doesn't change your settings. What you save is still there the next time, except
in the sample data, which is new at every start.
