#!/usr/bin/env python3
"""
Gera as splash screens do iOS (apple-touch-startup-image) sem rede.

Por que existe: o iOS NÃO usa o `background_color` do manifest. Sem
`apple-touch-startup-image` ele abre com um retângulo BRANCO antes do app — é o
flash que mais entrega "site aberto no navegador" em vez de "app instalado".
Aqui cada tela é o fundo do tema (#001e28) com o ícone centralizado, então a
transição para o app é invisível.

Uso:  python3 scripts/pwa-splash.py
Saída: public/splash/splash-<W>x<H>.png

Não usa PIL para desenhar o ícone: ele reaproveita public/icon-512x512.png.
"""
import os
from PIL import Image

BG = (0x00, 0x1E, 0x28)  # --bg do globals.css (o mesmo do manifest)
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONE = os.path.join(RAIZ, "public", "icon-512x512.png")
SAIDA = os.path.join(RAIZ, "public", "splash")

# Telas logicas mais comuns + o PNG que o iOS espera nelas.
TELAS = [
    (1170, 2532),  # iPhone 12/13/14
    (1284, 2778),  # iPhone 12/13/14 Pro Max
    (1125, 2436),  # iPhone X/XS/11 Pro
    (1242, 2688),  # iPhone XS Max/11 Pro Max
    (828, 1792),   # iPhone XR/11
    (750, 1334),   # iPhone 6/7/8/SE2
]

def main():
    os.makedirs(SAIDA, exist_ok=True)
    icone = Image.open(ICONE).convert("RGBA")

    for w, h in TELAS:
        tela = Image.new("RGB", (w, h), BG)
        # Ícone a ~26% da largura: grande o bastante para ancorar a marca, sem
        # encostar nas bordas em telas alongadas.
        lado = int(w * 0.26)
        logo = icone.resize((lado, lado), Image.LANCZOS)

        x = (w - lado) // 2
        y = (h - lado) // 2
        tela.paste(logo, (x, y), logo)

        destino = os.path.join(SAIDA, f"splash-{w}x{h}.png")
        tela.save(destino, "PNG", optimize=True)
        kb = os.path.getsize(destino) // 1024
        print(f"{destino}  ({w}x{h}, {kb} KB)")

if __name__ == "__main__":
    main()
