The four stat tiles across the top of a server: CPU and memory with a live sparkline, disk with a usage bar, uptime with a small 24-hour uptime strip.

**Built from:** `.tiles4` of `.st2` tiles, `MinecraftPanel.charts.spark` (decorative, `aria-hidden`), `.bar`, and `MinecraftPanel.charts.uptime` with `.up.sm`.

**Consumer provides:** the current value with its limit ("1.8 / 4 GiB"), the last 60 live samples for the sparklines, disk used and limit, uptime and the last 24 hourly states.

- The value is the figure; the sparkline only shows the trend and is hidden from screen readers.
- The secondary line says what the number means ("of 400 % · 4 cores", "since 17:43").
- Tiles stack two by two below 1100px and one per row on phones.
