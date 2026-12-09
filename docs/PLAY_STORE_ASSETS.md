# DimeScope: Play Store assets and upload kit

Everything you need to create the graphics with an AI tool and to fill in Google Play Console.

**Brand reference (use in every prompt)**
- App name: **DimeScope**, by **TFP Technologies**
- What it is: private, offline personal-finance calculators (mortgage, loans, debt payoff, savings, retirement, taxes, budgeting) for people in the United States
- Personality: trustworthy, calm, modern, clean, "smart money"; not flashy or crypto-like
- Primary green: `#008968` · Light green: `#1FB28C` · Dark navy: `#101820` · Light background: `#F7F9FC` · White `#FFFFFF`
- Current logo idea: a magnifying glass (the "scope") whose lens contains a small rising bar chart

---

## 1. App icon (logo)

### Prompt: copy and paste into your AI image tool

```
Design a modern, minimal mobile app icon for "DimeScope", a private personal-finance calculator app.

Concept: a bold magnifying glass whose round lens contains three small rising bar-chart bars (the "scope" that looks into your money). Optionally integrate a subtle dime/coin shape into the lens rim. No text, no letters, no numbers.

Style: flat vector, geometric, clean lines, generous padding, a single strong silhouette that still reads at 48x48 px. Soft depth is OK (one subtle gradient), but no photorealism, no 3D clutter, no drop shadows outside the shape, no glossy effects.

Colors: white symbol on a solid emerald-green background (#008968), optionally a gentle diagonal gradient from #008968 to #1FB28C. High contrast.

Canvas: 1024x1024 px, square, full-bleed background that fills the entire square. NO rounded corners, NO border, NO mockup, NO phone frame (Google Play applies its own rounded mask). Keep the symbol inside the central 66% of the canvas so nothing gets cut off when masked into a circle.

Output: PNG, 1024x1024.
```

**Ask the same tool for these variations as well** (each is a follow-up prompt):

```
Now give me the same symbol only (white magnifying glass with bars), centered on a fully TRANSPARENT background, 1024x1024 PNG, symbol occupying the central 60% of the canvas. No background color.
```
```
Now give me the same symbol as a single solid white silhouette on a transparent background (monochrome, no gradients, no inner details thinner than 3% of the width), 1024x1024 PNG, symbol inside the central 60%.
```

### Files you need from it

| File | Size | Notes | Used for |
|---|---|---|---|
| Store icon | **512×512** PNG (32-bit, ≤ 1 MB) | Downscale the 1024 version | Play Console → Main store listing → App icon |
| `assets/icon.png` | 1024×1024 PNG | Full square with green background | App icon in the app |
| `assets/android-icon-foreground.png` | 1024×1024 PNG, transparent | Symbol only, central 60% | Android adaptive icon |
| `assets/android-icon-background.png` | 1024×1024 PNG | Solid `#008968` (or the gradient), no symbol | Android adaptive icon |
| `assets/android-icon-monochrome.png` | 1024×1024 PNG, transparent | White silhouette | Android 13+ themed icon |
| `assets/splash-icon.png` | 1024×1024 PNG, transparent | Symbol only | Launch screen |

> **Important:** the store icon must match the icon inside the app. If you change the logo, give me the new files and I'll put them into `assets/` and rebuild the AAB (version 1.0.0 → keep, or bump if already uploaded).

---

## 2. Feature graphic (1024×500)

### Prompt

```
Create a Google Play "feature graphic" banner for the app "DimeScope" by TFP Technologies, a private, offline personal-finance calculator app (mortgage, loans, savings, retirement).

Canvas: exactly 1024 x 500 px, landscape. Flat, modern, premium fintech style.

Background: smooth diagonal gradient from deep emerald #006B52 (left) to #1FB28C (right), with very subtle abstract shapes (soft circles or faint chart lines) at low opacity. No busy patterns.

Left side: the DimeScope logo symbol (white magnifying glass whose lens contains three rising bar-chart bars), about 260 px tall.

Right side, left-aligned text in white, clean geometric sans-serif (like Inter, Manrope or SF Pro):
  Line 1 (large, bold): "DimeScope"
  Line 2 (medium): "Mortgage & Finance Calculators"
  Line 3 (small, 80% opacity): "Private · Offline · No sign-up"

Optional: on the far right, a slightly tilted modern smartphone showing a clean finance app screen with a donut chart and "$2,672.62 per month"; keep it simple and partially cropped by the right edge.

Rules: keep all text and the logo inside the central safe area (at least 60 px from every edge). No "best", "#1", awards, ratings, prices, or download badges. No people. No fake bank logos. High contrast, readable at small sizes.

Output: PNG or JPG, 1024x500, NO transparency.
```

**Play requirements:** 1024 × 500 px, JPG or 24-bit PNG **without transparency**, ≤ 15 MB.

---

## 3. Phone screenshots

> ⚠️ **Play policy:** screenshots must show the **real app**. Don't let an AI *invent* app screens; Google can reject or remove listings with misleading images. The right workflow:
> 1. Take **real screenshots** from the app (I can capture clean ones for you from the emulator, or use your phone: Power + Volume-down).
> 2. Use an AI/design tool (Canva, Figma, AppLaunchpad, Previewed, or an image AI that accepts an uploaded image) **only to frame them**: phone mockup + headline + background.

### Requirements
- **4 to 8 screenshots** (minimum 2; 4+ needed for featuring)
- **1080 × 1920 px** (9:16 portrait), JPG or 24-bit PNG, no transparency
- Each side between 320 and 3840 px, and the long side at most 2× the short side

### Which real screens to capture (in this order)

| # | Screen to capture in the app | Headline | Sub-headline |
|---|---|---|---|
| 1 | Mortgage → Results (big $2,672.62 card + breakdown) | Know your real monthly payment | Principal, interest, taxes, insurance & PMI |
| 2 | Mortgage → scroll to the donut "Monthly cost composition" + balance chart | See where every dollar goes | Clear charts, no spreadsheets |
| 3 | Mortgage → Explore extra principal (interest saved) | Pay off your home sooner | See how extra payments save interest |
| 4 | Compare screen with two saved scenarios | Compare options side by side | Rates, terms and totals at a glance |
| 5 | Debt avalanche / snowball result | Become debt-free faster | Avalanche & snowball payoff plans |
| 6 | Retirement planner projection chart | Plan your retirement | See your savings grow over time |
| 7 | Home screen (dark mode) | 63 calculators. One private app. | Works offline · No account · Your numbers stay on your device |
| 8 | Saved tab or Planning tools | Save scenarios and plans | Goals, budgets, loans and net worth |

### Prompt for framing each screenshot (attach the real screenshot to the AI tool)

```
Create a Google Play Store screenshot, exactly 1080 x 1920 px, portrait, using the attached app screenshot EXACTLY as provided. Do not redraw, alter, translate or invent any part of the app screen; place it as an image.

Layout:
- Background: soft vertical gradient from #F7F9FC (top) to #E3F3EE (bottom), with a faint emerald (#008968) abstract curve in one corner at 10% opacity.
- Top 28% of the canvas: headline text, centered, dark navy #101820, bold modern sans-serif (Inter/Manrope), max 2 lines:
  "<HEADLINE>"
  and below it a smaller sub-headline in #556270:
  "<SUB-HEADLINE>"
- Bottom 72%: a modern, thin-bezel black smartphone mockup (no brand, no notch logo) containing the attached screenshot, centered, slightly overlapping the bottom edge, with a soft natural shadow.

Rules: text must stay at least 60 px from the edges. No ratings, awards, "best", "#1", prices, download badges, or people. Clean, premium fintech look consistent across a series.

Output: PNG, 1080x1920, no transparency.
```
Replace `<HEADLINE>` and `<SUB-HEADLINE>` with the values from the table, one screenshot at a time. For screenshot 7 (dark mode), use the dark variant: background gradient `#101820` → `#0E2A24`, headline white, sub-headline `#A2AFBB`.

### Tablet screenshots (optional)
The app works on tablets. Adding **7-inch and 10-inch tablet screenshots** (up to 8 each, landscape or portrait, ≥ 1080 px on the short side for 10-inch) improves how the listing looks on tablets. Optional for launch.

---

## 4. Optional: promo video
A YouTube URL (public or unlisted, ads off, ~30 s). Simple screen recording of: open app → mortgage result → charts → save → compare → dark mode. Optional; skip for launch if you like.

---

## 5. Everything to upload / fill in Play Console

### A. Create app
| Field | Value |
|---|---|
| App name | `DimeScope: Mortgage & Finance` |
| Default language | English (United States) – en-US |
| App or game | App |
| Free or paid | **Free** (cannot change to paid later) |
| Declarations | Developer Program Policies ✔ · US export laws ✔ |

### B. Main store listing (Grow users → Store presence → Main store listing)
| Item | Value / file |
|---|---|
| App name (≤ 30) | `DimeScope: Mortgage & Finance` |
| Short description (≤ 80) | `Mortgage, loan, debt payoff & retirement calculators. Private and offline.` |
| Full description (≤ 4000) | Copy from [STORE_LISTING.md](../STORE_LISTING.md) → "Full description" |
| App icon | 512×512 PNG |
| Feature graphic | 1024×500 JPG/PNG |
| Phone screenshots | 4–8 × 1080×1920 |
| Tablet screenshots | optional |
| Video | optional YouTube URL |

### C. Store settings
| Item | Value |
|---|---|
| App category | **Finance** |
| Tags | Calculator, Personal finance, Budgeting, Loans (pick the closest available) |
| Email | `tech@tfptechnologies.in` |
| Phone | optional |
| Website | `https://tfptechnologies.in` (or your DimeScope page) |
| External marketing | your choice |

### D2. App content changes for version 2.0.0 (ads, analytics, update notices)
Update these **before** sending 2.0.0 for review. Everything else stays as in D.

| Section | Answer |
|---|---|
| Privacy policy | Upload the updated `docs/privacy-policy.html` (effective December 9, 2026) to the same public URL |
| Ads | **Yes, my app contains ads** |
| Advertising ID | **Yes**. Purpose: **Advertising or marketing** (and **Analytics**, which the Google Mobile Ads SDK also uses it for) |
| Data safety: collects or shares data? | **Yes** |
| Data safety: data types (collected **and shared**, by the Google Mobile Ads SDK) | **Location → Approximate location** (from IP address); **App activity → App interactions**; **App info and performance → Crash logs, Diagnostics**; **Device or other IDs** (advertising ID, app set ID) |
| Data safety: data types (collected, **not shared**, by Firebase) | **App activity → App interactions** (Analytics); **Device or other IDs** (app-instance ID and Firebase installation ID; Analytics and App functionality); **App info and performance → Diagnostics** (Analytics). Analytics data is **optional**: users can turn off "Share usage analytics" |
| Data safety: purposes | **Advertising or marketing**, **Analytics**, **App functionality** (update notices), **Fraud prevention, security, and compliance** |
| Data safety: required or optional | Device IDs and app interactions are **required** for ads; approximate location and diagnostics are collected automatically. Mark the data as **not ephemeral**. Users control personalization through the consent message |
| Data safety: encrypted in transit | **Yes** |
| Data safety: users can request deletion | **No account exists**, so answer no for account deletion. Local data deletion is in Settings → Your data |
| Target audience | Keep **18 and over**. Do **not** add under-13 groups (ads are not configured for children) |

Re-check Google's current "Google Mobile Ads SDK data disclosure" page before submitting, in case Google has changed what the SDK collects.

### D. App content (Policy → App content): version 1.0.0, no ads
| Section | Answer |
|---|---|
| Privacy policy | Public URL of `docs/privacy-policy.html` once uploaded to your site |
| Ads | **No, my app does not contain ads** |
| App access | All functionality is available without special access |
| Content rating | Fill in the IARC questionnaire: category *Reference, News, or Educational / Utility*; answer **No** to violence, sexual content, language, drugs, gambling, user interaction/user-generated content, sharing location, digital purchases. Expected rating: Everyone / PEGI 3 |
| Target audience | **18 and over** (you can include 13–17; do not select under 13) |
| Data safety | Collects or shares data? **No**. Encrypted in transit: not applicable. Account creation: none |
| Advertising ID | **No** |
| Financial features | Select **"My app doesn't provide any financial features"** if listed as an option, or the closest option such as *calculators / informational tools only*. DimeScope offers no loans, banking, payments, investing, crypto or credit |
| Government app | No |
| News app | No |
| Health | No health features |

### E. Release
| Item | Value |
|---|---|
| App bundle | `builds/DimeScope-1.0.0-playstore.aab` |
| Play App Signing | Accept (Google holds the app-signing key; your upload key is in `D:\AndroidBuild\signing\`) |
| Release name | `1.0.0 (1)` |
| Release notes (en-US) | `Welcome to DimeScope! 63 private, offline calculators for mortgages, loans, debt payoff, savings, retirement, income, and budgeting, with saved scenarios, side-by-side comparisons, PDF/CSV export, and planning tools.` |
| Countries | **United States** (calculators use US tax rules; add more later if you localize) |
| Tracks | Internal testing → Closed testing (12+ testers, 14 days, if your account requires it) → Production |

### F. Account items (one-time)
- Developer account identity verification and phone verification completed
- Developer name on the store: **TFP Technologies**
- Developer contact email and (for organization accounts) address/D-U-N-S as requested by Google

---

## 6. Final checklist before "Send for review"
- [ ] 512×512 icon, 1024×500 feature graphic, 4–8 screenshots uploaded
- [ ] Icon in the app matches the store icon (rebuild the AAB if you changed the logo)
- [ ] Privacy policy live at a public URL and entered in App content
- [ ] All App content sections show a green ✔
- [ ] AAB uploaded to Internal testing and tested on a real phone
- [ ] Closed testing finished (if required), then Production release with United States selected
