---
name: Skillnest Academic Clarity
colors:
  surface: '#f2fcf2'
  surface-dim: '#d3ddd3'
  surface-bright: '#f2fcf2'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#ecf6ed'
  surface-container: '#e6f1e7'
  surface-container-high: '#e1ebe1'
  surface-container-highest: '#dbe5dc'
  on-surface: '#151e18'
  on-surface-variant: '#3f4944'
  inverse-surface: '#29332c'
  inverse-on-surface: '#e9f3ea'
  outline: '#6f7974'
  outline-variant: '#bec9c2'
  surface-tint: '#196b52'
  primary: '#005b44'
  on-primary: '#ffffff'
  primary-container: '#26745b'
  on-primary-container: '#aaf7d7'
  inverse-primary: '#8ad6b7'
  secondary: '#3f665a'
  on-secondary: '#ffffff'
  secondary-container: '#c1ecdd'
  on-secondary-container: '#456c60'
  tertiary: '#6c4800'
  on-tertiary: '#ffffff'
  tertiary-container: '#886019'
  on-tertiary-container: '#ffe3be'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#a6f2d3'
  primary-fixed-dim: '#8ad6b7'
  on-primary-fixed: '#002116'
  on-primary-fixed-variant: '#00513c'
  secondary-fixed: '#c1ecdd'
  secondary-fixed-dim: '#a6cfc1'
  on-secondary-fixed: '#002019'
  on-secondary-fixed-variant: '#274e43'
  tertiary-fixed: '#ffddaf'
  tertiary-fixed-dim: '#f1be6f'
  on-tertiary-fixed: '#281800'
  on-tertiary-fixed-variant: '#614000'
  background: '#f2fcf2'
  on-background: '#151e18'
  surface-variant: '#dbe5dc'
typography:
  display-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 48px
    fontWeight: '700'
    lineHeight: 56px
    letterSpacing: -0.03em
  display-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 26px
    letterSpacing: 0em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
    letterSpacing: -0.01em
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
    letterSpacing: 0em
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 18px
    letterSpacing: 0em
  label-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 13px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 11px
    fontWeight: '700'
    lineHeight: 14px
    letterSpacing: 0.04em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-mobile: 1rem
  margin: 2rem
  margin-mobile: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

This design system establishes an academic yet distinctly modern peer-to-peer mentoring platform for university students. It combines the rigor and authority of higher education with the friction-free, approachable utility of a top-tier modern productivity SaaS. 

The aesthetic direction relies on **Modern Clarity with Architectural Whitespace**: deliberate, structured layouts composed of crisp structural boundaries, breathable padding, and disciplined information hierarchy. The interface prioritizes calm focus over decorative noise, instilling immediate confidence during high-stakes study cycles, peer consultation bookings, and technical skill exchanges. The emotional profile is intellectual, collegiate, empowering, and exceptionally well-ordered.

## Colors

The palette leverages an academic deep spruce and botanical green ecosystem, anchored against an off-white paper canvas that eliminates eye strain during late-night study sessions.

- **Primary Green (`#26745B`)**: The kinetic brand driver. Used for primary CTAs, active selection indicators, and interactive links.
- **Primary Dark Green (`#173F35`)**: The grounding architectural anchor. Reserved for primary navigation headers, high-level structural containers, and dominant contextual accents.
- **Light Green Tint (`#E8F1EC`)**: The contextual highlight wash. Applied as container fills behind active navigation items, status pills, and verified mentor callouts.
- **Neutral Primary / Slate Black (`#202923`)**: High-contrast body text ensuring strict compliance with WCAG AAA readability standards across all form factors.
- **Neutral Secondary (`#747D77`)**: Balanced medium-gray used for secondary metadata, breadcrumbs, placeholder text, and structural timestamps.
- **Background Canvas (`#F7F8F5`)**: An ultra-clean warm off-white canvas that gives crisp definition to white surfaces without clinical sterility.
- **Surface White (`#FFFFFF`)**: Pure white reserved for lifted cards, interactive dialogue panels, and modal containers.
- **Border Crisp (`#E4E9E4`)**: Subtle hairline perimeter definitions between content cards and background space.
- **Accent Gold (`#D9A85B`)**: Used with extreme restraint exclusively for peer review star ratings, high-tier achievement milestones, and honor roll micro-badges.

## Typography

The typography architecture uses a dual-engine hierarchy:

1. **Plus Jakarta Sans** governs all headings, sub-headings, UI labels, button text, and technical taxonomy badges. Its geometric construction imparts a friendly, forward-looking energy while retaining corporate-grade sharpness.
2. **Inter** powers all informational reading surfaces: mentor bios, booking schedules, peer chat logs, and instructional reviews. Its neutral proportioning and deliberate vertical metrics ensure superior reading speed and zero optical distortion across compact screen layouts.

Headings over 24px must use tightening negative letter-spacing to counteract optical kerning expansion and preserve typographic density.

## Layout & Spacing

This design system uses a 12-column responsive fluid grid pinned to a maximum content width of 1280px on desktop surfaces.

- **Breakpoints**: Mobile (0–639px), Tablet (640–1023px), and Desktop (1024px+).
- **Desktop Grid**: 12 columns with 24px (`1.5rem`) gutters and a minimum outer canvas margin of 32px (`2rem`).
- **Tablet Grid**: 8 columns with 16px (`1rem`) gutters and 24px outer margin.
- **Mobile Grid**: 4 columns with 16px (`1rem`) gutters and 16px (`1rem`) outer margin.

Component internal padding operates on a continuous 4px/8px modular rhythm. Cards maintain generous internal breathing space (`space-lg` or 24px) to separate multi-layered student profiles and interactive calendar pickers. In dense data views—such as peer code reviews or lesson schedule tables—vertical spacing compresses to `space-sm` while maintaining strict optical alignment.

## Elevation & Depth

Visual depth is achieved through structural layering and whisper-thin outlines rather than heavy drop shadows:

- **Base Canvas**: Flat `#F7F8F5` representing the lowest structural foundation.
- **Card Tier (Level 1)**: Pure white `#FFFFFF` surface lifted by a crisp boundary line `1px solid #E4E9E4` alongside a featherweight shadow: `0 1px 3px rgba(32, 41, 35, 0.04), 0 1px 2px rgba(32, 41, 35, 0.02)`.
- **Raised & Hover Tier (Level 2)**: Applied to interactive cards upon cursor engagement and quick-view profile cards: `0 8px 16px -4px rgba(32, 41, 35, 0.06), 0 2px 4px -1px rgba(32, 41, 35, 0.02)`. The border color shifts dynamically to `#26745B` at 20% opacity.
- **Overlay & Modal Tier (Level 3)**: Modals, consultation booking drawers, and floating command dialogs: `0 20px 24px -4px rgba(23, 63, 53, 0.08), 0 8px 8px -4px rgba(23, 63, 53, 0.03)` with a solid `1px solid #E4E9E4` boundary.
- **Backdrop**: Modals deploy an overlay backdrop of `#173F35` dialed to 30% opacity with a `4px` background blur to maintain context without visual distraction.

## Shapes

The shape system is balanced and approachable, centered on `roundedness: 2` (base 8px / 0.5rem radius) to evoke academic precision without harsh technical rigidity:

- **Buttons, Text Inputs, and Form Elements**: Base radius of `8px` (`0.5rem`), providing clean click targets.
- **Cards, Modals, and Elevated Panels**: `rounded-lg` (`12px` to `16px` / `1rem`), providing a soft framing that cushions information-dense mentor profiles.
- **Badges, Tags, and Pill Counters**: Full capsule curvature (`rounded-full` / `9999px`) to immediately distinguish contextual tags from interactive rectangular buttons.

## Components

### Buttons
- **Primary**: Solid `#26745B` background with `#FFFFFF` text. Flat resting state with no blur shadow. On hover, background shifts to `#173F35` with subtle 200ms cubic-bezier transition.
- **Secondary / Subtle**: Background `#E8F1EC`, text `#26745B`, with no border. On hover, background transitions to darker `#D8E6DE`.
- **Outline**: White `#FFFFFF` background with `1px solid #E4E9E4` border and `#202923` text. Hover shifts border color to `#26745B`.
- **Icon Buttons**: Centered outline-style Lucide icons (18px or 20px) with 1.5px stroke width.

### Technical & Subject Chips / Badges
- **Academic Topics (Java, Web Dev, Cloud, SQL)**: Pill-shaped (`9999px`), background `#F7F8F5`, border `1px solid #E4E9E4`, text `#202923`, font `label-sm`.
- **Active / Selected Tags**: Background `#E8F1EC`, border `1px solid #26745B`, text `#26745B`.
- **Rating Badges**: Pill-shaped badge containing Lucide Star icon filled with `#D9A85B`, paired with text `#202923` displaying cumulative score and total peer sessions.

### Input Fields & Search Bars
- **Containers**: White `#FFFFFF` background, `1px solid #E4E9E4` border, `8px` border radius, `12px 16px` padding.
- **Typography**: Inter `14px` (`body-md`), text color `#202923`, placeholder `#747D77`.
- **Focus State**: `1px solid #26745B` accompanied by a soft non-spreading ring: `0 0 0 3px rgba(38, 116, 91, 0.12)`.

### Checkboxes & Radio Buttons
- Checkboxes use `4px` rounded corners; radio controls are circular.
- Unchecked: `1.5px solid #E4E9E4` on a white background.
- Checked: Solid `#26745B` fill with a crisp white checkmark icon or inner dot.

### Cards (Mentor Profiles & Learning Sessions)
- **Container**: Surface white (`#FFFFFF`), `16px` border radius, `1px solid #E4E9E4` border, `24px` internal padding.
- **Structure**: Top header row with mentor avatar, name, and verified major badge; middle row with skill chips (e.g., Python, Discrete Math); footer row showing session hourly rate and direct "Book Session" CTA.
- **Hover**: Transitions card border to `#26745B` (20% opacity) and applies Level 2 elevation.

### Consultation Slot Pickers
- Mini calendar day buttons styled with `8px` border radius. Available dates show `#202923` text on `#FFFFFF`; selected date fills `#26745B` with `#FFFFFF` text; booked/unavailable slots display `#747D77` with `#F7F8F5` background and diagonal strikethrough.