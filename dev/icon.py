from PIL import Image, ImageDraw
S = 1024
im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
d.rounded_rectangle((32, 32, S - 32, S - 32), 210, fill='#1c1f26')
for x0, x1, y, c in [(150, 560, 230, '#ff4fa3'), (330, 874, 440, '#35e0ff'), (150, 700, 650, '#ffd166')]:
    d.rounded_rectangle((x0, y, x1, y + 144), 44, fill=c)
d.rounded_rectangle((600, 140, 640, 884), 20, fill='#ffffff')
im.resize((256, 256), Image.LANCZOS).save('public/icon.png')
im.resize((256, 256), Image.LANCZOS).save('src-tauri/icons/icon.ico', sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])
