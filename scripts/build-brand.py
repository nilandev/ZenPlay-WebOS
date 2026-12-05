#!/usr/bin/env python3
"""
Builds every ZenPlay logo and icon from one definition: an amber open ring
(faded) around three stacked play shapes, on a warm black tile whose top is
lifted with a soft amber glow so the icon keeps its edge on dark wallpapers.

    python3 scripts/build-brand.py        # needs rsvg-convert + ImageMagick, and fontTools

Writes, in this repo:
  public/brand/*.svg              the brand sources (mark, icon, splash, launcher background)
  webos-meta/*.png                webOS launcher icons, splash and background image
  public/brand/store/*.png        LG Content Store icon
  index.html                      the boot splash (inline copy of zenplay-splash.svg)
and, when the Kotlin repo sits beside this one (../ZenPlay-Kotlin):
  androidApp + tvApp res/drawable  adaptive-icon vectors (phone) and themed-icon vectors (both)
  iosApp Assets.xcassets           AppIcon-1024 and LaunchLogo
  shared composeResources          the in-app mark (BrandMark)
  store/google-play                Play listing icon
  store/app-store/in-app-purchases App Store in-app purchase promo images (Lifetime, 7-day Trial), SVG + PNG
The Android TV PNGs come from ZenPlay-Kotlin/tvApp/branding/generate.sh, which reads the brand SVGs written here.

Edit the constants below, never the generated files.
"""
import math
import pathlib
import re
import subprocess

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parents[1]
BRAND = ROOT / "public" / "brand"
KOTLIN = ROOT.parent / "ZenPlay-Kotlin"

# ---- The mark (512-unit box) ------------------------------------------------------------------

CX = CY = 256
RING_R = 178                 # radius of the ring's centre line
RING_W = 34                  # stroke width
RING_START = -28             # degrees (screen: clockwise from 3 o'clock); the opening sits at the top right
RING_SWEEP = 300             # the drawn part; the other 60° is the opening
RING_OPACITY = 0.4           # faded, so the stack carries the colour

STACK_SCALE = 0.72           # the stack inside the ring, nudged right of centre so the play shapes look centred
STACK_STROKE = 30            # rounded corners, before scaling
STACK_COLOURS = ("#B8431A", "#E8771A", None)   # back, middle; the front uses the amber gradient
STACK_MONO_ALPHA = (0.35, 0.65, 1.0)

AMBER_LIGHT, AMBER, EMBER = "#FFD780", "#F5A524", "#D9541E"
STAGE = "#080706"            # the app's background
TILE_LIFT = ("#5C3C17", "#20160B", "#110C08")   # the icon tile: lifted top → base
TEXT = "#F7F5F2"


def ring_points():
    a0, a1 = math.radians(RING_START), math.radians(RING_START + RING_SWEEP)
    return (CX + RING_R * math.cos(a0), CY + RING_R * math.sin(a0)), (CX + RING_R * math.cos(a1), CY + RING_R * math.sin(a1))


def ring_path():
    (x0, y0), (x1, y1) = ring_points()
    large = 1 if RING_SWEEP > 180 else 0
    return f"M{x0:.2f} {y0:.2f} A{RING_R} {RING_R} 0 {large} 1 {x1:.2f} {y1:.2f}"


def stack_triangles():
    """Three play shapes (back to front), already scaled into place."""
    def t(x, y):
        return 262 + STACK_SCALE * (x - 251), 256 + STACK_SCALE * (y - 256)
    tris = []
    for dx in (0, 46, 92):
        pts = [t(136 + dx, 178), t(136 + dx, 334), t(274 + dx, 256)]
        tris.append(pts)
    return tris


def tri_path(pts):
    (a, b), (c, d), (e, f) = pts
    return f"M{a:.2f} {b:.2f} L{c:.2f} {d:.2f} L{e:.2f} {f:.2f} Z"


STROKE = STACK_STROKE * STACK_SCALE
FRONT = stack_triangles()[2]
FRONT_BOX = (FRONT[0][0], FRONT[0][1], FRONT[2][0], FRONT[1][1])   # x0 y0 x1 y1 of the front shape

DEFS = (
    f'<linearGradient id="ring" gradientUnits="userSpaceOnUse" x1="{CX - RING_R}" y1="{CY + RING_R}" x2="{CX + RING_R}" y2="{CY - RING_R}">'
    f'<stop offset="0" stop-color="{EMBER}"/><stop offset="0.5" stop-color="{AMBER}"/><stop offset="1" stop-color="{AMBER_LIGHT}"/></linearGradient>'
    f'<linearGradient id="play" gradientUnits="userSpaceOnUse" x1="{FRONT_BOX[0]:.2f}" y1="{FRONT_BOX[1]:.2f}" x2="{FRONT_BOX[2]:.2f}" y2="{FRONT_BOX[3]:.2f}">'
    f'<stop offset="0" stop-color="{AMBER_LIGHT}"/><stop offset="1" stop-color="{AMBER}"/></linearGradient>'
)
TILE_DEFS = (
    f'<radialGradient id="tile" gradientUnits="userSpaceOnUse" cx="256" cy="0" r="{512 * 1.15:.1f}">'
    f'<stop offset="0" stop-color="{TILE_LIFT[0]}"/><stop offset="0.55" stop-color="{TILE_LIFT[1]}"/><stop offset="1" stop-color="{TILE_LIFT[2]}"/></radialGradient>'
)


def mark_markup():
    ring = (f'<path d="{ring_path()}" fill="none" stroke="url(#ring)" stroke-width="{RING_W}" '
            f'stroke-linecap="round" opacity="{RING_OPACITY}"/>')
    shapes = []
    for pts, colour in zip(stack_triangles(), STACK_COLOURS):
        paint = colour or "url(#play)"
        shapes.append(f'<path d="{tri_path(pts)}" fill="{paint}" stroke="{paint}" stroke-width="{STROKE:.1f}" stroke-linejoin="round"/>')
    return ring + "".join(shapes)


MARK = mark_markup()

# ---- The wordmark: "ZenPlay" in Poppins SemiBold, outlined ------------------------------------

# The logo wordmark stays in Poppins (brand artwork); the apps themselves use Google Sans.
BRAND_FONTS = ROOT / "scripts" / "brand-fonts"
FONT = BRAND_FONTS / "poppins_semibold.ttf"


def wordmark():
    """Two paths ('Zen' in warm white, 'Play' in amber), in font units with y up flipped to SVG y down; plus width and cap height."""
    font = TTFont(FONT)
    glyphs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
    cap = font["OS/2"].sCapHeight
    parts, x = [], 0
    for word, colour in (("Zen", TEXT), ("Play", AMBER)):
        pen = SVGPathPen(glyphs)
        for ch in word:
            name = cmap[ord(ch)]
            glyphs[name].draw(TransformPen(pen, (1, 0, 0, -1, x, 0)))
            x += hmtx[name][0]
        parts.append(f'<path d="{pen.getCommands()}" fill="{colour}"/>')
    return "".join(parts), x, cap


WORD, WORD_W, WORD_CAP = wordmark()

# ---- SVG files ----------------------------------------------------------------------------------


def svg(w, h, body, defs="", label="ZenPlay"):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="{label}">'
            f"<defs>{DEFS}{defs}</defs>{body}</svg>\n")


def icon_svg():
    return svg(512, 512, f'<rect width="512" height="512" fill="url(#tile)"/>{MARK}', TILE_DEFS)


def stage_svg(w, h, mark_x, mark_y, mark_scale, word_px, word_cx, word_baseline, glow_cx, glow_cy, glow_r):
    """A warm stage with a soft amber glow, the mark, and the wordmark centred under it."""
    s = word_px / WORD_W
    word_x = word_cx - word_px / 2
    defs = (f'<radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="{glow_cx}" cy="{glow_cy}" r="{glow_r}">'
            f'<stop offset="0" stop-color="#3A240C" stop-opacity="1"/><stop offset="0.35" stop-color="#2A1A09" stop-opacity="0.75"/>'
            f'<stop offset="0.7" stop-color="#1A1108" stop-opacity="0.3"/><stop offset="1" stop-color="#1A1108" stop-opacity="0"/></radialGradient>'
            f'<linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{STAGE}" stop-opacity="0"/>'
            f'<stop offset="1" stop-color="{STAGE}" stop-opacity="0.9"/></linearGradient>')
    body = (f'<rect width="{w}" height="{h}" fill="{STAGE}"/><rect width="{w}" height="{h}" fill="url(#glow)"/>'
            f'<rect y="{h * 0.6:.0f}" width="{w}" height="{h * 0.4:.0f}" fill="url(#floor)"/>'
            f'<g id="mark" transform="translate({mark_x:.2f} {mark_y:.2f}) scale({mark_scale})">{MARK}</g>'
            f'<g id="wordmark" data-width="{WORD_W}" data-cap="{WORD_CAP}" '
            f'transform="translate({word_x:.2f} {word_baseline:.2f}) scale({s:.5f})">{WORD}</g>')
    return svg(w, h, body, defs)


SPLASH = stage_svg(1920, 1080, 704, 199, 1.0, 430, 960, 840, 960, 470, 860)
LAUNCHER_BG = stage_svg(1920, 1080, 918.8, 128.8, 1.45, 520, 1290, 950, 1290, 500, 1000)

FILES = {
    "zenplay-mark.svg": svg(512, 512, MARK, label="ZenPlay"),
    "zenplay-mark-transparent.svg": svg(512, 512, MARK, label="ZenPlay"),
    "zenplay-icon.svg": icon_svg(),
    "zenplay-icon-flat.svg": icon_svg(),
    "zenplay-splash.svg": SPLASH,
    "zenplay-launcher-background.svg": LAUNCHER_BG,
}
for name, text in FILES.items():
    (BRAND / name).write_text(text)


def render(src: pathlib.Path, w: int, h: int, out: pathlib.Path, opaque: str | None = None):
    out.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["rsvg-convert", "-w", str(w), "-h", str(h), str(src), "-o", str(out)], check=True)
    if opaque:   # app stores want icons without an alpha channel
        subprocess.run(["magick", str(out), "-background", opaque, "-alpha", "remove", "-alpha", "off", str(out)], check=True)


# ---- webOS ---------------------------------------------------------------------------------------

META = ROOT / "webos-meta"
render(BRAND / "zenplay-icon.svg", 400, 400, META / "icon.png", TILE_LIFT[2])
render(BRAND / "zenplay-icon.svg", 400, 400, META / "largeIcon.png", TILE_LIFT[2])
render(BRAND / "zenplay-splash.svg", 1920, 1080, META / "splash.png")
render(BRAND / "zenplay-launcher-background.svg", 1920, 1080, META / "bgImage.png")
render(BRAND / "zenplay-icon.svg", 400, 400, BRAND / "store" / "zenplay-store-icon-400x400.png", TILE_LIFT[2])

appinfo = META / "appinfo.json"
appinfo.write_text(re.sub(r'"iconColor": "#[0-9A-Fa-f]{6}"', f'"iconColor": "{TILE_LIFT[2]}"', appinfo.read_text()))

# The boot splash is part of index.html (on screen from the first paint): the splash SVG, inline.
index = ROOT / "index.html"
inline = SPLASH.strip().replace('width="1920" height="1080" role="img" aria-label="ZenPlay"',
                                'preserveAspectRatio="xMidYMid slice" style="display:block;width:100%;height:100%"')
html = index.read_text()
html = re.sub(r'(<div id="boot-splash"[^>]*>)<svg.*?</svg>(</div>)', lambda m: m.group(1) + inline + m.group(2), html, flags=re.S)
html = html.replace("background: #08090b;\n        transition: opacity", f"background: {STAGE.lower()};\n        transition: opacity")
index.write_text(html)

# ---- Kotlin apps (Android phone, Android TV, iOS) -----------------------------------------------

if KOTLIN.exists():
    # In-app mark (BrandMark on the welcome screen).
    (KOTLIN / "shared/src/commonMain/composeResources/files/zenplay-mark.svg").write_text(FILES["zenplay-mark.svg"])

    # iOS: the App Store icon (opaque) and the launch logo.
    ios = KOTLIN / "iosApp/iosApp/Assets.xcassets"
    render(BRAND / "zenplay-icon.svg", 1024, 1024, ios / "AppIcon.appiconset/AppIcon-1024.png", TILE_LIFT[2])
    for name, px in (("LaunchLogo.png", 120), ("LaunchLogo@2x.png", 240), ("LaunchLogo@3x.png", 360)):
        render(BRAND / "zenplay-mark.svg", px, px, ios / "LaunchLogo.imageset" / name)

    # Play listing icon (phone app).
    render(BRAND / "zenplay-icon.svg", 512, 512, KOTLIN / "store/google-play/metadata/android/en-US/images/icon.png", TILE_LIFT[2])

    # Android adaptive icon. The 512 artwork maps onto the launcher's visible 72 dp, centred in the 108 dp canvas;
    # the ring's outer edge (radius 195) stays inside the 66 dp safe circle every launcher mask keeps.
    S = 72 / 512

    def argb(hex_colour, alpha=1.0):
        return f"#{round(alpha * 255):02X}{hex_colour.lstrip('#').upper()}"

    def vector(body, comment):
        return ('<?xml version="1.0" encoding="utf-8"?>\n'
                f'<!-- {comment} Generated by ZenPlay-WebOs/scripts/build-brand.py: edit that, not this file. -->\n'
                '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
                '    xmlns:aapt="http://schemas.android.com/aapt"\n'
                '    android:width="108dp" android:height="108dp"\n'
                '    android:viewportWidth="108" android:viewportHeight="108">\n'
                f'{body}</vector>\n')

    def gradient(kind, attrs, stops):
        items = "".join(f'                <item android:offset="{o}" android:color="{c}"/>\n' for o, c in stops)
        return (f'            <aapt:attr name="android:{kind}">\n'
                f'                <gradient {attrs}>\n{items}                </gradient>\n'
                f'            </aapt:attr>\n')

    group_open = f'    <group android:translateX="18" android:translateY="18" android:scaleX="{S:.6f}" android:scaleY="{S:.6f}">\n'

    # Background: the lifted tile, a radial glow from the top of the visible area.
    background = vector(
        f'    <path android:pathData="M0,0h108v108h-108z" android:fillColor="{argb(TILE_LIFT[2])}"/>\n'
        '    <path android:pathData="M0,0h108v108h-108z">\n'
        + gradient("fillColor", f'android:type="radial" android:centerX="54" android:centerY="18" android:gradientRadius="{72 * 1.15:.1f}"',
                   [(0, argb(TILE_LIFT[0])), (0.55, argb(TILE_LIFT[1])), (1, argb(TILE_LIFT[2]))])
        + '    </path>\n',
        "Adaptive icon background: the warm tile, lifted at the top so it keeps an edge on dark wallpapers.")

    (x0, y0), (x1, y1) = ring_points()
    ring_grad = gradient("strokeColor", f'android:type="linear" android:startX="{CX - RING_R}" android:startY="{CY + RING_R}" '
                                        f'android:endX="{CX + RING_R}" android:endY="{CY - RING_R}"',
                         [(0, argb(EMBER)), (0.5, argb(AMBER)), (1, argb(AMBER_LIGHT))])
    ring_xml = (f'        <path android:pathData="{ring_path()}" android:strokeWidth="{RING_W}" android:strokeLineCap="round" '
                f'android:strokeAlpha="{RING_OPACITY}">\n{ring_grad}        </path>\n')
    shapes_xml = ""
    for pts, colour in zip(stack_triangles(), STACK_COLOURS):
        common = f'android:pathData="{tri_path(pts)}" android:strokeWidth="{STROKE:.1f}" android:strokeLineJoin="round"'
        if colour:
            shapes_xml += f'        <path {common} android:fillColor="{argb(colour)}" android:strokeColor="{argb(colour)}"/>\n'
        else:
            grad_attrs = (f'android:type="linear" android:startX="{FRONT_BOX[0]:.2f}" android:startY="{FRONT_BOX[1]:.2f}" '
                          f'android:endX="{FRONT_BOX[2]:.2f}" android:endY="{FRONT_BOX[3]:.2f}"')
            stops = [(0, argb(AMBER_LIGHT)), (1, argb(AMBER))]
            shapes_xml += (f'        <path {common}>\n' + gradient("fillColor", grad_attrs, stops)
                           + gradient("strokeColor", grad_attrs, stops) + '        </path>\n')
    foreground = vector(group_open + ring_xml + shapes_xml + '    </group>\n',
                        "Adaptive icon foreground: the faded amber ring and the Channel Stack.")

    mono_shapes = "".join(
        f'        <path android:pathData="{tri_path(pts)}" android:fillColor="#FFFFFFFF" android:fillAlpha="{a}" '
        f'android:strokeColor="#FFFFFFFF" android:strokeAlpha="{a}" android:strokeWidth="{STROKE:.1f}" android:strokeLineJoin="round"/>\n'
        for pts, a in zip(stack_triangles(), STACK_MONO_ALPHA))
    monochrome = vector(
        group_open
        + f'        <path android:pathData="{ring_path()}" android:strokeColor="#FFFFFFFF" android:strokeAlpha="{RING_OPACITY}" '
          f'android:strokeWidth="{RING_W}" android:strokeLineCap="round"/>\n'
        + mono_shapes + '    </group>\n',
        "Android 13+ themed icon: one colour, tinted by the launcher; the layers keep their depth as opacity.")

    phone = KOTLIN / "androidApp/src/main/res/drawable"
    (phone / "ic_launcher_background.xml").write_text(background)
    (phone / "ic_launcher_foreground.xml").write_text(foreground)
    (phone / "ic_launcher_monochrome.xml").write_text(monochrome)
    (KOTLIN / "tvApp/src/main/res/drawable/ic_launcher_monochrome.xml").write_text(monochrome)

    # App Store in-app purchase promo images (1024 × 1024, opaque): the app icon over a warm stage, the
    # product's name and one line about it. Text is outlined from the bundled Poppins, so rendering needs no fonts.
    FONTS = BRAND_FONTS

    def outline(runs, font_file, size):
        """runs: [(text, colour)] set in one line; returns (svg paths at origin baseline, width in px)."""
        font = TTFont(FONTS / font_file)
        glyphs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
        scale = size / font["head"].unitsPerEm
        paths, x = [], 0
        for text, colour in runs:
            pen = SVGPathPen(glyphs)
            for ch in text:
                name = cmap[ord(ch)]
                glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x, 0)))
                x += hmtx[name][0] * scale
            paths.append(f'<path d="{pen.getCommands()}" fill="{colour}"/>')
        return "".join(paths), x

    def promo(title_runs, subtitle):
        size, tile, top = 1024, 380, 150
        left = (size - tile) / 2
        title, title_w = outline(title_runs, "poppins_semibold.ttf", 84)
        sub, sub_w = outline([(subtitle, "#C9BFB2")], "poppins_regular.ttf", 38)
        defs = (TILE_DEFS +
                f'<radialGradient id="stage" gradientUnits="userSpaceOnUse" cx="512" cy="360" r="760">'
                f'<stop offset="0" stop-color="#3A240C"/><stop offset="0.45" stop-color="#1C1208"/><stop offset="1" stop-color="{STAGE}"/></radialGradient>'
                f'<clipPath id="tileClip"><rect width="512" height="512" rx="{512 * 0.225:.1f}"/></clipPath>'
                '<filter id="halo" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="38"/></filter>')
        body = (f'<rect width="{size}" height="{size}" fill="url(#stage)"/>'
                # A soft amber halo behind the tile lifts it off the stage.
                f'<rect x="{left + 30}" y="{top + 60}" width="{tile - 60}" height="{tile - 40}" rx="80" fill="{AMBER}" opacity="0.28" filter="url(#halo)"/>'
                f'<g transform="translate({left} {top}) scale({tile / 512:.5f})" clip-path="url(#tileClip)">'
                f'<rect width="512" height="512" fill="url(#tile)"/>{MARK}</g>'
                f'<g transform="translate({(size - title_w) / 2:.1f} 690)">{title}</g>'
                f'<g transform="translate({(size - sub_w) / 2:.1f} 770)">{sub}</g>')
        return svg(size, size, body, defs)

    promos = KOTLIN / "store/app-store/in-app-purchases"
    for name, runs, line in (
        ("promo-zenplay-lifetime-1024", [("ZenPlay ", TEXT), ("Lifetime", AMBER)], "One purchase. Yours for good."),
        ("promo-7-day-trial-1024", [("7-day", AMBER), (" Trial", TEXT)], "Try every feature, free."),
    ):
        src = promos / f"{name}.svg"
        src.write_text(promo(runs, line))
        render(src, 1024, 1024, promos / f"{name}.png", STAGE)

print("brand: wrote", ", ".join(FILES), "and the webOS, iOS and Android icons, and the App Store promo images")
