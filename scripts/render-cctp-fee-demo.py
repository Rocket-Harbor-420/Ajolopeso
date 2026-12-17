"""Render an explanatory video from a fresh, read-only Circle API query.

Requires Pillow, Node.js and ffmpeg. No wallet or signing is used.
"""
import json
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs' / 'launch'
COMMAND = ['node', 'scripts/quote-cctp-usdc-fees.mjs', 'base', 'arc', '10']


def font(size, mono=False):
    names = (['C:/Windows/Fonts/consola.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf']
             if mono else ['C:/Windows/Fonts/segoeui.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'])
    for name in names:
        if Path(name).exists():
            return ImageFont.truetype(name, size)
    raise RuntimeError('A supported system font is required')


def main():
    result = json.loads(subprocess.check_output(COMMAND, cwd=ROOT, text=True, encoding='utf-8'))
    assert result['transactionCreated'] is False and result['credited'] is False
    quotes = {row['finalityThreshold']: row for row in result['quotes']}
    if 1000 not in quotes or 2000 not in quotes:
        raise RuntimeError('Both fast and standard quotes are required for this demo')
    def usdc(atomic):
        n = int(atomic)
        return f'{n // 1_000_000}.{n % 1_000_000:06d}'

    slides = [
        ('AJOLOPESO  /  ENGINEERING', 'CCTP fee inspection', [
            'Base to Arc  /  10 USDC example',
            'A read-only integration with Circle Iris.',
            'No wallet connection or transaction is required.'], 6),
        ('01  /  LIVE API OUTPUT', 'Circle Iris response', [
            '> node scripts/quote-cctp-usdc-fees.mjs base arc 10',
            f"Observed: {result['observedAt']}",
            f"Fast   /  {quotes[1000]['minimumFeeBps']} bps  /  {usdc(quotes[1000]['estimatedFeeAtomic'])} USDC",
            f"Standard  /  {quotes[2000]['minimumFeeBps']} bps  /  {usdc(quotes[2000]['estimatedFeeAtomic'])} USDC"], 10),
        ('02  /  INTERPRETATION', 'What the quote covers', [
            'Circle returns route-specific protocol fee rates.',
            'The SDK calculates the fee in USDC atomic units.',
            'Gas, relay and other costs are excluded.',
            'Rates can change. Refresh before any transfer.'], 9),
        ('03  /  SCOPE', 'Read-only evidence', [
            'No burn, mint, payment or credit was performed.',
            'This does not prove cross-chain settlement.',
            'Source: iris-api.circle.com / CCTP V2'], 7),
    ]
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        temp = Path(temp)
        entries = []
        for index, (eyebrow, title, lines, duration) in enumerate(slides):
            image = Image.new('RGB', (1280, 720), '#101c2b')
            draw = ImageDraw.Draw(image)
            draw.rounded_rectangle((55, 55, 1225, 665), radius=24, fill='#17283b', outline='#31516a', width=2)
            draw.rectangle((85, 95, 91, 147), fill='#f19a8c')
            draw.text((110, 100), eyebrow, font=font(24), fill='#f19a8c')
            draw.text((105, 172), title, font=font(52), fill='#f5f7fc')
            draw.line((105, 260, 1170, 260), fill='#39566d', width=2)
            for line_index, line in enumerate(lines):
                draw.text((105, 298 + line_index * 65), line, font=font(25, mono=True), fill='#c6dce8')
            draw.text((105, 605), 'AJOLOPESO  /  READ-ONLY DEMONSTRATION', font=font(18), fill='#8ca9bc')
            filename = temp / f'{index}.png'
            image.save(filename)
            entries.extend([f"file '{filename.as_posix()}'", f'duration {duration}'])
        entries.append(f"file '{filename.as_posix()}'")
        listing = temp / 'slides.txt'
        listing.write_text('\n'.join(entries) + '\n', encoding='utf-8')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', str(listing),
                        '-vf', 'fps=25,format=yuv420p', '-c:v', 'libx264', '-movflags', '+faststart',
                        str(OUT / 'circle-cctp-demo-2026-12-17.mp4')], check=True)
    (OUT / 'circle-cctp-demo-evidence-2026-12-17.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
