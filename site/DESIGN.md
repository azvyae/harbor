---
name: Harbor
description: A harbour basin seen from above, with the "Agent" tab group moored at the quay.
colors:
  deep: "#5a1fc2"
  brand: "#7c3aed"
  shoal: "#c9b2ff"
  shallow: "#e4d8ff"
  quay: "#f6f1ff"
  coping: "#d8c8fb"
  ink: "#1f1140"
  ink-soft: "#4b3a76"
  foam: "#ffffff"
  foam-soft: "#e6dbff"
  buoy: "#ffd02e"
typography:
  display:
    fontFamily: "REM, system-ui, sans-serif"
    fontSize: "clamp(2.35rem, 1.2rem + 3.4vw, 4.75rem)"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "REM, system-ui, sans-serif"
    fontSize: "clamp(2rem, 1.3rem + 2.2vw, 3.25rem)"
    fontWeight: 800
    lineHeight: 1.08
    letterSpacing: "-0.028em"
  title:
    fontFamily: "REM, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 750
    lineHeight: 1.25
  body:
    fontFamily: "REM, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.6
  code:
    fontFamily: "Overpass Mono, ui-monospace, monospace"
    fontSize: "0.9375rem"
    fontWeight: 500
rounded:
  control: "10px"
  button: "14px"
  code: "16px"
  panel: "18px"
  boom: "34px"
components:
  button-primary:
    backgroundColor: "{colors.buoy}"
    textColor: "{colors.ink}"
    rounded: "{rounded.button}"
    padding: "14px 24px"
  code-block:
    backgroundColor: "{colors.foam}"
    textColor: "{colors.ink}"
    rounded: "{rounded.code}"
---

# Harbor's design system

## Overview

**Creative North Star: "The berth plan."** A port authority's mooring plan: the basin from above, the quay as a hard straight edge, boats tied to it, and a line of floats closing the berths off from open water. Harbor already works this way. Browser tabs are the boats, the "Agent" tab group is the line of floats, and the quay is the agent's side, where Harbor's question about a new site and the other drawn parts tie up.

### How the direction was chosen

The brief asked for a world rooted in Harbor's own subject and left the choice to the builder; nobody could be asked during the build. Seven directions were listed, ordered by fit:

1. The browser's own tab strip, enlarged. The obvious one: it would read as a picture of Chrome.
2. Maritime signal flags. Strong, but decorative: flags say nothing about what an agent can reach.
3. Hull paint and draught marks. Good colour fields, no way to show a boundary.
4. **The berth plan.** Picked by the design skill's roll, and kept because it is the only one that draws the product's real rule, "inside the group or not", as a place.
5. A nautical depth chart. The literal reading of the name. Only its contour lines survive, as the texture of the deep water.
6. Container markings. Stencil type and steel: a costume.
7. A ferry timetable. Lists well, explains nothing.

The roll also dealt six unrelated visual worlds. None beat the berth plan on clarity for developers. One discipline was taken from the gridded type specimen: everything sits on one shared module, so a tab moves exactly one berth sideways and never anywhere else.

It stays clear of its siblings: no grey ground or red balloon (azvya.dev), no print poster (Dot Dev Studio), no paper, navy and red (Saitobench), and no dark screen (Gesit). It stays close to the extension: the same violet, lilac, round corners and anchor.

**Key characteristics:** one quay down the right side of the whole page; water that gets shallower towards the install steps; dotted yellow floats that only ever mean "the Agent group"; no screenshots: the question card in the hero and the demo are drawings, labelled as illustrations.

## Colors

A full palette with four jobs, light because the page is read beside other work in a browser.

- **Deep water** (`#5a1fc2`): the hero, the reach section, the footer. White text on it.
- **Brand violet** (`#7c3aed`): the extension's own accent. Nodes, numerals, icons.
- **Shoal and shallow** (`#c9b2ff`, `#e4d8ff`): how it works, then install. Ink text on both.
- **Quay** (`#f6f1ff`) and its **coping** edge (`#d8c8fb`): the agent's side, and the land at the end.
- **Buoy yellow** (`#ffd02e`): the primary button, the floats, the ropes, focus on deep water.

**The Float Rule.** A dotted yellow line marks the "Agent" group and nothing else.
**The Depth Rule.** Sections go from deep to shallow. Deep returns only where the boundary is explained, at the top of pages to read, and at the end. The footer is the sea floor, `#2a0f63`.

## Typography

REM for everything people read: wide, heavy and a little hand-cut at 800, like a name painted on a hull, and calm at 400. Overpass Mono, from the road-sign family, only for commands, paths and file names. Both are under the SIL Open Font License, subset to Latin and served from this repo (`src/assets/fonts`).

## Layout

Desktop: two columns, water and quay (330 to 420px). The quay breaks only for the demo, which spans the page, and each section's card, notice or list sticks to it while its water scrolls past. Whatever belongs to the "Agent" group touches the quay, whatever doesn't stays to its left. Below 900px the quay becomes a band under each section, and the basin keeps a thin strip of it on the right so the ropes still reach something.

## Elevation & Depth

Only drawn windows cast a shadow (the question card, the demo's terminal and browser), soft and tinted violet. Everything else is flat, as on a plan.

## Shapes

Boats have a bow: fully curved on the left, 10px corners at the stern. A boat outside the group is a dashed outline because the agent can't see it.

## Components

- **Menu** (`.top`): one white bar afloat in the middle of the top edge, on every page. Below 1000px its links move into a drop-down.
- **Question** (`.question`): Harbor's question about a new site as a harness shows it, with the site, the profile and the three answers. White card in the hero's quay; inside the demo's terminal it is an outline on dark, and the picked answer is filled with shoal. Its words are Harbor's own, English in both languages.
- **Demo** (`.scene`): two windows on a desk, a terminal where the order is given and a drawn browser with the "Agent" group, in four scenes (`order`, `allow`, `open`, `take`). It carries the label "Illustration" and can be paused. The agent's pointer is violet, the visitor's is black.
- **Command chips** (`.commands`): the protocol's command names in white chips on the quay, read from `extension/protocol.js`.
- **Boat** (`.vessel`): a real toggle button. Pressed means moored: white hull, two ropes. Focus follows the hull's shape.
- **Boom** (`.boom`, `.inside`): the float line, open towards the quay.
- **Button**: yellow, 14px corners, slides 4px towards the quay on hover.
- **Code block**: white, 16px corners, a copy button that appears only when copying works.
- **Route**: how it works, four nodes on one line.

- **Extension** (`extension/ui.css`): the toolbar menu and the question window use this system packed small: a deep violet header with the anchor, the quay as ground, white cards with coping borders, one yellow button, a violet switch, site states as pills (Always filled violet, Until closed shallow, Rejected outline), and Overpass Mono for sites and command names. Light only, fonts bundled in `extension/fonts`.

Motion is GSAP. On load the two moored tabs sail in. While you scroll, the route draws itself, the contours drift and things belonging to the group arrive from open water, each once. The demo plays only while it is on screen. With reduced motion nothing moves, and without JavaScript the tabs are already moored.

## Do's and Don'ts

- Do label every drawing of Harbor as an illustration, and keep its words the extension's own.
- Do keep text at 4.5:1 or better on every water depth.
- Don't add wave dividers, ropes as ornament, ship wheels or sailor jokes.
- Don't put a small label above a heading.
- Don't use yellow for text on light grounds.
