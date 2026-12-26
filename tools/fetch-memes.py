#!/usr/bin/env python3
"""Re-fetch the reaction images in memes/ from Wikimedia Commons.

Provenance, so nobody has to take the licensing on trust. Only licences that permit redistribution are accepted: public domain, CC0,
CC BY, CC BY-SA. NonCommercial and NoDerivatives are refused, because this
ships in a public repository anyone may fork. Author and licence are printed
for every image so they can be checked against the credits in js/memes.js —
which is the attribution CC BY and CC BY-SA require, and the reason the app
shows a credits list at all.

    python3 tools/fetch-memes.py            # verify licences and re-download
    python3 tools/fetch-memes.py --check    # verify only, touch nothing

The captions and the right/wrong tagging live in js/memes.js, not here.
"""

import argparse
import json
import os
import re
import struct
import subprocess
import sys
import time

# Licences that allow redistribution. NonCommercial and NoDerivatives are
# refused: this ships in a public repository that anyone may fork.
FREE = re.compile(r"^(public domain|cc0|cc by)", re.I)
NONFREE = re.compile(r"-nc|-nd|noncommercial|noderiv", re.I)

UA = "reaction-image-fetcher/1.0"
API = "https://commons.wikimedia.org/w/api.php"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), os.pardir, "memes")

# slug -> Commons file title. The slug is what js/memes.js references.
FILES = {
    # memes and animals that have been memes
    "selfie": "File:Macaca cropped 2.jpg",
    "shiba": "File:0O9A7873 拷贝.jpg",
    "shibayell": "File:2020-09-22 barking Shiba Inus.jpg",
    "otter": "File:Celebrate Sea Otter Awareness Week! (15259513562).jpg",
    "otterhold": "File:A sea otter floats peacefully on its back. (8eb19671-1dd8-b71b-0b26-b95026b7f95d).jpg",
    "fennec": "File:2009-03-07Vulpes zerda016.jpg",
    "moodeng": "File:Moo deng หมูเด้ง (2024-09-10) - img 01.jpg",
    "notbroken": "File:Aalolcat notbroken.jpg",
    "sloth": "File:Bicho-preguiça (Folivora).jpg",
    "raccoons": "File:3a7494fb935f47e1d80e804671e8605a.jpg",
    "prairiedog": "File:Black Tailed Prairie Dog Greycliff Montana 2007.jpg",
    "grumpy": "File:Grumpy Cat by Gage Skidmore.jpg",
    "seriouscat": "File:CatLolCatExample.jpg",
    "nowwhat": "File:Now what kitty.jpg",
    "manul": "File:Otocolobus manul by Henry Söderlund.jpg",
    "shoebill": "File:Balaeniceps rex -East Africa-8.jpg",
    "meerkat": "File:-i---i- (6087261544).jpg",
    "closed": "File:2008-01-13 a Shiba Inu in Tainan.jpg",
    "raccoonyell": "File:-3340- Yawning raccoon (26247775177).jpg",
    "moodengfloor": "File:Moo deng หมูเด้ง (2024-09-14) - img.jpg",
    "owl": "File:-i---i- (3042813244).jpg",
    "hedgehog": "File:A Yawn of My Hedgehog (2).jpg",
    "rainraccoon": "File:A Raccoon in the rain.jpg",
    # photographs, freely licensed
    "retriever": "File:Golden Retriever with tongue out.jpg",
    "bouncing":  "File:Maltipoo dog bouncing (11875).jpg",
    "tongueout": "File:Dog sticking its tongue out a little bit (24044).jpg",
    "puppy":     "File:Mixed-breed dog Labradoodle Miniature poodle puppy 6 weeks outdoors grass yawn open mouth (hund blandingsrase puddel-valp på gress gjesper med åpen munn) Tjøme Norway 2022-06 DSC06973.jpg",
    "outraged":  "File:2008-08-20 IMG 1883 Cat just yawning.jpg",
    "badouzi":   "File:2017-02-05 Yawning cat at Badouzi.jpg",
    "deadpan":   "File:2020-11-11 21 50 05 A tabby cat yawning while lying in a box in the Franklin Farm section of Oak Hill, Fairfax County, Virginia.jpg",
    "sneer":     "File:2021-04-03 16-39-15 chat.jpg",
    "istanbul":  "File:A feral cat in Istanbul-2014-01-23-2.jpg",
    "ava":       "File:Ava Yawning.jpg",
    "bart":      "File:Bart - Flickr - dcJohn.jpg",
    "blini":     "File:Blini58673737.jpg",
    # pandas and friends
    "panda":      "File:A Happy Panda.jpg",
    "fubao":      "File:Fubao Panda.jpg",
    "acrobat":    "File:Acrobatics giant Panda.jpg",
    "redpanda":   "File:Chinese Red Panda 523440542.jpg",
    "curiousred": "File:Curious Red Panda in Langtang National Park.jpg",
    "capybara":   "File:046 Capybara by the river in Encontro das \u00c1guas State Park Photo by Giles Laurent.jpg",
    "ipe":        "File:028 Capybara and Pink Ip\u00ea trees in Encontro das \u00c1guas State Park Photo by Giles Laurent.jpg",
    "quokka":     "File:Curious Quokka.jpg",
}

# A meme card is at most ~360 CSS px wide. Commons snaps to its own buckets,
# so this asks for 460 and gets 500 — enough for a 2x display, small enough
# that ten of them stay under a megabyte in the offline precache.
WIDTH = 460


def api(**params):
    params.setdefault("format", "json")
    params.setdefault("action", "query")
    args = ["curl", "-sS", "--retry", "14", "--retry-delay", "20", "--fail", "-A", UA, "-G", API]
    for key, value in params.items():
        args += ["--data-urlencode", "%s=%s" % (key, value)]
    # curl waits out Retry-After by itself when Commons says it is busy
    done = subprocess.run(args, capture_output=True, text=True, timeout=600)
    if done.returncode:
        raise SystemExit("commons request failed: " + done.stderr.strip())
    return json.loads(done.stdout)


def imageinfo(titles):
    """title -> {thumb, license, restrictions, artist, descurl}"""
    out = {}
    # the API takes a bounded number of titles per call
    batch = list(titles)
    for start in range(0, len(batch), 50):
        chunk = batch[start:start + 50]
        pages = api(titles="|".join(chunk), prop="imageinfo",
                    iiprop="url|extmetadata", iiurlwidth=WIDTH)["query"]["pages"]
        for page in pages.values():
            info = (page.get("imageinfo") or [None])[0]
            if not info:
                out[page["title"]] = None
                continue
            meta = info.get("extmetadata", {})
            get = lambda k: (meta.get(k) or {}).get("value", "")
            out[page["title"]] = {
                "thumb": (info.get("thumburl") or "").split("?")[0],
                "descurl": info.get("descriptionurl", ""),
                "license": get("LicenseShortName").strip(),
                "restrictions": get("Restrictions").strip(),
                "artist": re.sub(r"<[^>]+>", "", get("Artist")).strip(),
            }
    return out


def jpeg_size(path):
    """(width, height), or None when the bytes are not a JPEG at all — the
    thumbnailer answers with an HTML error page for widths it will not make."""
    data = open(path, "rb").read()
    if not data.startswith(b"\xff\xd8"):
        return None
    i = 2
    while i < len(data) - 9:
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker in (0xC0, 0xC1, 0xC2):
            height, width = struct.unpack(">HH", data[i + 5:i + 9])
            return width, height
        if marker in (0xD8, 0xD9) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        i += 2 + struct.unpack(">H", data[i + 2:i + 4])[0]
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true",
                    help="verify licences without downloading")
    args = ap.parse_args()

    data = imageinfo(FILES.values())
    rejected = []
    approved = []

    for slug, title in FILES.items():
        info = data.get(title)
        if not info:
            rejected.append((slug, "not found on Commons"))
        elif not FREE.match(info["license"]) or NONFREE.search(info["license"]):
            rejected.append((slug, "licence %r does not permit redistribution"
                             % info["license"]))
        elif info["restrictions"]:
            rejected.append((slug, "carries restrictions: " + info["restrictions"]))
        else:
            approved.append((slug, info))

    for slug, info in sorted(approved):
        print("  ok      %-11s %-13s %s" % (slug, info["license"], info["artist"][:36]))
    for slug, why in sorted(rejected):
        print("  REJECT  %-10s %s" % (slug, why))

    if rejected:
        raise SystemExit("\n%d image(s) failed the licence check; nothing written."
                         % len(rejected))
    if args.check:
        print("\nAll %d redistributable, no restrictions." % len(approved))
        return

    os.makedirs(OUT, exist_ok=True)
    total = 0
    for slug, info in sorted(approved):
        path = os.path.join(OUT, slug + ".jpg")
        # Commons rate-limits a burst and answers with an HTML error page, so a
        # download is only accepted once it parses as a JPEG. Paced and retried
        # rather than hammered.
        size = None
        for attempt in range(4):
            if attempt:
                time.sleep(2 * attempt)
            subprocess.run(["curl", "-sSL", "--retry", "2", "--max-time", "30",
                            "-A", UA, "-o", path, info["thumb"]], check=True)
            size = jpeg_size(path)
            if size:
                break
        if not size:
            if os.path.exists(path):
                os.remove(path)
            raise SystemExit("%s: Commons would not serve a JPEG (rate limited?)" % slug)
        total += os.path.getsize(path)
        print("  wrote   %-11s %dx%d  %d bytes" % (slug, size[0], size[1],
                                                   os.path.getsize(path)))
        time.sleep(0.4)

    print("\n%d images, %d KB total." % (len(approved), round(total / 1024)))
    print("Remember: memes/ is precached, so bump CACHE in sw.js when it changes.")


if __name__ == "__main__":
    sys.exit(main())
