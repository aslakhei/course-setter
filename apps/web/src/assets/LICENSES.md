# Pictures and fonts in the web app

Every picture in the app is drawn for it, as SVG in the code, under the app's own licence (AGPL-3.0):

| Picture                                                      | Where                                   |
| ------------------------------------------------------------ | --------------------------------------- |
| Start triangle (the app's mark)                              | `src/components/BrandMark.tsx`          |
| Course in thin lines on the club header and the sign-in card | `src/components/CourseMotif.tsx`        |
| Map and calendar icons                                       | `src/components/icons.tsx`              |
| Course on an event's date tile when it has no date           | `src/components/EventCard.tsx`          |
| Start, controls and finish beside the help steps             | `src/pages/HelpPage.tsx`                |
| Small line icons (arrows, chevrons, tools)                   | inline in the components that show them |

Course symbols on the map and in print are drawn from `packages/core` (ISOM 2017-2 / ISSprOM 2019).

Image files (PNG, JPEG, SVG, WebP, GIF, ICO) added to `src/` or `public/` must be listed here with their source and licence; a test checks that each one is.

| File   | Source | Licence |
| ------ | ------ | ------- |
| (none) |        |         |

## Fonts

Bundled with the app through fontsource, not loaded from Google Fonts:

| Font          | Source                                            | Licence                   |
| ------------- | ------------------------------------------------- | ------------------------- |
| Manrope       | `@fontsource-variable/manrope` (Mikhail Sharanda) | SIL Open Font License 1.1 |
| IBM Plex Mono | `@fontsource/ibm-plex-mono` (IBM)                 | SIL Open Font License 1.1 |
