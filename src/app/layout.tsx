import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Manrope } from "next/font/google";
import { Suspense } from "react";
import Script from "next/script";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";
import { BetSlipProvider } from "@/context/BetSlipContext";
import { OddsFormatProvider } from "@/context/OddsFormatContext";
import BetSlipDock from "@/components/apitou/BetSlipDock";
import AnalyticsPageview from "@/components/AnalyticsPageview";
import Shell from "@/components/Shell";

const barlow = Barlow_Condensed({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-barlow" });
const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-manrope" });

/** Base canônica para canonical/OG. Cai no domínio do produto se o env faltar. */
const SITE_URL = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://money-scorerv.ut9e.vercel.app");
  } catch {
    return new URL("https://money-scorerv.ut9e.vercel.app");
  }
})();

/**
 * Analytics opcional por env: sem `NEXT_PUBLIC_GA_ID` NADA de script de terceiro
 * é carregado (zero requisição, zero cookie). Com a env presente, entra o GA4
 * em modo anônimo — sem Google Signals e sem personalização de anúncio.
 * O tráfego logado já é contado no banco pela tabela `visits` (/api/auth/me).
 */
const GA_ID = (process.env.NEXT_PUBLIC_GA_ID || "").trim();

const DESCRICAO =
  "Análise esportiva quantitativa com modelo próprio: probabilidades, xG, props por jogador, combinada com EV e alertas de gol ao vivo. Números explicados — sem promessa de lucro.";

const TITULO = "GreenScore · Análise Esportiva Quantitativa e Alertas ao Vivo";

export const metadata: Metadata = {
  metadataBase: SITE_URL,
  title: { default: TITULO, template: "%s | GreenScore" },
  description: DESCRICAO,
  applicationName: "GreenScore",
  keywords: [
    "análise esportiva",
    "probabilidades futebol",
    "xG",
    "player props",
    "combinada",
    "EV",
    "palpites com probabilidade",
    "alertas de gol",
    "ao vivo",
  ],
  manifest: "/manifest.json",
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  appleWebApp: { capable: true, title: "GreenScore", statusBarStyle: "black-translucent" },
  icons: {
    icon: [
      { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icon-192x192.png", sizes: "192x192" }],
  },
  openGraph: {
    type: "website",
    siteName: "GreenScore",
    locale: "pt_BR",
    url: "/",
    title: TITULO,
    description: DESCRICAO,
    images: [{ url: "/icon-512x512.png", width: 512, height: 512, alt: "GreenScore" }],
  },
  twitter: {
    card: "summary",
    title: TITULO,
    description: DESCRICAO,
    images: ["/icon-512x512.png"],
  },
};
// #001e28 = --bg do app (globals.css). Antes estava #060f0a, que não existe no tema.
//
// `maximumScale: 1` + `userScalable: false` tiram o zoom acidental de pinça que
// fazia o app parecer "site" ao rolar tabela no celular. Custo consciente: quem
// precisa ampliar texto perde esse recurso (o Safari do iOS ignora o
// `user-scalable=no` desde o iOS 10, então o efeito prático é só no Android).
export const viewport: Viewport = {
  themeColor: "#001e28",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

/**
 * Splash do iOS (PNG por tamanho de tela).
 *
 * O iOS não lê `background_color` do manifest: sem `apple-touch-startup-image`
 * o app instalado abre com um retângulo BRANCO antes do primeiro paint. Cada
 * arquivo aqui é o fundo do tema com o ícone centralizado (gerados por
 * `scripts/pwa-splash.py`), então a abertura é contínua, sem flash.
 */
const SPLASH_IOS: { w: number; h: number; dpr: number }[] = [
  { w: 390, h: 844, dpr: 3 }, // 1170x2532 — iPhone 12/13/14
  { w: 428, h: 926, dpr: 3 }, // 1284x2778 — 12/13/14 Pro Max
  { w: 375, h: 812, dpr: 3 }, // 1125x2436 — X/XS/11 Pro
  { w: 414, h: 896, dpr: 3 }, // 1242x2688 — XS Max/11 Pro Max
  { w: 414, h: 896, dpr: 2 }, // 828x1792  — XR/11
  { w: 375, h: 667, dpr: 2 }, // 750x1334  — 6/7/8/SE2
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('gs_theme')||'dark';document.documentElement.setAttribute('data-theme',t);}catch(e){}`,
          }}
        />
        {/* CAPTURA ANTECIPADA DO `beforeinstallprompt`.

            O Chrome dispara esse evento UMA vez por carregamento, e cedo —
            muitas vezes antes de o React hidratar. Quando o componente
            (`InstallApp`) só registrava o listener dentro de `useEffect`, o
            evento podia passar antes dele existir e se perdia para sempre: o
            botão "Instalar app" simplesmente não aparecia, sem erro nenhum.

            Esse risco cresceu quando entraram os SDKs de Firebase Messaging e
            OneSignal (mais script antes da hidratação), e foi exatamente aí que
            o usuário relatou o sumiço do botão.

            Este script roda inline, no `<head>`, antes de qualquer bundle:
            guarda o evento em `window.__gsInstallPrompt` e o componente lê de
            lá ao montar. `preventDefault()` aqui é intencional — o Chrome não
            mostra o mini-infobar dele porque o convite é nosso. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(window.addEventListener){window.addEventListener('beforeinstallprompt',function(e){try{e.preventDefault()}catch(x){}window.__gsInstallPrompt=e;window.dispatchEvent(new Event('gs-install-available'))})}}catch(e){}`,
          }}
        />
        {/* Splash do iOS: evita o flash branco na abertura do app instalado.
            `apple-mobile-web-app-capable`/`statusBarStyle` já saem do
            `metadata.appleWebApp` acima — não duplicamos a meta aqui. */}
        {SPLASH_IOS.map(({ w, h, dpr }) => (
          <link
            key={`${w}x${h}@${dpr}`}
            rel="apple-touch-startup-image"
            href={`/splash/splash-${w * dpr}x${h * dpr}.png`}
            media={`(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr})`}
          />
        ))}
      </head>
      <body className={`${barlow.variable} ${manrope.variable} antialiased`}>
        {/* SDK do OneSignal sempre pelo CDN OFICIAL (cdn.onesignal.com). O host
            `*.workers.dev` usado antes era um proxy de terceiro rodando na mesma
            origem do nosso service worker. */}
        <Script src="https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js" strategy="afterInteractive" />
        <Script id="onesignal-init" strategy="afterInteractive">
          {`window.OneSignalDeferred = window.OneSignalDeferred || [];
            OneSignalDeferred.push(async function(OneSignal) {
              try {
                await OneSignal.init({
                  appId: "f06a705d-ebd0-4390-9a11-207fe769b81d",
                  // usa o MESMO worker do PWA: dois workers no scope "/" se anulam e o do
                  // OneSignal não tem handler de fetch (bloqueia a instalação no Android).
                  // O registro em si é feito UMA vez em AppContext; aqui o SDK apenas
                  // reaproveita essa registration (mesma URL + mesmo scope).
                  serviceWorkerPath: "sw.js",
                  serviceWorkerParam: { scope: "/" },
                  allowLocalhostAsSecureOrigin: true,
                  notifyButton: { enable: false }
                });
              } catch(e) { console.warn("OneSignal:", e && e.message); }
            });`}
        </Script>
        {GA_ID && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
              strategy="afterInteractive"
            />
            <Script id="ga4-init" strategy="afterInteractive">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}',{anonymize_ip:true,allow_google_signals:false,allow_ad_personalization_signals:false});`}
            </Script>
          </>
        )}
        <AppProvider>
          {/* Formato de odds (Dec/EUA) é preferência de leitura global. */}
          <OddsFormatProvider>
          {/* O bilhete vive no layout: a mesma combinada atravessa /apitou,
              /jogos e /mercardos — antes ele morria ao trocar de aba. */}
          <BetSlipProvider>
            {GA_ID && (
              <Suspense fallback={null}>
                <AnalyticsPageview />
              </Suspense>
            )}
            <Shell>{children}</Shell>
            <BetSlipDock />
          </BetSlipProvider>
          </OddsFormatProvider>
        </AppProvider>
      </body>
    </html>
  );
}