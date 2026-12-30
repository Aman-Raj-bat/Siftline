# Siftline design

The rules the interface follows. Colours and radii for the components are in [`frontend/theme/siftline.ts`](frontend/theme/siftline.ts), the rest in [`frontend/app/globals.css`](frontend/app/globals.css).

## Idea

Siftline is a sieve: much goes in, and what is worth reading comes out. The square is the mark of the sieve. Each item has one, coloured by its kind, and the Sieve graphic is made of them: one square per item, sorted into what is unread, what the AI has read, and what came through. The numbers in it are always real, and it is hidden when there is nothing to count.

## Components

Buttons, fields, menus, dialogs, tables and the page frame come from [Astryx](https://astryx.atmeta.com) with Siftline's own theme. Do not add a second component library. Write a plain element only when Astryx has nothing that fits, and give it the same radius and focus ring.

## Colour

| Colour | Job |
| --- | --- |
| Pink `#ff94c8` | The one main action on a page, and a switch that is on |
| Yellow `#ffdc4a` | What the local AI wrote or scored. Nothing else |
| Cream `#f3ead0` | The one bright surface: the top pick on Overview, the AI summary on an item |
| Greens `#081f18`, `#0c2a21`, `#123a2e`, `#184739` | Sidebar, page, card, menu |
| Near-white | Text and keyboard focus |
| Orange, coral | A warning, an error. Always with words |

Kinds of item: cream is an article, blue `#5fb0f5` a research paper, green `#3fd39a` a code project, orange `#ff8a4c` a discussion. The four can be told apart with the common forms of colour blindness, and the kind is always written beside its square.

No gradients, glows, glass effects, emoji or sparkle icons.

## Shape

Corners are 6px inside a control, 8px on a control and 12px on a card. The squares stay square.

## Type

Schibsted Grotesk, drawn for news. Headings are semibold (`.display`). Numbers have equal width (`.figures`). Labels are in sentence case, with no full stop on titles, labels and buttons. Monospace is for commands and code.

## Layout

- One bright thing on each screen. Everything around it is quiet.
- Items are rows in one card, divided by lines. There are no grids of equal cards with a number in each.
- Every row reads the same way: its kind and origin, how well it matches, what it says.
- AI text has its own label, "AI summary".
- A comparison appears only when both sides were collected in full.
- Technical detail stays out of the way: in Settings under Advanced, or in a row's menu.
- Someone new can always find out what this is: "What is Siftline" in the menu, and an introduction on Overview that stays closed once closed.

## Motion

Quick, precise and sliding into place. There is no animation library. The curve is `cubic-bezier(0.2, 0.8, 0.2, 1)`.

| When | What moves |
| --- | --- |
| Changing page | The page crossfades and rises 8px in 200 ms. The menu and top bar stay still |
| Opening an item | Its title grows into the heading. The item's Back button reverses it and returns to the same place in the list |
| First view of a list | The first 8 rows rise 8px, 30 ms apart. Never again in that visit |
| Filtering or sorting | Rows slide to their new places, and removed rows fade |
| Saving | The bookmark fills with a small pop |
| First view of a chart | It draws once, in 500 ms |
| Opening the Sieve | The squares fall into their layers, once |
| Collecting | The squares of the logo drop, sort into rows and settle when it ends |

- Interactions take 120 to 250 ms and never hold up a click.
- Two things loop, and only while work is going on: the logo during a collection, and ten squares while the model writes.
- With `prefers-reduced-motion` nothing moves. Without View Transitions, pages simply change.
