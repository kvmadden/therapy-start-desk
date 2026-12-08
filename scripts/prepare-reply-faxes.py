"""Draw fictional response pages for the local OCR fixture generator."""
import json
import sys
from datetime import date, timedelta
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

desk_file, asset_directory, output_directory = map(Path, sys.argv[1:])
desk = json.loads(desk_file.read_text())
patient = desk["patients"]["G-301"]
assert desk["store"]["synthetic"] and patient["analysis"]["action"]["type"] == "step"
current, upcoming = (patient["analysis"][field] for field in ["current", "next"])
brand = desk["products"][patient["product"]]["brand"]
# The reply is dated the reply check day, the same rule as replyCheckDay in src/ui/danaHandoff.js.
issued = date.fromisoformat(desk["store"]["today"]) + timedelta(days=max(0, min(1, patient["analysis"]["nextFillDay"] - 1)))
fonts = {}
def font(size, mono=False):
    key = (size, mono)
    if key not in fonts:
        fonts[key] = ImageFont.truetype(str(asset_directory / ("RobotoMono.ttf" if mono else "LiberationSans-Regular.ttf")), size)
    return fonts[key]

for result, strength, note in [
    ("next", upcoming, f"Use {upcoming} mg weekly."),
    ("current", current, f"Continue {current} mg weekly."),
    ("ambiguous", upcoming, f"Continue {current} mg weekly."),
]:
    image = Image.new("L", (880, 980), 255)
    draw = ImageDraw.Draw(image)
    def line(y, text, size=30, mono=False, shade=25):
        draw.text((48, y), text, font=font(size, mono), fill=shade)
    line(32, "FICTIONAL RETURN FAX", 24, True)
    draw.text((640,32), "Page 1 of 1", font=font(23, True), fill=30)
    draw.line((48, 86, 832, 86), fill=30, width=4)
    line(118, patient["prescriber"]["practice"], 47)
    line(185, "Prescription request response", 34)
    line(276, f"Case: {patient['id']}", 30)
    line(329, f"Patient: {patient['name']}", 30)
    line(382, f"Prescriber: {patient['prescriber']['name']}", 30)
    line(435, f"Date: {issued.strftime('%b %d, %Y')}", 30)
    draw.line((48, 512, 832, 512), fill=125, width=2)
    line(555, f"Order: {brand} {strength} mg weekly", 34)
    line(632, f"Note: {note}", 32)
    line(746, "Signature field", 23, True)
    line(789, "/s/ " + patient["prescriber"]["name"], 34)
    draw.line((48, 858, 832, 858), fill=30, width=2)
    line(894, "Synthetic case for desk training", 22, True)
    image.save(output_directory / f"dana-{result}.png", format="PNG", optimize=True)
