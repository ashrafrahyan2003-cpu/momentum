from pathlib import Path
from PIL import Image, ImageDraw

out = Path(__file__).resolve().parents[1] / 'public' / 'icons'
out.mkdir(parents=True, exist_ok=True)
for size in (192, 512):
    image = Image.new('RGB', (size, size), '#f5f3ed')
    draw = ImageDraw.Draw(image)
    margin = round(size * 0.13)
    radius = round(size * 0.22)
    draw.rounded_rectangle((margin, margin, size - margin, size - margin), radius=radius, fill='#29332d')
    bar_width = round(size * 0.075)
    base = round(size * 0.67)
    gap = round(size * 0.095)
    start = round(size * 0.32)
    heights = [0.16, 0.28, 0.40]
    colors = ['#d8a08a', '#e2b39d', '#efc3aa']
    for index, (height, color) in enumerate(zip(heights, colors)):
        x = start + index * (bar_width + gap)
        draw.rounded_rectangle((x, base - round(size * height), x + bar_width, base), radius=bar_width // 2, fill=color)
    image.save(out / f'icon-{size}.png', optimize=True)
