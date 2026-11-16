A marketplace item, shaped like the server cards on the home page: a tinted icon tile, name and author, a status chip on the right, two lines of description, then numbers on the left and one action on the right.

**Classes:** `.card.mk2` → `.sh2` (36px `.tile` tinted with the item's hue at 22 %, `b` + `small`, `.chip` with a dot) → `p` (2-line clamp) → `.ft` (`.meta` downloads and rating, compatibility `.cmp` (`.ok`, `.wn`, `.no` color the icon; the words stay `mute`), then a 32px button). `.mk2.row` is the one-line version for lists and search results.

**Consumer provides:** icon or hue, name, author, kind, description, downloads, rating, install state and compatibility with the open server.

- One action per card, chosen by state: Install (accent), Update (white, it is the thing to do), Open (outline) when installed, nothing but the reason when incompatible.
- State is a chip with a dot and a word ("Installed", "Update 2.4.1"); compatibility is an icon plus words ("Needs Fabric"), never color alone.
- The card itself opens the DetailDialog; the button does not.
